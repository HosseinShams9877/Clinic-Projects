'use client'

import { ui as panelCopy } from '@/app/_panel-view/catalog'
import { useState } from 'react'
import Link from 'next/link'
import {
  dateToLocalDate,
  formatDate,
  formatMoney,
  formatNumber,
  toPersianDigits,
} from '@/core/localization'
import { Button } from '@/core/components/button'
import { Field, TextInput } from '@/core/components/form'
import { CONTROL_CLASSES } from '@/core/components/form/control-classes'
import { BoardCards, BoardEmpty, BoardExport } from '@/app/_operations/board-components'
import { board } from '@/app/_operation-views/catalog'
import { ADMIN_FINANCIAL_REPORTS, navFinance } from '@/app/catalog'
import { Icon } from '@/core/components/icons'
import type { DebtRow } from '@/modules/debts'

import type { FinancialSummaryReport, PaymentLine } from '@/modules/payments'
import { DebtDetailsDialog } from '@/app/_components/DebtDetailsDialog'

export function DebtsReportClient({
  methodLabels,
  costsPath,
  rows,
  uniqueDoctors,
  weekDueCount,
  activeDebtorsCount,
  followedTodayCount,
  awaitingResultCount,
  summary,
  paymentLines,
  followUps = [],
  basePath,
  q,
  doctorId,
  bucket,
  month,
  allowDoctorFilter,
}: {
  costsPath?: string | undefined
  methodLabels: Readonly<Record<string, string>>
  rows: readonly DebtRow[]
  uniqueDoctors: readonly { id: string; name: string }[]
  weekDueCount: number
  activeDebtorsCount: number
  followedTodayCount: number
  awaitingResultCount: number
  /** 👈 خلاصه‌ی درآمدِ ماهِ جاری — `financialSummary` روی بازه‌ی ماهِ جلالی. */
  summary: FinancialSummaryReport
  /** 👈 خط‌های پرداخت — برای دیالوگِ «جزئیات پرداخت». */
  paymentLines: readonly PaymentLine[]
  followUps?: readonly unknown[]
  basePath: string
  q: string
  doctorId: string
  bucket: string
  month: string
  allowDoctorFilter: boolean
}) {
  const [selectedRow, setSelectedRow] = useState<DebtRow | null>(null)

  const [reportView, setReportView] = useState<'summary' | 'cash' | 'debts'>('summary')
  const exportRows =
    reportView === 'debts'
      ? [
          [board.patient, board.provider, board.dueDate, board.openingBalance],
          ...rows.map((row) => [
            [row.customerFirstName, row.customerLastName].filter(Boolean).join(' '),
            row.doctorName ?? '',
            row.dueLocalDate,
            String(row.balance),
          ]),
        ]
      : [
          [board.method, board.invoiceAmount, board.records],
          ...summary.byMethod.map((row) => [
            methodLabels[row.method] ?? row.method,
            String(row.amount),
            String(row.count),
          ]),
        ]
  const summaryCards = [
    { title: ADMIN_FINANCIAL_REPORTS.income.gross, value: formatMoney(summary.gross) },
    {
      title: ADMIN_FINANCIAL_REPORTS.income.discounts,
      value: formatMoney(summary.discounts),
      tone: 'warn' as const,
    },
    {
      title: ADMIN_FINANCIAL_REPORTS.income.refunds,
      value: formatMoney(summary.refunds),
      tone: 'danger' as const,
    },
    {
      title: ADMIN_FINANCIAL_REPORTS.income.net,
      value: formatMoney(summary.gross - summary.discounts + summary.refunds),
      tone: 'ok' as const,
    },
  ]
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <form
        action={basePath}
        method="GET"
        className="flex flex-wrap items-end gap-3 rounded-xl border border-line-2 bg-surface p-4 shadow-sm"
      >
        <Field label={board.reportMonth} className="grow basis-36">
          <TextInput name="month" defaultValue={month} dir="ltr" />
        </Field>
        <Field label={ADMIN_FINANCIAL_REPORTS.searchLabel} className="grow basis-56">
          <TextInput name="q" type="search" defaultValue={q} />
        </Field>
        {allowDoctorFilter && (
          <label className="grid grow basis-40 gap-1 text-sm font-semibold">
            {board.provider}
            <select name="doctor" defaultValue={doctorId} className={CONTROL_CLASSES}>
              <option value="">{board.all}</option>
              {uniqueDoctors.map((doctor) => (
                <option key={doctor.id} value={doctor.id}>
                  {doctor.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className="grid grow basis-40 gap-1 text-sm font-semibold">
          {board.collectionWindow}
          <select name="bucket" defaultValue={bucket} className={CONTROL_CLASSES}>
            <option value="">{board.all}</option>
            <option value="past">{ADMIN_FINANCIAL_REPORTS.filters.past}</option>
            <option value="awaiting">{ADMIN_FINANCIAL_REPORTS.filters.awaiting}</option>
            <option value="due">{ADMIN_FINANCIAL_REPORTS.filters.due}</option>
          </select>
        </label>
        <Button type="submit" variant="primary" leadingIcon="filter">
          {board.filterApply}
        </Button>
        <Link
          href={basePath}
          className="inline-flex min-h-10 items-center px-3 text-sm font-semibold text-brand-700 hover:underline"
        >
          {ADMIN_FINANCIAL_REPORTS.clearFilters}
        </Link>
        <BoardExport filename={'financial-report-' + month} values={exportRows} />
      </form>
      <nav aria-label={board.records} className="v26-tabs">
        {(
          [
            ['summary', panelCopy.summaryFinance],
            ['cash', panelCopy.charts],
            ['debts', board.debtReport],
          ] as const
        ).map(([id, label]) => (
          <Button
            key={id}
            className={id === 'cash' ? 'order-2' : id === 'debts' ? 'order-4' : ''}
            type="button"
            variant={id === reportView ? 'soft' : 'ghost'}
            aria-pressed={id === reportView}
            onClick={() => setReportView(id)}
          >
            {label}
          </Button>
        ))}
        {costsPath && (
          <>
            <a className="order-1" href={costsPath + '?month=' + month}>
              {panelCopy.profit}
            </a>
            <a className="order-3" href={costsPath + '?month=' + month + '&view=doctorProfit'}>
              {panelCopy.split}
            </a>
          </>
        )}
      </nav>
      {reportView !== 'debts' && <BoardCards cards={summaryCards} />}
      {reportView === 'summary' && (
        <section className="rounded-xl border border-line-2 bg-surface p-4 shadow-sm">
          <h2 className="mb-3 text-base font-bold">{navFinance.follow}</h2>
          <BoardCards
            cards={[
              { title: ADMIN_FINANCIAL_REPORTS.kpi.weekDue, value: String(weekDueCount) },
              {
                title: ADMIN_FINANCIAL_REPORTS.kpi.activeDebtors,
                value: String(activeDebtorsCount),
                tone: 'danger',
              },
              {
                title: ADMIN_FINANCIAL_REPORTS.kpi.followedToday,
                value: String(followedTodayCount),
                tone: 'ok',
              },
              {
                title: ADMIN_FINANCIAL_REPORTS.kpi.awaitingResult,
                value: String(awaitingResultCount),
                tone: 'warn',
              },
            ]}
          />
        </section>
      )}
      {reportView === 'cash' && (
        <section className="overflow-hidden rounded-xl border border-line-2 bg-surface shadow-sm">
          <h2 className="px-4 py-3 text-base font-bold">{board.byPaymentMethod}</h2>
          {summary.byMethod.length === 0 ? (
            <BoardEmpty filtered={false} />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-start text-sm">
                <thead className="bg-surface-2 text-ink-3">
                  <tr>
                    <th className="px-4 py-3 text-start">{board.method}</th>
                    <th className="px-4 py-3 text-start">{board.records}</th>
                    <th className="px-4 py-3 text-end">{board.invoiceAmount}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {summary.byMethod.map((row) => (
                    <tr key={row.method}>
                      <td className="px-4 py-3">{methodLabels[row.method] ?? row.method}</td>
                      <td className="px-4 py-3">{formatNumber(row.count)}</td>
                      <td className="px-4 py-3 text-end font-bold">{formatMoney(row.amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
      {reportView === 'debts' && (
        <section className="flex flex-col rounded-2xl border border-line/50 bg-surface shadow-sm overflow-hidden">
          <div className="flex items-center justify-between border-b border-line/40 px-5 py-4 bg-surface-2">
            <h2 className="font-bold text-ink">{ADMIN_FINANCIAL_REPORTS.table.title}</h2>
            <span className="rounded-full bg-surface-3 px-3 py-1 text-xs font-semibold text-ink-2 shadow-sm">
              {toPersianDigits(rows.length)} {ADMIN_FINANCIAL_REPORTS.table.countSuffix}
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[1100px] table-fixed border-collapse text-sm text-right">
              <thead>
                <tr className="border-b border-line-2 bg-surface-2/50 text-ink-3">
                  <th className="px-4 py-3 font-semibold text-start">
                    {ADMIN_FINANCIAL_REPORTS.table.columns.customer}
                  </th>
                  <th className="px-4 py-3 font-semibold text-start">
                    {ADMIN_FINANCIAL_REPORTS.table.columns.service}
                  </th>
                  <th className="px-4 py-3 font-semibold text-start">
                    {ADMIN_FINANCIAL_REPORTS.table.columns.doctor}
                  </th>
                  <th className="px-4 py-3 font-semibold text-start">
                    {ADMIN_FINANCIAL_REPORTS.table.columns.dueDate}
                  </th>
                  <th className="px-4 py-3 font-semibold text-start">
                    {ADMIN_FINANCIAL_REPORTS.table.columns.amount}
                  </th>
                  <th className="px-4 py-3 font-semibold text-start">
                    {ADMIN_FINANCIAL_REPORTS.table.columns.status}
                  </th>
                  <th className="px-4 py-3 font-semibold text-start">
                    {ADMIN_FINANCIAL_REPORTS.table.columns.follower}
                  </th>
                  <th className="px-4 py-3 font-semibold text-start">
                    {ADMIN_FINANCIAL_REPORTS.table.columns.lastAction}
                  </th>
                  <th className="px-4 py-3 font-semibold text-start">
                    {ADMIN_FINANCIAL_REPORTS.table.columns.result}
                  </th>
                  <th className="px-4 py-3 font-semibold text-start">
                    {ADMIN_FINANCIAL_REPORTS.table.columns.nextFollowUp}
                  </th>
                  <th className="px-4 py-3 font-semibold text-start">
                    {ADMIN_FINANCIAL_REPORTS.table.columns.action}
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 ? (
                  <tr>
                    <td colSpan={11} className="px-4 py-8 text-center text-ink-3 text-sm">
                      {ADMIN_FINANCIAL_REPORTS.table.empty}
                    </td>
                  </tr>
                ) : (
                  rows.map((row) => (
                    <tr
                      key={row.appointmentId}
                      className="border-b border-line/50 last:border-0 hover:bg-surface-2 transition-colors"
                    >
                      <td className="px-4 py-4">
                        <div className="flex items-center gap-3">
                          <span className="grid size-9 shrink-0 place-items-center rounded-full bg-brand-50 text-xs font-bold text-brand-700">
                            {row.customerFirstName[0]}
                          </span>
                          <span className="font-semibold text-ink">
                            {row.customerFirstName} {row.customerLastName ?? ''}
                          </span>
                        </div>
                      </td>
                      <td className="px-4 py-4 text-ink-2">{row.serviceName ?? '—'}</td>
                      <td className="px-4 py-4 text-ink-2">{row.doctorName}</td>
                      <td className="px-4 py-4 text-ink-3">{row.dueLocalDate}</td>
                      <td className="px-4 py-4 font-bold text-ink tabular-nums">
                        {formatMoney(row.balance)}
                      </td>
                      <td className="px-4 py-4">
                        <span className="inline-flex items-center gap-1 rounded-full bg-surface-2 px-2 py-1 text-xs font-semibold text-ink-2">
                          <span className="size-1.5 rounded-full bg-danger"></span>{' '}
                          {row.daysOverdue > 0
                            ? formatNumber(row.daysOverdue) + ' ' + panelCopy.daysPast
                            : panelCopy.pending}
                        </span>
                      </td>
                      <td className="px-4 py-4 text-ink-2">{row.lastFollowerName ?? '—'}</td>
                      <td className="px-4 py-4 text-ink-2 text-xs">
                        {row.lastFollowUp ? panelCopy.followedLabel : '—'}
                      </td>
                      <td className="px-4 py-4 text-ink-2 text-xs">
                        {row.lastActionResult ?? '—'}
                      </td>
                      <td className="px-4 py-4">
                        <span className="rounded-full bg-warn-bg px-2 py-1 text-xs font-semibold text-warn">
                          {row.nextContactAt
                            ? formatDate(dateToLocalDate(new Date(row.nextContactAt)), 'short')
                            : '—'}
                        </span>
                      </td>
                      <td className="px-4 py-4">
                        <button
                          onClick={() => setSelectedRow(row)}
                          className="flex items-center gap-1 rounded-xl border border-line-2 px-3 py-1.5 text-xs font-semibold text-ink-2 bg-surface hover:border-brand-300 hover:bg-brand-50 hover:text-brand-700 transition-colors"
                        >
                          <Icon name="view" size="compact" />{' '}
                          {ADMIN_FINANCIAL_REPORTS.table.details}
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}
      <DebtDetailsDialog
        isOpen={!!selectedRow}
        onClose={() => setSelectedRow(null)}
        row={selectedRow}
        paymentLines={paymentLines}
        followUps={followUps}
      />
    </div>
  )
}
