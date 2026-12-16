# Ajustes de fluxo e dashboard

Capturas da prévia local v0.9.1 com dados sintéticos locais. `before` aponta para o layout da etapa anterior; `after` mostra esta revisão.

| Tela | Antes | Depois |
|---|---|---|
| Dashboard desktop | [antes](../design-reset/after/current-dashboard-desktop.png) | [depois](dashboard-desktop.png) |
| Dashboard mobile | [antes](../design-reset/after/current-dashboard-mobile.png) | [depois](dashboard-mobile.png) |
| Filtro do gráfico por fabricante | [dashboard antes](../design-reset/after/current-dashboard-desktop.png) | [CPEs Huawei filtradas](cpe-filter-desktop.png) |
| Tasks | Abertas em janela modal | [Página integrada — desktop](tasks-desktop.png) · [mobile](tasks-mobile.png) |
| Guia Clientes da CPE | — | [Clientes LAN/Wi-Fi — desktop](cpe-clients-desktop.png) |
| WiFi Analyzer | — | [Canais e redes observadas — desktop](wifi-analysis-desktop.png) |
| Relatórios | — | [Construtor — desktop](reports-desktop.png) · [mobile](reports-mobile.png) |

O clique na fatia Huawei abre a lista de CPEs já filtrada. As listas Tasks, Faults e Virtual Parameters usam a mesma página integrada. A guia Clientes filtra hostname/MAC/IP e LAN/Wi-Fi; o WiFi Analyzer plota redes do último levantamento por BSSID e informa o canal próprio separadamente, sem criar um nível de sinal fictício. O total, os gráficos e a cobertura de qualidade consideram CPEs com SN único, que são as entradas disponíveis na lista.

O construtor de relatórios local filtra e agrega somente dados allowlisted; todas as contagens destas capturas usam a fixture sintética.
