import type { Row } from 'write-excel-file'
import type { PerformanceReport } from '@/modules/doctor-ai'
import { assistant as copy } from '../catalog'

type Doctor = PerformanceReport['doctors'][number]

export function metrics(row: Doctor['weekly'][number]) {
  return [row.count, row.completed, row.patients, row.absent, row.hours, row.net, row.hourly]
}

function cells(values: (string | number | null)[], header = false): Row {
  return values.map(value => {
    if (value === null) return null
    if (typeof value === 'number') return { type: Number, value, format: '#,##0.##' }
    return { type: String, value, ...(header ? { backgroundColor: '#14594E', color: '#FFFFFF', fontWeight: 'bold' as const } : {}) }
  })
}

export async function exportReport(report: PerformanceReport) {
  const { default: write } = await import('write-excel-file')
  const summary = [
    cells([...copy.labels, copy.from, copy.to], true),
    ...report.doctors.map(d => cells([d.name, ...metrics(d), d.forecast, report.from, report.to])),
    cells([copy.units, copy.model]),
    cells([copy.caveat]),
    cells([copy.explanation]),
  ]
  const weekly = [
    cells([copy.week, ...copy.labels.slice(0, -1)], true),
    ...report.doctors.flatMap(d => d.weekly.map((week, i) =>
      cells([report.weekStarts[i]!, d.name, ...metrics(week)]))),
  ]
  await write([summary, weekly], {
    rightToLeft: true, stickyRowsCount: 1, sheets: [copy.summary, copy.weekly],
    columns: [summary, weekly].map(sheet => sheet[0]!.map((_, i) => ({ width: i === 0 || i === 8 ? 30 : 21 }))),
    fileName: 'doctors-' + report.from + '-' + report.to + '.xlsx',
  })
}
