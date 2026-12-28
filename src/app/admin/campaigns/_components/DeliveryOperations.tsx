'use client'

import { useState, useTransition } from 'react'

import { retryCampaignDeliveryAction } from '@/app/_campaigns/actions'
import { CAMPAIGN_DELIVERY as copy } from '@/app/_campaigns/catalog'
import { toPersianDigits } from '@/core/localization'
import type { campaignDeliveryOverview } from '@/modules/campaigns'

export function DeliveryOperations({
  overview,
}: {
  readonly overview: Awaited<ReturnType<typeof campaignDeliveryOverview>>
}) {
  const [pending, startTransition] = useTransition()
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null)
  const canRetry = overview.retryable > 0 || overview.job !== null

  const retry = () => {
    setFeedback(null)
    startTransition(async () => {
      try {
        const result = await retryCampaignDeliveryAction()
        if (!result.ok) {
          setFeedback({ ok: false, text: result.message })
          return
        }
        const messages = result.messages > 0 ? copy.retried : ''
        const job = result.job ? copy.jobRetried : ''
        setFeedback({ ok: true, text: [messages, job].filter(Boolean).join(' ') || copy.nothingToRetry })
      } catch {
        setFeedback({ ok: false, text: copy.actionFailed })
      }
    })
  }

  return (
    <section aria-labelledby="campaign-delivery-title" className="rounded-lg border border-line bg-surface p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <h2 id="campaign-delivery-title" className="text-base font-bold text-ink">{copy.title}</h2>
          <p className="text-sm text-ink-2">{copy.body}</p>
        </div>
        {canRetry && (
          <button
            className="rounded-md border border-line px-4 py-2 text-sm font-semibold text-brand-700 hover:bg-brand-50 disabled:opacity-60"
            type="button"
            disabled={pending}
            onClick={retry}
          >
            {pending ? copy.retrying : copy.retry}
          </button>
        )}
      </div>
      <dl className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {[
          [copy.queued, overview.queued],
          [copy.submitted, overview.submitted],
          [copy.failed, overview.failed],
          [copy.uncertain, overview.uncertain],
        ].map(([label, value]) => (
          <div key={label} className="rounded-md border border-line px-3 py-2">
            <dt className="text-xs text-ink-2">{label}</dt>
            <dd className="text-lg font-bold text-ink tabular-nums">{toPersianDigits(String(value))}</dd>
          </div>
        ))}
      </dl>
      {feedback && (
        <p role={feedback.ok ? 'status' : 'alert'} className="mt-3 text-sm text-ink">{feedback.text}</p>
      )}
      {overview.runningRetry && (
        <p className="mt-3 text-sm font-medium text-ink">
          {copy.jobRetrying} <bdi dir="ltr" className="text-ink-3">{overview.runningRetry.id}</bdi>
        </p>
      )}
      {overview.job && (
        <p className="mt-3 text-sm font-medium text-ink">
          {copy.jobFailed} <bdi dir="ltr" className="text-ink-3">{overview.job.id}</bdi>
        </p>
      )}
      {overview.incidents.length > 0 && (
        <details className="mt-4 border-t border-line pt-3">
          <summary className="cursor-pointer text-sm font-semibold text-ink">{copy.incidents}</summary>
          <ul className="mt-2 divide-y divide-line text-sm">
            {overview.incidents.map((incident) => (
              <li key={incident.id} className="flex flex-wrap items-start justify-between gap-2 py-2">
                <span>
                  <strong>{incident.campaignName}</strong>
                  {' · '}
                  {incident.code && copy.errors[incident.code] || (
                    incident.status === 'FAILED' ? copy.incidentFailed : copy.incidentUncertain
                  )}
                </span>
                <span className="text-xs text-ink-3">
                  {copy.trackingId} <bdi dir="ltr">{incident.id}</bdi>
                  {incident.code && <> · <bdi dir="ltr">{incident.code}</bdi></>}
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  )
}
