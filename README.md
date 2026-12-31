# GenieAnalytics

Painel de inventário, diagnóstico e histórico de CPEs do GenieACS. A ficha por número de série reúne telemetria, clientes, canais Wi-Fi, alterações e logins. O mapa integra endereços por CSV ou IXC.

PRD é a referência funcional. QA usa apenas dados sintéticos. A correção de ações NBI aguarda validação em PRD nos equipamentos expressamente autorizados. Para atualizar o Analytics, prepare as imagens fora de PRD conforme o [procedimento de publicação](docs/DEPLOY.md).

## Dashboards de Gerência e catálogo

O **Dashboard Geral** reúne gráficos de fabricantes, modelos e versões de firmware, atalhos para o inventário e filtro de estabilidade por fabricante. O **Dashboard de KPIs** apresenta o resultado, a população avaliada e a cobertura do inventário com serial único. Selecione fabricante ou modelo técnico, marca ou modelo comercial, plataforma, grupo ou tag. O ranking compara estabilidade, conformidade e reinicializações. Um traço indica resultado indisponível. O mapa depende da permissão de leitura.

Abra **Catálogo de equipamentos** para conferir identificações observadas. Redes e administradores podem cadastrar modelos, anexar regras com evidência de equivalência e simular o impacto antes de confirmar. Gerência tem acesso de consulta. Em **Por equipamento**, procure o serial para substituir explicitamente o modelo ou atributos herdados. Homologação e ciclo de vida são independentes. Os grupos e as tags locais podem se sobrepor. O total geral conta cada CPE uma vez.

Inventário, ficha e relatórios conservam os dados técnicos originais. O firmware é comparado pela combinação de fabricante, modelo técnico e revisão de hardware. Recomendações antigas sem revisão permanecem registradas e precisam de configuração por revisão para entrar no cálculo.

**Usuários logados** lista sessões para Redes e Gerência. Em **Administração**, gerencie contas, grupos e exceções do mapa. A página **Serviços** consulta as portas TCP de CWMP, NBI, FS e UI. Redes e administradores consultam o código dos Virtual Parameters em modo de leitura. Na ficha da CPE, **Ordenar abas** salva a preferência por usuário. Apenas leituras recentes de RSSI recebem marcador na régua.

Em **Configurações → Backups**, selecione uma pasta em `/backups`, confira os arquivos e informe a chave pública age. Guarde a identidade privada fora do servidor. Confirme uma execução manual ou ative explicitamente o agendamento diário ou semanal aos domingos. A retenção limpa arquivos do mesmo banco gerados pelo Analytics após a conclusão de um novo arquivo criptografado. Políticas anteriores ficam inativas.

## Tarefas, falhas e auditoria NBI

Administradores e Redes podem pesquisar tarefas e falhas por equipamento, consultar parâmetros sanitizados e acompanhar a fila e o histórico na aba **Operações** da ficha. A confirmação abrange até cinco itens da mesma ação. Cancelar remove uma tarefa pendente. Reprocessar libera uma tarefa com falha para o próximo contato. Limpar uma falha também pode excluir a tarefa vinculada.

Rede Local distingue dispositivos conhecidos e ativos, endereços e concessões DHCP. O analisador diferencia os canais da CPE das redes vizinhas. Arcos sem RSSI são esquemáticos.

Atendimento N1 resume contato, clientes Wi-Fi e hosts LAN. A ficha da CPE exibe canais, frequências, uptime, CPU, RAM e sensores individuais com horário de origem. O sinal óptico RX vem desativado e pode ser habilitado nas configurações da Administração.

A candidata 0.21.0-rc.9 registra cada tentativa no PostgreSQL antes do envio pela NBI. A atualização usa as migrações aditivas `nbi-operations-v1` e `equipment-catalog-v1`. QA usa dados sintéticos e bloqueia comandos reais. Um resultado indeterminado exige conferência no GenieACS antes de repetir a operação.

## Execução local

Use Git e Docker com Compose v2 e BuildKit. No diretório do repositório, execute

```sh
docker compose -f docker-compose.qa.yml up -d --build --wait
```

Abra [QA local](http://127.0.0.1:3082/analytics/). Selecione Analytics e entre com `admin` e `Analytics-QA-123`. São credenciais públicas e exclusivas da demonstração local. A primeira coleta começa cerca de dez segundos depois da inicialização da API.

Execute `sh test/qa.sh` para validar QA. A suíte utiliza containers temporários e o Compose local. Não instale dependências no host.

## Referência

- [QA, dados sintéticos e testes](docs/QA.md)
- [Arquitetura, coleta e bancos](docs/ARCHITECTURE.md)
- [API, permissões, importação e arquivo](docs/API.md)
- [Instalação, atualização e rollback](docs/DEPLOY.md)
- [Pendências de homologação](docs/ROADMAP.md)
- [Mudanças](CHANGELOG.md) e [regras do repositório](AGENTS.md)

A única branch de trabalho é `main`. O instalador é exclusivo de PRD. A versão candidata é 0.21.0-rc.9. Use o hash Git para identificar o código exato.
