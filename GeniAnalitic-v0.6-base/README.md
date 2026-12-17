# GenieACS Analytics v0.6 — base de desenvolvimento

Este pacote é uma cópia de trabalho da base v0.5 para iniciar o próximo ciclo. Ele inclui o dashboard, administração e a simulação local Docker Compose. O código da aplicação ainda identifica e executa a versão 0.5.0.

**Não é uma release v0.6 pronta para produção.** Relatórios com Query Builder, Redis e a separação entre frontend e API continuam pendentes. O instalador de produção v0.5 foi removido deste pacote para evitar ativação acidental.

## Próximas entregas

1. Relatórios: catálogo dos dados GenieACS, construtor de consultas, filtros, agrupamentos, prévia e exportação CSV.
2. Redis: cache opcional, chaves/TTL/invalidação e fallback sem cache, medidos contra a base sem Redis.
3. Arquitetura: frontend e API em processos/pacotes separados, contrato versionado, autenticação/proxy e deploy independente.
4. Distribuição: releases versionadas no GitHub, checksum e instalador via HTTPS com backup e rollback.
5. Documentação: arquitetura, configuração, permissões de banco, operação, instalação e recuperação.
6. Dados de dev: uma carga inicial anonimizada, transferida manualmente e importada apenas numa base local de desenvolvimento. A API de produção não terá rotas de exportação/importação.

O detalhamento e os critérios estão em [docs/ROADMAP-v0.6.md](docs/ROADMAP-v0.6.md) e no histórico consolidado.

## Simulação local

```bash
docker compose up --build -d
```

Acesse `http://localhost:3080/analytics/` com `admin` / `mudar@123` e troque a senha inicial. O Compose usa dados fictícios, bancos isolados e portas limitadas ao loopback. Para apagar os dados de simulação:

```bash
docker compose down -v
```
