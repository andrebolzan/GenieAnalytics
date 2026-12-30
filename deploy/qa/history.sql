\set ON_ERROR_STOP on
BEGIN;
SET LOCAL TIME ZONE 'America/Sao_Paulo';
SET LOCAL statement_timeout = '120s';
DO $$
BEGIN
  IF current_database() <> 'genieanalytics_history_qa' OR current_user <> 'analytics_history'
     OR (SELECT count(*) FROM public.cpe_current_state WHERE in_inventory AND btrim(sn)<>'') <> 100
     OR EXISTS (SELECT FROM public.cpe_current_state WHERE sn NOT LIKE 'cpe-demo-%')
     OR EXISTS (SELECT FROM public.cpe_traffic_samples)
  THEN RAISE EXCEPTION 'Unexpected database, fleet or previous telemetry'; END IF;
END $$;

-- Compact, immutable reference set separate from the collector's rolling history.
CREATE SCHEMA qa_sim60;
CREATE TABLE qa_sim60.fleet AS
SELECT sn, row_number() over (order by sn)::int AS idx,
       ((row_number() over (order by sn)-1)%20+1)::int AS profile
FROM public.cpe_current_state WHERE in_inventory AND btrim(sn)<>'';
ALTER TABLE qa_sim60.fleet ADD PRIMARY KEY(sn);

CREATE TABLE qa_sim60.samples AS
WITH ticks AS (
 SELECT p AS profile, i AS tick, date_trunc('minute',now()) - (1727-i)*interval '50 minutes' AS ts,
   (i+p*19)%(215+p*13) AS age
 FROM generate_series(1,20) p CROSS JOIN generate_series(0,1727) i
), loads AS (
 SELECT *, (1+cos((extract(hour from ts)-20)*pi()/12))/2 AS peak,
   (1+sin(tick*1.327+profile))/2 AS noise
 FROM ticks
), rates AS (
 SELECT *, round(6+profile*1.4+peak*32+noise*21)::int AS cpu,
   round(28+profile+peak*11+noise*7)::int AS ram,
   round(35+profile*.6+peak*10+noise*4)::int AS temperature,
   round((-16-profile*.65-noise*1.6)::numeric,1) AS rx_dbm,
   -38-profile*2-round(noise*8)::int AS rssi,
   120+age*3000 AS uptime,
   round(375000000*(1+profile*.4+peak*33+noise*12))::bigint AS download,
   round(375000000*(.3+profile*.1+peak*6+noise*3))::bigint AS upload,
   (ARRAY[1,6,11])[1+((tick/96+profile)%3)] AS channel
 FROM loads
)
SELECT profile,tick,ts,cpu,ram,temperature,rx_dbm,rssi,uptime,channel,
  (sum(download) over w)::bigint AS down_bytes, (sum(upload) over w)::bigint AS up_bytes
FROM rates WINDOW w AS (PARTITION BY profile,tick-age ORDER BY tick);
ALTER TABLE qa_sim60.samples ADD PRIMARY KEY(profile,tick);
CREATE VIEW qa_sim60.history AS
 SELECT f.sn, f.idx, s.* FROM qa_sim60.fleet f JOIN qa_sim60.samples s USING(profile);
CREATE VIEW qa_sim60.traffic AS
 SELECT sn,ts AS sampled_at,network,'QA.SIM60.'||network AS source,direction,
   CASE WHEN (network='WAN')=(direction='RX') THEN down_bytes ELSE up_bytes END AS bytes,uptime
 FROM qa_sim60.history CROSS JOIN (VALUES ('WAN'),('LAN')) n(network)
 CROSS JOIN (VALUES ('RX'),('TX')) d(direction);

INSERT INTO public.cpe_cpu_samples(device_id,value,parameter_path,parameter_timestamp,collected_at)
 SELECT sn,cpu,'QA.SIM60.CPUUsage',ts,ts FROM qa_sim60.history ORDER BY sn,ts;
INSERT INTO public.cpe_traffic_samples(sn,sampled_at,network,source,direction,bytes,uptime)
 SELECT * FROM qa_sim60.traffic;
INSERT INTO public.cpe_reboot_events(sn,detected_at,previous_uptime_seconds,uptime_seconds,dropped_seconds,parameter_path)
 SELECT sn,ts,prev,uptime,prev-uptime,'QA.SIM60.UpTime'
 FROM (SELECT *,lag(uptime) OVER(PARTITION BY sn ORDER BY tick) prev FROM qa_sim60.history) r
 WHERE uptime<prev;
INSERT INTO public.cpe_wifi_channel_history(sn,radio_index,channel,bandwidth,is_auto,is_dfs,changed_at)
 SELECT sn,101,channel,20,true,false,ts FROM qa_sim60.history WHERE tick%96=0;
INSERT INTO public.cpe_snapshots(sn,captured_at,fields)
 SELECT sn,ts,jsonb_build_object('Identity.SerialNumber',sn,'QA.SIM60.Profile',profile,
   'QA.SIM60.RxDbm',rx_dbm,'QA.SIM60.RSSI',rssi,'QA.SIM60.Channel',channel)
 FROM qa_sim60.history WHERE tick%144 IN (0,29,58,87,116);
INSERT INTO public.cpe_changes(sn,changed_at,field_path,category,old_value,new_value)
 SELECT sn,ts,'QA.SIM60.RxDbm','device',to_jsonb(prev),to_jsonb(rx_dbm)
 FROM (SELECT *,lag(rx_dbm) over (PARTITION BY sn ORDER BY tick) prev
       FROM qa_sim60.history WHERE tick%144 IN (0,29,58,87,116)) t WHERE prev<>rx_dbm;
INSERT INTO public.cpe_wifi_site_survey_samples(sn,ssid,bssid,channel,bandwidth,rssi,collected_at)
 SELECT sn,'SIM60-'||idx||'-'||j,'02:60:00:00:'||lpad(to_hex(idx),2,'0')||':0'||j,
    CASE WHEN j=1 THEN channel ELSE 36 END, CASE WHEN j=1 THEN 20 ELSE 80 END,
    greatest(-95,rssi-j*4),ts
 FROM qa_sim60.history CROSS JOIN generate_series(1,2) j WHERE tick%144 IN (0,29,58,87,116);
INSERT INTO public.cpe_neighbors(sn,source,neighbor_mac,ip_address,hostname,interface_type,first_seen,last_seen)
 SELECT sn,'QA.SIM60','02:60:01:00:'||lpad(to_hex(idx),2,'0')||':0'||j,'192.168.1.'||(200+j),
  'SIM60-'||(ARRAY['TV','PC','Celular','Tablet'])[j],
  CASE WHEN j<=2 THEN 'Ethernet' ELSE 'WiFi' END,ts-interval '59 days',ts
 FROM qa_sim60.history CROSS JOIN generate_series(1,4) j WHERE tick=1727;
INSERT INTO public.cpe_wifi_clients(sn,access_point,client_mac,ip_address,rssi,downlink_rate,uplink_rate,first_seen,last_seen)
 SELECT sn,'1','02:60:01:00:'||lpad(to_hex(idx),2,'0')||':0'||j,'192.168.1.'||(200+j),
 rssi-j,144000,72000,ts-interval '59 days',ts
 FROM qa_sim60.history CROSS JOIN generate_series(3,4) j WHERE tick=1727;
DO $$
BEGIN
 IF (SELECT count(*) FROM public.cpe_cpu_samples WHERE parameter_path='QA.SIM60.CPUUsage')<>172800
 OR (SELECT count(*) FROM public.cpe_traffic_samples WHERE source LIKE 'QA.SIM60.%')<>691200
 OR (SELECT count(*) FROM qa_sim60.samples)<>34560
 THEN RAISE EXCEPTION 'Incomplete history'; END IF;
END $$;
COMMIT;
