# GenieACS Analytics 🚀

Monitoramento Inteligente, Análise de Ambiente e Gestão de Ciclo de Vida para ISPs.

**GenieACS Analytics** é uma camada de inteligência e visualização projetada para operar em conjunto com o GenieACS (CWMP/TR-069). O foco da ferramenta é transformar dados brutos de inventário em indicadores estratégicos para suporte técnico (TMA) e gestão de frota (Churn).

---

## 🌟 Diferenciais da Versão v0.9.0-preview

- **WiFi Analyzer (Spectrum Analysis):** Visualização técnica de espectro em parábolas (Frequência vs RSSI), permitindo identificar interferências de redes vizinhas e ocupação de canais em 2.4GHz e 5GHz.
- **Lifecycle Engine:** Monitoramento persistente de eventos. Detecta automaticamente quando uma CPE é instalada (First Seen), quando abandona a rede (>7 dias offline) ou quando retorna.
- **Timeline Unificada:** Histórico correlacionado de reboots, trocas de IP WAN e mudanças de canal WiFi.
- **Arquitetura Dual-DB:** 
  - **MongoDB:** Acesso em tempo real (Read-Only) aos dados operacionais do GenieACS.
  - **PostgreSQL:** Armazenamento persistente de séries temporais de CPU e histórico técnico.

---

## 🏗️ Arquitetura e Escalabilidade

O sistema foi dimensionado para suportar parques de **até 5000 CPEs** em uma única instância, utilizando:
- **Agregação de Dados:** Amostragem inteligente (padrão 50 min) para reduzir IO no banco de dados.
- **Performance:** Frontend React otimizado com ECharts para renderização fluida de grandes volumes de dados.
- **Segurança:** Sistema de ACL para acesso granular ao mapa e dados sensíveis dos clientes.

---

## 🛠️ Stack Tecnológica

- **Backend:** Node.js + Fastify (Alta performance).
- **Frontend:** React + Vite + TypeScript.
- **Visualização:** Apache ECharts (Gráficos técnicos e parábolas).
- **Infraestrutura:** Docker & Docker Compose (Implantação simplificada).

---

## 🚀 Instalação Rápida (Produção)

1. **Pré-requisitos:** Docker e Docker Compose instalados.
2. **Clone e Configure:**
   ```bash
   git clone https://github.com/andrebolzan/GenieAnalytics.git
   cd GenieAnalytics
   cp .env.example .env
   # Edite o arquivo .env com as credenciais do seu GenieACS e defina senhas fortes.
   ```
3. **Execute:**
   ```bash
   docker compose -f docker-compose.prod.yml up -d --build
   ```
4. **Acesso:** `http://seu-ip:8030/` (ou a porta configurada no seu Nginx/Frontend).

---

## 📂 Organização do Projeto

- `/GenieAnalytics`: Código fonte ativo.
- `/roadmap`: Planos de evolução e auditorias técnicas.
- `/recursos_referencia`: Manuais e especificações de parâmetros virtuais.

## 🗺️ Roadmap de Evolução

- [x] v0.7 - Geolocalização e Temas (UniFi/NetBox).
- [x] v0.8 - Telemetria de CPU e Histórico de 30 dias.
- [x] v0.9 - WiFi Analyzer e Lifecycle Engine.
- [ ] v1.0 - Cache Redis, Timeline unificada e Descoberta de Vizinhos (Neighbors).

---

## 🎨 Experiência Visual (Temas)

O GenieACS Analytics adapta sua interface e navegação para diferentes perfis de uso. Escolha o tema que melhor se adapta à sua operação:

### 🌌 Tema UniFi (GACS-Inspired)
*Foco: Minimalismo e elegância. Ideal para centros de monitoramento (NOC).*
![Exemplo Tema UniFi](docs/screenshots/theme-unifi.png)

### 🏢 Tema NetBox
*Foco: Estrutura e densidade de dados. Ideal para gestão de inventário técnico.*
![Exemplo Tema NetBox](docs/screenshots/theme-netbox.png)

### 🧬 Tema GAOS (Operacional)
*Foco: Diagnóstico rápido e monitoramento em tempo real.*
![Exemplo Tema GAOS](docs/screenshots/theme-gaos.png)

---
Desenvolvido por **André Bolzan** · Foco em Engenharia de Redes e ISPs.
