# 13 - Segurança e Privacidade

## 🛡️ Proteção de Dados
O GenieACS Analytics lida com dados sensíveis de assinantes (IPs, MACs, Logins).

1. **Somente Leitura (Read-Only):** O acesso ao banco do ACS deve ser estritamente read-only. O usuário de banco configurado no `.env` não deve ter permissões de escrita.
2. **Criptografia de Credenciais:** As URIs de conexão armazenadas no banco de controle (PostgreSQL) são criptografadas usando a chave `ANALYTICS_CONFIG_KEY`.
3. **Filtro de Diffs:** O motor de histórico (`history.mjs`) deve filtrar campos sensíveis (SSID, Senhas, Segredos) antes de persistir alterações de configuração.
4. **Isolamento de API:** O backend não deve expor a porta `3080` diretamente para a internet. Todo acesso deve passar pelo Nginx (porta 80/443).

## 🕵️ Privacidade de Localização
- **Regra de Contrato:** Um ponto no mapa só deve ser visível para usuários que possuam permissão sobre aquele contrato/assinante específico.
- **Implementação:** Utilizar o sistema de ACL (`app_acl`) para filtrar payloads de coordenadas na API.

## 🔑 Gestão de Segredos
- Nunca commitar arquivos `.env`.
- Senhas iniciais devem ser alteradas no primeiro login.
- O script `instalar-v0.9-prod.sh` força a criação de segredos fortes e randômicos.
