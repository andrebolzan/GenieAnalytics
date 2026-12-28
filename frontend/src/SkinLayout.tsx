import { Fragment, type ReactNode } from 'react'
import { skinRegistry, type Skin } from './skins'

export function DashboardLayout({ skin, ...slots }: {
  skin: Skin, inventory: ReactNode, telemetry: ReactNode
}) {
  // Stable keys preserve filters and chart state when the sections move.
  return skinRegistry[skin].order.map(id => <Fragment key={id}>
    {id === 'telemetry'
      ? <section aria-label="Telemetria do parque" className="skin-telemetry">{slots.telemetry}</section>
      : slots.inventory}
  </Fragment>)
}
