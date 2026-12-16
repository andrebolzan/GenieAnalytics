# GenieACS Analytics — histórico do projeto e roadmap

**Documento de acompanhamento**
**Data:** 15/12/2026
**Base considerada:** histórico disponível desta conversa, código-fonte enviado (`genieacs-analytics-v0.3-source.tar.gz`) e pacote `genieacs-analytics-v0.5-preview.zip` efetivamente gerado.

> Este documento consolida os pedidos, decisões e entregas que aparecem no histórico disponível. Não é uma transcrição literal de cada mensagem. Onde não há evidência de implementação ou validação, o item está marcado como planejado, pendente ou não confirmado.

> **Estado vigente em 16/12/2026:** consulte a seção 34 no fim do documento. Checklists das seções anteriores são registros históricos da data em que foram escritos; a seção 34 prevalece quando houver divergência.

---

## 1. Objetivo do projeto

Construir o **GenieACS Analytics**, uma aplicação web para análise e visualização dos dados do GenieACS, com autenticação própria e evolução gradual para uma plataforma administrativa e histórica.

Princípios registrados durante o desenvolvimento:

- Preservar o dashboard e as consultas existentes.
- Manter a aplicação Analytics separada das funções operacionais do GenieACS.
- Não realizar alterações de provisionamento ou escrita operacional no banco `genieacs`.
- Manter autenticação e perfil existentes durante a evolução da interface.
- Evoluir a interface sem descartar o tema atual.
- Entregar pacotes instaláveis para teste, identificando claramente o que está implementado e o que ainda é prévia.

## 2. Ambiente e estrutura conhecidos

| Item | Informação registrada |
|---|---|
| Diretório de produção | `/opt/genieacs/analytics` |
| Diretório de trabalho/staging citado | `/root/dashACS` |
| Serviço systemd | `genieacs-analytics` |
| Backend | `backend/src/server.mjs` |
| Frontend | `frontend/src` |
| Build do frontend | `frontend/dist` |
| URL de acesso | `https://acs.fixfibra.net.br:3080/analytics/` |
| Stack | Node.js, Fastify, React, Vite, TypeScript e MongoDB |
| Banco operacional consultado | `genieacs` |
| Banco administrativo citado | `genieAnalytics` |

O ambiente de produção também foi descrito com TLS via Let's Encrypt e serviço executado pelo usuário de sistema `genieacs`. Os caminhos exatos de arquivos de ambiente e a configuração atual do serviço devem ser conferidos no servidor antes de qualquer alteração; não devem ser inferidos apenas deste documento.

## 3. Histórico de versões e entregas

### v0.1 — criação

- Início da aplicação GenieACS Analytics.
- Estrutura inicial de frontend e backend.
- Primeiras consultas e visualizações dos dados do GenieACS.

**Estado:** versão histórica; não foi fornecido neste registro um inventário completo dos arquivos dessa versão.

### v0.2 — evolução funcional

- Evolução da estrutura e das funcionalidades do dashboard.
- Continuidade das consultas de dados e visualizações.

**Estado:** versão histórica; detalhes adicionais de implementação não estão suficientemente documentados no material disponível.

### v0.3 — autenticação e perfil

- Inclusão de login e controle de sessão.
- Perfil e alteração de senha.
- Autenticação integrada ao backend.
- Código-fonte desta linha foi enviado em `genieacs-analytics-v0.3-source.tar.gz` para servir de base à evolução.

O código-fonte recebido contém, entre outros arquivos, `frontend/src`, `backend/src`, arquivos `package.json` e arquivos de configuração do Vite/TypeScript. O código recebido é a referência para preservar o comportamento já existente.

**Observação:** os detalhes de política de senha, papéis e armazenamento de sessão precisam ser validados diretamente no código e no banco em uso antes de qualquer migração ou alteração.

### v0.4 — evolução visual

- Foi solicitada uma evolução da interface e dos dashboards.
- Foi entregue um pacote de alteração visual baseado em CSS (`v0.4-interface.css`).
- A primeira instalação colocou o `@import` no final de `App.css`, provocando o aviso do Vite de que os `@import` precisam preceder as demais regras.
- Foi orientado corrigir a posição do import e reconstruir o frontend.

**Estado:** houve uma tentativa de entrega visual. Não há confirmação suficiente neste histórico de que o resultado visual final tenha sido validado pelo usuário em produção.

### v0.5-preview — tema inspirado no NetBox

**Pedido e decisão:** manter o tema atual e adicionar um novo tema inspirado no padrão de interface do NetBox, com possibilidade de alternar entre os dois. A direção visual foi aceita para teste, sem substituir a interface existente.

**O que está efetivamente no ZIP `genieacs-analytics-v0.5-preview.zip`:**

- Tema atual preservado.
- Folha de estilos adicional `v0.5-netbox.css`.
- Seletor no topo com as opções `Atual` e `NetBox`.
- Preferência de tema persistida no navegador via `localStorage` (`genieacs-analytics-theme`).
- Importação do CSS novo posicionada no início de `App.css`.
- Código existente do dashboard, autenticação, perfil, consultas e gráficos mantido no frontend do pacote.
- Instalador `instalar-v05.sh` com backup do diretório da aplicação, cópia de `frontend/src`, execução de `npm run build`, ajuste de proprietário e reinício do serviço. Em caso de erro, o script tenta restaurar `frontend/src` e `frontend/dist` do backup.
- README com instruções de instalação e limitações.

**O que o pacote v0.5-preview NÃO implementa:**

- CRUD/administração de usuários.
- Página funcional de administração da conexão MongoDB.
- Edição da conexão MongoDB pela interface.
- Monitoramento de CPU, RAM, disco e load.
- Configurações administrativas no backend.
- Rotas administrativas novas no backend.

**Validação:** a compilação não foi validada neste ambiente. O pacote foi entregue como prévia visual para teste local/servidor, não como versão completa de administração. O instalador faz backup, mas isso não substitui backup externo nem teste em homologação.

## 4. Requisitos pedidos e alinhados para a evolução após v0.5

Os itens abaixo foram pedidos para a evolução da aplicação, mas não estão implementados no ZIP v0.5-preview.

### 4.1 Administração de MongoDB

- Exibir o estado da conexão MongoDB.
- Exibir informações da conexão e do banco utilizado, sem revelar credenciais.
- Permitir cadastrar e editar parâmetros de conexão.
- Permitir testar a conexão.
- Exibir estado/resultado do teste.

**Cuidados acordados pela arquitetura:** credenciais não devem ser devolvidas ao frontend nem aparecer em logs. A aplicação Analytics deve manter separado o banco administrativo e o banco operacional do GenieACS. A alteração de conexão em produção precisa prever validação, armazenamento seguro e recuperação em caso de erro.

### 4.2 Administração de usuários

- Listar usuários.
- Criar usuários.
- Editar dados e permissões.
- Ativar e desativar usuários.
- Redefinir senha.

**Cuidados necessários antes de implementar:** restringir as operações a administradores; não permitir desativar ou remover o último administrador ativo; registrar ações administrativas; preservar o fluxo de login e alteração de senha já existente.

### 4.3 Monitoramento do servidor

Exibir informações de:

- CPU.
- Memória RAM.
- Uso de disco.
- Load do sistema.
- Uptime do serviço/aplicação.

Essas métricas descrevem o host do Analytics, não as CPEs. Na v0.7, servem como referência operacional em gráficos para qualquer usuário autenticado; não são ação administrativa. O histórico mostrado é temporário, enquanto a página estiver aberta, até existir armazenamento próprio.

### 4.4 Página “Sobre”

- Versão do GenieACS Analytics.
- Uptime.
- Informações da aplicação/serviço.
- Informações de ambiente úteis para diagnóstico, sem expor segredos.

### 4.5 Configurações

- Preferências visuais.
- Parâmetros administrativos da aplicação.
- Configurações de sessão, conforme política definida.

A preferência do tema fica local ao navegador; as configurações administrativas ficam persistidas no banco administrativo.

## 4.6 v0.5 completa — pacote preparado em 15/12/2026

Após os requisitos administrativos serem confirmados, foi preparado localmente o pacote `genieacs-analytics-v0.5.zip`, baseado no frontend da prévia e no backend v0.3.

Incluído no código-fonte preparado:

- Alternância entre tema Atual e NetBox.
- Lista e criação de usuários, ativação/desativação e redefinição de senha provisória, com autorização de administrador e proteção do último admin ativo.
- Bootstrap único do usuário `admin` com senha provisória `mudar@123` e troca obrigatória no primeiro acesso.
- Cadastro, teste, edição, ativação e exclusão de conexões MongoDB criadas na interface; URIs são criptografadas no banco administrativo e removidas das respostas da API.
- Detecção das conexões por `MONGODB_URI` e opcional `MONGODB_URI_2`, além da possibilidade de alternar a conexão ativa usada pelo dashboard.
- Métricas de CPU, RAM, disco, load e uptime; tela Sobre e configurações persistidas.
- Atualização automática do dashboard pelo intervalo configurado.
- Instalador com backup, build no servidor, reinício e validação HTTPS local via `curl`, com restauração em caso de falha.

**Validação local:** o build de produção passou no Docker com Node 22. O Compose local iniciou MongoDB de demonstração e API; `curl` confirmou saúde, login inicial com troca obrigatória, bloqueio do dashboard antes da troca, consulta de inventário, lista de usuários/conexões, métricas, configurações e teste de conexão MongoDB. Os dados usados são fictícios e isolados.

**Estado remoto:** o usuário executou o instalador no servidor correto (`45.228.246.105`). A verificação por `curl` confirmou os mesmos hashes de JS/CSS gerados no build v0.5 (assets HTTP 200), e o login `admin` respondeu `mustChangePassword: true`. A instalação está ativa; falta validar a aparência em navegador e o usuário concluir a troca da senha provisória. A mensagem `bash: genieacs-analytics-v0.5.zip: comando não encontrado` veio depois do instalador e indica tentativa de executar o nome do ZIP como comando, não falha na instalação concluída.

**Observação de segurança:** use permissões read-only no MongoDB operacional. As conexões criadas pelo painel ficam criptografadas com `ANALYTICS_CONFIG_KEY`; essa chave precisa permanecer estável. Se omitida, a chave deriva de `ANALYTICS_AUTH_PASSWORD`.

## 5. V2 — requisitos novos adicionados neste pedido

A V2 deve evoluir o Analytics de um painel de consulta para uma plataforma de histórico, comparação temporal e correlação de eventos de rede/cliente.

### 5.1 Banco de armazenamento de “clone” do MongoDB para diff

**Pedido:** criar um banco destinado a armazenar clones/snapshots dos dados do MongoDB, para permitir comparação (`diff`) entre estados em momentos diferentes.

**Direção funcional proposta:**

1. Criar armazenamento histórico separado do banco operacional `genieacs`.
2. Capturar snapshots dos conjuntos de dados definidos para análise.
3. Identificar cada snapshot com data/hora, origem, escopo e resultado da coleta.
4. Comparar dois snapshots e identificar documentos/campos adicionados, removidos ou alterados.
5. Apresentar o diff por dispositivo/cliente e por campo, com filtros e linha do tempo.
6. Permitir retenção configurável e limpeza controlada de snapshots antigos.

**Pontos ainda a decidir:**

- O que significa “clone” no escopo: cópia integral, subconjunto de collections ou snapshot lógico dos documentos relevantes.
- Quais collections e campos serão capturados.
- Frequência/agendamento das capturas e possibilidade de captura manual.
- Estratégia de armazenamento: documentos completos, versões compactadas ou eventos de alteração.
- Retenção, compressão, índices e estimativa de crescimento.
- Como tratar documentos grandes, arrays e campos que mudam frequentemente.
- Se o diff será por documento, por campo, ou ambos.

**Restrição:** a captura deve ser somente leitura no MongoDB operacional. O armazenamento de snapshots e os índices de comparação devem ficar em banco separado, sem misturar os dados históricos com o banco de produção do GenieACS.

### 5.2 Histórico de login e MAC

**Pedido:** manter histórico de login e MAC.

**Escopo funcional a detalhar:**

- Registrar eventos de autenticação/associação que estejam disponíveis nas fontes de dados.
- Relacionar MAC, dispositivo/ONT/roteador, cliente e timestamp, quando houver identificação confiável.
- Consultar linha do tempo por MAC e por cliente.
- Mostrar primeira e última ocorrência observada.
- Diferenciar eventos confirmados de inferências; não presumir que um MAC pertence a um cliente sem vínculo nos dados.

**Pontos pendentes:** identificar exatamente a fonte de “login” (sessão Wi-Fi, autenticação 802.1X/RADIUS, portal, log de CPE ou login na própria aplicação) e quais equipamentos/integrações fornecem os eventos. O histórico de login do usuário no Analytics é um requisito separado e também pode ser incluído no módulo de auditoria.

### 5.3 Histórico de clientes Wi-Fi

**Pedido:** histórico de clientes Wi-Fi.

**Escopo funcional proposto:**

- Registrar clientes Wi-Fi observados ao longo do tempo.
- MAC do cliente, SSID, BSSID/AP, banda/canal quando disponível.
- Início/fim da associação ou primeira/última observação.
- Estado de conexão e mudanças observadas, se a fonte disponibilizar esses eventos.
- Pesquisa por MAC, cliente, SSID e equipamento.
- Linha do tempo de presença e associação.

**Pontos pendentes:** definir quais fontes fornecerão os dados (CPEs, controladora Wi-Fi, APs, RADIUS, logs ou integração específica), frequência de coleta e semântica de “conectado” versus “visto recentemente”.

### 5.4 Histórico de neighbors

**Pedido:** histórico de clientes Wi-Fi e “neighbors”.

**Escopo funcional proposto:**

- Registrar relações de vizinhança descobertas nos equipamentos, preservando o horário da observação.
- Armazenar MAC/IP e identificadores de interface/equipamento quando disponíveis.
- Manter primeira e última observação.
- Comparar mudanças de vizinhança entre coletas.
- Permitir consulta histórica por equipamento, interface, MAC ou IP.

**Pontos pendentes:** confirmar qual tipo de neighbor é desejado: tabela ARP/IPv4, Neighbor Discovery IPv6, LLDP, tabela de clientes Wi-Fi ou outra fonte. Esses dados têm significados diferentes e não devem ser consolidados como se fossem a mesma coisa.

## 6. Proposta de organização dos bancos

A separação abaixo é uma proposta de arquitetura para validar na implementação; não significa que todos os bancos já estejam criados ou configurados dessa forma em produção.

| Banco | Finalidade | Regra |
|---|---|---|
| `genieacs` | Dados operacionais do GenieACS | Analytics consulta em modo somente leitura |
| `genieAnalytics` | Usuários, sessões/configurações e dados administrativos do Analytics | Não misturar com collections operacionais |
| Banco histórico V2 (nome a definir) | Snapshots/clones, diffs e eventos históricos | Escrita feita pelo Analytics/coletor; separado do banco operacional |

É necessário definir se o banco histórico será uma database separada no mesmo cluster MongoDB ou uma instância dedicada. A escolha depende de volume, retenção, desempenho, isolamento e capacidade de backup.

## 7. Segurança e integridade

Requisitos transversais para as próximas versões:

- Usuários e rotas administrativas protegidos por autorização de perfil.
- Credenciais MongoDB protegidas e nunca expostas na API do frontend.
- Conta de leitura para consultar o banco operacional `genieacs`.
- Escrita administrativa limitada ao banco do Analytics.
- Snapshots históricos gravados fora do banco operacional.
- Não executar operações de provisionamento, alteração de parâmetros TR-069 ou ações de controle de dispositivos nesta aplicação sem requisito explícito e projeto separado.
- Registrar auditoria de ações administrativas e mudanças de configuração.
- Backup antes de atualização e procedimento de rollback testado.

## 8. Pendências consolidadas

### Para fechar a v0.5 completa

- [x] Preparar o pacote v0.5 com tema NetBox e funções administrativas no código-fonte.
- [x] Criar instalador com backup, rollback e validação HTTPS via `curl`.
- [x] Preparar o bootstrap único da conta `admin` com troca obrigatória da senha temporária.
- [x] Compilar o frontend em Docker com Node 22 e corrigir os imports CSS detectados pelo TypeScript.
- [x] Validar via Compose e `curl` login inicial, troca obrigatória, dashboard read-only, conexão MongoDB, usuários, métricas e configurações.
- [ ] Validar visualmente os dois temas em navegador e resoluções usadas no dia a dia.
- [x] Ativar a v0.5 no host correto e validar o acesso externo via `curl`.
- [x] Confirmar por API que `admin` exige a troca de `mudar@123` no primeiro acesso.
- [ ] Concluir a troca da senha provisória pelo usuário.
- [ ] Fechar o checklist de segurança, rollback e documentação da instalação.

### Para fechar a v0.6 completa

**Pré-condição:** iniciar a implementação da v0.6 depois de concluir build, validação e ativação da v0.5.

#### Relatórios com construtor de consultas

- [ ] Definir o catálogo de campos importantes do GenieACS para os relatórios, começando por dispositivos, fabricante/modelo, firmware, último inform, tasks, faults e virtual parameters.
- [ ] Criar um construtor visual de consultas com seleção de campos, filtros, ordenação e agrupamento.
- [ ] Permitir pré-visualizar os resultados e salvar relatórios reutilizáveis por usuário.
- [ ] Exportar resultados em CSV; avaliar XLSX conforme volume e necessidade.
- [ ] Aplicar limites de tempo, linhas e campos para evitar consultas pesadas no MongoDB operacional.
- [ ] Preservar acesso read-only e mostrar claramente a origem e o horário dos dados.

#### Cache com Redis

- [ ] Identificar endpoints e relatórios que mais precisam de cache e definir chaves, TTL e tamanho máximo.
- [ ] Adicionar Redis como cache opcional, com configuração independente e estado visível na tela Sobre.
- [ ] Definir invalidação após alterações administrativas e comportamento de fallback se Redis estiver indisponível.
- [ ] Medir latência e carga antes/depois; não manter cache se não houver ganho demonstrável.

#### Separação entre API e frontend

- [ ] Separar os pacotes e processos de build/execução da API e da interface.
- [ ] Definir contratos e versionamento da API usados pelo frontend.
- [ ] Configurar autenticação, CORS e proxy reverso para os dois serviços sem expor credenciais.
- [ ] Permitir atualização e rollback independentes de API e frontend.

#### Instalação por comando remoto

- [ ] Publicar releases versionadas no GitHub e criar instalador que baixe uma versão/tag explícita por HTTPS.
- [ ] Documentar um comando de instalação curto no formato `bash <(curl -fsSL ...)`, com confirmação do destino, pré-requisitos, backup e rollback.
- [ ] Verificar checksum do pacote e impedir instalação de conteúdo sem versão validada.
- [ ] Manter segredos e arquivos de ambiente fora do pacote e preservar a configuração existente durante atualização.

#### Documentação e publicação no GitHub

- [ ] Documentar arquitetura, variáveis de ambiente, permissões MongoDB, API, relatórios, cache, instalação, atualização, backup e recuperação.
- [ ] Incluir exemplos sem dados reais, senhas, URIs ou outros segredos.
- [ ] Revisar histórico e instruções para uma instalação limpa.
- [ ] Confirmar repositório e visibilidade, revisar os arquivos e então publicar o código e o release v0.6 no GitHub.

#### Dados de desenvolvimento: exportação e importação

- [ ] Não adicionar rotas de exportação/importação de fixtures à API de produção.
- [ ] Fazer uma única coleta inicial por procedimento manual, separado do serviço web, usando uma lista permitida de campos; não copiar um dump bruto do MongoDB operacional.
- [ ] Anonimizar ou remover MACs, seriais, nomes de clientes, IPs públicos, credenciais e identificadores sensíveis.
- [ ] Empacotar o fixture com versão do schema, data e contagens; transferir o arquivo manualmente por SCP com checksum.
- [ ] Importar somente em MongoDB local e isolado, com `APP_MODE=development` e database fixo `genieacs_dev`.
- [ ] Manter o fixture local estático: sem sincronização, atualização automática ou consulta ao servidor de produção.
- [ ] Exigir reimportação manual e explícita para substituir a carga local; usar dados sintéticos se a anonimização quebrar os cenários.
- [ ] Definir `APP_MODE=production|development` no ambiente do serviço, fora da interface de administração; `production` é o padrão.
- [ ] Separar databases (`genieacs_dev` e `genieAnalytics_dev`), publicar portas somente em loopback e bloquear URIs MongoDB externas no modo development.
- [ ] Usar um marcador no banco apenas para conferir se o banco corresponde ao modo configurado; nunca permitir que o banco/UI altere o modo. Divergência deve falhar fechada.
- [ ] Em `APP_MODE=production`, não registrar nem servir qualquer rota ou ferramenta de exportação/importação de desenvolvimento.

### Para V2

- [ ] Definir o escopo e formato do clone/snapshot do MongoDB.
- [ ] Definir collections/campos e periodicidade de captura.
- [ ] Definir database/instância e política de retenção do histórico.
- [ ] Implementar mecanismo de snapshots e diff.
- [ ] Definir a fonte dos eventos de login e MAC.
- [ ] Definir as fontes e campos do histórico de clientes Wi-Fi.
- [ ] Definir o tipo de neighbors: ARP, IPv6 ND, LLDP, Wi-Fi ou combinação identificada.
- [ ] Projetar telas de pesquisa, linha do tempo e comparação histórica.
- [ ] Definir índices, volume estimado, retenção e expurgo.
- [ ] Validar correlação MAC ↔ cliente ↔ equipamento sem associação indevida.

## 9. Critérios de aceite sugeridos

Estes critérios são propostas para orientar os testes; ainda não foram registrados como aprovados.

- O tema atual continua disponível e não perde funcionalidades.
- O tema NetBox pode ser selecionado e a escolha persiste após recarregar a página.
- O dashboard continua consultando os dados esperados do GenieACS.
- A aplicação não grava no banco operacional `genieacs`.
- Um administrador consegue gerenciar usuários sem revelar hashes/senhas ou credenciais.
- O teste MongoDB informa sucesso/falha sem vazar URI ou senha.
- O monitoramento apresenta valores reais coletados pelo backend e informa quando uma métrica não estiver disponível.
- O diff identifica alterações entre snapshots e permite rastrear a origem e o horário de cada versão.
- O histórico Wi-Fi/MAC/neighbors distingue fonte, timestamp e tipo de evento.

## 10. Pacotes e arquivos citados

| Arquivo | Conteúdo/uso | Situação |
|---|---|---|
| `genieacs-analytics-v0.3-source.tar.gz` | Código-fonte enviado pelo usuário para análise e evolução | Recebido |
| `genieacs-analytics-v0.4.zip` | Camada visual/CSS da evolução v0.4 | Entregue anteriormente; resultado visual final não confirmado |
| `genieacs-analytics-v0.5-preview.zip` | Tema atual + tema NetBox e seletor | Prévia substituída; ZIP removido do workspace |
| `genieacs-analytics-v0.5.zip` | Tema, administração, Docker Compose e instalador | Build/simulação local validados; ativação e assets confirmados por `curl` |
| `genieacs-analytics-v0.6.zip` | Base de desenvolvimento v0.5 + Docker Compose + roadmap v0.6 | Pacote-base, não é release v0.6 funcional |
| `genieacs-analytics-v0.6.1.zip` | Atualização de produção sobre v0.5 com validação de `APP_MODE` e instalador com backup/rollback | Instalada em `45.228.246.105`; página, health e assets validados por `curl` |
| `genieacs-analytics-v0.7.0.tar.gz` | Atualização candidata para teste ACS: guia fabricante/modelos/firmware, gráficos de referência do host e tema GACS | Build, Compose, API e interação Huawei validados localmente; aguardando revisão antes do ACS |
| `GenieAnalytics/docs/GENIEACS-ANALYTICS-HISTORICO-E-ROADMAP.md` | Histórico fundido com a especificação técnica v3 | Documento consolidado para o repositório |
| `GENIEACS-ANALYTICS-HISTORICO-E-ROADMAP.md` | Histórico, roadmap v0.7/v0.8 e especificação técnica v3 | Documento consolidado atual |

---

## 11. Resumo executivo

O projeto possui dashboard e administração read-only na linha v0.5/v0.6.1, e a v0.6.1 foi instalada em `45.228.246.105`, com interface, health e assets confirmados por `curl`. A nova linha local v0.7.0 adiciona guia clicável por fabricante/modelo/firmware, gráficos de referência do host fora da Administração e tema GACS-inspired; Compose, build, perfil viewer, endpoint de health, endpoint de métricas e clique no Huawei passaram na validação local com dados sintéticos. A v0.7 ainda não foi enviada nem instalada no ACS. Esta versão não inclui mapa/ACL, histórico persistente, PostgreSQL, coletor CPE, DHCP/Wi-Fi ou diff. O roteiro de arquitetura da revisão v3 está anexado integralmente a este documento; as etapas v0.8+ exigem inspecionar dados reais anonimizados antes de implementar normalizações.

A V2 amplia o objetivo: além de administrar e visualizar o ambiente, o Analytics deverá manter histórico temporal dos dados, comparar snapshots do MongoDB por diff e oferecer histórico de login/MAC, clientes Wi-Fi e neighbors. Para avançar corretamente, as fontes de eventos, o significado de “login”, o tipo de neighbor e o escopo do clone precisam ser definidos antes da implementação.


## 12. Nova etapa: v0.7 local e plano v0.8

### v0.7.0 — exploração do inventário e indicadores de referência

A v0.7.0 parte da v0.6.1 e é desenvolvida localmente em `GenieAnalytics/`. O foco inicial é tornar os dados já existentes exploráveis antes de começar coletas históricas:

- clique numa fatia do gráfico de fabricante abre o guia detalhado daquele fabricante;
- o guia lista modelos, quantidade de CPE e firmwares observados, sem recomendar atualização;
- o painel de firmware oferece atalhos para os cinco principais fabricantes;
- tema GACS-inspired é adicionado às opções Atual e NetBox;
- CPU/RAM/disco do servidor Analytics aparecem como gráficos/indicadores de referência na visão geral, acessíveis a qualquer usuário autenticado. São métricas do host, claramente separadas de telemetria de CPU/RAM das CPEs e das operações administrativas;
- a leitura do MongoDB GenieACS continua read-only. Não há coleta histórica nem gravação nos bancos operacionais;
- Compose usa MongoDB de desenvolvimento isolado, `APP_MODE=development`, bancos `_dev` e dados fictícios estáticos.

**Critérios locais de aceite v0.7:** build de produção; dashboard local e health HTTP 200; fatia/atalho do fabricante abre detalhes; Huawei aparece quando presente no inventário; lista mostra firmware por modelo; endpoint de telemetria exige sessão autenticada, mas não role admin; métricas do host não são confundidas com CPE; sem rota NBI e sem escrita no GenieACS.

### v0.8 — histórico próprio e páginas de CPE

A revisão v3 abaixo consolida a direção técnica de médio prazo. v0.8 deverá começar por inspeção de dados reais read-only, PostgreSQL e migrations, contrato de autenticação/autorização e coletor idempotente; só depois ampliar mapa, lifecycle, telemetria e DHCP/Wi-Fi. Não assumir que todos os modelos reportam os mesmos parâmetros. Não promover a v0.8 ao ACS remoto até concluir teste local e validação de parâmetros.

### O que não está na v0.7

Mapa com endereços e ACL, migração de autenticação para PostgreSQL, coletor a cada 50 minutos, histórico de métricas CPE, lifecycle de 7/30 dias, DHCP/Wi-Fi/neighbors e snapshot/diff continuam planejados. O tema e os gráficos desta etapa não implicam que esses dados históricos já existam.

---

# Parte II — Especificação técnica consolidada (revisão v3)

A especificação funcional e técnica v3 que orienta as etapas v0.7/v0.8 foi consolidada abaixo a partir de `GENIEACS-ANALYTICS-ESPECIFICACAO-CODEX-GACS-DASHBOARD-v3.md`.



# Especificação técnica v3 — integração visual, páginas e histórico para Codex

**Documento de implementação — 15/12/2026 · revisão 3**
**Projeto de referência:** [safrinnetwork/GACS-Dashboard](https://github.com/safrinnetwork/GACS-dashboard)
**Objetivo:** orientar o Codex a implementar as páginas, gráficos e mapa no GenieACS Analytics, reaproveitando o padrão visual e os conceitos úteis do GACS-Dashboard, sem portar sua arquitetura PHP/MySQL e sem depender da API do GenieACS.

---

## 1. Decisões fechadas

1. O GenieACS Analytics continuará consultando diretamente o MongoDB do GenieACS. **Não implementar integração com a API GenieACS/NBI** para buscar dados de CPE.
2. Não implementar integração com MikroTik/RouterOS/BRAS.
3. Não implementar telas ou integrações de OLT, potência TX/RX, sinal óptico, PON, ODC ou ODP.
4. Reaproveitar do GACS-Dashboard principalmente:
   - linguagem visual de dashboard com cards, indicadores e gráficos;
   - mapa Leaflet com marcadores, camadas, linhas editáveis e foco em um equipamento;
   - navegação entre dashboard, lista de CPE e detalhe da CPE.
5. O Analytics terá **três opções de layout/tema**:
   - tema atual do GenieACS Analytics;
   - tema inspirado no NetBox;
   - tema inspirado no GACS-Dashboard, especialmente nos cards e gráficos.
6. A autorização para visualizar endereços e múltiplas CPEs no mapa será feita no backend por ACL/permissão. Esconder controles no frontend não é controle de segurança.
7. PostgreSQL é a opção preferida para os dados próprios do Analytics (históricos, snapshots, mapa, ACL e configurações). MongoDB GenieACS permanece fonte operacional, consultada em modo somente leitura.
8. Não copiar o backend PHP, o banco MySQL, credenciais padrão, integração Telegram, integração MikroTik ou endpoints externos do projeto de referência.

## 2. Leitura do projeto de referência

O repositório público está identificado como **GACS Dashboard v1.1.0-beta**, descrito como painel de monitoramento de rede GenieACS com visualização de topologia. O README informa uma aplicação PHP 8.3+, MySQL/MariaDB, Composer e Leaflet, com dependências opcionais/obrigatórias de GenieACS, MikroTik e Telegram. Essa arquitetura não será adotada; será aproveitada a experiência de interface e os conceitos de visualização.

### 2.1 Dashboard (`dashboard.php`)

A página contém:
- cards de total de dispositivos, online, offline e indicador chamado `Avg Uptime`;
- gráfico de rosca de dispositivos online/offline;
- gráfico de rosca para categorias de sinal uplink;
- seção de atividade recente;
- botão para abrir o mapa.

O indicador `Avg Uptime` observado no dashboard é calculado como percentual de dispositivos online sobre o total. **Não representa uptime real da CPE**. No GenieACS Analytics, esse indicador deve ser substituído por informação derivada dos parâmetros da própria CPE (ver seção 5).

### 2.2 Mapa (`map.php` e módulos JavaScript)

A implementação usa Leaflet e `Leaflet.Editable`, com módulos separados:
- `map-utils.js`
- `map-core.js`
- `map-markers.js`
- `map-polylines.js`
- `map-items.js`
- `map-server.js`

A interface observada inclui:
- mapa em tela ampla e opção de fullscreen;
- criação de item e edição de linhas;
- marcadores com latitude/longitude;
- contadores/listas por tipo de item;
- linhas/conexões entre itens;
- atualização automática;
- parâmetros de URL para focar um item ou ONU pelo serial.

O modelo SQL de referência `map_items` contém `item_type`, `parent_id`, `name`, `latitude`, `longitude`, `genieacs_device_id`, `status` e `properties` JSON. `map_connections` contém origem, destino, tipo e coordenadas da linha em JSON. O Analytics deverá adaptar o conceito para PostgreSQL e limitar os tipos de item ao escopo deste projeto: CPE/cliente e, se necessário, pontos genéricos de referência. Não criar entidades OLT/ODC/ODP/ONU como infraestrutura óptica.

### 2.3 Detalhe do dispositivo (`device-detail.php`)

A página de detalhe é uma tela própria acessada por ID. A leitura do código/referências disponíveis não demonstrou uma implementação pronta de gráficos de temperatura, RAM ou CPU da CPE. Portanto, esses gráficos são requisitos novos do Analytics, não uma cópia de funcionalidade existente.

### 2.4 Persistência do GACS-Dashboard

O `database.sql` contém tabelas para mapa (`map_items`, `map_connections`), monitoramento (`device_monitoring`) e configurações/integradores para MySQL. A modelagem serve como referência conceitual. Não importar o dump MySQL nem as tabelas de integração que estão fora do escopo.

---

## 3. Arquitetura pretendida

### 3.1 Separação de responsabilidades

**MongoDB GenieACS (origem):**
- consulta direta e somente leitura;
- inventário atual de CPE;
- parâmetros e valores atuais;
- identificadores, fabricante, modelo, firmware, serial, MAC e informativos disponíveis;
- `Events`/informações de conexão, quando presentes no documento.

**PostgreSQL do Analytics (histórico e aplicação):**
- amostras temporais de métricas da CPE;
- histórico de presença/ausência e eventos de login/conexão;
- histórico de MAC e associação MAC/CPE;
- histórico de identidade/login da CPE;
- snapshots/clones do inventário para comparação (`diff`), conforme roadmap V2 anterior;
- geolocalização/endereço operacional para o mapa, com ACL;
- usuários, permissões, auditoria e preferências do Analytics.

O backend é o único componente autorizado a consultar MongoDB ou gravar no PostgreSQL. O frontend consome somente endpoints internos do Analytics. Não expor credenciais MongoDB/PostgreSQL ao navegador.

### 3.2 Banco de autenticação do Analytics: migrar de MongoDB para PostgreSQL

O banco MongoDB atualmente usado pelo Analytics para guardar usuários/credenciais/sessões do painel deve deixar de ser usado para essa finalidade. Migrar autenticação e administração de usuários para PostgreSQL, no mesmo banco próprio do Analytics, mas em schema/tabelas separadas das séries de CPE. Não confundir três tipos de identidade:
- **usuário do painel Analytics**: autentica no sistema; armazenar em PostgreSQL (`app_users`, roles/permissões e sessões conforme estratégia segura);
- **login de assinante/PPPoE ou identificador da conexão CPE**: dado observado na CPE; armazenar como histórico de CPE em PostgreSQL (`cpe_login_history`);
- **usuário MongoDB**: conta técnica read-only usada pelo coletor para consultar GenieACS; credencial permanece em arquivo/secret do serviço, nunca em tabela de usuários nem no frontend.

A migração deve preservar contas e hashes de senha existentes quando o algoritmo for compatível; caso contrário, exigir redefinição segura de senha. Invalidar sessões antigas, registrar auditoria e manter rollback. Não alterar usuários, roles, autenticação ou coleções internas do GenieACS.

### 3.3 Fluxo de sincronização MongoDB → PostgreSQL (regra operacional)

1. O GenieACS continua recebendo Inform/atualizações das CPE e gravando os documentos no MongoDB, conforme seu funcionamento normal.
2. Um serviço/coletor do backend Analytics executa a cada **50 minutos** por padrão. O intervalo deve ser configurável por variável de ambiente ou configuração administrativa, com limite mínimo seguro.
3. O coletor lê do MongoDB somente os campos necessários, em consultas paginadas/projetadas, usando conexão e usuário MongoDB estritamente read-only.
4. Para cada CPE, normaliza os campos e compara com o último estado conhecido no PostgreSQL. Persiste eventos/snapshots de estado somente quando houver mudança relevante (ex.: MAC, login, firmware, modelo, endereço, estado de presença, parâmetros de DHCP ou identidade).
5. Registra cada execução em `collector_runs`: início/fim, status, quantidade lida, inserida, alterada, sem alteração e erros. Só uma execução integralmente concluída pode confirmar que um documento deixou de existir no inventário.
6. O frontend lê os dados históricos e consolidados do PostgreSQL por APIs internas; não consulta MongoDB diretamente. O dashboard pode atualizar a tela com a frequência adequada, mas isso não deve disparar uma varredura completa no MongoDB por usuário.
7. A sincronização deve ser idempotente: repetir uma execução não pode duplicar eventos. Usar hash canônico dos campos monitorados e chaves únicas/UPSERT.

**Regra importante para telemetria:** o estado/inventário e os eventos de identidade são gravados quando mudam. Já CPU, RAM, temperatura, tráfego e outros valores temporais precisam gerar amostras regulares a cada coleta (ou checkpoints com intervalo máximo definido), mesmo quando o valor se repete. Se gravar apenas quando muda, os gráficos de 24h/7d/30d ficarão sem pontos e poderão sugerir falsamente ausência de dados. O coletor pode reduzir armazenamento por agregação/compactação, mas não pode eliminar a continuidade temporal necessária aos gráficos.

### 3.4 Banco PostgreSQL

Preferir PostgreSQL para o banco próprio do Analytics por consistência transacional, índices, constraints, consultas históricas e recursos de JSONB. A escolha não altera o banco interno do GenieACS: MongoDB continua sendo a origem dos dados de CPE.

O Codex deve:
- verificar se já existe camada de persistência no projeto antes de adicionar outra;
- criar migrations versionadas;
- definir índices para `device_id`, `serial`, `mac`, `observed_at`, `event_at`, `contract_id` e coordenadas conforme consulta;
- usar retenção configurável para métricas de alta frequência;
- nunca copiar nem modificar coleções operacionais do GenieACS.

---

## 4. Páginas a implementar

### 4.1 Dashboard de CPE

Criar dashboard inspirado nos cards e gráficos do GACS-Dashboard, mantendo o sistema visual do Analytics e o seletor de tema.

Indicadores sugeridos:
- total de CPE encontradas no inventário;
- online agora;
- offline;
- CPE sem comunicação há mais de 7 dias;
- CPE que retornaram após período de abandono;
- CPE arquivadas;
- CPE sem dados de uptime/conexão disponíveis.

Gráficos:
- online x offline (rosca ou barra);
- distribuição por fabricante/modelo;
- versões de firmware;
- evolução de online/offline no tempo, se houver histórico coletado;
- CPE abandonadas e retornadas por período.

Não mostrar sinal óptico, TX/RX, PON ou estado de BRAS.

### 4.2 Mapa de CPE/endereços

Criar página de mapa com Leaflet, inspirada na interação do mapa de referência:
- zoom, pan e fullscreen;
- agrupamento/clustering de marcadores em áreas densas;
- legenda por estado da CPE;
- filtros por estado, fabricante, modelo e contrato, respeitando ACL;
- pesquisa por serial, MAC, login ou identificador de contrato;
- painel lateral ao selecionar um marcador;
- abrir a página de detalhe da CPE;
- atualização dos dados sem recarregar toda a aplicação;
- coordenadas persistidas no PostgreSQL;
- geocodificação não deve ocorrer automaticamente sem fonte confiável e política definida.

#### Regra de privacidade/ACL do mapa — obrigatória

Há dois níveis de visualização:

**Permissão básica (`map.cpe.single` ou equivalente):**
- o usuário pode ver no mapa somente uma residência/localização por contrato;
- se o contrato tiver várias CPE, o backend deve selecionar uma única localização representativa (regra determinística documentada, por exemplo CPE principal/mais antiga ativa);
- não retornar ao navegador as coordenadas/endereço das outras CPE do mesmo contrato;
- não basta ocultar os marcadores via CSS ou JavaScript.

**Permissão ampliada (`map.cpe.multiple`):**
- permite visualizar mais de uma CPE/localização por contrato;
- permissão deve ser concedida explicitamente por ACL;
- registrar concessão/revogação e acessos sensíveis em auditoria;
- endpoints devem aplicar a ACL antes de montar a resposta.

**Sem permissão de endereço (`map.address.view`):**
- não retornar endereço completo nem coordenadas precisas;
- pode mostrar agregação por região/bairro ou marcador aproximado somente se isso for permitido pela política da empresa.

Nunca confiar em `contract_id`, `device_id`, filtros ou parâmetros enviados pelo navegador para decidir a autorização. O backend determina o escopo permitido pelo usuário autenticado.

### 4.3 Detalhe da CPE

A página de detalhe deve reunir:
- identidade: serial, fabricante, modelo, product class, firmware e MACs;
- estado atual e último contato;
- uptime reportado pela CPE;
- login/identidade de conexão atual e anteriores, quando disponíveis;
- endereço/localização somente se ACL permitir;
- gráficos de temperatura, memória RAM e CPU;
- eventos e linha do tempo de vida da CPE;
- link para localizar no mapa, condicionado à ACL.

### 4.4 Histórico de vida da CPE

Criar uma guia chamada **Histórico de vida da CPE** com linha do tempo cronológica:
- primeira data em que o dispositivo foi observado no ACS (nascimento/primeira aparição);
- primeiros valores conhecidos de serial, MAC, fabricante, modelo e firmware;
- logins/identificadores de conexão detectados ao longo do tempo;
- alterações de MAC, se houver;
- última vez online/contatada;
- início e fim de períodos de abandono;
- retorno após abandono e novo login identificado;
- data em que deixou de existir no inventário atual;
- data de arquivamento.

**Abandono:** considerar abandonada quando ficar mais de 7 dias sem evidência de comunicação/online. O evento deve guardar `last_seen_at`, `abandoned_at` e, quando retornar, `returned_at`.

**Retorno:** quando voltar a aparecer/comunicar após abandono, registrar evento de retorno. Comparar o login/identificador atual com o último conhecido e destacar se mudou. Não sobrescrever o histórico anterior.

**Arquivamento:** se a CPE deixar de existir no inventário MongoDB por mais de 30 dias, mover seu estado operacional para arquivado no Analytics, mantendo histórico consultável na guia. Não excluir fisicamente o histórico. Distinguir:
- offline: documento ainda existe, mas sem comunicação;
- abandonada: mais de 7 dias sem comunicação;
- ausente do inventário: documento não foi encontrado em consultas completas;
- arquivada: ausente do inventário por mais de 30 dias.

Uma falha de conexão/consulta ao MongoDB nunca deve ser interpretada como desaparecimento de todas as CPE. Só contar ausência após execução de inventário concluída com sucesso.

---

## 5. Uptime e data/hora de conexão — parâmetros dinâmicos da CPE

Não usar o uptime do processo Node, do servidor Analytics, nem a porcentagem online do dashboard como uptime da CPE.

O backend deve procurar recursivamente nos documentos de parâmetros da CPE chaves cujo nome contenha, sem diferenciar maiúsculas/minúsculas:
- `uptime`;
- `last connection`, `lastconnection`;
- `last inform`, `lastinform`;
- `connection time`, `connectiontime`;
- `last boot`, `lastboot`;
- outras chaves de data/hora ou duração claramente relacionadas à conexão/atividade.

A busca deve considerar a estrutura real do documento MongoDB e os metadados de parâmetro usados pelo GenieACS. Não assumir que todos os fabricantes usam o mesmo caminho.

### Regras de interpretação
- reconhecer valores numéricos de duração (segundos/minutos) e datas ISO/epoch quando o formato for identificável;
- diferenciar uptime de sistema da CPE, tempo desde último contato e data de última conexão;
- não converter um valor desconhecido por suposição;
- retornar o caminho original do parâmetro, valor bruto, valor normalizado, unidade e confiança/tipo identificado;
- se houver mais de uma chave candidata, priorizar a mais específica e exibir a origem;
- se não houver chave confiável, exibir “não informado pela CPE”.

Criar uma camada de normalização por fabricante/modelo somente quando houver evidência dos parâmetros reais. Registrar os caminhos descobertos para facilitar expansão futura.

---

## 6. Telemetria CPE: temperatura, RAM e CPU

Criar gráficos históricos por CPE para:
- temperatura;
- uso de memória RAM (percentual e/ou bytes, conforme parâmetros disponíveis);
- uso de CPU (percentual, quando reportado).

### Janelas de consulta
Cada gráfico deve oferecer:
- últimas 24 horas;
- últimos 7 dias;
- últimos 30 dias.

### Requisitos dos gráficos
- séries temporais com eixo de tempo real;
- tooltip com data/hora e valor;
- unidade explícita;
- gaps quando não houver amostra (não desenhar linha contínua falsa);
- indicação de parâmetro/caminho que originou a série;
- seletor de janela 24h/7d/30d;
- carregamento paginado/agrupado no backend;
- timezone de exibição definido pela preferência do usuário, armazenamento em UTC.

### Coleta e armazenamento
- implementar coletor periódico no backend, sem chamadas à API GenieACS;
- consultar diretamente o MongoDB com projeção dos campos necessários;
- identificar os parâmetros por nome/path, incluindo variantes de fabricantes;
- não coletar todo o documento completo a cada amostra se uma projeção menor resolver;
- evitar duplicidade usando chave composta (CPE, parâmetro, timestamp ou hash da amostra);
- registrar `observed_at` e `collected_at` separadamente;
- definir intervalo inicial configurável e documentar impacto de carga no MongoDB;
- agregar/compactar dados antigos para manter consultas eficientes.

Se CPU, RAM ou temperatura não forem disponibilizados pela CPE, apresentar “parâmetro não suportado/não encontrado” e não inventar valores.

---

## 7. Dados DHCP e telemetria adicional da CPE

Criar uma seção **DHCP e rede local** no detalhe da CPE e, quando houver volume útil, indicadores agregados no dashboard. Os dados devem vir exclusivamente dos parâmetros/documentos que a CPE efetivamente reporta ao GenieACS no MongoDB. Não adicionar integração com MikroTik/BRAS, servidor DHCP externo ou API GenieACS/NBI.

### 7.1 Dados DHCP que vale coletar

Para cada lease/cliente DHCP encontrado nos parâmetros da CPE, tentar identificar e armazenar:
- endereço IPv4 atribuído;
- endereço MAC do cliente;
- hostname/nome do dispositivo;
- Client ID, quando fornecido;
- Vendor Class Identifier (Option 60), quando fornecido;
- interface/bridge/VLAN ou escopo ao qual o cliente está associado, se a CPE expuser;
- início/primeira observação e fim/última observação do lease;
- tempo de lease e expiração, quando disponível;
- tipo de atribuição: dinâmica, reserva ou estática, somente se o parâmetro permitir distinguir;
- estado do lease (ativo/inativo), sem inferir além do dado reportado;
- gateway, DNS e máscara/rede anunciados pela CPE, quando disponíveis;
- servidor DHCP identificado, se reportado pela CPE;
- caminho original do parâmetro e timestamp da observação.

### 7.2 Histórico DHCP

Registrar mudanças relevantes, não apenas o estado atual:
- novo MAC/hostname visto na rede local;
- IP atribuído, renovado, alterado ou liberado;
- mudança de hostname ou Client ID associado ao MAC;
- lease que desapareceu da tabela da CPE em uma coleta completa;
- reaparecimento de cliente anteriormente ausente;
- conflito/decline somente quando houver evento explícito reportado pela CPE.

Não concluir que um dispositivo foi removido da rede apenas porque não apareceu em uma coleta parcial ou porque a CPE estava offline. Diferenciar `last_seen_at`, `lease_expires_at` e `missing_since`. Não tratar IP como identidade permanente: a chave preferencial é MAC + CPE + interface/escopo, complementada por Client ID quando existir.

### 7.3 Indicadores e visualizações DHCP

- quantidade atual de leases/clientes por CPE;
- clientes novos nas últimas 24h/7d/30d;
- leases próximos da expiração, se a CPE informar o prazo;
- histórico de associação MAC ↔ IP ↔ hostname;
- clientes com hostname ausente ou genérico;
- mudanças frequentes de IP por MAC;
- distribuição de fabricantes por OUI do MAC, apenas como enriquecimento indicativo e sem tratar OUI como identificação infalível;
- tabela pesquisável com filtros por IP, MAC e hostname.

### 7.4 Outras telemetrias úteis (dependem do suporte da CPE)

Prioridade alta:
- estado da WAN, tipo de acesso e tempo desde a última conexão;
- IP WAN atual, gateway e DNS, com cuidado para não expor dados sensíveis a perfis sem permissão;
- bytes enviados/recebidos e taxa estimada de tráfego por interface WAN/LAN, quando contadores cumulativos estiverem disponíveis; calcular taxa pela diferença entre amostras e tratar reset/overflow de contador;
- estado, velocidade negociada e duplex das portas Ethernet;
- quantidade de clientes Wi-Fi associados por rádio/SSID;
- banda (2,4/5 GHz), canal, largura de canal e estado do rádio;
- RSSI/sinal do cliente Wi-Fi, taxa TX/RX e tempo associado, quando expostos;
- erros/descarte de interface e reinicializações da CPE, quando reportados.

Prioridade média:
- carga/uso de CPU, RAM livre/total, temperatura e armazenamento flash;
- quantidade de sessões/hosts LAN;
- estado IPv4/IPv6, prefixo delegado e tempo de validade do prefixo, quando presentes;
- qualidade de sinal Wi-Fi por estação e mudanças de roaming, se a CPE fornecer eventos/contadores;
- contagem de reinicializações e motivo de reboot, somente se houver parâmetro explícito.

Não implementar métricas que não existam nos documentos reais. Na Fase 0, inventariar caminhos de parâmetros por fabricante/modelo e classificar cada métrica como suportada, ausente ou ambígua. Não incluir potência óptica TX/RX, OLT, PON ou dados de BRAS, que permanecem fora de escopo.

### 7.5 Tabelas PostgreSQL sugeridas para DHCP

- `cpe_dhcp_leases`: estado atual por CPE/lease (MAC, IP, hostname, Client ID, interface, lease start/expiry, last_seen);
- `cpe_dhcp_lease_events`: histórico append-only de descoberta, atribuição, renovação, alteração, expiração, desaparecimento confirmado e reaparecimento;
- `cpe_wifi_clients`: estado atual de estações Wi-Fi, se reportado;
- `cpe_wifi_client_history`: associação/desassociação e alterações observadas de RSSI, banda, canal e taxa;
- `cpe_interface_samples`: amostras de tráfego, velocidade, estado e erros por interface.

Índices por `(cpe_id, mac, observed_at)`, `(cpe_id, ip_address, observed_at)` e `(cpe_id, hostname)`. Aplicar retenção/particionamento em tabelas de amostras volumosas.

---

## 8. Login, MAC e identidade de conexão

Criar histórico independente do estado atual:
- MAC atual e MACs anteriores;
- login/username/PPPoE ou identificador de conexão, conforme encontrado nos parâmetros da CPE;
- primeiro e último instante em que cada valor foi observado;
- eventos de alteração;
- vínculo com serial/device ID;
- origem/caminho do parâmetro.

Não assumir que todo `username` é login PPPoE. O backend deve identificar o caminho e classificar o tipo de identidade. Quando houver dúvida, armazenar como identificador desconhecido e mostrar a origem.

---

## 9. Modelo de dados sugerido (PostgreSQL)

O Codex deve validar e ajustar ao modelo atual antes de criar migrations. Proposta lógica mínima:

- `cpe_identity`: identidade estável da CPE (`device_id`, serial, fabricante, modelo, primeira aparição, última aparição, estado lifecycle).
- `cpe_parameter_samples`: amostras de temperatura/CPU/RAM e parâmetros de uptime, com path, valor numérico/textual, unidade, `observed_at`, `collected_at`.
- `cpe_connection_history`: períodos/eventos de conexão, last seen, login e retorno.
- `cpe_mac_history`: MAC, interface/path, `first_seen_at`, `last_seen_at`.
- `cpe_login_history`: identificador/login, tipo, path, `first_seen_at`, `last_seen_at`.
- `cpe_dhcp_leases` e `cpe_dhcp_lease_events`: estado atual e histórico de leases/hosts DHCP da LAN.
- `cpe_wifi_clients` e `cpe_wifi_client_history`: estações Wi-Fi associadas e evolução, quando reportadas.
- `cpe_interface_samples`: contadores/taxa/estado de interfaces WAN/LAN.
- `cpe_lifecycle_events`: `first_seen`, `login_detected`, `mac_changed`, `went_offline`, `abandoned`, `returned`, `login_changed`, `missing_from_inventory`, `archived`.
- `cpe_location`: vínculo CPE/contrato/localização, latitude, longitude, endereço protegido, fonte e precisão.
- `map_connections` (opcional): linhas/relacionamentos de mapa se houver necessidade real de desenhar conexões; não presumir topologia óptica.
- `acl_permissions` e tabelas de associação usuário/permissão, se não houver ACL equivalente já implementada.
- `inventory_snapshots` / `inventory_snapshot_items`: snapshots do inventário para diff, alinhados ao roadmap V2 já definido.
- `collector_runs`: controle de execução, sucesso/falha, início/fim, contagem de CPE, para impedir falsos arquivamentos em falha de coleta.

### Índices esperados
- índice único para identidade estável da CPE, conforme chave escolhida;
- `(device_id, observed_at DESC)` em amostras;
- `(device_id, event_at DESC)` em eventos;
- `(mac, first_seen_at)` e `(login_value, first_seen_at)`;
- `(contract_id)` e índice espacial apropriado para consultas do mapa (PostGIS se aprovado; caso contrário índice geográfico simples e validação de bounding box).

Não guardar credenciais de conexão em tabelas de histórico. Dados de endereço e coordenadas devem ter política de acesso e auditoria.

---

## 10. APIs internas do Analytics (proposta)

As rotas são sugestões; adaptar ao padrão de rotas já existente no backend. Todas exigem autenticação e autorização.

- `GET /analytics/api/cpe/summary` — indicadores do dashboard.
- `GET /analytics/api/cpe` — listagem/pesquisa paginada, filtrada por ACL.
- `GET /analytics/api/cpe/:id` — detalhe da CPE.
- `GET /analytics/api/cpe/:id/telemetry?metric=cpu&range=24h|7d|30d` — séries temporais.
- `GET /analytics/api/cpe/:id/lifecycle` — linha do tempo.
- `GET /analytics/api/cpe/:id/identities` — histórico de login/MAC.
- `GET /analytics/api/cpe/:id/dhcp` — leases/hosts DHCP atuais da CPE.
- `GET /analytics/api/cpe/:id/dhcp/history` — histórico de leases e mudanças.
- `GET /analytics/api/cpe/:id/wifi` — clientes Wi-Fi e telemetria disponível.
- `GET /analytics/api/cpe/:id/interfaces` — estado e séries de interfaces WAN/LAN.
- `GET /analytics/api/map/cpe` — marcadores permitidos para o usuário, ACL aplicada antes da resposta.
- `GET /analytics/api/map/cpe/:id` — detalhe mínimo do marcador, condicionado a ACL.
- `GET /analytics/api/map/summary` — contadores agregados sem revelar endereços não autorizados.

Não criar endpoints `/genieacs/*`, não chamar NBI e não chamar endpoints de MikroTik/OLT.

---

## 11. ACL e segurança

Permissões sugeridas (adaptar ao sistema de autorização atual):
- `cpe.read` — visualizar dados básicos da CPE;
- `cpe.telemetry.read` — visualizar gráficos de telemetria;
- `cpe.lifecycle.read` — visualizar histórico de vida;
- `cpe.identity.read` — visualizar login/MAC;
- `map.cpe.single` — visualizar uma localização por contrato;
- `map.cpe.multiple` — visualizar várias CPE por contrato;
- `map.address.view` — visualizar endereço completo;
- `map.location.edit` — alterar coordenadas/endereço;
- `analytics.history.archive.read` — consultar CPE arquivadas.

Regras:
- negar por padrão;
- verificar ACL em toda rota de backend;
- filtrar antes de serializar/retornar os dados;
- auditar visualização de endereço e acesso a mapa multi-CPE;
- não expor coordenadas em payloads de páginas que não precisam delas;
- aplicar limites/paginação e validar filtros;
- manter o histórico mesmo após revogação de acesso, mas impedir sua visualização.

---

## 12. Layout e experiência visual

O usuário gostou do estilo de gráficos do GACS-Dashboard. Reaproveitar a linguagem de composição:
- cards compactos com número, rótulo e ícone;
- gráficos de rosca para proporções;
- gráficos de linha para evolução temporal;
- gráficos de barra para comparações e rankings;
- seções em cards com título, ação de atualizar e estados de carregamento;
- tooltip e legenda claros;
- cores consistentes para online, offline, abandonada, retornada e arquivada.

Não copiar o layout PHP literalmente. Integrar no frontend React atual, preservando responsividade e navegação do Analytics. Manter as três opções de tema: atual, NetBox-inspired e GACS-inspired. O tema GACS deve ser uma variante visual, não uma aplicação separada.

### Navegação sugerida
- Visão geral
- CPE
  - Inventário
  - Mapa
  - Histórico de vida
  - Arquivadas
- Administração (conforme ACL)

O detalhe de uma CPE pode usar abas:
- Resumo
- Telemetria
- Conexão e identidades
- Histórico de vida
- Localização (somente com ACL)

---

## 13. Fora de escopo explícito

Não implementar:
- integração com API GenieACS/NBI;
- chamadas de refresh/summon/connection request;
- integração MikroTik/RouterOS/BRAS;
- monitoramento de OLT;
- potência óptica TX/RX, sinal, PON, ODC ou ODP;
- integração Telegram do projeto de referência;
- importação do banco MySQL do GACS-Dashboard;
- credenciais padrão ou fluxo de instalação PHP do repositório.

---

## 14. Plano de implementação para Codex

### Fase 0 — inspeção obrigatória
1. Ler o projeto GenieACS Analytics inteiro antes de alterar arquivos.
2. Identificar rotas, autenticação, ACL atual, conexão MongoDB, banco Analytics atual e padrão de migrations.
3. Identificar documentos reais de CPE no MongoDB (campos e caminhos de parâmetros), usando somente leitura e amostras anonimizadas.
4. Não assumir estrutura de `Device` ou parâmetros sem confirmar no banco.
5. Criar documento de mapeamento dos campos encontrados por fabricante/modelo.

### Fase 1 — base visual
1. Adicionar tema GACS-inspired como terceira opção.
2. Criar dashboard com cards e gráficos usando dados já disponíveis.
3. Criar navegação e estrutura das páginas de CPE.
4. Não implementar gráficos históricos antes de existir coleta persistente.

### Fase 2 — mapa e ACL
1. Criar schema/migrations PostgreSQL para localização e permissões.
2. Implementar mapa Leaflet e clustering.
3. Implementar regra de uma residência por contrato para ACL básica.
4. Implementar multi-CPE somente com permissão ampliada.
5. Testar acesso direto às APIs com usuários de permissões diferentes.

### Fase 3 — lifecycle e identidades
1. Implementar coletor de inventário direto do MongoDB.
2. Registrar primeira aparição, última aparição, MAC e login.
3. Implementar abandono após 7 dias.
4. Detectar retorno e alteração de login.
5. Arquivar após 30 dias de ausência confirmada no inventário.
6. Testar falha do MongoDB para garantir que não arquive tudo indevidamente.

### Fase 4 — telemetria
1. Descobrir chaves reais de CPU/RAM/temperatura/uptime.
2. Implementar normalização por path/unidade.
3. Persistir amostras com timestamps.
4. Criar gráficos 24h/7d/30d.
5. Validar gaps, timezone, unidades e ausência de parâmetro.

### Fase 5 — DHCP, Wi-Fi e interfaces
1. Mapear os parâmetros reais DHCP, hosts LAN e Wi-Fi por fabricante/modelo.
2. Implementar estado atual e histórico de leases com chave MAC + CPE + interface/escopo.
3. Implementar histórico de clientes Wi-Fi e métricas de rádio somente quando disponíveis.
4. Implementar contadores de interface e cálculo de taxa com tratamento de reset/overflow.
5. Validar que ausência de parâmetro ou coleta parcial não seja interpretada como remoção de cliente.

### Fase 6 — snapshots/diff V2
1. Implementar snapshots do inventário MongoDB no banco Analytics.
2. Comparar snapshots por identidade estável da CPE.
3. Mostrar inclusão, remoção, alteração de firmware, MAC, login e parâmetros relevantes.
4. Não comparar campos voláteis sem normalização (ex.: timestamps de coleta).

---

## 15. Critérios de aceite

- [ ] Nenhuma chamada à API GenieACS/NBI para obter dados de CPE.
- [ ] Nenhuma chamada a MikroTik/BRAS/OLT.
- [ ] MongoDB GenieACS usado somente para leitura.
- [ ] PostgreSQL armazena dados próprios e históricos do Analytics, inclusive usuários/autenticação do painel.
- [ ] Usuários, senhas e sessões do Analytics não são armazenados no MongoDB GenieACS.
- [ ] Coletor backend executa a cada 50 minutos por padrão, com intervalo configurável e logs de execução.
- [ ] Mudanças de inventário/identidade geram eventos idempotentes; telemetria gera amostras regulares para manter séries temporais.
- [ ] Dados DHCP (IP, MAC, hostname, Client ID, lease/expiração e interface) são exibidos somente quando reportados pela CPE.
- [ ] Histórico DHCP distingue lease expirado, desaparecimento confirmado e falha/coleta parcial.
- [ ] Métricas adicionais WAN/LAN/Wi-Fi são habilitadas somente após confirmar parâmetros reais da CPE.
- [ ] Terceiro tema GACS-inspired disponível junto aos temas atual e NetBox.
- [ ] Dashboard apresenta cards e gráficos úteis sem sinal óptico.
- [ ] Mapa mostra apenas os marcadores autorizados pelo backend.
- [ ] Usuário básico vê no máximo uma residência por contrato.
- [ ] Usuário com ACL ampliada pode ver múltiplas CPE por contrato.
- [ ] Endereço/coordenadas não aparecem em payloads sem permissão.
- [ ] Uptime é extraído de parâmetros da CPE e mostra a origem do dado.
- [ ] Telemetria 24h/7d/30d usa amostras persistidas, sem inventar valores.
- [ ] Histórico registra nascimento, login, MAC, abandono, retorno e novo login.
- [ ] Abandono ocorre após mais de 7 dias sem comunicação.
- [ ] Arquivamento ocorre após mais de 30 dias de ausência confirmada do inventário.
- [ ] Falhas de coleta MongoDB não causam arquivamento indevido.
- [ ] CPE arquivadas continuam consultáveis.
- [ ] Migrations, testes e documentação são entregues junto com a implementação.

---

## 16. Referências consultadas

- Repositório: https://github.com/safrinnetwork/GACS-dashboard
- README do GACS-Dashboard: https://github.com/safrinnetwork/GACS-dashboard#readme
- Dashboard: https://github.com/safrinnetwork/GACS-dashboard/blob/main/dashboard.php
- Mapa: https://github.com/safrinnetwork/GACS-dashboard/blob/main/map.php
- Detalhe da CPE: https://github.com/safrinnetwork/GACS-dashboard/blob/main/device-detail.php
- Modelo SQL: https://github.com/safrinnetwork/GACS-dashboard/blob/main/database.sql

**Nota de fidelidade:** a documentação do repositório confirma os requisitos de PHP/MySQL, os gráficos de dashboard, o mapa Leaflet com módulos de marcadores/linhas/itens e o modelo SQL de mapa. A coleta histórica de temperatura/CPU/RAM, o lifecycle de 7/30 dias, as ACL específicas por contrato e a integração direta MongoDB → PostgreSQL são requisitos definidos pelo usuário para o GenieACS Analytics; não são funcionalidades que este documento atribui ao repositório de referência.


---

## Adendo da revisão 2 — decisões novas

- Coleta automática padrão a cada 50 minutos: MongoDB GenieACS → coletor backend → comparação/deduplicação → PostgreSQL → APIs internas → frontend.
- Persistir no PostgreSQL somente mudanças para estado/inventário/identidade, mas manter amostras temporais regulares para telemetria, necessárias aos gráficos.
- Migrar a autenticação e os usuários do painel Analytics do MongoDB para PostgreSQL. O MongoDB GenieACS continua read-only e não será alterado.
- Incluir DHCP da LAN, leases e histórico IP/MAC/hostname, além de telemetria WAN/LAN/Wi-Fi, sempre condicionada aos parâmetros efetivamente fornecidos por cada modelo de CPE.


---

## Adendo da revisão 3 — gráficos, clientes, descoberta de vizinhos e diff de configuração

Esta revisão complementa a revisão 2. Em caso de conflito, prevalecem as regras mais específicas deste adendo.

### 17. Referência visual dos gráficos e dashboard

A imagem de referência enviada pelo usuário (dashboard UniFi) define o padrão visual desejado para gráficos e composição. Não copiar marca, logotipo ou identidade UniFi; reproduzir os conceitos de visualização:

- layout escuro, denso e organizado em painéis;
- coluna lateral de resumo do equipamento/conexão;
- painel principal largo com gráfico temporal de tráfego/atividade;
- controles de período no topo: 1h, 1D, 1W e 1M, adaptados às janelas de dados disponíveis;
- alternância de contexto (Internet / Wi-Fi / Flows) somente quando houver dados correspondentes na CPE;
- gráficos com múltiplas séries, legenda, tooltip, eixo de tempo, unidades e escala legível;
- cards inferiores com clientes, dispositivos mais comuns e aplicações somente se a CPE efetivamente reportar essas informações;
- painéis responsivos, sem transformar tudo em cards pequenos demais.

Para os gráficos históricos da CPE, manter também os intervalos pedidos anteriormente: 24h, 7 dias e 30 dias. O seletor 1h pode ser exibido apenas para métricas com amostragem suficiente. Não interpolar nem fabricar pontos ausentes. Exibir claramente quando o histórico ainda não tem cobertura.

### 18. Guia Clientes da CPE — ícones de fabricante e sinal

Criar uma guia **Clientes** no detalhe da CPE para listar dispositivos encontrados na rede local, combinando DHCP/Hosts e clientes Wi-Fi quando os dados permitirem.

Cada linha/card de cliente deve apresentar, conforme disponibilidade:
- ícone do fabricante do cliente, obtido preferencialmente por OUI do MAC;
- hostname/nome reportado;
- MAC;
- IPv4/IPv6;
- tipo de conexão: Ethernet, Wi-Fi 2,4 GHz, Wi-Fi 5 GHz, Wi-Fi 6 GHz ou desconhecido;
- interface, SSID ou rádio associado, somente se disponível e autorizado;
- primeira e última observação;
- estado atual/último estado observado.

**Ícone de fabricante:** resolver OUI localmente por uma base IEEE/OUI atualizada e cacheada. Se não houver correspondência, usar ícone genérico. OUI indica fabricante registrado do bloco MAC, não prova o fabricante real do equipamento; exibir como identificação provável. MAC aleatório/privado deve ser marcado como tal quando possível, sem tentar atribuir fabricante incorretamente.

**Círculo de nível de sinal:** para clientes Wi-Fi, exibir um círculo/indicador visual cuja cor e preenchimento representem o RSSI em dBm, com o valor numérico sempre visível no tooltip ou texto acessível. Não usar o mesmo indicador para clientes Ethernet. Faixas iniciais sugeridas, configuráveis e documentadas:
- excelente: RSSI maior ou igual a -50 dBm;
- bom: -59 a -51 dBm;
- regular: -67 a -60 dBm;
- fraco: -75 a -68 dBm;
- muito fraco: abaixo de -75 dBm.

Essas faixas são uma referência de experiência Wi-Fi, não um diagnóstico absoluto de qualidade. Não converter `SignalStrength` em dBm sem confirmar a unidade e sem normalização por fabricante/modelo. Se o parâmetro não estiver disponível, mostrar “sinal não informado”, sem círculo colorido enganoso.

A tabela deve permitir busca por hostname, MAC e IP; filtros por banda, tipo de conexão e estado; ordenação por sinal, última observação e tráfego quando disponível. Preservar histórico de associação/desassociação e mudanças de sinal de acordo com a retenção configurada.

### 19. Descoberta de neighbors/vizinhos via TR-069 / TR-181

**Resposta técnica: sim, parte da descoberta pode vir pelos parâmetros reportados via TR-069, especialmente pelo modelo de dados TR-181.** Não é uma descoberta universal de topologia. O que aparece depende do modelo, firmware, agente CWMP e objetos que o fabricante implementou e efetivamente envia ao GenieACS.

O coletor deve procurar, sem assumir suporte:

1. **Hosts LAN:** `Device.Hosts.Host.{i}.` — tabela de hosts conhecidos pela CPE. Campos de interesse incluem `PhysAddress` (normalmente MAC), `IPAddress`, `HostName`, `Active`, `AddressSource`, `LeaseTimeRemaining`/referência DHCP conforme versão do modelo, `InterfaceType`, `Layer1Interface`, `Layer3Interface` e `AssociatedDevice`. A versão do TR-181 importa: alguns campos foram depreciados/alterados em revisões posteriores. Descobrir o que existe no documento real antes de mapear.
2. **Clientes Wi-Fi associados:** `Device.WiFi.AccessPoint.{i}.AssociatedDevice.{i}.` — pode fornecer MAC, `SignalStrength`, taxas de uplink/downlink, bytes/packets, erros, retransmissões, tempo de associação e outros contadores, conforme suporte.
3. **Wi-Fi Data Elements:** `Device.WiFi.DataElements.Network.Device.{i}.` e objetos relacionados, quando implementados, podem expor visão mais ampla da rede Wi-Fi e dispositivos. Não presumir que esteja presente em CPE legada.
4. **LLDP:** `Device.LLDP.` / objetos de descoberta LLDP podem informar vizinhos diretamente conectados que anunciam LLDP. Isso não equivale a listar todos os clientes finais nem garante descoberta de switches/APs sem LLDP habilitado.
5. **IPv6 Neighbor Discovery:** `Device.NeighborDiscovery.` e tabelas de vizinhos/estado IPv6, se expostas pelo modelo/firmware. Não confundir tabela ND IPv6 com lista completa de hosts IPv4.
6. **DHCPv4/DHCPv6:** objetos `Device.DHCPv4.Server.Pool.{i}.Client.{i}.` e equivalentes DHCPv6, se implementados, podem complementar IP/MAC/hostname/lease.

A nomenclatura exata e disponibilidade variam entre TR-098, TR-181 e extensões proprietárias. O Codex deve inventariar os caminhos existentes no MongoDB por fabricante/modelo/firmware e montar um mapa de compatibilidade. Não criar chamadas de RPC/refresh, não requisitar parâmetros ativamente via NBI e não alterar a CPE. Usar somente os dados que já chegaram ao MongoDB.

**Semântica de neighbor:** armazenar origem/tipo (`hosts_table`, `wifi_associated`, `lldp`, `ipv6_neighbor`, `dhcp_client`, `vendor_specific`), CPE de origem, interface/path, MAC/IP, hostname, timestamp observado e nível de confiança. Um mesmo MAC pode aparecer em mais de uma fonte; deduplicar por CPE + MAC + escopo/interface, preservando as fontes. LLDP deve ser apresentado como vizinho de enlace, não como cliente final.

Não desenhar linhas de topologia física automaticamente com base apenas em uma tabela Hosts. Só desenhar relações quando houver evidência explícita e semântica compatível (por exemplo, LLDP com identificadores de chassis/porta), marcando a origem e a confiança.

### 20. Snapshot e diff de configuração da CPE — janela de 7 dias

Além do snapshot de inventário, implementar um **histórico de alterações de configuração** da CPE com retenção padrão de 7 dias. O objetivo é mostrar somente diferenças relevantes entre configurações observadas, sem transformar o diff em histórico de valores sensíveis ou ruído de coleta.

#### 20.1 O que comparar

- comparar uma representação normalizada dos parâmetros de configuração permitidos;
- registrar path do parâmetro, tipo de mudança (adicionado/removido/alterado), timestamp observado e valores anterior/novo apenas quando classificados como seguros;
- agrupar mudanças de uma mesma CPE e ciclo de coleta em um evento/diff;
- exibir diff hierárquico por seção (WAN, LAN, DHCP, Wi-Fi, firewall etc.) somente quando os parâmetros existirem;
- indicar a origem e horário da observação, sem afirmar quem realizou a alteração se essa informação não existir.

#### 20.2 Campos que devem ser ignorados/redigidos

Criar política centralizada de exclusão por nome/path, case-insensitive, com regras conservadoras. Não armazenar valor antigo/novo, nem hash reversível, para:
- logs, registros de eventos, contadores de log e timestamps voláteis de coleta;
- Import, Export, Download, Upload, TransferComplete e objetos de transferência de arquivos;
- senhas, password, secret, credential, passphrase, PSK, keys, tokens, certificados privados e campos equivalentes;
- SSID e nomes de rede Wi-Fi (não registrar mudança de nome como diff nesta primeira versão, conforme solicitado);
- DNS (servidores, nomes, domínios e configurações DNS);
- parâmetros de diagnóstico transitórios, resultados de testes e estatísticas voláteis;
- parâmetros de sessão/estado dinâmico, leases atuais e clientes conectados — esses dados pertencem aos históricos DHCP/Wi-Fi, não ao diff de configuração;
- qualquer campo cujo conteúdo possa conter credenciais, dados pessoais ou segredos, mesmo que o nome não seja óbvio.

Não basta excluir somente os nomes literais acima. Implementar allowlist de namespaces/categorias comparáveis quando possível e denylist de caminhos sensíveis. Em caso de dúvida, excluir do diff. Nunca persistir payload bruto completo de configuração em snapshots de diff.

#### 20.3 Algoritmo e retenção

1. Selecionar somente parâmetros elegíveis da CPE no MongoDB, sem chamar API GenieACS.
2. Normalizar tipos, arrays, objetos e valores antes da comparação.
3. Remover campos voláteis e sensíveis antes de calcular hash.
4. Calcular hash canônico apenas do subconjunto permitido.
5. Se o hash não mudou, não criar evento de diff.
6. Se mudou, gerar operações add/remove/change com path e valores seguros.
7. Reter detalhes de diff por 7 dias por padrão; permitir configuração futura, com limite e política de retenção explícitos.
8. Exibir no detalhe da CPE uma aba **Configuração (últimos 7 dias)** com linha do tempo e comparação lado a lado.
9. Diferenciar “sem alteração detectada” de “não foi possível coletar/normalizar”. Uma falha de coleta nunca gera diff de remoção.
10. Fazer limpeza automática de detalhes expirados sem apagar o lifecycle da CPE, histórico de login/MAC ou eventos de DHCP/Wi-Fi.

O snapshot de inventário geral pode ter política de retenção diferente. Não aplicar automaticamente os 7 dias do diff de configuração a todo o histórico do Analytics.

### 21. Descoberta por fabricante/modelo e perfil de capacidade

Como equipamentos diferentes expõem conjuntos diferentes de parâmetros, criar um perfil de capacidade por combinação de fabricante/modelo/firmware (com fallback por fabricante/modelo):
- parâmetros suportados e paths encontrados;
- unidade/formato detectado;
- origem do dado (TR-181, TR-098, extensão vendor-specific ou caminho desconhecido);
- nível de confiança e última observação;
- recursos disponíveis: CPU, RAM, temperatura, uptime, Hosts/DHCP, Wi-Fi clients/RSSI, LLDP, IPv6 ND, interfaces e contadores;
- campos excluídos do diff por sensibilidade/ruído.

A interface deve adaptar as abas e gráficos às capacidades reais. Não mostrar painéis vazios como se fossem falha do usuário: mostrar “não suportado por este modelo”, “não reportado” ou “sem histórico coletado”, conforme o caso. Não presumir que ausência de parâmetro significa valor zero.

### 22. Critérios de aceite adicionais da revisão 3

- [ ] O dashboard usa como referência a composição visual da imagem UniFi enviada, sem copiar marca/identidade.
- [ ] Os gráficos têm períodos, séries, tooltip, unidades, legenda e gaps reais; não interpolam dados inexistentes.
- [ ] A guia Clientes mostra ícone OUI provável do fabricante, MAC/IP/hostname e tipo de conexão quando disponíveis.
- [ ] Clientes Wi-Fi mostram indicador circular de RSSI somente após validar unidade e escala do parâmetro.
- [ ] O sistema consulta dados de Hosts, Wi-Fi AssociatedDevice, DHCP, LLDP e IPv6 Neighbor Discovery apenas quando encontrados nos documentos da CPE.
- [ ] Neighbors preservam a origem e não são tratados todos como clientes finais ou topologia física.
- [ ] Perfis de capacidade por fabricante/modelo controlam quais abas e métricas são exibidas.
- [ ] Diff de configuração ignora logs, import/export/transferências, senhas/segredos, SSID, DNS e parâmetros dinâmicos/voláteis.
- [ ] Diff guarda somente paths e valores permitidos, com retenção padrão de 7 dias.
- [ ] Falha ou coleta parcial não gera diff falso de remoção.
- [ ] A limpeza do diff de 7 dias não apaga histórico de vida, login/MAC, DHCP ou Wi-Fi.

### 23. Referências técnicas adicionais

- Broadband Forum TR-181 Device Data Model: https://device-data-model.broadband-forum.org/ — objetos de Hosts, Wi-Fi, LLDP, NeighborDiscovery e DHCP variam conforme versão e implementação. [Fonte](https://device-data-model.broadband-forum.org/index.htm)
- Broadband Forum CWMP Data Models: https://cwmp-data-models.broadband-forum.org/
- Definição TR-181 `Device.Hosts.Host.{i}`: https://github.com/BroadbandForum/cwmp-data-models/blob/master/tr-181-2-20-0-hosts.xml

**Nota:** TR-181 define objetos e parâmetros padronizados, mas não garante que toda CPE implemente ou reporte todos eles. A confirmação deve ser feita nos documentos reais armazenados no MongoDB por modelo e firmware.

### 24. Direção confirmada: analisar ambiente e ciclo de vida da CPE

O objetivo do dashboard é analisar o ambiente que as CPEs reportam ao GenieACS e acompanhar o ciclo de vida delas. “Ambiente” inclui rede local, WAN/LAN, Wi-Fi e DHCP apenas quando esses dados existirem na CPE. “Ciclo de vida” deve cobrir primeiro registro, mudanças relevantes, períodos sem comunicação, retorno e arquivamento. O escopo desta etapa é exclusivo para CPE; BRAS, MikroTik, OLT, ODC/ODP, PON e sinal óptico permanecem fora.

### 25. Navegação e páginas CPE solicitadas — 16/12/2026

- Navegação em páginas Painel, CPEs e Mapa; sem rolagem/foco da dashboard como substituto de página.
- Lista paginada de CPEs com abertura de ficha individual.
- Ficha com guias Resumo e CPU; gráfico CPU somente quando houver parâmetro real reconhecido e timestamp.
- Guia Mapa com localização manual por CPE. ViaCEP preenche endereço por CEP; latitude/longitude são informadas e conferidas manualmente. CEP não determina a coordenada exata.
- A coleta de CPU acompanha a cadência indicada de 50 minutos, sem connection request/task. O histórico deve ser persistido no PostgreSQL próprio do Analytics, com retenção inicial de 30 dias. Banco operacional GenieACS permanece somente leitura. Os primeiros arquivos da prévia gravavam incorretamente CPU/localizações em MongoDB; a correção desta prévia grava ambos no PostgreSQL e verifica a conexão no health.
- Redis segue como item de roadmap: não está configurado nem ativo na prévia.
- Localização é privada e o mapa nesta prévia fica restrito a administrador até ACL específica.

### 26. Estado da prévia v0.8.0 — 16/12/2026

Implementados localmente: páginas e navegação CPE/Mapa, navegação de CPEs por fabricante/modelo, SN/nome clicável para abrir ficha, campos e ordem da lista editáveis e salvos por usuário no PostgreSQL, ficha Resumo/CPU, coletor de amostras em intervalos de 50 minutos, retenção configurável, cadastro CEP/endereço/coordenadas e consulta read-only aos dados operacionais. Build Docker, filtro por fabricante/modelo, leitura/gravação do perfil em PostgreSQL, amostra CPU, localização de demonstração e healthcheck passaram localmente. O ambiente está em `http://localhost:8030/analytics/`, no Compose `genieacs-analytics-v07`.

Esta etapa serve para revisão local; não foi gerado pacote versionável. Os arquivos v0.8.0-preview já existentes são um snapshot anterior e não contêm as alterações recentes da lista. O histórico completo de eventos de ciclo de vida, ACL granular, normalização DHCP/Wi-Fi e revisão com dados reais permanecem pendentes. CPEs visíveis no ambiente local são fixtures sintéticas.

### 27. Diretrizes de implementação v0.9 recebidas em `AGENTS.md`

- MongoDB GenieACS é somente leitura; PostgreSQL é o banco de controle do Analytics.
- SN (`_deviceId._SerialNumber`) é a chave primária da CPE. Dashboard e lista devem priorizar SN, login e IP WAN quando reportados.
- A ficha da CPE terá guias de dados, diagnóstico, histórico, configuração e logins daquele SN.
- Diff compara o documento atual do MongoDB com snapshots no PostgreSQL. DNS entra na comparação; senhas e segredos nunca são lidos para o diff nem persistidos.
- Coleta a cada 50 minutos, sem forçar conexão na CPE; CEP auxilia o endereço e as coordenadas são confirmadas/ajustadas manualmente.

O `AGENTS.md` cita `backend/src/cpe.mjs`, `frontend/src/CpePage.tsx` e `instalar-v09.sh` como base v0.9, mas esses arquivos não foram encontrados no workspace. O checkout permanece na branch `codex/v0.8.0`; não declarar v0.9 incorporada ou validada até localizar essa base. A revisão visual desta etapa local pelo usuário ainda está pendente.

### 28. Implementação da linha v0.9.0 — retomada local

Base de trabalho: branch `codex/v0.8.0`, consolidada localmente com as regras do `AGENTS.md`; a implementação foi adaptada aos arquivos existentes (`server.mjs`, `history.mjs`, `control.mjs`, `CpeWorkspace.tsx`). Não foi feita instalação ACS nem publicado pacote.

- [x] Migrar usuários, configurações, conexões e autenticação para PostgreSQL; Mongo legado é usado somente na migração única e depois desconectado.
- [x] Expor a CPE por SN único; CPE sem SN ou com SN duplicado fica fora da lista e da coleta.
- [x] Lista mostra SN como link e permite login e IP WAN entre campos selecionáveis; preferências por usuário são mantidas em PostgreSQL.
- [x] Incluir guias de dados, CPU, diagnóstico/diff, histórico, configuração segura, logins por SN, vizinhos e Wi-Fi.
- [x] Capturar snapshots seguros a cada 50 minutos e métricas de CPU recentes sem disparar tasks/conexões; persistir no PostgreSQL. Registrar primeira aparição, ausência em varredura completa e retorno da CPE.
- [x] Incluir DNS no diff e filtrar nomes de campos sensíveis; projeção Mongo é composta por allowlist sem campos de senha.
- [x] Mapa protegido por ACL de leitura e edição por usuário, administrável pela interface.
- [x] Build de produção (TypeScript/Vite) dentro do Docker.
- [x] Healthcheck local 200, PostgreSQL conectado; teste manual de auth/admin/viewer, ACL (GET 200 e POST 403 sem escrita), inventário, detalhe, diff, histórico, logins, vizinhos, Wi-Fi, mapa, conexões e configurações.
- [x] Incluir fixture sintética de login PPPoE/IP WAN/DNS, cliente Wi-Fi, rádio e levantamento de redes para validar a renderização com exemplos completos.
- [x] Revisar paths de snapshots/diff e corrigir a migração de URI legada para criptografar os segredos antes de persistir no PostgreSQL.
- [ ] Exercitar a migração inicial de conexões legadas em banco descartável antes de qualquer instalação remota.
- [ ] Gerar pacote e instalador versionável v0.9 depois de terminar a validação local.
- [ ] Redis, retenção diferenciada de detalhes, frontend/API separados e instalador Git ainda não foram implementados; permanecem no plano posterior.

A verificação foi feita apenas com o Compose local e fixtures sintéticas. Não houve acesso ao ACS remoto nem leitura de banco de produção. A conta viewer de fixture teve senha temporária alterada para os testes locais; estado fica restrito ao volume PostgreSQL `_dev`.

O pacote `genieacs-analytics-v0.9.0-preview.tar.gz` foi criado localmente com checksum `.sha256`; o build Docker a partir do conteúdo extraído passou. Instalador e rollback passaram `bash -n`, mas não foram executados contra o ambiente ACS.

### 29. Continuação funcional após o Design Reset — 16/12/2026

- [x] Adicionar guia **Clientes** com busca por hostname/MAC/IP, filtro LAN/Wi-Fi e dados de clientes observados nos snapshots PostgreSQL.
- [x] Completar fixture local com cliente Wi-Fi, canal próprio e duas redes vizinhas de exemplo (2,4 e 5 GHz); fixture não contém dados ACS reais.
- [x] Remover a curva artificial de sinal da própria CPE no WiFi Analyzer; a tela agora usa somente redes reportadas e consolida a visualização pelo BSSID mais recente.
- [x] Aplicar filtro conservador ao diff/snapshot para excluir credenciais, SSID/BSSID, hosts/clientes, estado e métricas voláteis; DNS é mantido por decisão do `AGENTS.md`.
- [x] Aplicar retenção configurável do diff/snapshots (7 dias por padrão, máximo 90), sem apagar ciclo de vida/login/identidade.
- [x] Corrigir sintaxe PostgreSQL na detecção de abandono/arquivamento que interrompia o coletor.
- [x] Corrigir migração de conexões legadas para criptografar a URI antes de gravá-la no PostgreSQL.
- [x] Revalidar build no Docker, healthcheck 200, coleta completa da fixture, rotas autenticadas da CPE e navegação no Chromium; guia Clientes, filtros e WiFi Analyzer foram acionados sem modal.
- [x] Separar semanticamente Histórico (somente eventos de ciclo de vida), Configuração (parâmetros permitidos e diffs) e Diagnóstico (último Inform e campos atuais).
- [x] Implementar deep link por hash da aplicação para lista, SN e guia, com suporte a voltar/avançar do navegador.
- [x] Habilitar senha `admin/admin` somente no Compose `APP_MODE=development`; o caminho de produção não usa esse override.
- [x] Testar abandono, arquivamento e retenção de 7 dias com registro sintético no PostgreSQL _dev; o registro de teste foi removido após validação.

**Ainda pendente antes de chamar a versão de candidata ACS:** exercitar a migração inicial com dados legados em PostgreSQL descartável; revisar RSSI/OUI por fabricante/modelo; completar fontes LLDP/IPv6 ND somente quando presentes; produzir pacote versionável atualizado. Não houve conexão nem validação no ACS remoto. Redis, API/frontend separados e instalador por Git permanecem no roadmap posterior.

### 30. Revisão integrada v0.9.1-preview — manhã de 16/12/2026

- [x] Separar URLs por hash para Painel, lista de CPE, ficha e guia; histórico do navegador altera a página/guia sem abrir modal.
- [x] Fazer **Histórico** conter somente eventos de ciclo de vida; **Configuração** mostra parâmetros permitidos e diffs persistidos/atuais; **Diagnóstico** mostra idade do último Inform e campos reportados.
- [x] Na inicialização, executar uma migração única de saneamento de snapshots/diffs antigos para remover paths voláteis ou sensíveis já armazenados.
- [x] Permitir senha `admin/admin` somente no Compose local development; APP_MODE production ignora a variável de override.
- [x] Revisar `GEMINI.md` e `AUDITORIA_GEMINI.md`: orientação de modal foi corrigida para a preferência explícita do dono; guia em página e deep link prevalecem.
- [x] Executar uma build Docker integrada e smoke tests locais após agrupar as mudanças; não rebuildar o container por cada ajuste pequeno.
- [x] Criar commit/tag Git local após os testes; sem push e sem instalação ACS.

**Pontos que seguem fora da revisão 0.9.1:** OUI atualizado para fabricante de cliente, validação de RSSI por modelo, LLDP/IPv6 ND quando suportados, carga em parque real e Redis/API frontend separados.


### 31. Fechamento agrupado da revisão local v0.9.1-preview

Esta seção atualiza o estado após as decisões de navegação e validação registradas na sessão. O código foi agrupado para uma única build do serviço Docker, seguida por smoke tests locais e registro no Git. Não recriar o container a cada ajuste pequeno. A fixture local contém somente dados sintéticos.

- [x] Aplicar `admin/admin` exclusivamente no Compose local com `APP_MODE=development`; produção não usa o override.
- [x] Trocar navegação de ficha modal por página dedicada; SN e guia são representados em hash routes.
- [x] Separar conteúdo de Histórico de Ciclo de Vida e Configuração/params/diffs.
- [x] Adicionar guia de diagnóstico baseada no último Inform, explicitando que não é probe em tempo real.
- [x] Exibir Clientes com primeira/última observação, filtro Wi-Fi/LAN e pesquisa; janela de observação usa intervalo configurado.
- [x] Registrar histórico de canal e amostras de site survey para o WiFi Analyzer.
- [x] Revisar retenção e saneamento de diff, manter DNS como campo permitido e filtrar segredo/dados voláteis.
- [x] Executar uma build Docker integrada e smoke tests no ambiente local.
- [x] Testar migração de URI sintética em PostgreSQL descartável e confirmar envelope criptografado; banco temporário removido.
- [x] Atualizar screenshots desktop/mobile de dashboard, Tasks e ficha CPE após os testes.
- [x] Criar commit e tag Git locais; sem push remoto.

O resumo da revisão Gemini e o registro UX foram copiados para `docs/AUDITORIA-GEMINI.md` e `docs/GEMINI-UX.md` para acompanhar esta versão no Git. Redis e integração ACS real continuam pendentes fora desta prévia.


Resultado do navegador: donut e atalho Top 5 abrem a lista filtrada por fabricante; SN abre ficha dedicada; Configuração/Histórico são guias URL-driven, Voltar restaura a guia anterior e Tasks abre página própria. A busca da guia Clientes mostrou corretamente o estado sem correspondências. O build reportou apenas chunk JavaScript acima de 500 KB; dependências auditadas no build sem vulnerabilidades.


### 32. Construtor de relatórios v0.9.2-preview — validado e tagueado localmente

- [x] Permitir seleção allowlisted de campos para CPE, Tasks, Faults e Virtual Parameters.
- [x] Adicionar busca, fabricante/modelo, janela de último Inform, limite, ordenação e agrupamento.
- [x] Salvar/remover definições por usuário no PostgreSQL.
- [x] Gerar CSV com escaping e proteção contra fórmulas.
- [x] Limitar consulta Mongo a campos/projeções fixos, timeout de 15 s e no máximo 1.000 linhas por definição.
- [x] Build integrada e smoke API/UI do construtor; registrada na tag Git local `v0.9.2-preview`.
- [ ] Redis opcional, processos frontend/API separados e instalador Git seguem backlog posterior.


Na validação v0.9.2: catálogo e preview responderam nos quatro conjuntos; agrupamento por fabricante trouxe Huawei=1 na fixture; campos não permitidos retornaram 400; busca com metacaractere literal não escapou do filtro; exportação CSV trouxe BOM UTF-8 e cabeçalhos agrupados. O fluxo Chromium salvou, abriu e excluiu relatório por usuário. Fixture de smoke foi removida.


### 33. KPIs do ciclo de vida v0.9.3-preview — validação local aprovada

- [x] Corrigir abandono para considerar `last_inform` da CPE (com fallback de observação), não a hora da varredura do Analytics.
- [x] Evitar criar eventos `abandoned` repetidos e permitir novo ciclo depois de um evento `returned`.
- [x] Expor agregados PostgreSQL de CPEs acompanhadas/online/novas/abandonadas/retornadas/arquivadas.
- [x] Exibir o resumo no dashboard sem confundir métricas do host Analytics com métricas CPE.
- [x] Executar build, smoke API/UI e testar thresholds com estado sintético descartável no PostgreSQL local; todos os registros do teste foram removidos.

A coleta continua read-only no MongoDB e o arquivamento depende de inventário completo. O banco operacional de produção não foi acessado nesta revisão. Tag Git local `v0.9.3-preview` foi criada após os testes.


A única tentativa de verificar a carga real via SSH ao endereço autorizado expirou em portas configurada e padrão. Não há dump no workspace; nenhum dado ACS foi copiado. O ambiente 8030 continua com fixtures sintéticas, sem sincronização.

### 34. Estado vigente e sequência de trabalho — retomada 16/12/2026

- [x] As tags `v0.9.1-preview`, `v0.9.2-preview` e `v0.9.3-preview` existem no Git local; `v0.9.3-preview` aponta para `f0ffdd1`.
- [x] Compose local ativo em `localhost:8030`, imagens `genieacs-analytics-api:v0.10.0-preview` e `genieacs-analytics-frontend:v0.10.0-preview`; health confirmou os serviços e bancos.
- [x] Login local `admin/admin` limitado a `APP_MODE=development`; os bancos e dispositivos do Compose são de teste.
- [x] Revisados os MD do checkout, `../GEMINI.md` e `../roadmap/AUDITORIA_GEMINI.md`; não existe subdiretório `gemini/` neste workspace.
- [x] Separar frontend/API no Compose em serviços/imagens independentes, preservar sessão same-origin via proxy e validar health/login/navegação local.
- [ ] Homologar essa separação no instalador de produção com TLS, atualização e rollback independentes.
- [ ] Medir consultas/carga com dados representativos e só então decidir se Redis traz ganho real.
- [ ] Homologar mapa/ACL por contrato, RSSI/OUI e parâmetros TR-181 com dados reais autorizados.
- [ ] Obter uma cópia anonimizada e manual de dados ACS para validar modelos e escala. SSH ao ACS expirou; não há dump local.
- [ ] Preparar instalador versionado por Git, checksum, backup e rollback; publicar no GitHub só após autorização de publicação.

Os itens acima são trabalho aberto, não bloqueiam o Compose sintético. Para a próxima entrega, agrupar código em uma etapa funcional, validar de forma integrada uma vez e então criar commit/tag local; não reconstruir o container por ajuste pequeno nem gerar tar sem pedido.

### 35. Separação frontend/API v0.10.0-preview — validada localmente

- [x] Construir imagens distintas para API Fastify e frontend React/Nginx.
- [x] Manter as portas 3080 e 8030 em loopback no frontend; API fica privada na rede Compose.
- [x] Encaminhar `/analytics/api/` pelo proxy same-origin e preservar cookie de sessão sem configurar CORS.
- [x] Reutilizar PostgreSQL e MongoDB sintéticos já existentes; nenhuma coleta real foi ativada.
- [x] Build integrada, healthcheck dos dois serviços, health HTTP 200 nas duas portas, login `admin/admin`, consulta da sessão, rota admin e renderização Chromium passaram.
- [ ] Homologar TLS, backup/rollback e atualização separada no ambiente ACS; não criar pacote até essa homologação.

As portas 3080/8030 agora abrem a interface Nginx. O serviço local permanece em development com dados sintéticos. Revisão registrada na tag Git local `v0.10.0-preview` (`e290cd2`), sem push/tar.
