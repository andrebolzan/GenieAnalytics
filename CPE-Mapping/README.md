# Catálogo de mapeamento de CPEs

Este diretório guarda os caminhos de parâmetros GenieACS/TR-069 confirmados para cada combinação de fabricante, modelo e firmware. O arquivo [cpe-mappings.json](./cpe-mappings.json) é o catálogo JSON para consulta e download.

O catálogo começa sem modelos. Nenhum caminho de parâmetro deve ser inferido de outro fabricante, modelo ou firmware. Registre somente paths observados na árvore de parâmetros da CPE correspondente.

## Campos de cada mapeamento

- `manufacturer`, `model` e `firmware`: identificação exata da CPE e da versão analisada.
- `homologated`: `true` somente após validação funcional documentada.
- `homologation`: estado, evidência e data de validação.
- `tags`: paths de parâmetros organizados por área. Cada valor é uma lista ordenada de paths TR-069 completos; use mais de um path quando houver fallback comprovado.

As áreas iniciais são:

- `device`: fabricante, modelo, número de série e firmware.
- `wifi`: rádios, banda, SSID, estado, canal, segurança, clientes e sinal.
- `wan`: estado e tipo de conexão, endereços IPv4/IPv6, MAC e contadores de tráfego.
- `dns`: modo, servidores e estado.
- `lan`: interfaces e endereços locais.
- `dhcp`: estado do servidor e concessões, quando disponíveis no modelo.

Use lista vazia quando um campo não tiver path confirmado. Não use valor de exemplo como se fosse um mapeamento real.

### Formato de um registro

Este bloco define o formato; não é um mapeamento de CPE:

```json
{
  "manufacturer": "valor exato informado pela CPE",
  "model": "modelo exato",
  "firmware": "versão exata",
  "homologated": false,
  "homologation": {
    "status": "pending",
    "evidence": null,
    "validatedAt": null
  },
  "tags": {
    "device": {
      "manufacturer": [],
      "model": [],
      "serialNumber": [],
      "firmware": []
    },
    "wifi": {
      "radios": [
        {
          "band": "2.4GHz",
          "ssid": [],
          "enabled": [],
          "channel": [],
          "security": [],
          "clients": [],
          "signal": []
        }
      ]
    },
    "wan": {
      "status": [],
      "connectionType": [],
      "ipv4": [],
      "ipv6": [],
      "macAddress": [],
      "rxBytes": [],
      "txBytes": []
    },
    "dns": { "mode": [], "servers": [], "status": [] },
    "lan": { "interfaces": [] },
    "dhcp": { "enabled": [], "leases": [] }
  }
}
```

## Como adicionar um modelo

1. Consulte no GenieACS uma CPE real do fabricante, modelo e firmware exatos.
2. Confirme cada path na árvore de parâmetros e anote a evidência usada.
3. Adicione ao JSON um registro para essa combinação exata.
4. Mantenha `homologated` como `false` e o estado `pending` enquanto os testes de leitura não tiverem sido concluídos.
5. Marque como homologada somente depois de confirmar que os paths retornam os valores esperados. Registre evidência e data.
6. Revise duplicatas pela chave `manufacturer + model + firmware`.

## Download

No GitHub, abra [`cpe-mappings.json`](./cpe-mappings.json) e use **Raw** ou **Download**. O conteúdo é JSON válido e pode ser importado por ferramentas que consumam este catálogo.

O arquivo está vazio até que existam mapeamentos observados e homologados para incluir. Ele não contém dados inventados de CPEs.
