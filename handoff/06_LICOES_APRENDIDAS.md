# 06 - Lições Aprendidas

## 🧠 Memória Técnica e de Processo

### O que NÃO funcionou
1. **Docker Compose "Tudo-em-Um":** No início, o Compose de desenvolvimento misturava produção e teste. Isso causou loops onde os agentes tentavam conectar dados reais em bancos fictícios. **Lição:** Manter `docker-compose.yml` (Dev) e `docker-compose.prod.yml` (Prod) estritamente separados.
2. **Modais para Ficha de CPE:** Tentamos usar modais para os detalhes da CPE. Ficou visualmente poluído e quebrou a navegação do navegador (botão voltar). **Lição:** Ficha deve ser página única com rotas dedicadas.
3. **npm ci no Docker:** O comando `npm ci` falhava frequentemente por pequenas divergências no `package-lock.json`. **Lição:** Usar `npm install` com `--omit=dev` para maior resiliência em builds de produção.

### Bugs Recorrentes e Prevenção
- **Perda de Porta no Nginx:** O Nginx tendia a redirecionar para a porta 80. Sempre usar `$http_host` em vez de caminhos relativos em redirecionamentos 302/301.
- **Observed_at Reset:** O coletor resetava a data de "última vez visto" mesmo para dispositivos offline. Isso "matava" a lógica de abandono. **Prevenção:** Queries de atualização parcial (Patch) devem ser granulares.

### Gestão de Agentes (Codex/Gemini)
- **Loop de Build:** O Codex frequentemente entrava em loop reconstruindo containers para testar mudanças simples de CSS. **Regra:** Testar CSS no browser local antes de commitar; usar `docker compose up` apenas para mudanças estruturais de backend.
- **Perda de Contexto:** Agentes esqueciam restrições de "Somente Leitura" no ACS. **Prevenção:** Documentar restrições no `AGENTS.md` e em arquivos de "Regras de Ouro" como o `GEMINI.md`.
