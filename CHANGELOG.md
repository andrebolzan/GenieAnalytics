# Changelog - GenieACS Analytics

## [0.9.0-preview] - 2026-12-16

### Adicionado
- **WiFi Analyzer:** Visualização de espectro em parábolas e histórico de canais.
- **Lifecycle Engine:** Detecção automática de abandono (7 dias) e retorno de CPEs.
- **Timeline Unificada:** Histórico correlacionado de eventos técnicos.
- **Temas Premium:** Novos estilos baseados em UniFi (GACS), NetBox Dark e GAOS Crypto.
- **Instalador de Produção:** Script `instalar-v0.9-prod.sh` focado em segurança e conectividade real.

### Corrigido
- **Redirecionamento Nginx:** Preservação da porta original no redirecionamento da raiz.
- **Persistência de Abandono:** Correção na lógica de atualização de timestamp no inventário.
- **Segurança de Senhas:** Removidas senhas fixas e padrões inseguros no modo produção.

### Alterado
- **Estrutura de Projeto:** Consolidação de arquivos de infraestrutura na pasta `deploy/`.
- **Governança:** Divisão clara de tarefas entre agentes (Gemini/Codex).
