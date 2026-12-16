# Tráfego WAN/LAN em DEV

A coleta usa o cursor MongoDB da CPU, sem NBI. O intervalo padrão é 50 minutos
(`ANALYTICS_CPE_SAMPLE_INTERVAL_MS`, mínimo 60000 ms). Cada direção precisa de
valor inteiro sem perda de precisão e timestamp próprio dentro dos dois últimos
intervalos. O PostgreSQL deduplica por SN, instante, rede, caminho e direção.
A limpeza usa `ANALYTICS_CPE_SAMPLE_RETENTION_DAYS` (30 dias por padrão).

## Seleção por rede

1. TR-181 Device.IP.Interface.i.Stats conforme `ANALYTICS_TRAFFIC_IP_PROFILES`
   (lista JSON, vazia por padrão). Exemplo sintético
   `[{"manufacturer":"Teste","model":"A","wan":3,"lan":1}]`.
   Usar correspondência exata de Manufacturer e ProductClass, índices positivos
   distintos e apenas interfaces confirmadas. Nenhum modelo real foi homologado.
2. WAN TR-098 WANDevice.1.WANCommonInterfaceConfig.TotalBytesReceived/Sent.
3. TR-181 Device.Ethernet.Interface.1–8.Stats.BytesReceived/Sent com Upstream
   explícito (verdadeiro para WAN, falso para LAN).
4. TR-098 LANDevice.1.LANEthernetInterfaceConfig.1–8.Stats ou WANDevice.1.
   WANConnectionDevice.1 com WANIPConnection e depois WANPPPConnection
   (instâncias 1–8, Stats.EthernetBytesReceived/Sent).

A primeira camada válida por rede prevalece. Portas distintas aparecem em separado.
Queda de contador ou uptime inicia nova base. Voltas completas entre leituras
que deixam o contador maior são indetectáveis. A taxa pode ficar subestimada.

## Consulta

`GET /analytics/api/cpes/:id/traffic?hours=24` usa sessão e SN único.
Aceita 1–720 horas inteiras. Retorna até 5000 leituras recentes em items e
indica corte em truncated. bytes e delta são strings decimais. bps é a média
em bits/s entre leituras da mesma série dentro da janela. A primeira leitura
e os resets têm delta e bps nulos.

Teste isolado com `node --test backend/test/traffic.test.mjs`.
Integração com bancos e validação visual permanecem pendentes.
