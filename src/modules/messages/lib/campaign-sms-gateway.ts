import { z } from 'zod'

const providerId = z.union([
  z.number().int().positive().max(Number.MAX_SAFE_INTEGER).transform(String),
  z.string().regex(/^[1-9]\d{0,18}$/),
])
const entriesSchema = z.array(z.object({ messageid: providerId, status: z.number().int() }))
const replySchema = z.object({
  return: z.object({ status: z.number().int().min(100).max(999) }),
  entries: z.unknown().optional(),
})

export type SmsResult = {
  readonly status: 'SUBMITTED' | 'SENT' | 'DELIVERED' | 'FAILED' | 'UNKNOWN'
  readonly providerMessageId: string | null
  readonly error: string | null
}

export interface CampaignSmsGateway {
  send(message: { mobile: string; text: string; attempt: string }): Promise<SmsResult>
  status(ids: readonly string[]): Promise<ReadonlyMap<string, SmsResult>>
  reconcile(attempt: string): Promise<SmsResult | undefined>
}

export function campaignSmsConfiguration(source: Readonly<Record<string, string | undefined>> = process.env) {
  const key = source.SMS_PROVIDER_KEY?.trim() ?? ''
  const sender = source.SMS_SENDER?.trim() ?? ''
  const enabled = /^[A-Za-z0-9_-]+$/.test(key) && /^\+?\d{5,20}$/.test(sender)
  return { key, sender, state: enabled ? 'ready' : key || sender ? 'invalid' : 'disabled' } as const
}

export function createCampaignSmsGateway(config: { key: string; sender: string }): CampaignSmsGateway {
  const request = async (method: string, params: Record<string, string>) => {
    const endpoint = new URL('https://api.kavenegar.com/v1/' + encodeURIComponent(config.key) + '/sms/' + method + '.json')
    const body = new URLSearchParams(params)
    if (method !== 'send') endpoint.search = body.toString()
    try {
      const response = await fetch(endpoint, {
        ...(method === 'send' ? { method: 'POST', body } : { method: 'GET' }),
        redirect: 'error',
        signal: AbortSignal.timeout(4_000),
      })
      const parsed = replySchema.safeParse(await response.json())
      if (!parsed.success) return { error: 'SMS_RESPONSE_UNKNOWN' } as const
      if (parsed.data.return.status !== 200) return { code: parsed.data.return.status } as const
      if (!response.ok) return { error: 'SMS_RESPONSE_UNKNOWN' } as const
      const entries = entriesSchema.safeParse(parsed.data.entries ?? [])
      return entries.success ? { entries: entries.data } as const : { error: 'SMS_RESPONSE_UNKNOWN' } as const
    } catch {
      // Exceptions from fetch can include the URL, which contains the API key.
      return { error: 'SMS_CONNECTION_UNKNOWN' } as const
    }
  }

  const rejected = new Set([400, 401, 402, 403, 405, 406, 407, 411, 412, 413, 414, 416, 417, 418, 419, 420, 422, 426, 427, 429, 451, 501, 607])
  return {
    async send({ mobile, text, attempt }) {
      const reply = await request('send', {
        sender: config.sender,
        receptor: mobile,
        message: text,
        localid: attempt,
      })
      if (reply.entries?.length === 1) return fromEntry(reply.entries[0]!)
      if (reply.code !== undefined && rejected.has(reply.code)) {
        return { status: 'FAILED', providerMessageId: null, error: 'SMS_API_' + reply.code }
      }
      return { status: 'UNKNOWN', providerMessageId: null, error: reply.error ?? 'SMS_RESPONSE_UNKNOWN' }
    },
    async status(ids) {
      const reply = await request('status', { messageid: ids.join(',') })
      if (!reply.entries) throw new Error(reply.code === undefined ? reply.error : 'SMS_STATUS_API_' + reply.code)
      return new Map(reply.entries.map((entry) => [entry.messageid, fromEntry(entry)]))
    },
    async reconcile(attempt) {
      const reply = await request('statuslocalmessageid', { localid: attempt })
      const entry = reply.entries?.[0]
      if (!entry || entry.status === 100) return undefined
      return fromEntry(entry)
    },
  }
}

function fromEntry(entry: { messageid: string; status: number }): SmsResult {
  const providerMessageId = entry.messageid
  switch (entry.status) {
    case 1:
    case 2:
      return { status: 'SUBMITTED', providerMessageId, error: null }
    case 4:
    case 5:
      return { status: 'SENT', providerMessageId, error: null }
    case 10:
      return { status: 'DELIVERED', providerMessageId, error: null }
    case 6:
    case 11:
    case 13:
      return { status: 'FAILED', providerMessageId, error: 'SMS_DELIVERY_' + entry.status }
    case 14:
      return { status: 'FAILED', providerMessageId, error: 'SMS_RECIPIENT_BLOCKED' }
    default:
      return { status: 'UNKNOWN', providerMessageId, error: 'SMS_STATUS_' + entry.status }
  }
}
