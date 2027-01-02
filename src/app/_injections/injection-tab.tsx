// src/app/_injections/injection-tab.tsx

'use client'

/**
 * The «نقشه تزریق» tab — the two views, the add button, and the info bar.
 */

import { useState } from 'react'
import Link from 'next/link'

import { formatNumber, toPersianDigits } from '@/core/localization'
import { CONTROL_CLASSES } from '@/core/components/form/control-classes'
import { Icon } from '@/core/components/icons'
import { cx } from '@/core/lib'
import type { InjectionArea } from '@/core/constants'

import {
  INJECTION_MATERIAL_LABELS,
  type InjectionCounts,
  type InjectionRow,
} from '@/modules/injections'

import { InjectionDialog } from './injection-dialog'
import { InjectionKpi } from './injection-kpi'
import { InjectionTable } from './injection-table'
import { InjectionMap } from './injection-map'
import { INJECTION_TAB } from './catalog'

/** The tab's two views, keyed as the search param writes them. */
export type InjectionView = 'map' | 'table'

/** The search param the view switch writes. */
export const INJECTION_VIEW_PARAM = 'injectionView'

/** The default view — the map, because the face is what the tab is named after. */
export const DEFAULT_INJECTION_VIEW: InjectionView = 'map'

export function InjectionTab({
  rows,
  counts,
  panel,
  customerId,
  view = DEFAULT_INJECTION_VIEW,
  basePath,
  appointments = [], // 👈 پراپ جدید با مقدار پیش‌فرض
}: {
  readonly rows: readonly InjectionRow[]
  readonly counts: InjectionCounts
  readonly panel: 'reception' | 'doctor' | 'admin'
  readonly customerId: string
  readonly view?: InjectionView
  /** The profile's own route, so the view switch writes to it. */
  readonly basePath?: string
  /** The customer's appointments, for the dialog's selector */
  readonly appointments?: ReadonlyArray<{
    id: string
    localDate: string
    localTime: string
    serviceName: string | null
  }>
}) {
  const [spot, setSpot] = useState<import('./injection-map').FacePoint | null>(null)
  const [selectedArea, setSelectedArea] = useState<InjectionArea | null>(null)
  const [dialogOpen, setDialogOpen] = useState(false)

  const [session, setSession] = useState(''),
    [material, setMaterial] = useState('')
  const sessionKey = (row: InjectionRow) => row.appointmentId ?? row.localDate
  const sessions = new Map(rows.map((r) => [sessionKey(r), r.localDate]))
  const filtered = rows.filter(
    (r) => (!session || sessionKey(r) === session) && (!material || r.material === material),
  )
  return (
    <section className="v26-box flex min-w-0 flex-col gap-4">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="grid size-9 shrink-0 place-items-center rounded-pill bg-brand-50 text-brand-700">
            <Icon name="treatment" size="card" />
          </span>
          <h2 className="text-lg font-bold text-ink">{INJECTION_TAB.title}</h2>
          <span className="rounded-pill bg-surface-sunken px-2.5 py-1 text-xs font-semibold text-ink-2 tabular-nums">
            {formatNumber(filtered.length)} {INJECTION_TAB.countSuffix}
          </span>
        </div>
        <InjectionDialog
          panel={panel}
          customerId={customerId}
          defaultArea={selectedArea}
          spot={spot}
          session={session}
          material={material}
          open={dialogOpen}
          onOpenChange={(open) => {
            setDialogOpen(open)
            if (!open) {
              setSpot(null)
              setSelectedArea(null)
            }
          }}
          appointments={appointments} // 👈 پاس دادن لیست نوبت‌ها به دیالوگ
        />
      </header>

      <div className="flex flex-wrap items-center gap-3 border-t border-line pt-4">
        <select
          aria-label={INJECTION_TAB.allSessions}
          className={CONTROL_CLASSES + ' min-w-0 grow basis-48'}
          value={session}
          onChange={(e) => setSession(e.target.value)}
        >
          <option value="">{INJECTION_TAB.allSessions}</option>
          {Array.from(sessions, ([id, date]) => {
            const a = appointments?.find((ap) => ap.id === id)
            return (
              <option value={id} key={id}>
                {toPersianDigits([date, a?.localTime, a?.serviceName].filter(Boolean).join(' · '))}
              </option>
            )
          })}
        </select>
        <select
          aria-label={INJECTION_TAB.allMaterials}
          className={CONTROL_CLASSES + ' min-w-0 grow basis-48'}
          value={material}
          onChange={(e) => setMaterial(e.target.value)}
        >
          <option value="">{INJECTION_TAB.allMaterials}</option>
          {Array.from(new Set(rows.map((r) => r.material)), (m) => (
            <option key={m} value={m}>
              {INJECTION_MATERIAL_LABELS[m as keyof typeof INJECTION_MATERIAL_LABELS] ?? m}
            </option>
          ))}
        </select>

        {basePath === undefined ? null : (
          <nav className="v26-tabs" aria-label={INJECTION_TAB.title}>
            <ViewTab basePath={basePath} view="map" active={view} label={INJECTION_TAB.views.map} />
            <ViewTab
              basePath={basePath}
              view="table"
              active={view}
              label={INJECTION_TAB.views.table}
            />
          </nav>
        )}
      </div>
      {view === 'map' ? (
        <InjectionMap
          rows={filtered}
          onAreaClick={(area, position) => {
            setSpot(position)
            setSelectedArea(area)
            setDialogOpen(true)
          }}
        />
      ) : (
        <div className="overflow-hidden rounded-lg border border-line bg-surface shadow-sh-1">
          <div className="flex items-center gap-2 border-b border-line bg-surface-2 px-4 py-2.5 text-xs text-ink-3">
            <Icon name="info" size="compact" />
            <span>{INJECTION_TAB.hint}</span>
          </div>
          <div className="p-4">
            <InjectionTable rows={filtered} />
          </div>
        </div>
      )}
      <details className="v26-extra">
        <summary>{INJECTION_TAB.more}</summary>
        <InjectionKpi counts={counts} />
      </details>
    </section>
  )
}

function ViewTab({
  basePath,
  view,
  active,
  label,
}: {
  readonly basePath: string
  readonly view: InjectionView
  readonly active: InjectionView
  readonly label: string
}) {
  const isActive = view === active
  const separator = basePath.includes('?') ? '&' : '?'
  const href =
    view === DEFAULT_INJECTION_VIEW
      ? basePath
      : `${basePath}${separator}${INJECTION_VIEW_PARAM}=${view}`
  return (
    <Link
      href={href}
      aria-current={isActive ? 'page' : undefined}
      className={cx(
        'shrink-0 rounded-xs border px-3 py-[6px] text-xs font-semibold no-underline',
        isActive
          ? 'border-transparent bg-brand-50 text-brand-700'
          : 'border-line-2 bg-surface text-ink-2 hover:bg-surface-2',
      )}
    >
      {label}
    </Link>
  )
}
