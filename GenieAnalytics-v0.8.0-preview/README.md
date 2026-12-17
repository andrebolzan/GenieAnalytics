# GenieACS Analytics v0.8.0-preview — desenvolvimento local CPE

A v0.8.0-preview inicia a implementação do objetivo CPE: analisar o ambiente que as CPEs reportam e acompanhar seu ciclo de vida. A navegação separa Painel, lista de CPEs e Mapa em páginas persistentes. A lista é paginada; cada CPE abre uma ficha com resumo e guia CPU. A coleta de CPU consulta o MongoDB do GenieACS em modo somente leitura a cada 50 minutos e grava amostras no PostgreSQL próprio do Analytics, com retenção de 30 dias. O Mapa permite ao administrador cadastrar a localização por CEP e coordenadas conferidas manualmente; as localizações também ficam no PostgreSQL.

As amostras e as localizações ficam em tabelas próprias do PostgreSQL do Analytics. Nenhuma amostra, endereço ou configuração é gravada nos bancos operacionais do GenieACS. O gráfico só exibe valores quando encontra parâmetro CPU no documento da CPE; o timestamp de origem é guardado quando reportado. A cadência de 50 minutos não dispara tasks nem força conexão com a CPE. ViaCEP preenche campos de endereço a partir do CEP; as coordenadas exatas da instalação precisam ser confirmadas manualmente.

As listas de inventário exigem sessão autenticada e retornam somente campos de consulta. Tasks não expõem valores de parâmetros; Faults não expõem detalhes internos; Virtual Parameters não expõem scripts.

## Desenvolvimento local

```bash
docker compose -p genieacs-analytics-v07 up -d --build
```

- Dashboard local: `http://127.0.0.1:3080/analytics/`
- MongoDB local isolado: `127.0.0.1:27019`
- PostgreSQL local isolado: `127.0.0.1:5433` (dados do Analytics)
- Redis não está configurado nesta versão.
- `APP_MODE=development`; bancos terminam em `_dev`; conexão Mongo externa é bloqueada.
- Registros de CPE do Compose são exemplos fictícios e estáticos. Não há sincronização com produção.

Credenciais de desenvolvimento definidas em `docker-compose.yml` são locais e fictícias. Não reutilize em produção. Para um primeiro bootstrap de instalação limpa, configure `ANALYTICS_INITIAL_ADMIN_PASSWORD` no ambiente do serviço com pelo menos 12 caracteres; a aplicação exige troca no primeiro login. Bancos já inicializados preservam as contas e senhas existentes.

## Escopo versionado

- **v0.7.0:** exploração de fabricantes/modelos/firmwares, três temas e indicadores auxiliares do host.
- **v0.8.0-preview:** páginas CPE/Mapa, ficha individual, série temporal CPU a cada 50 minutos e localização manual por CEP/coordenadas. Histórico completo de eventos do ciclo de vida, DHCP/Wi-Fi e ACL ampliada continuam em implementação.

Consulte `docs/GENIEACS-ANALYTICS-HISTORICO-E-ROADMAP.md` para o histórico consolidado com a especificação técnica v3 e `docs/ROADMAP-v0.7.md` para os critérios locais desta entrega.

## Pacote de teste ACS

O pacote v0.8.0-preview foi corrigido e validado no ambiente local: amostras CPU e localizações ficam no PostgreSQL, e o health verifica esse banco. Os arquivos `.tar.gz` e `.zip` desta entrega substituem os anteriores, que gravavam esses dados no MongoDB de controle. Ainda não foi instalado no ACS. Antes da instalação remota, configure um PostgreSQL do Analytics e `ANALYTICS_HISTORY_URL` no ambiente do serviço; o instalador exige a URL e confirma o health após reiniciar. Redis permanece planejado, não implementado.

O pacote de migração não importa automaticamente dados da prévia anterior que estejam nas coleções `cpeCpuSamples` e `cpeLocations` do MongoDB. Para esta etapa local, a localização fictícia do dispositivo `cpe-demo-001` foi copiada para PostgreSQL; no ambiente ACS ainda não foi instalado nem migrado dado algum.
