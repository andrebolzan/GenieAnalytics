# GenieACS Analytics — desenvolvimento local v0.9.0

O checkout implementa o fluxo de análise e ciclo de vida da CPE. O MongoDB operacional do GenieACS é consultado somente para leitura; usuários, configurações, conexões, snapshots, histórico, CPU, localização e permissões da aplicação ficam no PostgreSQL do Analytics.

## Ambiente local

```bash
docker compose -p genieacs-analytics-v07 up -d --build analytics
```

O projeto Compose mantém o identificador `genieacs-analytics-v07` para reutilizar os volumes locais existentes. A imagem do serviço é etiquetada explicitamente como `genieacs-analytics:v0.9.0-preview`.

- Interface: `http://localhost:3080/analytics/` ou `http://localhost:8030/analytics/` (ambas apontam ao mesmo serviço local).
- MongoDB sintético `_dev`: `127.0.0.1:27019`
- PostgreSQL do Analytics `_dev`: `127.0.0.1:5433`
- Acesso de desenvolvimento só a bancos locais; o modo bloqueia MongoDB externo.
- As CPEs do Compose são fixtures fictícias e não sincronizam nem contatam ACS real.

## Recursos já implementados nesta etapa local

- Lista e navegação por fabricante/modelo; SN é a chave e o link da ficha.
- Campos da lista selecionáveis e reordenáveis por perfil, com login PPPoE e IP WAN entre os campos disponíveis e padrão.
- Ficha CPE com guias de dados, CPU, diagnóstico/diff, histórico, configuração segura, logins, vizinhos e clientes Wi-Fi.
- Snapshots a cada 50 minutos, CPU quando a CPE reporta um valor recente, histórico e dados associados persistidos no PostgreSQL. O ciclo de vida registra primeira aparição, mudanças, ausência confirmada no inventário e retorno.
- Diff inclui DNS e filtra paths sensíveis; projeção MongoDB usa allowlist que não seleciona parâmetros de senha.
- Mapa com endereço por CEP e coordenadas manuais, com ACL de leitura e escrita por usuário.
- Usuários, sessões, configurações e conexões MongoDB administrados no PostgreSQL. Segredos de conexão ficam criptografados.
- Healthcheck verifica MongoDB operacional e PostgreSQL.

Os parâmetros ausentes são exibidos como não reportados. Não há tarefas, connection requests ou escrita no banco operacional do GenieACS. Redis ainda não foi implementado.

## Pacote de prévia ACS

`../genieacs-analytics-v0.9.0-preview.tar.gz` contém o código, o instalador com backup/rollback e documentação. O checksum está no arquivo `.tar.gz.sha256`. A imagem Docker construída a partir do tar passou; o instalador não foi executado contra o serviço real.

## Limites e validação

O ambiente local foi construído pelo Docker e validado nas portas `localhost:3080` e `localhost:8030`, usando somente MongoDB/PostgreSQL locais e dados sintéticos. Os endpoints de health, autenticação, usuários, ACL, inventário, detalhe por SN, diff, histórico, logins, vizinhos, Wi-Fi, mapa, conexões e configurações responderam corretamente. A ACL de viewer permitiu leitura e bloqueou escrita no mapa. Não foram testados com banco ACS real nem instalados no serviço de produção.

Não use credenciais, portas ou configurações do Compose em produção. O estado da implementação e roadmap está em [docs/GENIEACS-ANALYTICS-HISTORICO-E-ROADMAP.md](docs/GENIEACS-ANALYTICS-HISTORICO-E-ROADMAP.md).
