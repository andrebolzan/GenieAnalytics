# Alterações

## 0.21.0-rc.2

- O painel exibe estabilidade, presença, modelos, qualidade dos dados e firmware das CPEs. A remoção do bloco de tráfego agregado preserva a ordem dos demais blocos salva no navegador.
- A ficha identifica a faixa de frequência do Wi-Fi e mantém os diagnósticos de rádio e de potência óptica.

## 0.21.0-rc.1

- Instalador único com instalação, atualização, verificação, status e rollback. A troca preserva o PostgreSQL e mantém as imagens anteriores.
- Distribuição identificada pelo commit com manifesto SHA-256. Homologação isolada com HTTPS e falha de saúde simulada.

- Consolidação da API e da interface de produção com o painel de serviços e o catálogo de parâmetros.
- Autenticação Analytics e GenieACS. Autorização de ações remotas na API, com bloqueio em QA.
- Correção dos identificadores da CPE usados pelo arquivamento e da disponibilidade das ações mostrada pela ficha.
- QA único com 100 CPEs sintéticas e PostgreSQL e MongoDB isolados. Builds Docker com Node 24.24.0, lockfiles e Nginx.
- Instalador Debian 13 com seleção segura do volume PostgreSQL existente, proxy configurável, TLS e atualização do certificado. Distribuição gerada do histórico Git.

## 0.21.0-preview

A base `4661407` incorporou perfis de acesso, mapas, históricos e arquivamento de CPEs. Consulte o histórico Git para as prévias anteriores.
