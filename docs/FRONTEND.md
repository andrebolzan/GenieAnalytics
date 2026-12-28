# Desenvolvimento das interfaces

| Módulo relativo à raiz da distribuição | Responsabilidade | Como validar |
|---|---|---|
| NovoLocal/GenieAnalytics/frontend | React, TypeScript, Vite, ECharts. App.tsx coordena o painel e CpeWorkspace.tsx reúne ficha e mapa. | npm run build e testes em frontend/test |
| NovoLocal/GenieAnalytics/frontend-k2 | K2 de QA 1. App.tsx controla navegação, api.ts consulta o backend e widgets.tsx desenha indicadores. | npm run build e abrir /analytics/#/map |
| TESTEsFront/Atual/A1 e A2 | Cópias editáveis K2 para P1 e P2. P1 usa dados de DEV, mas não reproduz o visual do painel principal. | Portas 8040 e 8041 com /analytics/ |
| NovoLocal/GenieAnalytics/map-ui | Componente React e Leaflet, estilos e malha IBGE. | Executar bash map-ui/sync.sh em GenieAnalytics após mudanças e recompilar os consumidores. |

Edite cada fonte no diretório indicado. As prévias K2 não sincronizam alterações automaticamente com frontend-k2. Preserve a hierarquia da distribuição, pois os pacotes npm referenciam map-ui por caminho relativo. O Vite configura o Leaflet como dependência e mantém o componente compartilhado fora da pré-compilação.

## Fluxo do mapa

1. A sessão em /analytics/api/auth/session informa permissões. O mapa usa os dados da API mesmo quando a tela K2 oferece demonstração.
2. GET /analytics/api/cpes/map/points retorna cpes com o inventário e points com coordenadas. Um inventário sem pontos permite o primeiro cadastro a quem tem escrita.
3. Selecione o serial e marque o ponto ou informe latitude e longitude. A consulta opcional do CEP usa ViaCEP. Confirme a posição antes de salvar.
4. POST /analytics/api/cpes/:id/location recebe cep, street, complement, neighborhood, city, state, latitude e longitude. Confira o registro após recarregar a página. O servidor aplica a autorização.
5. Para carregar um lote, consulte [Endereços de instalação](ENDERECOS.md). Coordenadas vazias em uma API compatível deixam a CPE pendente de posicionamento.
6. Com pontos exclusivamente simulados, a tela solicita blocos de ruas ao OpenStreetMap. Sem acesso externo, a camada local do IBGE permanece disponível, sem detalhe de ruas.

Se o mapa não abrir, confira a rota, o login, a resposta HTTP e o console do navegador. Se abrir sem marcadores, compare os tamanhos de cpes e points. A sessão usa cookies. Para testar usuários diferentes simultaneamente nos contêineres, prefira perfis separados de navegador.
