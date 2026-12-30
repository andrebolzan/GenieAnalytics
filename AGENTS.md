# Regras de manutenção

- Trabalhe no único repositório GenieAnalytics, na branch principal `main`. Não crie branches sem autorização do proprietário. Reserve tags para releases homologadas.
- Mantenha uma única API em `backend` e um único frontend em `frontend`. O pacote `map-ui` é um componente da interface. Não crie implementações paralelas sem autorização nem duplique arquivos, árvores de distribuição ou documentação.
- Use QA local para desenvolver e homologar. PRD é remota. Não crie outros ambientes.
- Execute Node.js, npm, builds e testes somente em Docker. Instale dependências por lockfile durante o build. Não grave dependências, builds, caches, logs, dados, credenciais ou pacotes no Nextcloud.
- Use dados sintéticos em QA, bancos isolados e NBI desligada. Nunca ligue QA a PRD. Mantenha o acesso operacional ao MongoDB somente para leitura. Não exponha segredos no histórico ou no diff.
- Mantenha uma única instância da API por banco. Proteja volumes persistentes. Não descarte histórico para resolver divergências de esquema.
- Atualize os documentos existentes junto com cada mudança e registre o que mudou no CHANGELOG. Execute `sh test/qa.sh` e as verificações específicas da alteração.
- Não faça deploy automático, push sem autorização, force push ou alteração de PRD sem autorização expressa. Não declare conclusão sem evidências de testes e verificação do estado final. Informe falhas e limites.
