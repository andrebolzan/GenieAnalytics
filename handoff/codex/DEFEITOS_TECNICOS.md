# Defeitos técnicos e evidências

Severidade descreve risco para retomar; nenhum item foi corrigido nesta missão.

## Bloqueios do notebook

1. **Node e npm não estão instalados/disponíveis no PATH.** Evidência: `node --version` e `npm --version` retornaram `command not found`. `backend/node_modules` existe, `frontend/node_modules` não existe. Não é possível compilar ou executar os scripts de teste daqui.
2. **Docker daemon inacessível.** `docker ps --format ...` retornou `permission denied` no socket `/var/run/docker.sock`. `ss -ltn` não mostrou listeners. A lista de containers permanece desconhecida; não declarar ambiente Docker parado.

## Scripts e risco operacional

3. **Scripts `start-dev`/`stop-dev` apontam para produção.** Evidência: `scripts/automation/start-dev.sh:9` executa `docker compose -f docker-compose.prod.yml up -d`; `stop-dev.sh:9` executa `down` nesse mesmo Compose. Não usar como comandos de desenvolvimento ou teste. O nome do script não corresponde ao alvo.
4. **Empacotador não exclui `.env`.** Evidência: `scripts/automation/package-release.sh:12` exclui `.git`, `node_modules` e `*.tar.gz`, mas cria tar de `.` e não exclui `.env`. Um `.env` local existe neste workspace (presença verificada; conteúdo não lido). Não executar o empacotador até corrigir/testar a lista de exclusões e conferir o tar sem revelar valores.
5. **Compose de desenvolvimento contém credenciais de demonstração hardcoded.** `docker-compose.yml` declara bancos/users de seed e valores locais. Não usar em produção nem copiar os valores para documentos. Arquivos de desenvolvimento e de produção precisam ser tratados separadamente.
6. **Scripts de automação não são prova de sucesso.** `scripts/automation/test-dev.sh` executa `node --check` e `npm run lint`, não teste de integração; `project.json` declara `npm test`, mas a raiz não tem `package.json` nem script `test`.
7. **Vite não configura proxy de API.** `frontend/vite.config.ts` configura somente plugin e `base: '/analytics/'`; chamadas relativas `/analytics/api/...` não têm proxy de desenvolvimento no arquivo. `npm run dev` isolado não foi demonstrado como stack funcional.

## Divergência de documentação

8. **Contratos de API desatualizados no handoff do Gemini.** `handoff/08_CONTRATOS_API_E_DADOS.md` lista `GET /cpe` e `/dashboard/summary`; as rotas atuais de `backend/src/server.mjs` incluem `/inventory/:kind`, `/overview`, `/distribution`, `/cpes/:id`, `/cpes/:id/timeline`, `/cpes/:id/reboots`, `/cpes/wifi-summary` e `/cpes/firmware-compliance`. Atualizar o documento só depois de validar contratos reais.
9. **Backlog/status do Gemini não reflete toda a fonte atual.** O estado atual contém tabelas e UI de uptime/reboots e timeline, apesar de esses itens estarem marcados como pendentes em `handoff/02_ESTADO_ATUAL.md`/`handoff/04_BACKLOG_PRIORIZADO.md`. Não marque como aprovado sem runtime.
10. **Validação visual da versão atual não existe nesta evidência.** Capturas em `docs/screenshots/v0.9.0/` estão presentes no repo, mas não foram geradas/inspecionadas durante esta missão. Há reclamações anteriores do operador sobre lista de CPE, distribuição da ficha, janelas/modais e navegação; a presença de CSS ou handler de clique não comprova correção.

## Limitações dos indicadores no código

11. **Reboot sem causa.** A detecção compara uptime do mesmo caminho em amostras recentes; `cpe_reboot_events` não grava causa informada pelo GenieACS. Eventos perdidos se o contador voltar a superar o uptime anterior antes da próxima amostra não são reconstruídos.
12. **RSSI entre fabricantes.** O KPI global inclui apenas `-100..-1` e marca `<= -71` como sinal fraco. Isso evita converter percentuais positivos, mas precisa de validação por modelo/caminho. Não interpretar a média como cobertura de todo o parque.
13. **Conformidade de firmware textual.** A versão recomendada é comparada por igualdade exata; diferenças de espaço/capitalização/formato podem produzir “não conforme”. A recomendação depende de preenchimento manual em Administração. Não há política do provedor pré-carregada.
14. **Vizinho não é topologia.** A implementação de vizinhos deriva de hosts/DHCP e AssociatedDevice; não prova LLDP nem caminho físico.
15. **Resumo Home acoplado às APIs.** `loadDashboard()` aguarda Promise.all de vários endpoints. Se um resumo novo falhar, o dashboard inteiro pode cair na mensagem de erro. Esse comportamento merece teste/decisão de UX.

## Referências rápidas

- Rotas atuais: `backend/src/server.mjs`.
- Tabelas e agregações: `backend/src/history.mjs`.
- Comandos de automação: `scripts/automation/*.sh`.
- Restrições e fatos de ambiente: [`AMBIENTE_DEV.md`](AMBIENTE_DEV.md).
