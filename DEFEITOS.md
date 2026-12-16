# Registro de Defeitos e Correções

Consulte este arquivo antes de iniciar trabalho do roadmap. Corrija primeiro os defeitos ativos e mova cada correção para o histórico.

## Defeitos ativos

Nenhum defeito visual ativo do escopo GAOS, NetBox e GACS após revisão estática do código. A revisão visual final das capturas fica atribuída ao Gemini/usuário.

## Corrigidos nesta rodada

1. **Tema GAOS (tema interno `current`):** a apresentação genérica foi substituída por uma interface NOC de preto absoluto e acentos neon. O dashboard recebeu classes estruturais próprias para navegação, KPIs, ciclo de vida e painéis de análise; os gráficos passaram a usar paleta, legendas e eixos compatíveis com o tema.
2. **Tema NetBox em modo escuro:** `frontend/src/v0.5-netbox.css` e os estilos finais de `DesignReset.css` agora usam superfícies grafite/azul, texto claro e controles escuros em navegação, tabelas, filtros, mapas, relatórios e telas administrativas.
3. **Cartões da lista GACS:** cada linha da lista usa uma coluna que ocupa toda a largura do inventário; os campos secundários são distribuídos dentro do cartão e se reorganizam em telas estreitas.
4. **Cor da busca por tema:** os botões de busca do GAOS, NetBox e GACS passaram a usar o acento definido pelo tema ativo.

## Histórico anterior

1. **Redirecionamento Nginx:** a configuração `deploy/nginx/default.conf` usa `$http_host` para preservar a porta de acesso, como 8030.
2. **Ciclo de vida de CPE:** `markCpesMissingFromInventory` não redefine `observed_at` ao marcar ausências, preservando a contagem de tempo offline.
3. **Estrutura de diretórios:** as configurações de infraestrutura estão em `deploy/`, com Dockerfiles em `backend/` e `frontend/`.

## Tarefas atribuídas ao Gemini

- Gerar/atualizar as capturas visuais em `docs/screenshots/` e conferir se os três temas estão claramente distintos.
- Revisar referências e inclusão das imagens no README e na documentação de release.
- Revisar `.gitignore` para garantir que `.env`, pacotes `.zip`/`.tar` e artefatos locais não sejam enviados.
- Gerenciar commits, tags e publicação no GitHub; o Codex não executa operações Git.
- Atualizar roadmap e documentação de alto nível após a revisão visual.

## Restrições do ambiente local

Durante este refinamento, não executar `docker`, scripts Python de teste ou Chromium. Fazer alterações de código em `.tsx` e `.css`; o Gemini/usuário fará a validação visual.
