# QA permanente no LXC dedicado

Somente para o operador do LXC de homologação. Requer Bash, OpenSSL, curl, ss, Docker local e Compose v2.17+ com dockerfile_inline. Não usar daemon compartilhado com produção. Não executar scripts de instalação. A demo continua na 8031 até o aceite em 18031.

## Preparação

Entregar uma cópia limpa e imutável da revisão aprovada em /var/lib/analytics-qa/releases/<SHA completo de 40 caracteres>, fora dos worktrees. Incluir apenas backend (src, vendor e manifestos npm), frontend (fontes, configurações, Dockerfile, index, manifestos e qa/seed.mjs), deploy/nginx, deploy/qa, deploy/compose.qa.yml e deploy/qa-runtime.sh. Excluir arquivos de ambiente, bases, dist e node_modules. Usar diretório privado do operador. As imagens levam o SHA e não há montagem dos fontes.

Na raiz dessa cópia, executar uma única vez `deploy/qa-runtime.sh init`. Gera variáveis aleatórias em /var/lib/analytics-qa/runtime.env com modo 600, sem sobrescrever. Guardar backup protegido junto aos volumes. Não listar ambiente, inspecionar segredos ou imprimir configuração expandida. O login administrativo usa QA_ADMIN_PASS pelo canal seguro do operador. O backend em development reaplica essa senha a cada inicialização.

## Ensaio e troca

1. Rodar `deploy/qa-runtime.sh stage` para validar configuração, construir em sequência e subir em loopback 18031. Reservar janela para build no host. Limites dos serviços somam 2898 MiB com seed e 2514 MiB em regime, sem incluir daemon, build e demo. Medir consumo e OOM no LXC de 4 GB antes da troca.
2. Repetir `deploy/qa-runtime.sh check` após a primeira coleta. Verifica HTML publicado, health com ambos os bancos, login via nginx, modo, inventário, resumos e três fichas. Conferir visualmente /analytics/ por túnel ou proxy HTTPS restrito à gerência, incluindo Home, Estabilidade, CPEs e Wi-Fi Analyzer sem erros ECharts no console, filtros, inventário e fichas QA0001 e QA0002. O init grava QA_COOKIE_SECURE para HTTP interno sem Secure. O init também gera QA_MONGO_URI e QA_HISTORY_URL no arquivo privado com os mesmos dados de autenticação dos serviços locais. Se existir arquivo anterior, provisionar as duas URLs e QA_COOKIE_SECURE no arquivo privado pelo canal seguro, preservando as credenciais dos volumes existentes. Usar apenas os destinos internos mongo/fleet_dev e history-db/history_dev. Não publicar diretamente na rede.
3. Confirmar persistência após reinício dos serviços QA, verificando os mesmos horários de Inform e histórico anterior e uma preferência salva no PostgreSQL. Volumes nomeados do projeto analytics-qa sobrevivem à recriação. Nunca remover volumes. A carga insere apenas SN ausentes, usando os campos atuais da tarefa 14. Não importa séries simuladas nem gera Informs contínuos. Estados envelhecem e o histórico começa com a coleta normal.
4. Só após aceite e autorização, o responsável pela demo libera 8031. Rodar `deploy/qa-runtime.sh switch` na mesma revisão. O script repete o ensaio, exige porta livre e recria apenas o frontend em loopback 8031. Confirmar com `deploy/qa-runtime.sh check live` e pelo acesso HTTPS. Após reinício do LXC repetir a conferência. Não repetir stage em operação, pois o script bloqueia stage com frontend ativo.
5. Em falha na troca o script tenta voltar a 18031. Para reversão manual usar `deploy/qa-runtime.sh rollback`, confirmar liberação de 8031 e solicitar ao responsável a reativação da demo. O script não controla a demo.

## Evidências DEV

Passaram bash -n do script, node --check dos módulos QA e os dez testes de `node --test deploy/qa/runtime.test.mjs frontend/qa/qa.test.mjs`. A verificação do Compose e da ordem das proteções de troca em DEV é textual. Os testes cobrem referências obrigatórias sem fallback, destinos internos das URLs, volumes, orçamento de memória e conversão das 100 CPEs sintéticas. Não houve execução do runtime nem alteração da demo. Pendentes no LXC todos os passos operacionais acima, incluindo análise YAML pelo Compose, build, execução, validação HTTP e visual, memória, persistência e reversão.
