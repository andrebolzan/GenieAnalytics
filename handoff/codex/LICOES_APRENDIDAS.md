# Lições aprendidas nesta transferência

1. **Use o código como evidência, mas não o confunda com funcionamento.** A documentação Gemini tem itens pendentes que já têm rota/tela no código; screenshots e compilações antigas também não substituem validação atual.
2. **Verifique alvo de scripts antes de executar.** `start-dev.sh` e `stop-dev.sh` controlam `docker-compose.prod.yml`. Não os execute como se fossem ambiente local.
3. **Inspecione arquivos de pacote antes de gerar artefato.** O tar atual inclui `.` e não exclui `.env`; `.gitignore` não impede que um comando `tar` inclua o arquivo.
4. **Não leia nem replique o `.env` para preparar handoff.** Registre apenas que existe. Use `.env.example` como lista de nomes de variáveis, sem copiar valores.
5. **Diferencie testes definidos de testes executados.** `test-dev.sh` é apenas `node --check` e lint. O notebook não tinha `node` nem `npm`; esta sessão não validou o produto.
6. **Evite alterações concorrentes nos arquivos centrais.** `backend/src/history.mjs`, `backend/src/server.mjs` e `frontend/src/CpeWorkspace.tsx` conectam schema, coleta, contratos e guias. Faça uma tarefa por vez nesses arquivos ou use branches/worktrees e coordene merges.
7. **Leia contexto exato antes de aplicar patch.** Dois patches de CSS falharam porque o contexto esperado não correspondia ao arquivo; reler a região atual resolveu sem deixar patch parcial.
8. **A ferramenta `rg` não está disponível neste notebook.** Use `grep` e `find` até instalar/substituir a ferramenta por decisão do ambiente.
9. **Não fabrique dados para preencher métricas.** RSSI, CPU, uptime, firmware e tráfego ausentes devem aparecer como sem amostra/não informado.
10. **O estado dos containers não foi verificado.** O daemon recusou acesso; processos/listeners vazios não autorizam concluir que containers não existem.
11. **Mudanças de UX precisam de critérios observáveis.** Clique presente no JSX não basta: validar URL, filtro aplicado, voltar/avançar, mobile, estado vazio e erro na instância real.
