# Distribuição Debian 13

O único instalador é `install.sh`. Execute-o exclusivamente em PRD, em janela autorizada. O instalador altera serviços e configuração do servidor. A validação local usa somente Docker e o Compose de QA.

## Empacotamento

Escolha um commit homologado da main. O script envia um tar gzip à saída padrão e escreve o hash no terminal. Mantenha o pacote fora do Nextcloud.

```sh
commit=$(git rev-parse HEAD)
bash deploy/package.sh "$commit" > "/tmp/GenieAnalytics-$commit.tar.gz"
sha256sum "/tmp/GenieAnalytics-$commit.tar.gz"
```

O pacote usa arquivos versionados e o horário do commit. Não contém `.git`, testes de QA, dependências instaladas, credenciais ou diretório de build. Em produção, confira o checksum e extraia somente a versão selecionada em diretório temporário fora de `/opt/genieanalytics`. Na raiz extraída use `sudo bash install.sh`.

## Instalação e atualização

1. Confirme Debian 13, acesso aos registros das imagens, Compose com BuildKit e GenieACS disponível. O instalador pode instalar Docker e utilitários ausentes. Lê `/opt/genieacs/genieacs.env` e detecta o gateway da bridge e os certificados do GenieACS.
2. Na primeira instalação, a conta de provisionamento do MongoDB deve poder criar `analytics_ro` no banco admin, com papel de leitura na base operacional. O instalador gera `/etc/genieanalytics/production.env` com modo 0600. Troque a senha inicial do administrador no primeiro acesso. Use `deploy/env.production.example` apenas como referência.
3. Antes de atualizar, registre o hash anterior e confira o volume do PostgreSQL, a integridade da configuração protegida e a compatibilidade do esquema com a versão anterior. A instalação ativa usa `genieanalytics-production_history_data`. O instalador confere o mount existente e interrompe a atualização se o volume estiver ausente ou ambíguo. Preserve a chave `ANALYTICS_CONFIG_KEY`. Não remova volumes.
4. Execute o mesmo instalador do pacote selecionado. Ele atualiza `/opt/genieanalytics` e aplica `docker-compose.production.yml` com o projeto `genieanalytics-production`. O serviço analytics acessa o MongoDB nativo, o PostgreSQL em loopback e a NBI local. O Nginx recebe o diretório de certificados somente para leitura. Com Let's Encrypt, um hook recarrega o Nginx após renovação. Confirme HTTPS antes da execução. Sem o par de certificados o instalador admite HTTP.
5. Confira os três serviços saudáveis, certificado, login, inventário e última coleta. A porta pública 8030 encaminha para 443. O proxy usa o IP da bridge e a porta 3085, ou a alternativa selecionada pelo instalador. A porta 3080 do serviço legado não participa desse fluxo. Com UFW ativo, confira a regra para as bridges Docker.

```sh
sudo docker compose --env-file /etc/genieanalytics/production.env -f /opt/genieanalytics/docker-compose.production.yml ps
curl -fsS https://acs.fixfibra.net.br:8030/analytics/api/health
```

## Rollback

Interrompa a atualização se a verificação falhar. Com esquema compatível, selecione o pacote homologado anterior pelo hash registrado e repita a instalação manual, mantendo o mesmo arquivo de ambiente e volume. Repita as verificações de saúde e leitura. Para versões anteriores a este procedimento, valide primeiro a compatibilidade do instalador. Se o esquema for incompatível, suspenda a operação e encaminhe a recuperação ao responsável pelo banco. O rollback do código não reverte migrações.
