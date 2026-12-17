# Painéis DEV/QA

No diretório frontend, com Node 22.13+ e dependências do projeto disponíveis, execute:

```sh
npm run qa:seed
npm run qa
```

Abra `/analytics/` no endereço local informado pelo Vite. Para simular um leitor sem acesso ao mapa, use `npm run qa:restricted` no lugar de `npm run qa`. O perfil comum permite consultar o mapa. Ambos rejeitam escrita. A grade local substitui as imagens externas. A ACL é uma simulação para a interface, sem validar a autorização do backend.

O seed grava `qa/base.json` ignorado pelo Git. O servidor lê o arquivo ao iniciar. Reexecutar o seed substitui apenas essa base. A referência padrão é 16/12/2026 às 15h UTC. Para escolher outra referência, use por exemplo `node qa/seed.mjs 2027-01-10T12:00:00Z` e reinicie o Vite. Para testar sem servidor, execute `node --test qa/qa.test.mjs`.

## Conferência

- Dashboard e inventário com 5 fabricantes, 10 modelos, 30 versões, 70 online, 15 offline, 10 abandonadas e 5 arquivadas. RMA agrupa 13 equipamentos também presentes em seus fabricantes.
- Busque QA0001 para TR-181, IPv6, dois rádios e telemetria completa. Na ficha, alterne entre 24 horas, 7 e 30 dias até o último Inform. QA0002 usa TR-098 sem temperatura, IPv6 ou RSSI. QA0010 só tem Ethernet. QA0099 está arquivada e em RMA.
- Os prefixos MAC locais são fictícios e identificam fabricantes simulados. Os endereços WAN usam faixas de documentação.

A configuração isolada atende às leituras dos painéis de CPE. A nota Wi-Fi usa a mesma função de cálculo do backend em `backend/src/wifi-score.mjs`, com observações simuladas. A demonstração dispensa o servidor da API, ACS, PostgreSQL e MongoDB. Relatórios, administração, métricas do host e persistência de preferências não fazem parte da simulação. O comando dev habitual continua com a configuração original.

### Diagnóstico da CPE

- Em `#/cpe/QA0001/overview`, confira a nota 66/100, sinal 63/100 e canal 70/100. Em QA0002, apenas o canal tem nota.
- Em `#/cpe/QA0001/timeline`, selecione Wi-Fi. Devem aparecer dois registros dos cinco disponíveis. A janela inclui os sete dias anteriores à data da base.
- Em `#/cpe/QA0099/timeline`, confira o aviso de ausência de eventos recentes.
