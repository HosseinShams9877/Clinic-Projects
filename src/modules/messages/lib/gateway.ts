import type { GatewayResult, MessageGateway } from '../types'

/** Automatic messages use this fallback until a gateway is explicitly installed. */
export const consoleGateway: MessageGateway = {
  name: 'disabled',
  async send(): Promise<GatewayResult> {
    return { status: 'FAILED', providerMessageId: null, error: 'MESSAGE_GATEWAY_DISABLED' }
  },
}

let gateway: MessageGateway = consoleGateway

/** The adapter a send goes through. */
export function currentGateway(): MessageGateway {
  return gateway
}

/** Installs the adapter, before the worker accepts a job. */
export function setMessageGateway(next: MessageGateway): void {
  gateway = next
}
