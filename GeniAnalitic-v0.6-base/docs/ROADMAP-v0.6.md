# Roadmap de desenvolvimento — GenieACS Analytics v0.6

**Pré-condição:** concluir build, validação funcional e ativação da v0.5 antes de iniciar a implementação v0.6.

## Relatórios com Query Builder

- [ ] Definir o catálogo inicial de campos: dispositivos, fabricante/modelo, firmware, último inform, tasks, faults e virtual parameters.
- [ ] Criar seleção de campos, filtros, ordenação e agrupamento.
- [ ] Pré-visualizar resultados e salvar relatórios reutilizáveis por usuário.
- [ ] Exportar CSV; avaliar XLSX depois de medir volume e necessidade.
- [ ] Impor limites de duração, linhas e campos para proteger o MongoDB operacional.
- [ ] Mostrar origem e horário dos dados e manter acesso read-only.

## Redis

- [ ] Identificar endpoints/consultas candidatos e registrar latência/carga de referência.
- [ ] Definir chave, TTL, limite de memória e estratégia de invalidação.
- [ ] Tornar Redis opcional e informar estado/fallback no produto.
- [ ] Medir latência e carga depois da implementação; manter cache apenas com ganho demonstrável.

## API e frontend separados

- [ ] Separar build e execução em serviços/pacotes independentes.
- [ ] Definir e versionar o contrato da API.
- [ ] Configurar autenticação, CORS e proxy reverso sem expor segredos.
- [ ] Permitir deploy e rollback independentes.

## Empacotamento e GitHub

- [ ] Criar releases versionadas por tag.
- [ ] Criar instalador curto por HTTPS, com versão explícita, checksum, backup e rollback.
- [ ] Preservar configurações e arquivos de segredo existentes.
- [ ] Documentar arquitetura, variáveis, grants MongoDB, API, relatórios, Redis, instalação e recuperação.
- [ ] Revisar exemplos para remover dados reais e segredos.
- [ ] Confirmar o repositório e visibilidade antes de publicar código e release.

## Dados de desenvolvimento: exportação e importação

- [ ] Manter a API de produção sem rotas de exportação ou importação de fixtures.
- [ ] Fazer uma coleta inicial única por procedimento manual, fora do serviço web, com campos explicitamente permitidos.
- [ ] Anonimizar/remover MAC, serial, cliente, IP público, credenciais e identificadores sensíveis.
- [ ] Criar pacote com schema, data, contagens e checksum; transferir manualmente por SCP.
- [ ] Importar apenas no MongoDB local `genieacs_dev`, com `APP_MODE=development` e validação de destino.
- [ ] Deixar os dados locais congelados: sem sync ou refresh conectado à produção; nova carga exige reimportação manual.
- [ ] Definir `APP_MODE=production|development` no ambiente/serviço, fora da interface; produção é o padrão.
- [ ] Separar bancos `genieacs_dev` e `genieAnalytics_dev`, e limitar a rede Compose de dev ao loopback.
- [ ] Usar marcador no banco só para validar o modo, nunca para habilitar development. Se o modo e o banco divergirem, falhar fechado.
- [ ] Em modo `production`, não registrar nem servir ferramentas/rotas de fixture.
- [ ] Preferir dados sintéticos quando anonimizar prejudicar os cenários de teste.

## Critérios para release

- Todos os testes e builds passam no Compose e no ambiente de homologação.
- Os relatórios não executam escrita no MongoDB operacional e respeitam limites definidos.
- O produto continua funcional sem Redis.
- API e frontend podem ser atualizados e revertidos independentemente.
- O instalador verifica pacote e backup antes de alterar o ambiente.
- Documentação permite instalação e recuperação por outra pessoa.
