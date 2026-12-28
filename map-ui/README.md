# Mapa de CPEs

O componente é comum à interface principal, K2 e NOC. A instalação local usa a opção install-links do npm para que cada pacote possa ser compilado isoladamente. Após editar o componente, execute bash map-ui/sync.sh a partir de NovoLocal/GenieAnalytics.

A malha simplificada de estados em br.json vem do [IBGE](https://servicodados.ibge.gov.br/api/v3/malhas/paises/BR?formato=application/vnd.geo%2Bjson&intrarregiao=UF&qualidade=minima), obtida em 21/12/2026. A camada opcional de ruas é fornecida pelo [OpenStreetMap](https://www.openstreetmap.org/copyright) e exige conexão à internet. O navegador solicita os blocos da região visível ao provedor. Os pontos de assinantes são desenhados pelo próprio navegador.
