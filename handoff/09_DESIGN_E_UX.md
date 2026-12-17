# 09 - Design e UX

## 🎨 Pilares Visuais
O projeto utiliza um sistema de **Temas Dinâmicos** com foco exclusivo em **Dark Mode**.

1. **GACS (UniFi Style):** 
   - Estética premium, Dark Blue profundo.
   - Poucas bordas, uso de sombras para profundidade.
   - O Serial Number é o protagonista visual.
2. **NetBox Dark:**
   - Foco em engenharia e inventário.
   - Alta densidade de informação, tabelas compactas.
   - Cores: Cinza chumbo e azul escuro.
3. **GAOS (Crypto Dashboard):**
   - Estilo "NOC de Guerra".
   - Fundo preto absoluto, acentos neon (Roxo/Ciano).
   - Gráficos de alta performance.

## 🧭 Regras de Navegação
- **Sem Modais:** A ficha da CPE deve ser uma visão de página inteira. Janelas flutuantes foram proibidas pelo operador.
- **Deep Linking:** A URL deve refletir o estado da interface (ex: `#/cpes/SERIAL/wifi`).
- **Feedback:** Gráficos devem ter tooltips claros com valores técnicos (dBm, %, seg).
- **Consistência:** Sempre usar variáveis CSS (`--ui-bg`, `--ui-accent`) definidas nos arquivos de tema.

## 📱 Responsividade
- O layout deve ser fluido entre 1440px (Desktop) e 390px (Mobile).
- A barra lateral (Sidebar) deve colapsar ou ser substituída por menu inferior em telas pequenas.
