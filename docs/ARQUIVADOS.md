# Identificação e arquivamento de CPEs

## Uso

1. Na interface principal, abra Administração → Usuários. Atribua o perfil de dispositivos Redes ou Gerência à conta autorizada. Contas novas e migradas começam como Atendimento, inclusive administradores. O perfil operacional da tela apenas seleciona a apresentação.
2. Em Dispositivos, abra a ficha e escolha Mapa de IDs. Confira serial, ID do GenieACS, ID gravado pelo coletor, MAC, IP WAN, login e vínculos anteriores. O IP WAN e o login podem mudar.
3. Selecione Arquivar e confira o serial. Cancelar não modifica o cadastro. Depois da confirmação, consulte Dispositivos → Arquivados. A ficha exibe o horário e o responsável. Não há botão de restauração nesta prévia.

## Persistência e limites

O perfil de dispositivos fica em app_users.device_profile. O servidor verifica a permissão em cada operação protegida. O perfil de administração controla a atribuição. As permissões de mapa geográfico são independentes.

cpe_archives contém uma linha por SN com archived_at, archived_by, inventory e views. O JSON guarda a linha da lista e o resultado das guias no momento do arquivamento. Preserva os períodos disponíveis na interface, sujeitos aos limites de cada consulta. Uma falha ao carregar uma guia cancela o arquivamento. As consultas da ficha são sequenciais e não constituem uma transação distribuída com o MongoDB.

A coleta e a importação de endereços ignoram os seriais arquivados. O histórico operacional anterior continua sujeito à retenção original. O arquivo separado permanece sem expurgo automático. O Analytics não exclui o documento do GenieACS nem interrompe a comunicação do equipamento. O evento automático de ausência prolongada no ciclo de vida é independente do arquivamento manual.

O bloqueio entre coleta e arquivamento é local ao processo. A implantação prevista possui uma instância de API por banco. Antes de usar múltiplas réplicas, implementar coordenação entre processos. Validar consumo de armazenamento com históricos grandes e definir política de retenção antes da homologação.

## Rotas relativas a /analytics/api/

| Método e recurso | Finalidade |
|---|---|
| PUT admin/users/:username/device-profile | Atribuir atendimento, redes ou gerencia à conta |
| GET cpes/:id/ids | Consultar identificadores do SN autorizado |
| POST cpes/:id/archive | Arquivar com o campo confirm igual ao SN |
| GET inventory/devices?archived=1 | Pesquisar e paginar o arquivo |
| GET inventory/device-facets?archived=1 | Consultar fabricantes e modelos do arquivo |
| GET cpes/:id e guias | Servir dados congelados quando o SN estiver no arquivo |

Faça backup do PostgreSQL antes de atualizar. A inicialização adiciona a coluna de perfil e a tabela de arquivo. Verifique em uma cópia isolada o acesso de uma conta de cada perfil, a preservação do arquivo depois de reiniciar a API e o bloqueio de edições.
