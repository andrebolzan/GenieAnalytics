# Alterações

## 0.21.0-rc.9

- Arcos Wi-Fi com canal primário e centro do bloco, identificação visual dos dispositivos, régua de RSSI recente e resumo N1 com acesso ao detalhe técnico.
- Ordem das abas por usuário, administração de contas e grupos, herança de permissões do mapa e exceções locais.
- Sondas TCP do GenieACS e leitura de Virtual Parameters por Redes e administradores.
- Backup manual e agendado de PostgreSQL e MongoDB com navegação restrita, retenção e tar.gz criptografado com age. Agendas anteriores permanecem desativadas.

## 0.21.0-rc.8

- Dashboard Geral e Dashboard de KPIs independentes, com testes de navegação, filtro e totais compartilhados.
- Wi-Fi Analyzer diferencia a frequência do canal primário do centro do bloco e preserva arcos esquemáticos sem RSSI.
- Rede Local distingue clientes ativos, inativos, históricos e sem estado recente. Atendimento N1 exibe um resumo e mantém as leituras técnicas na ficha.
- A gravação de CPU considera o serial e o horário de origem, inclusive sob concorrência. Leituras repetidas no histórico são agrupadas sem apagar registros.

## 0.21.0-rc.7

- Gerência volta a oferecer Dashboard Geral e Dashboard de KPIs com uma única consulta ao parque.
- O Wi-Fi Analyzer apresenta arcos da CPE mesmo sem varredura. Canais em uso permitem estimar a largura de blocos contíguos.
- Rede Local mostra ícones, identificação, IPv4, IPv6, DHCP, SSID e dados de enlace disponíveis. Atendimento alerta somente com sinal fraco recente de cliente ativo.
- A atualização preserva a cadência da coleta sem varredura adicional na inicialização de PRD. Sem alteração do esquema.

## 0.21.0-rc.6

- Rede local e diagnóstico distinguem atividade dos hosts, associações Wi-Fi, contagem zero e ausência de leitura em TR-098 e TR-181.
- Ficha e Atendimento exibem canais, uptime, CPU, RAM e sensores com hora de origem. O Wi-Fi Analyzer separa canais próprios de redes vizinhas.
- Coleta evita repetir a mesma amostra de CPU. Sinal óptico RX opcional, desativado por padrão. Sem migração de banco.

## 0.21.0-rc.5

- Painel Executivo unificado com população avaliada, cobertura, rankings, recorrência e geografia conforme ACL.
- Catálogo comercial com submodelos, regras, evidências, prévia, homologação, ciclo de vida, grupos, tags e exceções individuais. Migração aditiva `equipment-catalog-v1` com histórico de alterações.
- Agrupamentos no inventário e relatórios. Conformidade por revisão técnica de hardware e firmware observado.
- Gerência e Redes consultam sessões. Administração reúne configurações e políticas de backup de PostgreSQL e MongoDB, sem execução automática.
- Exportação de uma imagem por arquivo e verificação dos identificadores do Docker clássico e do containerd.
- Instalador confere as duas extensões de esquema e mantém as auditorias no retorno de versão.

## 0.21.0-rc.4

- Tarefas e falhas exibem dados da CPE, antiguidade, parâmetros sanitizados e origem. Administradores e Redes podem filtrar, ordenar e selecionar registros para confirmação individual ou múltipla.
- Cancelamento, reprocessamento e limpeza passam pela NBI com revalidação do registro. A atualização de dados e o reboot também exigem confirmação.
- A aba Operações apresenta a fila e a auditoria persistente. O acompanhamento em lote conserva resultados indeterminados sem reenvio automático.
- Migração aditiva `nbi-operations-v1` com preservação dos registros no rollback. Implantação e validação em PRD pendentes de autorização.

## 0.21.0-rc.3

- A API e a ficha distinguem conclusão, fila, resultado indeterminado e falha confirmada nas ações de atualização e reinicialização. Prazos alinhados com a sessão CWMP e sem reenvio automático.
- O pacote inclui imagens de API e frontend compiladas fora de PRD. O instalador confere plataforma, integridade, identificadores, versão e commit antes da troca, sem build no servidor.
- PRD é a referência funcional. A validação real desta candidata permanece pendente de autorização.

## 0.21.0-rc.2

- O painel exibe estabilidade, presença, modelos, qualidade dos dados e firmware das CPEs. A remoção do bloco de tráfego agregado preserva a ordem dos demais blocos salva no navegador.
- A ficha identifica a faixa de frequência do Wi-Fi e mantém os diagnósticos de rádio e de potência óptica.

## 0.21.0-rc.1

- Instalador único com instalação, atualização, verificação, status e rollback. A troca preserva o PostgreSQL e mantém as imagens anteriores.
- Distribuição identificada pelo commit com manifesto SHA-256. Homologação isolada com HTTPS e falha de saúde simulada.

- Consolidação da API e da interface de produção com o painel de serviços e o catálogo de parâmetros.
- Autenticação Analytics e GenieACS. Autorização de ações remotas na API, com bloqueio em QA.
- Correção dos identificadores da CPE usados pelo arquivamento e da disponibilidade das ações mostrada pela ficha.
- QA único com 100 CPEs sintéticas e PostgreSQL e MongoDB isolados. Builds Docker com Node 24.24.0, lockfiles e Nginx.
- Instalador Debian 13 com seleção segura do volume PostgreSQL existente, proxy configurável, TLS e atualização do certificado. Distribuição gerada do histórico Git.

## 0.21.0-preview

A base `4661407` incorporou perfis de acesso, mapas, históricos e arquivamento de CPEs. Consulte o histórico Git para as prévias anteriores.
