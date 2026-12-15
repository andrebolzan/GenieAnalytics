# GenieACS Analytics v0.7.0 — etapa local de desenvolvimento

A v0.7.0 parte da v0.6.1 e entrega navegação explorável por fabricante, modelos e firmwares observados no inventário, três opções de tema e gráficos de referência de CPU/RAM do host do Analytics. Os quatro cards de inventário (CPEs, Tasks, Faults e Virtual Parameters) abrem listas paginadas e pesquisáveis. Os indicadores do host ficam na visão geral para consulta operacional; não são ações administrativas nem telemetria das CPEs. O histórico do gráfico do host é mantido somente durante a sessão da página.

Os dados operacionais continuam sendo consultados diretamente do MongoDB do GenieACS com credencial somente leitura. A versão não ativa coleta histórica nem grava no MongoDB operacional. O guia de fabricante mostra o inventário encontrado e não recomenda atualização de firmware.

As listas de inventário exigem sessão autenticada e retornam somente campos de consulta. Tasks não expõem valores de parâmetros; Faults não expõem detalhes internos; Virtual Parameters não expõem scripts.

## Desenvolvimento local

```bash
docker compose -p genieacs-analytics-v07 up -d --build
```

- Dashboard local: `http://127.0.0.1:3081/analytics/`
- MongoDB local isolado: `127.0.0.1:27019`
- `APP_MODE=development`; bancos terminam em `_dev`; conexão Mongo externa é bloqueada.
- Registros de CPE do Compose são exemplos fictícios e estáticos. Não há sincronização com produção.

Credenciais de desenvolvimento definidas em `docker-compose.yml` são locais e fictícias. Não reutilize em produção. Para um primeiro bootstrap de instalação limpa, configure `ANALYTICS_INITIAL_ADMIN_PASSWORD` no ambiente do serviço com pelo menos 12 caracteres; a aplicação exige troca no primeiro login. Bancos já inicializados preservam as contas e senhas existentes.

## Escopo versionado

- **v0.7.0:** navegação de fabricante/modelo/firmware, guia Huawei e outros fabricantes presentes, gráficos de referência do host e tema GACS inspirado.
- **v0.8 (roadmap):** base de dados histórica PostgreSQL, coletor idempotente, migrations e primeiras APIs de histórico. Mapa com ACL, ciclo de vida completo, DHCP/Wi-Fi, vizinhos e diff dependem de inventariar os parâmetros reais e de etapas posteriores.

Consulte `docs/GENIEACS-ANALYTICS-HISTORICO-E-ROADMAP.md` para o histórico consolidado com a especificação técnica v3 e `docs/ROADMAP-v0.7.md` para os critérios locais desta entrega.

## Pacote de teste ACS

Após aprovar a revisão local, copie `genieacs-analytics-v0.7.0.tar.gz` para `/root/dashACS`, extraia e execute o instalador como root. O script cria backup, recompila, reinicia o serviço e verifica interface/health com `curl`; em falha tenta restaurar a versão anterior. O pacote ainda não está instalado no ACS remoto.

```bash
scp genieacs-analytics-v0.7.0.tar.gz root@ACS_HOST:/root/dashACS/
ssh root@ACS_HOST 'cd /root/dashACS && tar -xzf genieacs-analytics-v0.7.0.tar.gz && cd GenieAnalytics-v0.7.0 && bash instalar-v07.sh'
```
