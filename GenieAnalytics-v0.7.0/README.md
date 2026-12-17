# GenieACS Analytics v0.7.0 — candidato para teste ACS

Pacote de atualização da instalação v0.6.1. Inclui o guia clicável por fabricante/modelo/firmware, navegação dos cinco principais fabricantes, tema GACS-inspired, gráficos de referência de CPU/RAM/disco do host do Analytics e listas de inventário abertas pelos cards de CPEs, Tasks, Faults e Virtual Parameters.

## Comportamento

- As consultas ao MongoDB GenieACS continuam somente leitura e usam a configuração existente.
- Os gráficos do servidor descrevem o host do Analytics, ficam fora da Administração e exigem apenas sessão autenticada. Não são métricas das CPE.
- O gráfico do host mantém amostras somente enquanto a tela está aberta; não há persistência histórica nesta versão.
- O guia mostra modelos e firmwares presentes no inventário atual. Não recomenda upgrades.
- As listas de inventário exigem autenticação, permitem busca e paginação e retornam campos de leitura selecionados; valores de Tasks, detalhes internos de Faults e scripts de Virtual Parameters são omitidos.
- Nenhum Compose, fixture local ou dado de demonstração está incluído neste pacote ACS.
- A especificação consolidada lista os próximos passos v0.8; mapa, PostgreSQL e coletor histórico ainda não fazem parte desta versão.

## Atualização

Copie o arquivo para o diretório de pacotes do ACS, extraia e execute o instalador como root:

```bash
scp genieacs-analytics-v0.7.0.tar.gz root@ACS_HOST:/root/dashACS/
ssh root@ACS_HOST 'cd /root/dashACS && tar -xzf genieacs-analytics-v0.7.0.tar.gz && cd GenieAnalytics-v0.7.0 && bash instalar-v07.sh'
```

O instalador salva backup em `/root/dashACS/backups`, compila o frontend, reinicia o serviço e confere interface e healthcheck via `curl`. Em caso de falha, tenta restaurar frontend, backend e build anteriores.

## Primeiro bootstrap em instalação limpa

Para uma base de autenticação nova, defina `ANALYTICS_INITIAL_ADMIN_PASSWORD` no ambiente do serviço (mínimo de 12 caracteres). A troca de senha é exigida no primeiro login. A atualização de um banco já inicializado preserva usuário e senha existentes.

Consulte `docs/ROADMAP-v0.7.md` e `docs/GENIEACS-ANALYTICS-HISTORICO-E-ROADMAP.md` para aceite local e planejamento consolidado.
