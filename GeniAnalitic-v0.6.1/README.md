# GenieACS Analytics v0.6.1 — pacote de produção

Atualização do dashboard administrativo v0.5 com identificação e validação explícita do modo de execução. Esta versão **não** implementa Query Builder, Redis, separação de frontend/API nem exportação/importação de dados.

## Controle do modo

- `APP_MODE` aceita `production` ou `development`; se omitido, assume `production`.
- O modo vem do ambiente do serviço e não pode ser alterado na tela de administração.
- O banco administrativo guarda um marcador de modo. Ele só confirma que o processo está usando o banco esperado; divergência interrompe a inicialização.
- Em `production`, bancos com sufixo `_dev` são recusados.
- Em `development`, os bancos operacionais e administrativo precisam terminar em `_dev`, e conexões MongoDB externas são bloqueadas.
- Não há rotas de exportação ou importação de fixtures. A API de produção não expõe essa função.

## Dados de desenvolvimento

A v0.6.1 não sincroniza dados com produção. A simulação local do pacote de desenvolvimento usa MongoDB separado e registros fictícios estáticos. A futura carga real de dev será um procedimento manual, único e anonimizado, importado localmente em `genieacs_dev`; atualizações serão explícitas.

## Instalação em produção

Copie o ZIP para `/root/dashACS`, extraia e rode como root:

```bash
cd /root/dashACS
unzip -o genieacs-analytics-v0.6.1.zip
cd GeniAnalitic-v0.6.1
bash instalar-v061.sh
```

O instalador faz backup em `/root/dashACS/backups`, preserva os arquivos de ambiente, compila usando as dependências já instaladas e verifica interface e saúde via `curl` antes de concluir. Em caso de falha, restaura frontend, backend e build anteriores.

## Conta inicial

Se o bootstrap do administrador ainda não tiver sido aplicado naquele banco, a conta `admin` recebe a senha provisória `mudar@123` e precisa trocá-la no primeiro acesso. A atualização do banco já inicializado na v0.5 preserva a senha atual.

## Bancos operacionais

Use credenciais read-only para `MONGODB_URI` e `MONGODB_URI_2`. O Analytics não escreve nos bancos operacionais. O modo de execução e o database usado são exibidos na tela Sobre para administradores.
