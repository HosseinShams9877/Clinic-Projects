import type { Prisma, PrismaClient } from '@prisma/client'
import { addLocalDays, fromUtcInstant, minutesToTime, toUtcInstant } from '@/core/localization'

export async function seedDoctorHistory(
  client: PrismaClient,
  tenantId: string,
  clinicId: string,
  doctorIds: readonly string[],
  customers: readonly { id: string }[],
  services: readonly { id: string; price: bigint; durationMinutes: number }[],
  now: Date,
) {
  const today = fromUtcInstant(now, 210).localDate
  const existing = await client.appointment.findMany({
    where: { tenantId, localDate: { lt: today } },
    select: { doctorId: true, slotKey: true },
  })
  const occupied = new Set(existing.map(row => row.doctorId + row.slotKey))
  const visits: Prisma.AppointmentCreateManyInput[] = []
  const payments: Prisma.PaymentCreateManyInput[] = []
  for (let back = 364; back > 0; back--) {
    const date = addLocalDays(today, -back)
    const day = Math.floor(toUtcInstant(date, minutesToTime(720), 210).getTime() / 86400000)
    for (const [index, doctorId] of doctorIds.entries()) {
      const demand = Math.sin(day / 18 + index) + Math.cos(day / 8)
      const count = Math.min(index === 0 ? 6 : 8, Math.max(1, Math.round(4 + index + demand)))
      for (let slot = 0; slot < count; slot++) {
        const key = day * 31 + index * 13 + slot * 7
        const service = services[key % services.length]!
        const customerId = customers[key % customers.length]!.id
        const localTime = minutesToTime((8 + index * 2 + slot) * 60)
        const scheduledAt = toUtcInstant(date, localTime, 210)
        const slotKey = scheduledAt.toISOString()
        if (occupied.has(doctorId + slotKey)) continue
        const id = ['ai', doctorId, date, slot].join('-')
        const status = key % 13 === 0 ? 'CANCELLED' : key % (8 + index) === 0 ? 'NO_SHOW' : 'COMPLETED'
        visits.push({
          id, tenantId, clinicId, doctorId, customerId, serviceId: service.id,
          scheduledAt, localDate: date, localTime, durationMinutes: service.durationMinutes,
          status, source: 'RECEPTION', slotKey, priceAtBooking: service.price,
          resultRecordedAt: status === 'COMPLETED' ? scheduledAt : null,
          cancelledAt: status === 'CANCELLED' ? scheduledAt : null,
        })
        if (status === 'COMPLETED') {
          payments.push({
            id: 'paid-' + id, tenantId, appointmentId: id, customerId,
            amount: service.price, recordedByUserId: doctorId, paidAt: scheduledAt,
            method: 'CARD', kind: 'FINAL',
          })
        }
      }
    }
  }
  await client.$transaction(async tx => {
    await tx.appointment.createMany({ data: visits })
    await tx.payment.createMany({ data: payments })
  }, { timeout: 60000 })
  console.log('Added synthetic doctor history', visits.length, payments.length)
}
