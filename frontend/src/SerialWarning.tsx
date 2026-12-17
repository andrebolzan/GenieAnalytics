import { useEffect, useState } from 'react'

import { serialWarningText, type SerialSummary } from './serialSummary'

export default function SerialWarning() {
  const [summary, setSummary] = useState<SerialSummary | null>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    const controller = new AbortController()
    async function refresh() {
      try {
        const response = await fetch('/analytics/api/inventory/devices/serial-summary', { signal: controller.signal })
        if (!response.ok) throw new Error()
        const data: SerialSummary = await response.json()
        setSummary(data)
        setFailed(false)
      } catch {
        if (!controller.signal.aborted) setFailed(true)
      }
    }
    void refresh()
    const timer = window.setInterval(refresh, 300000)
    return () => { controller.abort(); window.clearInterval(timer) }
  }, [])

  if (failed) return <p role="status">Diagnóstico de SN indisponível.</p>
  const warning = serialWarningText(summary)
  if (!warning) return null
  return <aside role="status">
    <strong>{warning}</strong>
    <details>
      <summary>Diagnosticar inconsistências de SN</summary>
      <p>No GenieACS, verifique os números de série em branco e agrupe os demais por SN para localizar repetições.
        Confirme a identidade de cada equipamento antes de corrigir o cadastro. A coleta de histórico ignora essas CPEs.</p>
    </details>
  </aside>
}
