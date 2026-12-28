// Read the archive only on the seeded DEV database. Exclude its rolling copies.
export async function hasSimulation(sql) {
  if (process.env.APP_MODE !== "development") return false;
  const [row] = await sql`SELECT current_database() = 'genieanalytics_history_dev'
    AND to_regclass('dev_sim60.history') IS NOT NULL
    AND to_regclass('dev_sim60.traffic') IS NOT NULL AS enabled`;
  return row.enabled;
}

export function simulationCpu(sql, sn, hours) {
  return sql`
    SELECT cpu AS value, 'DEV.SIM60.CPUUsage' AS "parameterPath", ts AS "parameterTimestamp",
      ts AS "collectedAt", ram, temperature, rx_dbm::float8 AS "rxDbm", rssi
    FROM dev_sim60.history WHERE sn = ${sn} AND ts >= now() - ${hours} * interval '1 hour'
    UNION ALL
    SELECT value, parameter_path, parameter_timestamp, collected_at, NULL, NULL, NULL, NULL
    FROM cpe_cpu_samples WHERE device_id = ${sn} AND parameter_path <> 'DEV.SIM60.CPUUsage'
      AND collected_at >= now() - ${hours} * interval '1 hour'
    ORDER BY "collectedAt" LIMIT 20000`;
}

export function simulationTraffic(sql, sn, hours, limit) {
  return sql`
    SELECT sampled_at, network, source, direction, bytes::text, uptime::float8
    FROM dev_sim60.traffic WHERE sn = ${sn} AND sampled_at >= now() - ${hours} * interval '1 hour'
    UNION ALL
    SELECT sampled_at, network, source, direction, bytes::text, uptime::float8
    FROM cpe_traffic_samples WHERE sn = ${sn} AND source NOT LIKE 'DEV.SIM60.%'
      AND sampled_at >= now() - ${hours} * interval '1 hour'
    ORDER BY sampled_at DESC, network, source, direction LIMIT ${limit}`;
}
