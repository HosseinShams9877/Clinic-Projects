// src/app/_injections/injection-map.tsx

/**
 * The customer's injection map — a face, a point per session area, and the side
 * column that reads the volumes.
 */

import { Icon } from '@/core/components/icons'

import { formatNumber, toPersianDigits } from '@/core/localization'
import {
  INJECTION_UNIT_LABELS,
  INJECTION_AREA_LABELS,
  INJECTION_MATERIAL_LABELS,
  type InjectionRow,
} from '@/modules/injections'
import { InjectionArea, InjectionMaterial, isMember } from '@/core/constants'
import {
  INJECTION_AREA_POINTS,
  INJECTION_MATERIAL_COLORS,
  MATERIAL_FALLBACK,
  CLICK_RADIUS,
} from './injection-map-catalog'
import { INJECTION_TAB, INJECTION_MAP } from './catalog'

export type FacePoint = { pointX: number; pointY: number }
export function facePoint(svg: SVGSVGElement, event: { clientX: number; clientY: number }) {
  const transform = svg.getScreenCTM()
  if (!transform) return null
  const { x, y } = new DOMPoint(event.clientX, event.clientY).matrixTransform(transform.inverse())
  if (x < 400 || x > 1050 || y < 85 || y > 985) return null
  return { pointX: (x - 400) / 650, pointY: (y - 85) / 900 }
}
export function InjectionMap({
  rows,
  onAreaClick,
}: {
  readonly rows: readonly InjectionRow[]
  readonly onAreaClick: (area: InjectionArea | null, point: FacePoint) => void
}) {
  // اگر خالی بود، همچنان نقاط کلیک‌پذیر را نشان بده تا بشود تزریق اضافه کرد
  if (rows.length === 0) {
    return (
      <section className="v26-face-layout">
        <div className="v26-face-frame">
          <FaceSvg rows={[]} sessionByRowId={new Map()} onAreaClick={onAreaClick} />
        </div>
        <div className="flex flex-col gap-4">
          <p className="rounded-lg border border-line bg-surface px-4 py-8 text-center text-sm text-ink-3">
            {INJECTION_MAP.empty}
          </p>
        </div>
      </section>
    )
  }

  const ascending = [...rows].sort((a, b) => a.sessionAt.getTime() - b.sessionAt.getTime())
  const sessionByRowId = new Map<string, number>(ascending.map((row, index) => [row.id, index + 1]))

  const byMaterial = materialTotals(rows)
  const byArea = areaTotals(rows)

  return (
    <section className="v26-face-layout">
      <div className="v26-face-frame">
        <FaceSvg rows={rows} sessionByRowId={sessionByRowId} onAreaClick={onAreaClick} />
      </div>

      <div className="flex flex-col gap-4">
        <h3 className="font-bold">{INJECTION_TAB.points}</h3>
        <ol className="max-h-[420px] overflow-auto">
          {ascending.map((r) => (
            <li key={r.id} className="flex items-start gap-3 border-b border-line py-3">
              <span className="grid size-7 shrink-0 place-items-center rounded-full bg-brand-50 text-brand">
                {formatNumber(sessionByRowId.get(r.id)!)}
              </span>
              <div className="grow">
                <b>
                  {INJECTION_AREA_LABELS[r.area as keyof typeof INJECTION_AREA_LABELS] ?? r.area}
                </b>
                <p className="text-sm text-ink-3">
                  {INJECTION_MATERIAL_LABELS[
                    r.material as keyof typeof INJECTION_MATERIAL_LABELS
                  ] ?? r.material}{' '}
                  · {toPersianDigits(r.amount ?? '—')}{' '}
                  {INJECTION_UNIT_LABELS[r.amountUnit as keyof typeof INJECTION_UNIT_LABELS] ??
                    r.amountUnit}
                </p>
              </div>
              <small>{toPersianDigits(r.localDate)}</small>
            </li>
          ))}
        </ol>
        <details className="v26-extra">
          <summary>{INJECTION_MAP.legend}</summary>
          <SummaryCards byMaterial={byMaterial} />
          <LegendCard />
          <TopAreasCard byArea={byArea} />
        </details>
      </div>
    </section>
  )
}

/* ── The face ─────────────────────────────────────────────────────────────── */

function FaceSvg({
  rows,
  sessionByRowId,
  onAreaClick,
}: {
  readonly rows: readonly InjectionRow[]
  readonly sessionByRowId: ReadonlyMap<string, number>
  readonly onAreaClick: (area: InjectionArea | null, point: FacePoint) => void
}) {
  const offsetByArea = new Map<string, number>()

  return (
    <svg
      role="img"
      onClick={(event) => {
        const point = facePoint(event.currentTarget, event)
        if (!point) return
        const area = (event.target as Element).getAttribute('data-area')
        onAreaClick(area && isMember(InjectionArea, area) ? area : null, point)
      }}
      aria-label={INJECTION_MAP.title}
      viewBox="400 85 650 900"
      className="cursor-crosshair mx-auto block h-auto w-full max-w-[420px]"
    >
      <image
        href="/face-map.svg"
        x={400}
        y={85}
        width={650}
        height={900}
        preserveAspectRatio="xMidYMid meet"
      />

      {/* لایه کلیک‌پذیر برای تمام ۱۸ ناحیه */}
      {Object.entries(INJECTION_AREA_POINTS).map(([area, point]) => (
        <circle
          key={`click-${area}`}
          cx={point.x}
          cy={point.y}
          r={CLICK_RADIUS}
          fill="transparent"
          className="cursor-pointer transition-colors hover:fill-brand-50/50"
          data-area={area}
        >
          <title>{INJECTION_AREA_LABELS[area as InjectionArea]}</title>
        </circle>
      ))}

      {/* لایه نمایش تزریقات ثبت‌شده */}
      {rows.map((row) => {
        const point = isMember(InjectionArea, row.area) ? INJECTION_AREA_POINTS[row.area] : null
        if (point === null) return null

        const count = offsetByArea.get(row.area) ?? 0
        offsetByArea.set(row.area, count + 1)
        const ring = 6 * count
        const angle = (Math.PI * 2 * count) / 6
        const x = row.pointX != null ? 400 + row.pointX * 650 : point.x + ring * Math.cos(angle)
        const y = row.pointY != null ? 85 + row.pointY * 900 : point.y + ring * Math.sin(angle)

        return (
          <g key={row.id} pointerEvents="none">
            <circle
              cx={x}
              cy={y}
              r={22}
              fill="var(--brand-700)"
              stroke={
                isMember(InjectionMaterial, row.material)
                  ? INJECTION_MATERIAL_COLORS[row.material]
                  : MATERIAL_FALLBACK
              }
              strokeWidth={3}
            />
            <text
              x={x}
              y={y + 7}
              textAnchor="middle"
              fontSize="21"
              fill="#fff"
              style={{ fontFamily: 'inherit', fontWeight: 700 }}
            >
              {sessionByRowId.get(row.id) ?? '?'}
            </text>
          </g>
        )
      })}
    </svg>
  )
}

/* ── The side column ──────────────────────────────────────────────────────── */

function SummaryCards({
  byMaterial,
}: {
  readonly byMaterial: ReadonlyMap<string, { readonly cc: number; readonly units: number }>
}) {
  const ha = byMaterial.get(InjectionMaterial.HyaluronicAcid)?.cc ?? 0
  const botox = byMaterial.get(InjectionMaterial.Botox)?.units ?? 0

  return (
    <div className="grid grid-cols-2 gap-3">
      <div className="flex items-center gap-3 rounded-md border border-line bg-surface px-4 py-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-md bg-brand-50 text-brand">
          <Icon name="treatment" size="card" />
        </span>
        <span className="flex flex-col">
          <span className="text-xs text-ink-3">{INJECTION_MAP.summary.ha}</span>
          <span className="text-lg font-bold text-ink tabular-nums">{formatNumber(ha)}</span>
        </span>
      </div>
      <div className="flex items-center gap-3 rounded-md border border-line bg-surface px-4 py-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-md bg-info-bg text-info">
          <Icon name="treatment" size="card" />
        </span>
        <span className="flex flex-col">
          <span className="text-xs text-ink-3">{INJECTION_MAP.summary.botox}</span>
          <span className="text-lg font-bold text-ink tabular-nums">{formatNumber(botox)}</span>
        </span>
      </div>
    </div>
  )
}

function LegendCard() {
  return (
    <div className="rounded-md border border-line bg-surface p-4">
      <h3 className="mb-3 text-sm font-bold text-ink-2">{INJECTION_MAP.legend}</h3>
      <ul className="flex flex-wrap gap-x-4 gap-y-2 text-xs text-ink-2">
        {Object.values(InjectionMaterial).map((material) => (
          <li key={material} className="flex items-center gap-2">
            <span
              className="size-3 shrink-0 rounded-pill"
              style={{
                backgroundColor: INJECTION_MATERIAL_COLORS[material] ?? MATERIAL_FALLBACK,
              }}
              aria-hidden="true"
            />
            {INJECTION_MATERIAL_LABELS[material]}
          </li>
        ))}
      </ul>
    </div>
  )
}

function TopAreasCard({
  byArea,
}: {
  readonly byArea: ReadonlyMap<string, { readonly cc: number; readonly units: number }>
}) {
  const ranked = [...byArea.entries()]
    .map(([area, totals]) => ({
      area,
      total: totals.cc + totals.units / 100,
      cc: totals.cc,
    }))
    .sort((a, b) => b.total - a.total)
    .slice(0, 6)

  if (ranked.length === 0) {
    return null
  }

  const max = Math.max(...ranked.map((r) => r.cc), 1)

  return (
    <div className="rounded-md border border-line bg-surface p-4">
      <h3 className="mb-3 text-sm font-bold text-ink-2">{INJECTION_MAP.topAreas}</h3>
      <ul className="flex flex-col gap-3">
        {ranked.map((entry) => (
          <li key={entry.area} className="flex flex-col gap-1">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="text-ink-2">
                {isMember(InjectionArea, entry.area)
                  ? INJECTION_AREA_LABELS[entry.area]
                  : entry.area}
              </span>
              <span className="text-ink tabular-nums">
                {formatNumber(entry.cc)} <span className="text-ink-3">{INJECTION_MAP.ccUnit}</span>
              </span>
            </div>
            <span className="block h-1.5 overflow-hidden rounded-pill bg-surface-sunken">
              <span
                className="block h-full rounded-pill bg-brand"
                style={{ width: `${Math.max(6, (entry.cc / max) * 100)}%` }}
              />
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}

/* ── The two tallies ──────────────────────────────────────────────────────── */

function materialTotals(
  rows: readonly InjectionRow[],
): ReadonlyMap<string, { readonly cc: number; readonly units: number }> {
  const map = new Map<string, { cc: number; units: number }>()
  for (const row of rows) {
    const current = map.get(row.material) ?? { cc: 0, units: 0 }
    const amount = Number(row.amount ?? '0') || 0
    if (row.amountUnit === 'CC') current.cc += amount
    else if (row.amountUnit === 'UNIT') current.units += amount
    map.set(row.material, current)
  }
  return map
}

function areaTotals(
  rows: readonly InjectionRow[],
): ReadonlyMap<string, { readonly cc: number; readonly units: number }> {
  const map = new Map<string, { cc: number; units: number }>()
  for (const row of rows) {
    const current = map.get(row.area) ?? { cc: 0, units: 0 }
    const amount = Number(row.amount ?? '0') || 0
    if (row.amountUnit === 'CC') current.cc += amount
    else if (row.amountUnit === 'UNIT') current.units += amount
    map.set(row.area, current)
  }
  return map
}

export { toPersianDigits }
