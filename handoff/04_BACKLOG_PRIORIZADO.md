# 04 - Backlog priorizado

O [estado atual](02_ESTADO_ATUAL.md) separa três níveis. **Implementado em código** exige evidência no fonte. **Validado em ambiente/runtime** exige log do cenário na versão avaliada. **Aprovado pelo operador** exige aceite explícito. Os dois últimos níveis seguem sem evidência nesta revisão para todos os itens abaixo.

## P0 — Instalação e acesso

- **GA-001** — Pendente de teste de instalação em Proxmox/Debian 13. Registrar versão, inicialização e resultado do teste de acesso.
- **GA-002** — Implementado em código o controle de leitura e escrita do mapa por usuário. Verificar isolamento entre contratos com contas de escopos distintos. Se necessário, implementar filtragem por contrato.

## P1 — Estabilidade e ciclo de vida

- **GA-003** — Implementado em código, não validado em runtime. Verificar persistência de segundos inteiros, ausência de uptime e detecção de queda de 120 s no mesmo caminho em amostras recentes.
- **GA-004** — Já há média de uptime e ranking de reboots. Definir o denominador para CPEs sem amostra e acrescentar o percentual com uptime superior a 24 h.
- **GA-005** — O resumo de ciclo de vida já conta abandonados. Testar o limite de sete dias, retorno e exclusão de arquivados. Definir as etapas adicionais do funil de churn antes de ampliar o resumo.

## P2 — Diagnóstico e desempenho

- **GA-006** — Implementado em código, não validado em runtime. Conferir na ficha a ordem e a janela de sete dias de eventos de ciclo de vida, parâmetros, canais e reboots. Preservar a guia de histórico separada.
- **GA-007** — Definir pesos e tratamento de dados ausentes para o Wi-Fi Score de 0 a 100. Implementar e testar a nota além da média de RSSI existente.
- **GA-008** — Medir latência dos painéis e definir expiração e invalidação para o cache Redis ainda ausente.
- **Topologia** — Identificar fontes LLDP e implementar correlação de portas e vizinhos. Hosts e DHCP fornecem apenas observações locais.
- **Tráfego** — Definir contadores WAN/LAN e tratar reinício e estouro antes de armazenar séries históricas.

## P3 — Interface e identificação

- **GA-009** — Verificar estados de espera da lista e dos gráficos e adicionar skeletons onde faltarem.
- **GA-010** — Confirmar disponibilidade de base OUI e integrar identificação de fabricantes dos clientes LAN.
