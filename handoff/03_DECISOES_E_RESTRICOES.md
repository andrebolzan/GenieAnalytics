# 03 - Decisões e Restrições

## 🏛️ Decisões Arquiteturais
1. **SN como Chave Primária:** O `_deviceId._SerialNumber` é a única âncora de identidade. Dispositivos sem SN são ignorados pelo coletor.
2. **PostgreSQL para Controle:** Abandonamos o MongoDB para dados do Analytics (migração concluída na v0.9). O PG garante integridade relacional para o ciclo de vida.
3. **Ficha sem Modal:** Decisão do Operador. A ficha da CPE deve ser uma página/guia dedicada, com navegação refletida na URL (`#/cpe/SN`).
4. **Coleta Não Invasiva:** O Analytics lê o banco do ACS, nunca envia `Connection Requests` para a CPE. A periodicidade de 50 min visa não onerar o MongoDB.

## ⛔ Restrições e Proibições
1. **Sem Escrita no ACS:** Proibido realizar qualquer operação de escrita (Update/Delete) no MongoDB do GenieACS.
2. **Ambiente de Release:** Proibido subir arquivos `.zip`, `.tar.gz`, `.env` ou pastas `node_modules` para o Git.
3. **Infraestrutura Imutável:** A estrutura de pastas `/deploy` e a localização dos Dockerfiles são finais. Não mover sem autorização arquitetural.
4. **Segurança:** Nunca usar senhas padrão `admin`, `local_root` ou similares em builds de produção.
5. **Acesso:** O painel deve ser acessível via HTTPS e rede de gerência, não limitado a `localhost`.
