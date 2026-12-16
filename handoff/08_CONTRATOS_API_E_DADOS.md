# 08 - Contratos API e Dados

## 📡 Endpoints do Backend (Base: `/analytics/api`)

### Autenticação
- `POST /auth/login`: Inicia sessão (necessário `username` e `password`).
- `GET /auth/session`: Verifica estado da sessão atual.
- `POST /auth/logout`: Encerra a sessão.

### Inventário (CPEs)
- `GET /cpe`: Lista paginada de CPEs (filtros: `manufacturer`, `model`, `serial`).
- `GET /cpes/:id`: Detalhe completo de uma CPE (incluindo guias técnicos).
- `GET /cpes/:id/history`: Histórico de ciclo de vida (eventos).
- `GET /cpes/:id/diff`: Histórico de alterações de configuração (7 dias).
- `GET /cpes/:id/wifi-analysis`: Dados do WiFi Analyzer (Canais + Site Survey).

### Dashboards e KPIs
- `GET /dashboard/summary`: Dados agregados para os cards do painel principal.
- `GET /admin/system-metrics`: Saúde do servidor (CPU/RAM/Disk).

## 📊 Regras de Dados (TR-181 / TR-098)
- **Identidade:** Extraída de `Device.DeviceInfo.SerialNumber` ou `InternetGatewayDevice.DeviceInfo.SerialNumber`.
- **CPU:** Mapeado de `Device.DeviceInfo.ProcessStatus.CPUUsage`.
- **WiFi:** Canais extraídos de `Device.WiFi.Radio.{i}.Channel`. Site Survey de `Device.WiFi.NeighboringWiFiDiagnostic.Result.{i}.`.
- **Login:** Busca recursiva por campos `Username` em objetos `WANPPPConnection` ou `Interface.1.IPv4`.

## 💾 Persistência
- **Snapshots:** Salvos no PostgreSQL `cpe_snapshots` como JSONB para flexibilidade.
- **Diferenciais (Diff):** Calculados em tempo de execução ou salvos em `cpe_changes` durante a coleta.
