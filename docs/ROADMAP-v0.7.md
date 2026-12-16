# GenieACS Analytics v0.7.0 — aceite local

## Implementado nesta etapa

- [x] Fatia do fabricante no gráfico abre o guia do fabricante.
- [x] Guia mostra modelos, quantidade de CPEs e firmware observado por modelo.
- [x] Painel de firmware traz navegação para os cinco maiores fabricantes.
- [x] Indicadores de CPU/RAM/disco do host ficam na visão geral, fora da Administração e disponíveis a usuários autenticados.
- [x] Tema Atual, NetBox e GACS-inspired.
- [x] Dados operacionais continuam read-only; não há chamadas NBI nem coleta histórica.
- [x] Ambiente Compose de dev usa MongoDB separado, bancos `_dev` e dados sintéticos estáticos.
- [x] Bootstrap inicial não usa senha padrão publicada; exige segredo temporário via ambiente.
- [x] Os cards CPEs, Tasks, Faults e Virtual Parameters abrem suas listas correspondentes.
- [x] Listas de inventário permitem busca e paginação, com sessão autenticada e projeção segura de campos.

## Verificação local antes de preparar envio para teste remoto

- [x] Build frontend de produção concluído no Docker com Node 22.
- [x] Compose sobe a API e MongoDB locais; as portas ficam em loopback.
- [x] Login local de admin/viewer e dashboard carregam.
- [x] Clique real na fatia Huawei e atalho abrem guia; modelo e versão vêm do fixture local.
- [x] Atalhos dos fabricantes do top 5 carregam pelo endpoint detalhado.
- [x] Chromium confirmou os quatro cards e os registros correspondentes no fixture local.
- [x] Endpoint do host exige sessão válida e aceita perfil `viewer`.
- [x] `/analytics/api/health` responde `status: ok`.
- [x] Confirmado que a simulação usa somente MongoDB local sintético; as rotas novas são consultas e a credencial operacional permanece read-only.
- [x] Inspeção visual desktop e mobile; sem overflow horizontal. O seletor percorre os três temas.
- [ ] Revisão visual de cada tela com dados reais no ACS de teste.

## Fora desta versão

PostgreSQL/migrations, coletor persistente, histórico de telemetria CPE, lifecycle, mapa com ACL, DHCP/Wi-Fi, neighbors e diff permanecem roadmap v0.8+ conforme o documento consolidado.

## Correção de direção para a próxima etapa

A v0.7 entregou componentes visuais e listas pontuais, mas ainda não entrega o objetivo completo: analisar o ambiente reportado pelas CPEs e seu ciclo de vida. Ainda faltam dashboard centrado em CPE, lista própria com atividade recente, detalhe individual e histórico de primeiro registro/mudanças/ausência/retorno/arquivamento. A próxima etapa deve priorizar esse fluxo, usando somente dados que as CPEs reportam ao GenieACS. BRAS, MikroTik, OLT, ODC/ODP, PON e sinal óptico estão fora do escopo. Tasks e Faults continuam acessíveis como recursos secundários; indicadores do host não representam a saúde da CPE.

## Etapas locais de navegação e perfil da lista CPE

- [x] Navegação de CPEs por fabricante e modelo, com contagem e filtro aplicado à lista.
- [x] Nome/SN da CPE é um link para a ficha individual.
- [x] Campos disponíveis na tabela podem ser escolhidos e reordenados pelo usuário.
- [x] Preferência de colunas fica no PostgreSQL, por usuário; não é compartilhada entre contas.
- [x] Ambiente local servido em `http://localhost:8030/analytics/` pelo Compose `genieacs-analytics-v07`.
- [x] Build de produção e leitura/gravação de perfil/filtro validados localmente.
- [ ] Revisão visual pelo usuário.
- [ ] Nenhum pacote versionável foi gerado para esta etapa.

## Escopo solicitado para v0.8 local

- [x] Navegação em páginas Painel, CPEs e Mapa; sem saltos de foco/âncora na dashboard.
- [x] Lista paginada de CPEs e ficha individual com guias Resumo e CPU.
- [x] Gráfico CPU com coleta a cada 50 minutos e histórico no PostgreSQL próprio do Analytics; retenção inicial de 30 dias.
- [x] Guia Mapa com cadastro manual por CPE; ViaCEP preenche endereço e operador informa coordenadas exatas.
- [x] MongoDB operacional do GenieACS permanece somente leitura; localizações, amostras e perfil das colunas da lista são gravados apenas no PostgreSQL do Analytics.

## Diretrizes v0.9 recebidas em `AGENTS.md`

O documento define PostgreSQL como banco de controle, SN como chave primária da CPE, guias de dados/diagnóstico/histórico/configuração/logins e diff entre o documento atual do MongoDB read-only e snapshots no PostgreSQL. DNS deve entrar no diff; senhas e segredos nunca devem ser lidos nem persistidos. A coleta continua em intervalos de 50 minutos sem forçar sessão na CPE.

O `AGENTS.md` cita `backend/src/cpe.mjs`, `frontend/src/CpePage.tsx` e `instalar-v09.sh` como a base v0.9, mas esses arquivos não foram encontrados no workspace. O checkout ativo permanece na branch `codex/v0.8.0`, com o Compose local `genieacs-analytics-v07`. Não afirmar que a v0.9 foi incorporada ou validada; localizar sua base antes de integrar as etapas seguintes.
