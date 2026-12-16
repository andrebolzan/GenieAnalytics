# GenieACS Analytics — desenvolvimento local Compose v0.7

A v0.8.0-preview inicia a implementação do objetivo CPE: analisar o ambiente que as CPEs reportam e acompanhar seu ciclo de vida. A navegação separa Painel, lista de CPEs e Mapa em páginas persistentes. A lista é paginada; cada CPE abre uma ficha com resumo e guia CPU. A coleta de CPU consulta o MongoDB do GenieACS em modo somente leitura a cada 50 minutos e grava amostras no PostgreSQL próprio do Analytics, com retenção de 30 dias. O Mapa permite ao administrador cadastrar a localização por CEP e coordenadas conferidas manualmente; as localizações também ficam no PostgreSQL.

As amostras e as localizações ficam em tabelas próprias do PostgreSQL do Analytics. Nenhuma amostra, endereço ou configuração é gravada nos bancos operacionais do GenieACS. O gráfico só exibe valores quando encontra parâmetro CPU no documento da CPE; o timestamp de origem é guardado quando reportado. A cadência de 50 minutos não dispara tasks nem força conexão com a CPE. ViaCEP preenche campos de endereço a partir do CEP; as coordenadas exatas da instalação precisam ser confirmadas manualmente.

As listas de inventário exigem sessão autenticada e retornam somente campos de consulta. Tasks não expõem valores de parâmetros; Faults não expõem detalhes internos; Virtual Parameters não expõem scripts.

## Desenvolvimento local

```bash
docker compose -p genieacs-analytics-v07 up -d --build
```

- Dashboard local: `http://localhost:8030/analytics/`
- MongoDB local isolado: `127.0.0.1:27019`
- PostgreSQL local isolado: `127.0.0.1:5433` (dados do Analytics)
- Redis não está configurado nesta versão.
- `APP_MODE=development`; bancos terminam em `_dev`; conexão Mongo externa é bloqueada.
- Registros de CPE do Compose são exemplos fictícios e estáticos. Não há sincronização com produção.

Credenciais de desenvolvimento definidas em `docker-compose.yml` são locais e fictícias. Não reutilize em produção. Para um primeiro bootstrap de instalação limpa, configure `ANALYTICS_INITIAL_ADMIN_PASSWORD` no ambiente do serviço com pelo menos 12 caracteres; a aplicação exige troca no primeiro login. Bancos já inicializados preservam as contas e senhas existentes.

## Escopo versionado

- **v0.7.0:** exploração de fabricantes/modelos/firmwares, três temas e indicadores auxiliares do host.
- **Ambiente local v0.7:** o Compose `genieacs-analytics-v07` serve a aplicação em `http://localhost:8030/analytics/`. A lista navega por fabricante/modelo, o nome abre a ficha da CPE e cada usuário pode escolher/reordenar os campos da tabela. A preferência é salva no PostgreSQL. Essas alterações são locais; nenhum pacote foi gerado para elas.
- **Base de código deste checkout:** branch `codex/v0.8.0`, com a prévia CPE/Mapa anterior. O `AGENTS.md` recém-adicionado descreve uma linha v0.9 e caminhos de código diferentes que não estão presentes neste checkout; não misturar nem substituir a base v0.9 sem localizar seus arquivos-fonte.

Consulte `docs/GENIEACS-ANALYTICS-HISTORICO-E-ROADMAP.md` para o histórico consolidado com a especificação técnica v3 e `docs/ROADMAP-v0.7.md` para os critérios locais desta entrega.

## Pacote de teste ACS

Os arquivos `genieacs-analytics-v0.8.0-preview.tar.gz` e `.zip` são o snapshot anterior, corrigido para CPU/localizações no PostgreSQL. Eles **não** incluem as alterações recentes da navegação por fabricante/modelo e das colunas por perfil. Não os use para revisar essas alterações. Ainda não houve instalação remota desta etapa. Redis permanece planejado, não implementado.

O pacote de migração não importa automaticamente dados da prévia anterior que estejam nas coleções `cpeCpuSamples` e `cpeLocations` do MongoDB. Para esta etapa local, a localização fictícia do dispositivo `cpe-demo-001` foi copiada para PostgreSQL; no ambiente ACS ainda não foi instalado nem migrado dado algum.
