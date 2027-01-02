import { calendarInput } from '@/modules/services/lib/calendar'
import { copy, laser } from '@/app/_operations/catalog'
import { eligible, smsText } from '@/worker/operations'
import { randomBytes, randomUUID } from 'node:crypto'
import {
  asLocalDate,
  asLocalTime,
  toUtcInstant,
  toLatinDigits,
  isValidLocalDate,
} from '@/core/localization'
import { bookAppointment, bookPublicAppointment } from '@/modules/appointments'
import { asUserId, asClinicId } from '@/core/types'
import { campaignSmsConfiguration, createCampaignSmsGateway } from '@/modules/messages'
import type { TransactionClient } from '@/core/db'
import type { PanelSession } from '@/app/_shell/session'
import type { Store } from './store'
import { check, parse, minute, overlaps } from './rules'
import { reserveResource } from './resources'
import type { Data } from './catalog'
const active = ['ACTIVE', 'DUE', 'AT_RISK']
export async function reserve(
  tx: TransactionClient,
  tenantId: PanelSession['tenantId'],
  scope: string,
  event: Data,
  d: Data,
  when: Data,
  ctx?: PanelSession['permissions'],
) {
  const { day, time } = when
  check(!event.exclusions?.split(',').includes(day!), laser.invalid)
  if (event.type === laser.title) {
    const plan = await tx.operationRecord.findFirst({
      where: { tenantId, scope, area: 'calls', kind: 'enrollment', ref: d.plan! },
    })
    const details = plan ? (JSON.parse(plan.payload) as Data) : null
    check(
      details &&
        details.program === d.cycle &&
        details.area === event.area &&
        details.enabled === copy.active &&
        details.settlement === laser.paid,
      laser.unpaid,
    )
  }
  check(
    day &&
      time &&
      day >= event.day! &&
      day <= event.until! &&
      time >= event.start! &&
      event.status === copy.active &&
      !d.appointment &&
      d.result !== copy.decline,
    copy.invalidInvitation,
  )
  const service = await tx.service.findFirst({
    where: {
      tenantId,
      id: event.service!,
      isActive: true,
      OR: [{ clinicId: null }, { clinicId: scope }],
      doctors: { some: { doctorId: event.doctor! } },
    },
  })
  check(
    service && minute(time) + service.durationMinutes <= minute(event.end!),
    copy.invalidService,
  )
  const cycle = await tx.treatmentCycle.findFirst({
    where: {
      tenantId,
      id: d.cycle!,
      customerId: d.target!,
      serviceId: service.id,
      doctorId: event.doctor!,
      status: { in: active },
      customer: { isActive: true },
    },
  })
  check(cycle && cycle.completedSessions < cycle.totalSessions, copy.inactiveCycle)
  check(
    !(await tx.appointment.findFirst({
      where: {
        tenantId,
        cycleId: cycle.id,
        status: { in: ['BOOKED', 'AWAITING_ARRIVAL', 'ARRIVED'] },
      },
    })),
    copy.alreadyBooked,
  )
  const args = {
    tx,
    clinicId: scope,
    customerId: d.target!,
    doctorId: cycle.doctorId,
    serviceId: service.id,
    localDate: asLocalDate(day),
    localTime: asLocalTime(time),
    durationMinutes: service.durationMinutes,
    priceAtBooking: service.price,
    depositAmount: service.depositAmount,
    source: ctx ? 'RECEPTION' : 'WEBSITE',
    cycleId: cycle.id,
  }
  const booked = await (ctx
    ? bookAppointment({ ...args, ctx })
    : bookPublicAppointment({
        ...args,
        ctx: {
          tenantId,
          role: 'public',
          userId: asUserId('public'),
          clinicId: asClinicId(scope),
          overrides: { granted: [], revoked: [] },
        },
      }))
  if (event.resource !== calendarInput(service.bookingCalendar)?.resource)
    await reserveResource(
      tx,
      tenantId,
      scope,
      event,
      day,
      time,
      service.durationMinutes,
      booked.id,
      ctx?.userId || d.target!,
    )
  return booked
}
export async function contacts(
  s: Store,
  form: FormData,
  kind: string,
  ref: string,
  action: string,
  d: Data,
) {
  const { get, list, save, tx, tenantId, scope, area } = s
  const call = area === 'calls'
  if (kind === 'enrollment') {
    check(
      !list(kind).some(
        (x) => x.ref !== ref && x.data.program === d.program && x.data.area === d.area,
      ),
      copy.duplicateSlug,
    )
    return save(kind, ref, d)
  }
  if (kind === 'recipient') {
    const event = get(call ? 'call' : 'incident', d.source!)
    if (action === 'follow') return save(kind, ref, { ...d, ...parse('follow', form, s.options) })
    if (action === 'book') {
      check(
        call &&
          list(kind).filter((r) => r.data.source === d.source && r.data.appointment).length <
            Number(event.capacity),
        copy.full,
      )
      const when = parse('book', form, s.options)
      check(when.day! + ' ' + when.time > s.today + ' ' + s.time)
      const appointment = await reserve(tx, tenantId, scope, event, d, when, s.ctx)
      return save(kind, ref, { ...d, appointment: appointment.id, result: copy.reserved, ...when })
    }
    const config = campaignSmsConfiguration()
    check(config.state === 'ready', copy.missingGateway)
    const gateway = createCampaignSmsGateway(config)
    if (action === 'refresh') {
      check(d.attempt)
      return {
        ref,
        attempt: d.attempt,
        run: async () =>
          d.provider
            ? (await gateway.status([d.provider])).get(d.provider)
            : gateway.reconcile(d.attempt!),
      }
    }
    check(
      action === 'send' &&
        (!call || (s.now.getTime() >= Number(d.sendAt) && event.until! >= s.today)),
      copy.notDue,
    )
    const customer = await tx.customer.findFirst({
      where: { id: d.target!, tenantId, isActive: true, consentSms: true },
      select: { mobile: true },
    })
    check(customer, copy.noConsent)
    check(await eligible(tx, tenantId, scope, d, event, s.now), copy.ineligible)
    if (call)
      check(
        list(kind).filter((r) => r.data.source === d.source && r.data.appointment).length <
          Number(event.capacity),
        copy.atCapacity,
      )
    const attempt = (randomBytes(8).readBigUInt64BE() >> 1n || 1n).toString()
    const text = smsText(event, d)
    await save(kind, ref, { ...d, attempt, status: 'SENDING', text })
    return { ref, attempt, run: () => gateway.send({ mobile: customer.mobile, text, attempt }) }
  }
  if (call)
    check(
      d.until! >= d.day! &&
        d.until! >= s.today &&
        Number(d.capacity) > 0 &&
        Number(d.size) > 0 &&
        Number(d.gap) <= 1440 &&
        d.date! <= d.until!,
      copy.invalidPlan,
    )
  if (action !== 'confirm') return save(kind, ref, { ...d, status: copy.draft })
  if (call) {
    const skips = toLatinDigits(d.exclusions || '')
      .split(/[,،]/)
      .map((v) => v.trim())
      .filter(Boolean)
    check(
      skips.every((v) => isValidLocalDate(v) && v >= d.day! && v <= d.until!),
      laser.invalid,
    )
    d.exclusions = skips.join(',')
    if (d.type === laser.title)
      check(d.area && d.day!.slice(0, 7) === d.until!.slice(0, 7), laser.invalid)
    check(
      await tx.serviceDoctor.findFirst({
        where: { tenantId, serviceId: d.service!, doctorId: d.doctor! },
      }),
      copy.invalidService,
    )
  }
  const targets: Data[] = []
  const select = { firstName: true, lastName: true, consentSms: true }
  if (call) {
    const cycles = await tx.treatmentCycle.findMany({
      where: {
        tenantId,
        serviceId: d.service!,
        doctorId: d.doctor!,
        status: { in: active },
        customer: { isActive: true, OR: [{ primaryClinicId: scope }, { primaryClinicId: null }] },
        OR: [
          { nextDueDate: null },
          { nextDueDate: { lte: toUtcInstant(asLocalDate(d.until!), asLocalTime('23:59')) } },
        ],
      },
      select: {
        id: true,
        customerId: true,
        customer: { select },
        completedSessions: true,
        totalSessions: true,
      },
      orderBy: { nextDueDate: 'asc' },
    })
    const open = new Set(
      (
        await tx.appointment.findMany({
          where: {
            tenantId,
            cycleId: { in: cycles.map((c) => c.id) },
            status: { in: ['BOOKED', 'AWAITING_ARRIVAL', 'ARRIVED'] },
          },
          select: { cycleId: true },
        })
      ).map((a) => a.cycleId),
    )
    for (const c of cycles)
      if (
        c.completedSessions < c.totalSessions &&
        !open.has(c.id) &&
        !targets.some((t) => t.target === c.customerId)
      ) {
        const sendAt =
          toUtcInstant(asLocalDate(d.date!), asLocalTime(d.time!)).getTime() +
          Math.floor(targets.length / Number(d.size)) * Number(d.gap) * 60000
        const plan = list('enrollment').find(
          (x) =>
            x.data.program === c.id &&
            x.data.area === d.area &&
            x.data.enabled === copy.active &&
            x.data.settlement === laser.paid,
        )
        if (d.type === laser.title && !plan) continue
        targets.push({
          cycle: c.id,
          plan: plan?.ref || '',
          target: c.customerId,
          recipient: c.customer.firstName + ' ' + (c.customer.lastName || ''),
          sendAt: String(sendAt),
          remaining: String(c.totalSessions - c.completedSessions),
        })
      }
  } else {
    const appointments = await tx.appointment.findMany({
      where: {
        tenantId,
        clinicId: scope,
        localDate: d.day!,
        isSlotBlock: false,
        status: { in: ['BOOKED', 'AWAITING_ARRIVAL', 'ARRIVED'] },
        ...(d.doctor ? { doctorId: d.doctor } : {}),
        ...(d.service ? { serviceId: d.service } : {}),
      },
      select: {
        id: true,
        customerId: true,
        customer: { select },
        localTime: true,
        durationMinutes: true,
      },
    })
    for (const a of appointments)
      if (
        a.customer &&
        a.customerId &&
        overlaps(
          minute(a.localTime),
          minute(a.localTime) + a.durationMinutes,
          minute(d.start!),
          minute(d.end!),
        )
      )
        targets.push({
          target: a.customerId,
          recipient: a.customer.firstName + ' ' + (a.customer.lastName || ''),
          appointmentId: a.id,
          time: a.localTime,
        })
  }
  check(targets.length, laser.empty)
  await save(kind, ref, { ...d, status: copy.active, audience: String(targets.length) })
  if (targets.length)
    await tx.operationRecord.createMany({
      data: targets.map((t, i) => ({
        ...s.where,
        actor: s.actor,
        ref: randomUUID(),
        kind: 'recipient',
        payload: JSON.stringify({
          ...t,
          priority: String(i + 1),
          source: ref,
          title: d.title,
          status: copy.queued,
        }),
      })),
    })
}
