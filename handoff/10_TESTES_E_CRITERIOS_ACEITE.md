# 10 - Testes e Critérios de Aceite

## ✅ Critérios de Aceite Gerais
1. **Conectividade:** `/health` deve retornar `status: ok` com Postgres e Mongo conectados.
2. **Segurança:** Nenhuma senha fixa (hardcoded) permitida em logs ou código.
3. **Integridade:** O coletor não deve corromper o timestamp `observed_at` de CPEs offline.
4. **Visual:** Gráficos ECharts devem renderizar sem erros de "container not found".

## 🧪 Roteiro de Testes Obrigatórios
1. **Instalação Limpa:** Executar `./instalar-v0.9-prod.sh` em uma VM Debian 13 e validar se os containers sobem.
2. **Fluxo de Login:** Validar que a senha inicial do `.env` permite o primeiro acesso.
3. **Teste de WiFi Analyzer:** Abrir a ficha de uma CPE sintética (ex: `cpe-demo-001`) e validar se as parábolas de sinal aparecem na aba "Análise WiFi".
4. **Simulação de Abandono:** Alterar a data de um dispositivo no banco para 8 dias atrás e verificar se o evento "abandoned" é gerado no PostgreSQL.
5. **Troca de Temas:** Alternar entre GACS e NetBox e validar se as variáveis de cor são aplicadas instantaneamente.

## 🚫 O que NÃO testar agora
- Performance com >5000 CPEs (aguardando ambiente de carga).
- Integração real com OLT/MikroTik (fora de escopo).
