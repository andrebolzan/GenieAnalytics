# 12 - Operação Autônoma

## 🤖 Regras para Sucessores (Codex & Gemini)

Para garantir que a plataforma **Duardo e seus Meninos** opere sem desperdício de recursos, os agentes sucessores devem seguir estas diretrizes:

### 1. Evitar Loops de Infraestrutura
- **Regra:** Proibido reconstruir imagens Docker (`docker compose build`) para alterações exclusivas de CSS, JSX ou lógica de Frontend.
- **Motivo:** O tempo de build do frontend é custoso. Alterações de UI devem ser validadas em ambiente de desenvolvimento leve antes de serem empacotadas.

### 2. Validação Funcional vs. Build
- **Regra:** O sucesso do build não é critério de aceite.
- **Gemini Sucessor:** Deve auditar o código fonte e testar endpoints reais (`/api/health`) antes de aprovar uma tarefa. Se o build passar mas a lógica estiver quebrada (ex: resete de `observed_at`), a tarefa deve ser rejeitada.

### 3. Gestão de Contexto
- **Regra:** Antes de cada tarefa, ler obrigatoriamente `DEFEITOS.md` e `roadmap/ROADMAP_FINAL.md`.
- **Motivo:** Evitar que um Codex desfaça correções críticas de segurança ou infraestrutura por falta de conhecimento do estado atual.

### 4. Zero Simulação de Progresso
- **Regra:** Não rode scripts de teste automatizados apenas para preencher logs.
- **Motivo:** O Duardo monitora o progresso real via Git e saúde da API. Comandos fictícios serão detectados pelo Watchdog.

### 5. Checkpoints em Worktrees
- **Regra:** Trabalhar em branches isoladas e realizar commits atômicos.
- **Motivo:** Facilitar o rollback e a auditoria paralela por múltiplos agentes Gemini.
