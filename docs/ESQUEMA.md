# PostgreSQL · definições de history.mjs

Referência das instruções de criação e alteração. A aplicação executa também migrações de dados.

## cpe_cpu_samples

```sql
CREATE TABLE IF NOT EXISTS cpe_cpu_samples (
      id BIGSERIAL PRIMARY KEY,
      device_id TEXT NOT NULL,
      value DOUBLE PRECISION NOT NULL CHECK (value >= 0 AND value <= 100),
      parameter_path TEXT NOT NULL,
      parameter_timestamp TIMESTAMPTZ,
      collected_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
```

```sql
ALTER TABLE cpe_cpu_samples ADD COLUMN IF NOT EXISTS legacy_mongo_id TEXT;
```

```sql
CREATE UNIQUE INDEX IF NOT EXISTS cpe_cpu_samples_legacy_mongo_id_idx ON cpe_cpu_samples (legacy_mongo_id) WHERE legacy_mongo_id IS NOT NULL;
```

```sql
CREATE INDEX IF NOT EXISTS cpe_cpu_samples_device_time_idx ON cpe_cpu_samples (device_id, collected_at DESC);
```

## cpe_locations

```sql
CREATE TABLE IF NOT EXISTS cpe_locations (
      device_id TEXT PRIMARY KEY,
      cep TEXT NOT NULL,
      street TEXT NOT NULL DEFAULT '',
      complement TEXT NOT NULL DEFAULT '',
      neighborhood TEXT NOT NULL DEFAULT '',
      city TEXT NOT NULL DEFAULT '',
      state CHAR(2) NOT NULL DEFAULT '',
      latitude DOUBLE PRECISION CHECK (latitude >= -90 AND latitude <= 90),
      longitude DOUBLE PRECISION CHECK (longitude >= -180 AND longitude <= 180),
      updated_by TEXT NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
```

```sql
ALTER TABLE cpe_locations ADD COLUMN IF NOT EXISTS source TEXT NOT NULL DEFAULT 'legacy';
```

```sql
ALTER TABLE cpe_locations ADD COLUMN IF NOT EXISTS import_login TEXT;
```

```sql
ALTER TABLE cpe_locations ADD COLUMN IF NOT EXISTS estimated BOOLEAN NOT NULL DEFAULT FALSE;
```

```sql
ALTER TABLE cpe_locations ALTER COLUMN latitude DROP NOT NULL, ALTER COLUMN longitude DROP NOT NULL;
```

```sql
DO $$ BEGIN
    IF NOT EXISTS (SELECT FROM pg_constraint WHERE conrelid='cpe_locations'::regclass AND conname='location_pair') THEN
      ALTER TABLE cpe_locations ADD CONSTRAINT location_pair CHECK ((latitude IS NULL) = (longitude IS NULL));
    END IF;
  END $$;
```

## cpe_list_profiles

```sql
CREATE TABLE IF NOT EXISTS cpe_list_profiles (
      username TEXT PRIMARY KEY,
      preferences JSONB NOT NULL DEFAULT '{}'::jsonb,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
```

## cpe_traffic_samples

```sql
CREATE TABLE IF NOT EXISTS cpe_traffic_samples (
    sn TEXT NOT NULL, sampled_at TIMESTAMPTZ NOT NULL, network TEXT NOT NULL,
    source TEXT NOT NULL, direction TEXT NOT NULL, bytes NUMERIC(20,0) NOT NULL, uptime BIGINT,
    PRIMARY KEY(sn, sampled_at, network, source, direction));
```

```sql
CREATE INDEX IF NOT EXISTS cpe_traffic_age ON cpe_traffic_samples(sampled_at);
```

## app_users

```sql
CREATE TABLE IF NOT EXISTS app_users (username TEXT PRIMARY KEY,salt TEXT NOT NULL,password_hash TEXT NOT NULL,role TEXT NOT NULL CHECK (role IN ('admin','viewer')),active BOOLEAN NOT NULL DEFAULT TRUE,must_change_password BOOLEAN NOT NULL DEFAULT TRUE,created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),created_by TEXT,updated_at TIMESTAMPTZ,updated_by TEXT,password_changed_at TIMESTAMPTZ);
```

```sql
ALTER TABLE app_users ADD COLUMN IF NOT EXISTS device_profile TEXT NOT NULL DEFAULT 'atendimento' CHECK (device_profile IN ('atendimento','redes','gerencia'));
```

## cpe_archives

```sql
CREATE TABLE IF NOT EXISTS cpe_archives (sn TEXT PRIMARY KEY,archived_by TEXT NOT NULL,archived_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),inventory JSONB NOT NULL,views JSONB NOT NULL);
```

## app_settings

```sql
CREATE TABLE IF NOT EXISTS app_settings (setting_key TEXT PRIMARY KEY,value JSONB NOT NULL,updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),updated_by TEXT);
```

## mongo_connections

```sql
CREATE TABLE IF NOT EXISTS mongo_connections (id TEXT PRIMARY KEY,name TEXT NOT NULL,database_name TEXT NOT NULL,uri_encrypted JSONB NOT NULL,source TEXT NOT NULL DEFAULT 'saved',env_key TEXT UNIQUE,active BOOLEAN NOT NULL DEFAULT FALSE,created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),updated_at TIMESTAMPTZ,updated_by TEXT);
```

## app_migrations

```sql
CREATE TABLE IF NOT EXISTS app_migrations (migration_key TEXT PRIMARY KEY,applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),details JSONB NOT NULL DEFAULT '{}'::jsonb);
```

## cpe_current_state

```sql
CREATE TABLE IF NOT EXISTS cpe_current_state (sn TEXT PRIMARY KEY,genieacs_id TEXT NOT NULL,manufacturer TEXT,model TEXT,firmware TEXT,hardware TEXT,mac TEXT,login_value TEXT,login_path TEXT,wan_ip TEXT,last_inform TIMESTAMPTZ,online BOOLEAN,in_inventory BOOLEAN NOT NULL DEFAULT TRUE,current_fields JSONB NOT NULL,observed_at TIMESTAMPTZ NOT NULL DEFAULT NOW());
```

```sql
ALTER TABLE cpe_current_state ADD COLUMN IF NOT EXISTS in_inventory BOOLEAN NOT NULL DEFAULT TRUE;
```

```sql
CREATE UNIQUE INDEX IF NOT EXISTS cpe_current_state_genieacs_id_idx ON cpe_current_state (genieacs_id);
```

## cpe_snapshots

```sql
CREATE TABLE IF NOT EXISTS cpe_snapshots (id BIGSERIAL PRIMARY KEY,sn TEXT NOT NULL,captured_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),fields JSONB NOT NULL);
```

```sql
CREATE INDEX IF NOT EXISTS cpe_snapshots_sn_time_idx ON cpe_snapshots (sn,captured_at DESC);
```

```sql
CREATE INDEX IF NOT EXISTS cpe_snapshots_time_idx ON cpe_snapshots (captured_at);
```

## cpe_changes

```sql
CREATE TABLE IF NOT EXISTS cpe_changes (id BIGSERIAL PRIMARY KEY,sn TEXT NOT NULL,changed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),field_path TEXT NOT NULL,category TEXT NOT NULL,old_value JSONB,new_value JSONB);
```

```sql
CREATE INDEX IF NOT EXISTS cpe_changes_sn_time_idx ON cpe_changes (sn,changed_at DESC);
```

```sql
CREATE INDEX IF NOT EXISTS cpe_changes_time_idx ON cpe_changes (changed_at);
```

## cpe_lifecycle_events

```sql
CREATE TABLE IF NOT EXISTS cpe_lifecycle_events (id BIGSERIAL PRIMARY KEY,sn TEXT NOT NULL,event_type TEXT NOT NULL,occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),details JSONB NOT NULL DEFAULT '{}'::jsonb);
```

```sql
CREATE INDEX IF NOT EXISTS cpe_lifecycle_sn_time_idx ON cpe_lifecycle_events (sn,occurred_at DESC);
```

## cpe_uptime_state

```sql
CREATE TABLE IF NOT EXISTS cpe_uptime_state (sn TEXT PRIMARY KEY,uptime_seconds BIGINT NOT NULL CHECK (uptime_seconds >= 0),parameter_path TEXT NOT NULL,sampled_at TIMESTAMPTZ NOT NULL);
```

## cpe_reboot_events

```sql
CREATE TABLE IF NOT EXISTS cpe_reboot_events (id BIGSERIAL PRIMARY KEY,sn TEXT NOT NULL,detected_at TIMESTAMPTZ NOT NULL,previous_uptime_seconds BIGINT NOT NULL,uptime_seconds BIGINT NOT NULL,dropped_seconds BIGINT NOT NULL,parameter_path TEXT NOT NULL);
```

```sql
ALTER TABLE cpe_reboot_events ADD COLUMN IF NOT EXISTS reported_reason TEXT;
```

```sql
CREATE INDEX IF NOT EXISTS cpe_reboot_events_sn_time_idx ON cpe_reboot_events (sn,detected_at DESC);
```

```sql
CREATE INDEX IF NOT EXISTS cpe_reboot_events_time_idx ON cpe_reboot_events (detected_at DESC);
```

## cpe_login_history

```sql
CREATE TABLE IF NOT EXISTS cpe_login_history (id BIGSERIAL PRIMARY KEY,sn TEXT NOT NULL,login_type TEXT NOT NULL,login_value TEXT NOT NULL,source_path TEXT NOT NULL,first_seen TIMESTAMPTZ NOT NULL DEFAULT NOW(),last_seen TIMESTAMPTZ NOT NULL DEFAULT NOW(),UNIQUE(sn,login_type,login_value));
```

```sql
CREATE INDEX IF NOT EXISTS cpe_login_history_sn_time_idx ON cpe_login_history (sn,last_seen DESC);
```

## cpe_identity_history

```sql
CREATE TABLE IF NOT EXISTS cpe_identity_history (id BIGSERIAL PRIMARY KEY,sn TEXT NOT NULL,identity_type TEXT NOT NULL,identity_value TEXT NOT NULL,source_path TEXT NOT NULL,first_seen TIMESTAMPTZ NOT NULL DEFAULT NOW(),last_seen TIMESTAMPTZ NOT NULL DEFAULT NOW(),UNIQUE(sn,identity_type,identity_value));
```

## cpe_neighbors

```sql
CREATE TABLE IF NOT EXISTS cpe_neighbors (sn TEXT NOT NULL,source TEXT NOT NULL,neighbor_mac TEXT NOT NULL,ip_address TEXT,hostname TEXT,interface_type TEXT,first_seen TIMESTAMPTZ NOT NULL DEFAULT NOW(),last_seen TIMESTAMPTZ NOT NULL DEFAULT NOW(),PRIMARY KEY(sn,source,neighbor_mac));
```

```sql
ALTER TABLE cpe_neighbors ADD COLUMN IF NOT EXISTS first_seen TIMESTAMPTZ NOT NULL DEFAULT NOW();
```

```sql
CREATE INDEX IF NOT EXISTS cpe_neighbors_sn_time_idx ON cpe_neighbors (sn,last_seen DESC);
```

## cpe_wifi_clients

```sql
CREATE TABLE IF NOT EXISTS cpe_wifi_clients (sn TEXT NOT NULL,access_point TEXT NOT NULL,client_mac TEXT NOT NULL,ip_address TEXT,rssi INTEGER,downlink_rate BIGINT,uplink_rate BIGINT,first_seen TIMESTAMPTZ NOT NULL DEFAULT NOW(),last_seen TIMESTAMPTZ NOT NULL DEFAULT NOW(),PRIMARY KEY(sn,access_point,client_mac));
```

```sql
ALTER TABLE cpe_wifi_clients ADD COLUMN IF NOT EXISTS first_seen TIMESTAMPTZ NOT NULL DEFAULT NOW();
```

```sql
CREATE INDEX IF NOT EXISTS cpe_wifi_clients_sn_time_idx ON cpe_wifi_clients (sn,last_seen DESC);
```

```sql
CREATE INDEX IF NOT EXISTS cpe_wifi_clients_last_seen_idx ON cpe_wifi_clients (last_seen DESC);
```

## cpe_wifi_channel_history

```sql
CREATE TABLE IF NOT EXISTS cpe_wifi_channel_history (id BIGSERIAL PRIMARY KEY,sn TEXT NOT NULL,radio_index INTEGER NOT NULL,channel INTEGER NOT NULL,bandwidth INTEGER,is_auto BOOLEAN,is_dfs BOOLEAN,changed_at TIMESTAMPTZ NOT NULL DEFAULT NOW());
```

```sql
ALTER TABLE cpe_wifi_channel_history ADD COLUMN IF NOT EXISTS last_seen TIMESTAMPTZ;
```

```sql
CREATE INDEX IF NOT EXISTS cpe_wifi_channel_history_sn_idx ON cpe_wifi_channel_history (sn,changed_at DESC);
```

## cpe_wifi_site_survey_samples

```sql
CREATE TABLE IF NOT EXISTS cpe_wifi_site_survey_samples (id BIGSERIAL PRIMARY KEY,sn TEXT NOT NULL,ssid TEXT,bssid TEXT NOT NULL,channel INTEGER NOT NULL,bandwidth INTEGER,rssi INTEGER NOT NULL,collected_at TIMESTAMPTZ NOT NULL DEFAULT NOW());
```

```sql
CREATE INDEX IF NOT EXISTS cpe_wifi_site_survey_sn_time_idx ON cpe_wifi_site_survey_samples (sn,collected_at DESC);
```

## app_acl

```sql
CREATE TABLE IF NOT EXISTS app_acl (username TEXT NOT NULL,resource TEXT NOT NULL,can_read BOOLEAN NOT NULL DEFAULT FALSE,can_write BOOLEAN NOT NULL DEFAULT FALSE,updated_by TEXT,updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),PRIMARY KEY(username,resource));
```

## saved_reports

```sql
CREATE TABLE IF NOT EXISTS saved_reports (id TEXT PRIMARY KEY,username TEXT NOT NULL REFERENCES app_users(username) ON DELETE CASCADE,name TEXT NOT NULL,definition JSONB NOT NULL,created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),UNIQUE(username,name));
```
