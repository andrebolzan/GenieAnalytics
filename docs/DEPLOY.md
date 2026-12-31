# Operação em Debian 13

O único instalador é `install.sh`. Use a distribuição extraída fora de `/opt/genieanalytics`. Execute comandos de alteração apenas em janela autorizada. O Compose de QA permanece independente.

## Distribuição

Use SemVer e um hash Git completo. A versão do backend, frontend, pacote de mapas e lockfiles precisa coincidir. Aumente a versão a cada publicação. A atualização para `0.21.0-rc.9` mantém o esquema 1 e permite retornar à versão anterior. Reexecutar a mesma versão exige o mesmo commit e manifesto.

Fora de PRD, na raiz do repositório, confira a árvore limpa de `main` e use Docker local com BuildKit e Buildx, Git, Bash, Python 3.11 ou superior e OpenSSL. A plataforma do Docker local deve coincidir com a de PRD. O teste do instalador exige Debian 13 e usuário não root com acesso ao Docker local.

```bash
set -euo pipefail
commit=$(git rev-parse HEAD)
sh test/qa.sh
pacote="/tmp/GenieAnalytics-$commit.tar.gz"
bash deploy/package.sh "$commit" > "$pacote"
bash test/release.sh "$commit" all "$pacote"
sha256sum "$pacote"
```

Publique o commit testado no GitHub com autorização. Guarde o mesmo pacote testado e seu hash fora do repositório. Não o reconstrua para a transferência. O empacotador compila sequencialmente as imagens do commit e exporta cada imagem por ID sem tags em `analytics.tar` e `frontend.tar`. Cada arquivo contém um único manifesto OCI. O pacote registra o ID de configuração do Docker clássico e o digest do manifesto usado pelo containerd. O instalador aceita apenas a correspondência exata e inequívoca em cada serviço. O pacote contém `release.json`, `SHA256SUMS`, instalador, Compose, fontes e dependências locais declaradas, configurações Nginx e hook do Certbot. O arquivo `release.json` identifica plataforma, commit, versão e IDs das imagens. O manifesto cobre todos os arquivos exceto ele próprio. Compare o hash externo recebido por canal confiável antes de extrair e executar o instalador. O manifesto interno detecta corrupção e arquivos extras, mas não autentica o remetente.

## Atualizar

Apenas após autorização, transfira o pacote para o servidor em armazenamento em disco. Evite tmpfs para o pacote e a extração. Verifique com `free -h`, `swapon --show`, `df -h` e `docker system df` a margem para extração, importação e manutenção das imagens de rollback. Confira a disponibilidade do GenieACS antes, durante e depois da troca. Se houver pressão de memória, uso crescente de swap ou degradação do GenieACS, suspenda o procedimento antes da troca. Não reinicie o GenieACS nem remova volumes ou imagens anteriores. Substitua os valores de `pacote` e `sha` pelos dados da distribuição aprovada. Execute como root.

```bash
set -euo pipefail
pacote=/var/tmp/GenieAnalytics-COMMIT.tar.gz
sha=SHA256_HOMOLOGADO
printf '%s  %s\n' "$sha" "$pacote" | sha256sum -c -
dir=$(mktemp -d /var/tmp/genieanalytics.XXXXXXXX)
tar -xzf "$pacote" -C "$dir" --strip-components=1 --no-same-owner
cd "$dir"
./install.sh status
./install.sh check
./install.sh update
/opt/genieanalytics/install.sh status
curl -fsS https://acs.fixfibra.net.br:8030/analytics/api/health
```

Conserve o diretório temporário até validar o acesso e a coleta. `check` na raiz do pacote examina integridade e compatibilidade. A partir do instalador já adotado em `/opt/genieanalytics`, verifica a instalação ativa. O comando `status` mostra a versão, imagens, volume e saúde. Confira o primeiro ciclo da coleta e faça login novamente após a troca, pois as sessões ficam em memória.

O projeto Compose é `genieanalytics-production`. A instalação legada usa um volume chamado `genieanalytics-production_history_data`. O instalador detecta o mount em uso e exige o mesmo ID de container do PostgreSQL durante a troca. Preserva `/etc/genieanalytics/production.env` sem reescrita. A porta pública é a efetivamente vinculada pelo Nginx. O parâmetro antigo `ANALYTICS_HTTP_BIND_PORT` não decide a porta HTTPS.

O contrato de esquema 1 verifica PostgreSQL 16, colunas e marcadores em `app_migrations` em sessão somente leitura. O pacote limita a atualização ao código de inicialização e migrações revisado. O backend inicializa seu esquema de forma idempotente. A candidata 0.21.0-rc.9 requer autorização explícita para implantar e aplicar as migrações aditivas `nbi-operations-v1` e `equipment-catalog-v1`. Confira a política de recuperação existente antes da janela. A implantação não executa backups. O comando `check` informa se a migração está pendente. Na inicialização, a API cria `nbi_operations`, `equipment_changes`, índices e marcadores sem alterar os históricos anteriores. O instalador confere as assinaturas das tabelas e seus marcadores após a troca. O rollback das imagens conserva as duas tabelas e seus conteúdos. A versão anterior não registra novas operações. Não use o instalador antigo para verificar os novos marcadores. Divergência de esquema, migrações desconhecidas ou alteração dos arquivos protegidos exigem revisão e autorização específica antes de qualquer migração incompatível.

O instalador verifica SHA-256 em fluxo, exige plataforma compatível e importa as imagens com `docker image load`. Confere IDs e rótulos de versão e commit antes de atribuir as tags locais. Instalação e atualização não compilam no servidor. Falha na importação interrompe o processo antes da troca. O instalador preserva as imagens atuais por ID, registra a configuração de execução e troca somente `analytics` e `frontend`. O estado em `/var/lib/genieanalytics` inclui Compose, identificadores, opções de conexão sem senhas e hash do ambiente. O arquivo protegido original continua necessário. Não remova imagens de retorno nem volumes. Use o instalador para trocar versões. Os fontes antigos eventualmente presentes em `/opt/genieanalytics` não determinam a versão ativa.

## Validação funcional em PRD

Após a troca, confira a versão, o volume e o identificador do PostgreSQL, os serviços GenieACS, os contadores de inventário e o fim de um ciclo de coleta. Confira a soma dos agrupamentos exclusivos e os denominadores dos indicadores.

Saúde e login não comprovam as ações NBI. Obtenha autorização específica para cada ação e equipamento. Confira o serial, o ID no GenieACS e a ausência de comandos pendentes. Para atualização, confirme o novo contato e os parâmetros na ficha. Para reinicialização, confirme o retorno do equipamento e a alteração de uptime. Em caso de fila ou dúvida, consulte a tarefa e as falhas no GenieACS sem repetir o comando automaticamente. Registre as evidências sanitizadas no histórico existente. Só declare operacional o que foi efetivamente verificado em PRD.

## Rollback

Se a troca falhar, o instalador tenta restaurar o par anterior e retorna erro mesmo quando a restauração funciona. Confira `status` antes de qualquer intervenção. Para retorno manual após atualização bem-sucedida, execute

```bash
/opt/genieanalytics/install.sh rollback
/opt/genieanalytics/install.sh status
```

Se a primeira atualização for interrompida antes de publicar o instalador, execute `./install.sh rollback` no diretório extraído. O registro de transição pendente permite retomar a restauração. O retorno usa as imagens preservadas e o mesmo banco. Não há restauração de dados, conversão inversa de esquema ou download de imagens. O retorno manual é de uma versão. Se o ambiente foi editado ou as imagens não estão disponíveis, investigue a divergência antes de prosseguir.

## Primeira instalação

Em um novo servidor, use `./install.sh install` no pacote verificado. O comando pode instalar Docker e utilitários se ausentes. Pode exigir acesso aos repositórios do sistema e ao registro Docker para imagens auxiliares. Sem configuração prévia, lê `/opt/genieacs/genieacs.env`, o par TLS e a conexão MongoDB. Aceita `ANALYTICS_MONGODB_URI` de leitura já provisionada. Se ausente, a primeira instalação tenta criar `analytics_ro` com papel de leitura na base indicada por `GENIEACS_MONGODB_CONNECTION_URL`. Isso exige permissão administrativa de criação de usuário. Nunca execute esse provisionamento em uma atualização.

Também é possível pré-configurar `/etc/genieanalytics/production.env` com modo 0600 seguindo `deploy/env.production.example`. Use senhas fortes e a mesma credencial na URL e nas variáveis do PostgreSQL. Verifique as portas e o firewall antes da instalação. O instalador não altera o firewall. Valide o certificado, o nome DNS e o acesso da bridge Docker à porta 3085. O hook do Certbot em instalações Let's Encrypt recarrega somente o Nginx do Analytics. Troque a senha inicial no primeiro acesso.

## Teste simulado do instalador em QA

`test/release.sh` cria recursos temporários com nomes próprios, bancos sintéticos em memória, rede interna sem NBI e entrada HTTPS em loopback. Testa instalação com ambiente pré-provisionado, versão anterior do Git, rejeição de pacote inválido e esquema desconhecido, falha de saúde, retorno automático e manual, identidade do PostgreSQL, dados, usuários e ACL. Não altera a instalação de QA. A instalação de Docker em um servidor vazio e o provisionamento administrativo de um MongoDB real ficam fora desse ensaio.

## Backups administrados

O Compose monta o volume persistente `backup_data` em `/backups` com as pastas `postgresql` e `mongodb`. O navegador aceita subdiretórios existentes sem links simbólicos. Para separar a cópia do disco da aplicação, provisione armazenamento persistente autorizado nesse ponto. Reserve espaço para a exportação temporária em `/tmp` e para o arquivo cifrado no volume. O processo limita a exportação a metade do espaço livre inicial após reservar 2 GiB. Verifique a capacidade antes de agendar.

Gere a identidade age em uma estação segura com `age-keygen -o identidade.age` e obtenha o destinatário público com `age-keygen -y identidade.age`. Cadastre somente o destinatário. Preserve a identidade separadamente e mantenha as identidades anteriores enquanto houver arquivos que dependam delas. Para verificar uma cópia autorizada em estação segura use `age -d -i identidade.age arquivo.tar.gz.age | tar -tzf -`. O conteúdo é um dump PostgreSQL em formato custom ou um arquivo de `mongodump --archive` do banco MongoDB ativo.

As políticas antigas continuam inativas. Escolha diretório, horário no fuso da aplicação, dias de retenção e confirme a ativação. A API verifica o minuto agendado a cada 30 segundos. Separe horários, pois trabalhos não são simultâneos e minutos perdidos por indisponibilidade não são repetidos. Uma execução interrompida requer conferência manual. A retenção só remove arquivos vencidos do mesmo banco com o padrão de nome do Analytics após nova cópia bem-sucedida. As sondas locais aceitam portas configuradas por `GENIEACS_CWMP_PORT`, `GENIEACS_NBI_PORT`, `GENIEACS_FS_PORT` e `GENIEACS_UI_PORT`.
