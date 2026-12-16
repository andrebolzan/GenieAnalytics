# GenieACS Analytics — desenvolvimento local v0.10.0-preview

O checkout implementa o fluxo de análise e ciclo de vida da CPE. O MongoDB operacional do GenieACS é consultado somente para leitura; usuários, configurações, conexões, snapshots, histórico, CPU, localização e permissões da aplicação ficam no PostgreSQL do Analytics.

## Ambiente local

```bash
docker compose -p genieacs-analytics-v07 up -d --build analytics
```

O projeto Compose mantém o identificador `genieacs-analytics-v07` para reutilizar os volumes locais existentes. Frontend e API agora são serviços/imagens independentes; Nginx serve a interface e encaminha `/analytics/api/` para a API no mesmo host, preservando cookies sem CORS.

- Interface: `http://localhost:3080/analytics/` ou `http://localhost:8030/analytics/` (ambas apontam ao mesmo serviço local).
- MongoDB sintético `_dev`: `127.0.0.1:27019`
- PostgreSQL do Analytics `_dev`: `127.0.0.1:5433`
- Acesso de desenvolvimento só a bancos locais; o modo bloqueia MongoDB externo. A API não publica porta no host; somente o frontend publica `3080` e `8030` em loopback.
- Login de desenvolvimento: `admin` / `admin`. A sobrescrita da senha só roda com `APP_MODE=development`; o instalador ACS não a aplica.
- As CPEs do Compose são fixtures fictícias e não sincronizam nem contatam ACS real.

## Recursos já implementados nesta etapa local

- Lista e navegação por fabricante/modelo; SN é a chave e o link da ficha.
- Deep link de lista, ficha e guia por hash (`#/cpes`, `#/cpe/<SN>/<guia>`), com suporte a voltar/avançar do navegador.
- Campos da lista selecionáveis e reordenáveis por perfil, com login PPPoE e IP WAN entre os campos disponíveis e padrão.
- Ficha CPE com guias de dados, CPU, diagnóstico/diff, histórico, configuração segura, logins, vizinhos e clientes Wi-Fi.
- Guia Clientes consolidada com busca por hostname/MAC/IP e filtros LAN/Wi-Fi; indicação de fabricante via base OUI ainda não está implementada.
- Histórico mostra somente eventos do ciclo de vida; Configuração reúne parâmetros permitidos e diffs recentes; Diagnóstico mostra o último Inform e indicadores reportados.
- Snapshots a cada 50 minutos, CPU quando a CPE reporta um valor recente, histórico e dados associados persistidos no PostgreSQL; dashboard resume novas, abandonadas, retornadas e arquivadas. O ciclo de vida registra primeira aparição, mudanças, ausência confirmada no inventário e retorno.
- Diff inclui DNS, filtra paths sensíveis/voláteis e retém snapshots/detalhes por 7 dias por padrão; projeção MongoDB usa allowlist que não seleciona parâmetros de senha.
- WiFi Analyzer mostra a curva das redes vizinhas no último levantamento por BSSID, histórico de canal próprio e texto explícito quando não há leitura; não inventa sinal da própria CPE.
- Construtor de relatórios read-only para CPE, Tasks, Faults e Virtual Parameters, com campos, busca/filtros, ordenação, preview limitado, CSV e consultas salvas no PostgreSQL por usuário.
- Mapa com endereço por CEP e coordenadas manuais, com ACL de leitura e escrita por usuário.
- Usuários, sessões, configurações e conexões MongoDB administrados no PostgreSQL. Segredos de conexão ficam criptografados.
- Healthcheck verifica MongoDB operacional e PostgreSQL.

Os parâmetros ausentes são exibidos como não reportados. Não há tarefas, connection requests ou escrita no banco operacional do GenieACS. Redis ainda não foi implementado.

## Versionamento e pacote

O código base está registrado no Git local pela tag `v0.9.3-preview` (`f0ffdd1`). A revisão `v0.10.0-preview` separando frontend/API está registrada na tag local do mesmo nome. Não foi criado pacote para ACS, não houve push ao GitHub e nada foi instalado remotamente. O tar `genieacs-analytics-v0.9.0-preview.tar.gz`, se presente fora deste checkout, é anterior e não representa esta revisão.

## Limites e validação

O ambiente local foi construído pelo Docker e validado nas portas `localhost:3080` e `localhost:8030`, usando somente MongoDB/PostgreSQL locais e dados sintéticos. Os endpoints de health, autenticação, usuários, ACL, inventário, detalhe por SN, diff, histórico, logins, vizinhos, Wi-Fi, mapa, conexões e configurações responderam corretamente. A ACL de viewer permitiu leitura e bloqueou escrita no mapa. Não foram testados com banco ACS real nem instalados no serviço de produção.

As verificações funcionais mais recentes também exercitaram as guias Clientes e Análise WiFi no Chromium e a coleta do ciclo de vida no PostgreSQL local. A migração inicial foi exercitada em PostgreSQL descartável com URI sintética; o envelope persistido não continha usuário/senha em texto claro. O teste lifecycle também usou SN sintético e removeu seus registros após validar abandono, retorno e arquivamento. Não havia dump GenieACS no workspace e o SSH ao ACS expirou; a base real não foi carregada. O Compose segue apenas com fixture sintética.

Não use credenciais, portas ou configurações do Compose em produção. O estado da implementação e roadmap está em [docs/GENIEACS-ANALYTICS-HISTORICO-E-ROADMAP.md](docs/GENIEACS-ANALYTICS-HISTORICO-E-ROADMAP.md).


Checkpoints v0.9.1-preview, v0.9.2-preview e v0.9.3-preview estão versionados localmente; v0.10.0-preview está em validação neste checkout. As imagens separadas estão ativas no Compose; saúde HTTP 200 foi confirmada nas duas portas locais. O construtor de relatórios da v0.9.2 tem catálogo allowlist, filtros, agrupamento, preview, CSV e relatórios por usuário. Não foi gerado tar.
