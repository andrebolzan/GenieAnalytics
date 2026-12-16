# 15 - Pendencias da Migração (Duardo)

## 🏗️ Tarefas para o Primeiro Ciclo no Proxmox

Para que o projeto rode com sucesso no LXC **DUARDO**, as seguintes etapas devem ser seguidas pelos novos agentes:

1. **Validação de Rede:** Garantir que o container LXC tenha acesso ao IP do MongoDB do GenieACS real.
2. **Setup de Volumes:** Criar os diretórios persistentes para o PostgreSQL no Proxmox para evitar perda de dados em reboots do LXC.
3. **Seed do Banco de Controle:** Executar a primeira inicialização para que o `initializeControlStore` crie o usuário `admin` baseado na senha do `.env`.
4. **Capturas de Tela Iniciais:** Assim que o ambiente estiver online, atualizar a pasta `docs/screenshots/` com imagens do ambiente real (anonimizadas).
5. **Teste de Escala:** Iniciar o monitoramento de recursos do LXC para validar o comportamento do coletor com a volumetria real do provedor.
6. **Configuração de HTTPS:** Implementar certificado SSL válido no Nginx (via Certbot ou wildcard interno) para remover o aviso de segurança no painel de gerência.

## 🚩 Bloqueios Identificados
- Atualmente o build do frontend falha por instabilidade DNS no ambiente de auditoria. **Ação:** O Duardo deve possuir resolução DNS estável para o `npm install`.
