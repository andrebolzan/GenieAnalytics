# GenieACS Analytics 🚀

Monitoramento, análise de ambiente e gestão do ciclo de vida de CPEs para provedores de internet.

**GenieACS Analytics** trabalha em conjunto com o GenieACS (CWMP/TR-069). Transforma o inventário dos equipamentos em indicadores para a equipe de suporte e para a gestão do parque. Ao investigar uma reclamação, o técnico pode comparar o sinal Wi-Fi, as mudanças de configuração e as reinicializações da mesma CPE pelo número de série.

**v0.21.0-preview** · [Diagrama interativo](arquitetura.html) · [Instalação](#instalação-com-docker-compose) · [Roadmap](#roadmap-de-evolução) · [Galeria](#experiência-visual)

## Versão 0.21 em validação

Consulte o [guia visual e dicionário](UIREG.html), o [fluxo dos dados](docs/DADOS.md), as [rotas da API](docs/API.md) e o [esquema PostgreSQL](docs/ESQUEMA.md).

- [Mapa de IDs e arquivamento](docs/ARQUIVADOS.md) com perfis de dispositivos definidos na conta, ficha congelada e inventário separado.
- [Importação de endereços por CSV e IXC](docs/ENDERECOS.md), prévia por lote e proteção de ajustes manuais. Confirme os campos de instalação e o serviço de CEP antes de usar.
- Mapa compartilhado com Leaflet, histórico de canais, observações de redes vizinhas, alterações DNS por 90 dias e diagnóstico de reinicializações.

Antes de atualizar, faça backup e ensaie a restauração em uma cópia isolada. A inicialização atualiza o esquema do PostgreSQL. Em Administração → Usuários, atribua explicitamente o perfil de dispositivos Redes ou Gerência às contas autorizadas. O arquivamento manual não tem opção de desfazer pela interface.

O backend e o frontend principal devem ser atualizados juntos. Mantenha a pasta map-ui ao lado de frontend. O artigo e a galeria abaixo registram também as etapas anteriores do projeto.

## 🌟 Diferenciais da versão v0.9.0-preview

- **WiFi Analyzer.** Gráficos de frequência e intensidade do sinal (RSSI) mostram a sobreposição de canais em 2,4 GHz e 5 GHz. As curvas representam as redes que a CPE reportou no *Site Survey*. A disponibilidade dos dados varia por equipamento.
- **Ciclo de vida.** O Analytics registra a primeira observação de uma CPE, identifica equipamentos sem comunicação há mais de sete dias e registra o retorno. A equipe pode investigar as ausências antes de associá-las a cancelamentos de contrato.
- **Linha do tempo.** A ficha reúne eventos e alterações por número de série. Uma queda do tempo de atividade indica uma possível reinicialização. Para saber a causa, é preciso que o equipamento forneça essa informação.
- **Dois bancos com funções distintas.** O MongoDB do GenieACS fornece o estado operacional. O PostgreSQL do Analytics preserva amostras, eventos, configurações e permissões.

## O que a v0.11.0-preview acrescenta

| Pergunta da operação | Onde procurar |
|---|---|
| Quais modelos reiniciam com mais frequência? | No painel de estabilidade, compare os modelos, as reinicializações detectadas e o percentual de CPEs com mais de 24 horas de atividade. |
| O que mudou antes da reclamação? | Na ficha da CPE, confira o histórico e compare as configurações observadas em cada coleta, inclusive DNS. |
| Há clientes com sinal fraco? | Consulte o WiFi Score, o RSSI dos dispositivos associados e as redes vizinhas disponíveis. |
| Como evoluiu o consumo de banda? | Consulte o histórico WAN e LAN calculado a partir dos contadores de tráfego enviados pelo equipamento. |
| O firmware está atualizado? | Compare o inventário com a versão recomendada configurada para cada modelo. |

### Exemplo de diagnóstico

Uma CPE volta a ficar online depois de uma reclamação de instabilidade. Abra a ficha pelo serial, confira o último *Inform* e procure uma queda de *uptime*. Em seguida, compare os horários com as mudanças de canal, firmware e IP WAN. A sequência ajuda a decidir o que investigar. Eventos entre duas coletas podem não aparecer no histórico.

## 🏗️ Arquitetura e escalabilidade

O equipamento inicia uma sessão TR-069 com a mensagem *Inform*. O serviço CWMP do GenieACS atualiza o MongoDB. O coletor do Analytics lê a coleção `devices`, identifica cada equipamento pelo serial e compara os campos selecionados com o estado anterior no PostgreSQL. Seriais ausentes ou duplicados ficam fora da coleta por equipamento.

```mermaid
flowchart LR
    CPE["CPE"] -->|Inform| CWMP["GenieACS CWMP"]
    CWMP --> Mongo[("MongoDB")]
    Mongo -->|Somente leitura| API["Analytics · API e coletor"]
    API <-->|Histórico e controle| PG[("PostgreSQL")]
    Painel["Painel web"] <-->|Nginx| API
```

Abra [arquitetura.html](arquitetura.html) no navegador ou acesse `/analytics/arquitetura.html` após a instalação. Clique nos módulos para explorar o CWMP, o serviço de arquivos (FS), a API de integração (NBI), a interface administrativa (UI) e os bancos.

- **Coleta.** O intervalo padrão é de 50 minutos. A coleta aproveita os dados que o GenieACS já recebeu, sem solicitar uma nova sessão à CPE.
- **Retenção.** As amostras de CPU ficam disponíveis por 30 dias por padrão. O histórico de alterações tem janela própria.
- **Acesso.** As permissões do mapa permitem separar consulta e edição de localizações. As contas e as permissões do Analytics ficam no PostgreSQL.
- **Capacidade.** O projeto original definiu a meta de até 5.000 CPEs por instância. A capacidade da versão atual ainda precisa ser medida com uma carga representativa, considerando o volume de parâmetros por CPE e o tempo de cada coleta.

## 🛠️ Stack tecnológica

| Camada | Tecnologia |
|---|---|
| Backend | Node.js, Fastify e drivers MongoDB e PostgreSQL |
| Interface | React, TypeScript e Vite |
| Gráficos | Apache ECharts |
| Implantação | Nginx, Docker e Docker Compose |

## Instalação com Docker Compose

Para uma instalação nova, use uma máquina com Git, Docker e Docker Compose. Tenha à mão uma conta com permissão de leitura no MongoDB do GenieACS.

```sh
git clone https://github.com/andrebolzan/GenieAnalytics.git
cd GenieAnalytics
cp .env.example .env
chmod 600 .env
```

O pacote contém três serviços. O Nginx entrega o frontend e encaminha as chamadas a `/analytics/api/` para a API na porta interna 3080. O PostgreSQL mantém o histórico e os dados administrativos no volume `history_data`. O MongoDB do GenieACS é externo.

Antes de atualizar uma instalação existente, faça backup do banco, do arquivo de configuração e da chave de configuração. Preserve o nome do projeto Compose e confira o volume e as credenciais existentes.

1. Edite o arquivo `.env` criado no passo anterior. Mantenha as credenciais fora do Git.
2. Preencha as variáveis abaixo. Para cada valor hexadecimal novo, execute `openssl rand -hex 32` separadamente.
3. Configure um proxy HTTPS no host para encaminhar `/analytics/` a `http://127.0.0.1:8080/analytics/` preservando o caminho. A sessão usa cookie Secure.
4. Inicie os serviços na raiz do repositório.

| Variável | Valor |
|---|---|
| `MONGODB_URI` | URI acessível pelo contêiner com usuário de leitura do GenieACS |
| `MONGODB_DATABASE` | Nome da base operacional, por padrão `genieacs` |
| `POSTGRES_PASSWORD` | Senha hexadecimal para a nova instalação, usada também na URI de conexão |
| `ANALYTICS_CONFIG_KEY` | Chave hexadecimal persistente para as conexões salvas |
| `ANALYTICS_INITIAL_ADMIN_PASSWORD` | Senha inicial exclusiva de 12 a 256 caracteres para o usuário `admin` |

```sh
docker compose -f docker-compose.prod.yml config --quiet
docker compose -f docker-compose.prod.yml up -d --build
docker compose -f docker-compose.prod.yml ps
curl -fsS http://127.0.0.1:8080/analytics/api/health
```

Aguarde a API ficar saudável. Acesse `/analytics/` pelo seu domínio HTTPS e altere a senha no primeiro acesso. O endpoint de saúde verifica a conexão com os dois bancos. A disponibilidade das métricas depende dos parâmetros coletados pelo GenieACS.

## Organização do projeto

- `backend/src/server.mjs` inicia a API e agenda as coletas.
- `backend/src/history.mjs` registra amostras, alterações e eventos.
- `backend/src/control.mjs` gerencia usuários, permissões e conexões.
- `frontend/src/` contém a interface principal.
- `deploy/nginx/default.conf` configura o proxy interno.

## Roadmap de evolução

| Versão | Marcos |
|---|---|
| v0.7 | Geolocalização via CEP, posições no mapa e experiências com temas. |
| v0.8 | Telemetria de CPU e histórico de 30 dias. |
| v0.9 | WiFi Analyzer e ciclo de vida das CPEs. |
| v0.11 preview | Linha do tempo, clientes LAN e Wi-Fi, mudanças de configuração e indicadores de estabilidade. |
| v0.21 preview | Identificadores, arquivo de dispositivos, endereços, diagnóstico e histórico Wi-Fi. |
| v1.0 planejada | Avaliar cache Redis, ampliar a descoberta de vizinhos via LLDP e automatizar a instalação. |

Antes de uma implantação em escala, valide a migração dos dados legados em ambiente isolado, as permissões do mapa e o tempo de coleta para o tamanho do seu parque.

## Experiência visual

As capturas originais da v0.9 mostram três propostas de navegação. A distribuição atual usa a interface principal com tema fixo. A galeria preserva a evolução visual do projeto.

### 🌌 Tema UniFi (GACS-inspired)

Visão compacta para centros de monitoramento (NOC), com navegação superior e cartões de equipamentos.

![Inventário com cartões no tema UniFi](docs/screenshots/v0.9.0/theme-unifi.png)

### 🏢 Tema NetBox

Organização em tabelas e navegação lateral para a gestão do inventário técnico.

![Tabela de equipamentos no tema NetBox](docs/screenshots/v0.9.0/theme-netbox.png)

### 🧬 Tema GAOS

Atalhos para diagnóstico, tarefas, mapa e relatórios em um painel operacional escuro.

![Painel operacional no tema GAOS](docs/screenshots/v0.9.0/theme-gaos.png)

---

Desenvolvido por **André Bolzan** · Engenharia de Redes e ISPs · [Licença](LICENSE) · [Artigo original da v0.9](https://github.com/andrebolzan/GenieAnalytics/blob/e41f56d0a2787bffe5c8c826c7cef1d877e69bf3/README.md)
