# 11 - Git e Releases

## 🌳 Estrutura de Branches
- **`main`**: Código estável e validado. Histórico reconstruído v0.6 → v0.9.
- **`codex/v0.8.0`**: Branch de desenvolvimento atual (onde as melhorias de auditoria foram aplicadas).
- **`history-v6-v9`**: Branch temporária utilizada para a reconstrução do repositório.

## 🏷️ Tags de Versão
- `v0.7.0`: Fundação e telemetria básica.
- `v0.8.0`: Migração PostgreSQL e histórico de 30 dias.
- `v0.9.0-preview`: WiFi Analyzer, Lifecycle e Temas Premium (Estado Atual).

## 🚀 Protocolo de Release
1. **Checkpoint:** Validar código no `DEFEITOS.md`.
2. **Sync:** Executar o script `./pushgit.sh` para montar o histórico limpo na pasta `Release/github_sync`.
3. **Push:** Realizar o push para o GitHub com `--force` (apenas para a reconstrução inicial) e `--tags`.
4. **Package:** O artefato oficial é o `.tar.gz` gerado a partir do repositório sincronizado.

## 🧹 Regras do .gitignore
- Proibido subir arquivos binários desnecessários.
- Proibido subir `.env` com chaves reais.
- Proibido subir `node_modules` ou pastas de build (`dist`).
