import { afterEach, describe, expect, it, vi } from 'vitest'

import { campaignSmsConfiguration, createCampaignSmsGateway } from '@/modules/messages'

const message = { mobile: '09120000001', text: 'Test message', attempt: '80915424' }
const gateway = createCampaignSmsGateway({ key: 'test-key', sender: '10001234' })

afterEach(() => vi.unstubAllGlobals())

describe('campaign SMS provider', () => {
  it('stays disabled when configuration is empty and requires both values', () => {
    expect(campaignSmsConfiguration({ SMS_PROVIDER_KEY: ' ', SMS_SENDER: '' }).state).toBe('disabled')
    expect(campaignSmsConfiguration({ SMS_PROVIDER_KEY: 'test-key' }).state).toBe('invalid')
    expect(campaignSmsConfiguration({ SMS_PROVIDER_KEY: 'test-key', SMS_SENDER: '10001234' }).state).toBe('ready')
  })

  it('keeps a provider-queued message pending and maps carrier and delivery confirmations', async () => {
    const fetcher = vi.fn()
      .mockResolvedValueOnce(Response.json({ return: { status: 200 }, entries: [{ messageid: 55, status: 1 }] }))
      .mockResolvedValueOnce(Response.json({ return: { status: 200 }, entries: [
        { messageid: 55, status: 4 }, { messageid: 56, status: 10 }, { messageid: 57, status: 11 },
      ] }))
    vi.stubGlobal('fetch', fetcher)

    await expect(gateway.send(message)).resolves.toMatchObject({ status: 'SUBMITTED', providerMessageId: '55' })
    const [url, request] = fetcher.mock.calls[0]!
    expect(url.origin + url.pathname).toBe('https://api.kavenegar.com/v1/test-key/sms/send.json')
    expect(url.search).toBe('')
    expect(request.body.get('localid')).toBe(message.attempt)
    expect(request.body.get('sender')).toBe('10001234')
    expect(request.body.get('receptor')).toBe(message.mobile)
    const outcomes = await gateway.status(['55', '56', '57'])
    expect(outcomes.get('55')?.status).toBe('SENT')
    expect(outcomes.get('56')?.status).toBe('DELIVERED')
    expect(outcomes.get('57')).toMatchObject({ status: 'FAILED', error: 'SMS_DELIVERY_11' })
  })

  it('distinguishes a definitive rejection from a lost response and excludes raw provider text', async () => {
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(Response.json({ return: { status: 418, message: 'sensitive output' }, entries: {} }, { status: 418 }))
      .mockRejectedValueOnce(new Error('URL with test-key')))
    await expect(gateway.send(message)).resolves.toEqual({
      status: 'FAILED', providerMessageId: null, error: 'SMS_API_418',
    })
    await expect(gateway.send(message)).resolves.toEqual({
      status: 'UNKNOWN', providerMessageId: null, error: 'SMS_CONNECTION_UNKNOWN',
    })
  })
})
