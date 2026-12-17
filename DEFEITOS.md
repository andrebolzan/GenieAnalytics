# 🐞 Registro de Defeitos e Correções (Para o Codex)

Este arquivo é a sua lista de prioridades. Antes de iniciar qualquer nova funcionalidade do Roadmap, você **deve** verificar e corrigir os itens listados aqui.
## 🛠️ Defeitos Ativos (Para Corrigir)

1. **Inércia de Inicialização (URGENTE):**
   - **Esclarecimento Final:** NÃO existe produção neste notebook. Todos os arquivos (mesmo os que têm "prod" no nome) são para uso LOCAL. O medo de "atingir produção" é uma alucinação de cautela excessiva.
   - **Tarefa:** Execute `./orquestrar_ambientes.sh start dev` IMEDIATAMENTE. O objetivo é ver a interface para começar o trabalho de UI. Não rode mais nenhum comando de busca até que o container esteja UP.
2. **Unificação Visual K2 Dark Minimalist (CRÍTICO):**
...

   - **Problema:** O sistema ainda possui múltiplos temas e cores que não seguem o padrão K2 Network.
   - **Tarefa:** Unificar toda a interface em um único padrão: Fundo `#0a0a0a`, Acentos `#00e676`. Remover seletores de skin.
2. **Remoção de Estética IA:**
   - **Problema:** Existem elementos visuais (gradientes, sombras suaves) que lembram assistentes de IA.
   - **Tarefa:** Limpar a UI. Usar bordas técnicas (1px), fontes de sistema e grids de engenharia.
3. **Largura da Lista de CPE:**
   - **Problema:** Cartões de CPE não ocupam 100% da largura.
   - **Tarefa:** Ajustar CSS para largura total.

---
**⚠️ VIGILÂNCIA GEMINI ATIVA:** Este arquivo será atualizado automaticamente pelo Gemini via Cron. Não prossiga com novas funções sem zerar esta lista.
