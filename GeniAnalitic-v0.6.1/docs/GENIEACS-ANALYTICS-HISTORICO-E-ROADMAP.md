# GenieACS Analytics — histórico do projeto e roadmap

**Documento de acompanhamento**  
**Data:** 15/12/2026  
**Base considerada:** histórico disponível desta conversa, código-fonte enviado (`genieacs-analytics-v0.3-source.tar.gz`) e pacote `genieacs-analytics-v0.5-preview.zip` efetivamente gerado.

> Este documento consolida os pedidos, decisões e entregas que aparecem no histórico disponível. Não é uma transcrição literal de cada mensagem. Onde não há evidência de implementação ou validação, o item está marcado como planejado, pendente ou não confirmado.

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

Essas informações devem ser coletadas pelo backend e expostas somente a usuários autenticados/autorizados.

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
| `genieacs-analytics-v0.6.1.zip` | Atualização de produção sobre v0.5 com validação de `APP_MODE` e instalador com backup/rollback | Gerado e validado localmente; ainda não enviado nem ativado no ACS remoto |
| `GENIEACS-ANALYTICS-HISTORICO-E-ROADMAP.md` | Este histórico e roadmap | Documento atual |

---

## 11. Resumo executivo

O projeto já possui uma aplicação Analytics com dashboard, consultas ao GenieACS e autenticação/perfil na linha v0.3. A v0.4 evoluiu a apresentação visual. O pacote v0.5 com administração passou no build, na simulação local e foi ativado em `45.228.246.105`; assets e login foram confirmados por `curl`. O pacote v0.6 é uma base de desenvolvimento com roadmap, ainda sem as funcionalidades planejadas. A v0.6.1 foi gerada como atualização de produção sobre a linha v0.5: `APP_MODE=production` é o padrão, bancos `_dev` são recusados em produção, o marcador do banco administrativo verifica consistência e não há rota de exportação/importação. Em modo development, os bancos precisam usar sufixo `_dev` e URIs Mongo remotas são bloqueadas. A simulação local confirmou health e interface HTTP 200, rota de exportação 404 e conexão Mongo remota 403. A v0.6.1 não implementa Query Builder, Redis ou separação de frontend/API; esses itens continuam no roadmap. O pacote foi preparado para envio e ainda não foi ativado no ACS remoto.

A V2 amplia o objetivo: além de administrar e visualizar o ambiente, o Analytics deverá manter histórico temporal dos dados, comparar snapshots do MongoDB por diff e oferecer histórico de login/MAC, clientes Wi-Fi e neighbors. Para avançar corretamente, as fontes de eventos, o significado de “login”, o tipo de neighbor e o escopo do clone precisam ser definidos antes da implementação.
