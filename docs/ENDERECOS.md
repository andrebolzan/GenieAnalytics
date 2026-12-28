# Endereços de instalação · IXC e CSV

A importação fica em **Mapa → Importar endereços** para administradores. A API informa suporte com `addressImport: true` na consulta de pontos. Com uma API anterior, a interface mantém o formulário antigo e exige as coordenadas. A edição individual continua sujeita à permissão de escrita do mapa.

## Arquivo

Use texto UTF-8, até 512 KiB e 500 registros. O separador é ponto e vírgula. O cabeçalho é opcional. Cada linha deve ter duas colunas ou quatro. São aceitas aspas duplas e vírgula decimal. Cada registro deve ocupar uma única linha.

```csv
login;cep;coordenadaX;coordenadaY
cliente01;09626140;-23.65538;-46.57101
cliente02;09626-140;;
```

O exemplo é fictício. Substitua os logins pelos logins PPPoE do inventário de teste. **X é latitude e Y é longitude.** Valores parciais ou fora dos intervalos são recusados. Guarde o CEP como texto para manter zeros à esquerda.

## Configuração no processo do backend

As variáveis abaixo são entradas do servidor. Uma entrada no .env do Compose só chega ao serviço se o Compose a repassar. Mantenha os segredos fora do navegador, dos arquivos de distribuição e do repositório.

| Variável | Uso |
|---|---|
| IXC_URL | Origem HTTPS da instalação, por exemplo https://erp.example.org |
| IXC_TOKEN | Credencial completa do usuário de consulta no formato identificador:token, sem codificação prévia |
| IXC_RESOURCE | Nome do recurso, por padrão radusuarios |
| IXC_FIELD_LOGIN, IXC_FIELD_CEP | Nomes das propriedades no registro. Padrões login e cep |
| IXC_FIELD_LATITUDE, IXC_FIELD_LONGITUDE | Padrões latitude e longitude |
| IXC_FIELD_STREET, IXC_FIELD_COMPLEMENT | Padrões endereco e complemento |
| IXC_FIELD_NEIGHBORHOOD, IXC_FIELD_CITY, IXC_FIELD_STATE | Padrões bairro, cidade_nome e uf. Cidade por extenso e UF de duas letras |
| CEP_LOOKUP_URL | Opcional. URL HTTPS de consulta com o marcador literal {cep}, por exemplo https://geo.example.org/cep/{cep} |

O adaptador faz GET de leitura em /webservice/v1/{recurso} com Basic e o cabeçalho ixcsoft igual a listar. O corpo solicita uma página de 100 registros ordenados por ID. A resposta esperada contém registros e total. Cada confirmação importa apenas a página exibida. Verifique se a versão do [IXC Provedor](https://api-provedor.ixcsoft.com.br/) e o proxy aceitam GET com corpo JSON. O mapeamento usa propriedades simples do mesmo registro. Se a instalação exigir junções entre contratos, clientes e logins, configure uma origem que entregue os dados de instalação consolidados. Não substitua o endereço de instalação pelo de cobrança.

O serviço de CEP recebe somente o CEP no caminho. O retorno deve incluir o mesmo cep e pode incluir street, neighborhood, city, state e location.coordinates com latitude e longitude em graus decimais. O backend também aceita latitude e longitude diretamente na raiz. Consultas repetidas no lote usam cache em memória. Após 20 segundos, o backend deixa de iniciar novas consultas externas de CEP para a prévia. Sem serviço configurado, em caso de falha ou sem posição disponível, o endereço é criado com latitude e longitude nulas. Se houver uma posição anterior da mesma origem, login e CEP, ela é preservada. Uma estimativa de CEP não identifica uma casa.

## Fluxo e integridade

1. POST /analytics/api/admin/locations/preview recebe {"source":"ixc","page":1} ou {"source":"csv","csv":"cliente01;09626140;;"}. O campo opcional replaceSimulated só permite substituir cadastros legacy com complemento iniciado por SIMULADO.
2. Comparar o login com os valores atuais de VirtualParameters.vLoginPPPoE e dos parâmetros Username PPP configurados na projeção do coletor. A leitura usa somente esses campos e o serial do MongoDB. Não consultar o histórico de logins para escolher o alvo. Rejeitar ambiguidades e repetições no mesmo lote.
3. Revisar os registros antes de confirmar. A prévia em memória vale cinco minutos, pertence ao administrador e à conexão consultada e é substituída pela prévia seguinte. Em múltiplas instâncias, as duas requisições precisam chegar ao mesmo processo.
4. POST /analytics/api/admin/locations/apply recebe apenas o token devolvido na prévia. O servidor revalida o vínculo, usa o SN como device_id e grava as linhas prontas em uma transação. Alterações concorrentes no destino invalidam o lote.
5. Em Pendentes de posição, selecione a CPE, complete o endereço e clique no mapa. Salvar troca a origem para manual e impede que a próxima importação sobrescreva o ponto. Confirme também as posições aproximadas. A origem e o autor da última gravação não substituem a trilha de auditoria.

## Migração da prévia

A inicialização de history.mjs adiciona source, import_login e estimated em cpe_locations. Registros anteriores recebem legacy. Latitude e longitude passam a aceitar ausência conjunta, com a restrição location_pair. Antes de implantar, valide a migração e a restauração em cópia isolada. Uma versão antiga do backend pode interpretar coordenadas nulas como zero.

Para conferir localmente, execute `node backend/test/address-import.test.mjs` e `npm --prefix validation/v02 test` em GenieAnalytics. Os testes usam dados artificiais. O roteiro de navegador encontra-se em validation/v02/maps.mjs.
