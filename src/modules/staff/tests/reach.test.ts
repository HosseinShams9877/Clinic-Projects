/**
 * `manage_users` in the hands of someone who is not a manager.
 *
 * The permission can be ticked for a secretary or a doctor, and the staff page
 * then opens in their panel. What it must not become is every permission: a
 * person who manages users could otherwise make a manager, take over a manager's
 * account, or hand out what they were never given.
 */

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { Permission, Role } from '@/core/constants'
import { EMPTY_PERMISSION_OVERRIDES } from '@/core/tenant'
import type { TenantContext } from '@/core/tenant'
import { DomainError, PermissionError, asTenantId, asUserId } from '@/core/types'
import type { PrismaClient } from '@prisma/client'

import { createTestDatabase, deleteTestDatabase, type TestDatabase } from '@/core/db/tests/database'

import {
  activateMembership,
  changeMembershipRole,
  deactivateMembership,
  inviteStaff,
  resetStaffPassword,
  updateMembershipPermissions,
  updateStaffProfile,
} from '../index'

const TENANT = asTenantId('tenant-reach')
const MANAGER = asUserId('reach-manager')
const DELEGATE = asUserId('reach-delegate')
const DOCTOR = asUserId('reach-doctor')
const M_MANAGER = 'm-reach-manager'
const M_DELEGATE = 'm-reach-delegate'
const M_DOCTOR = 'm-reach-doctor'

let database: TestDatabase
let db: PrismaClient

/** A secretary who was given `manage_users` and `manage_campaigns`, and nothing else beyond the role. */
const delegate: TenantContext = {
  userId: DELEGATE,
  tenantId: TENANT,
  clinicId: null,
  role: Role.Secretary,
  overrides: { granted: [Permission.ManageUsers, Permission.ManageCampaigns], revoked: [] },
}
const manager: TenantContext = {
  userId: MANAGER,
  tenantId: TENANT,
  clinicId: null,
  role: Role.Manager,
  overrides: EMPTY_PERMISSION_OVERRIDES,
}
const plainSecretary: TenantContext = { ...delegate, overrides: EMPTY_PERMISSION_OVERRIDES }

const tx = () => db as never

beforeAll(async () => {
  database = await createTestDatabase()
  db = database.unscoped
})

afterAll(async () => {
  await deleteTestDatabase(database)
})

beforeEach(async () => {
  await db.$transaction([
    db.auditLog.deleteMany(),
    db.session.deleteMany(),
    db.membership.deleteMany(),
    db.user.deleteMany(),
    db.clinic.deleteMany(),
    db.tenantSettings.deleteMany(),
    db.tenant.deleteMany(),
  ])
  await db.tenant.create({ data: { id: TENANT, slug: 'reach', name: 'الف', isActive: true } })
  await db.user.createMany({
    data: [
      [MANAGER, '09120000201'],
      [DELEGATE, '09120000202'],
      [DOCTOR, '09120000203'],
    ].map(([id, mobile]) => ({
      id: id as string,
      tenantId: TENANT,
      mobile: mobile as string,
      firstName: 'کاربر',
      lastName: 'تست',
      passwordHash: 'original',
      isActive: true,
    })),
  })
  await db.membership.createMany({
    data: [
      { id: M_MANAGER, tenantId: TENANT, userId: MANAGER, role: Role.Manager },
      {
        id: M_DELEGATE,
        tenantId: TENANT,
        userId: DELEGATE,
        role: Role.Secretary,
        overrides: JSON.stringify(delegate.overrides),
      },
      { id: M_DOCTOR, tenantId: TENANT, userId: DOCTOR, role: Role.Doctor },
    ],
  })
})

const beyond = { messageKey: 'staff.beyondOwnReach' }

describe('a secretary who was given manage_users', () => {
  it('manages the staff below the managers', async () => {
    const invited = await inviteStaff({
      tx: tx(),
      ctx: delegate,
      mobile: '09120000299',
      firstName: 'پزشک',
      lastName: 'تازه',
      password: 'a-long-password',
      role: Role.Doctor,
    })
    expect(invited.role).toBe(Role.Doctor)

    await updateStaffProfile({
      tx: tx(),
      ctx: delegate,
      membershipId: M_DOCTOR,
      firstName: 'نام',
      lastName: 'تازه',
    })
    await resetStaffPassword({
      tx: tx(),
      ctx: delegate,
      membershipId: M_DOCTOR,
      password: 'another-long-password',
    })
    await deactivateMembership({ tx: tx(), ctx: delegate, membershipId: M_DOCTOR })
    await activateMembership({ tx: tx(), ctx: delegate, membershipId: M_DOCTOR })
    const changed = await changeMembershipRole({
      tx: tx(),
      ctx: delegate,
      membershipId: M_DOCTOR,
      role: Role.Secretary,
    })
    expect(changed.role).toBe(Role.Secretary)
  })

  it('cannot make a manager, by invitation or by a change of role', async () => {
    await expect(
      inviteStaff({
        tx: tx(),
        ctx: delegate,
        mobile: '09120000298',
        firstName: 'مدیر',
        lastName: 'دوم',
        password: 'a-long-password',
        role: Role.Manager,
      }),
    ).rejects.toMatchObject(beyond)
    await expect(
      changeMembershipRole({ tx: tx(), ctx: delegate, membershipId: M_DOCTOR, role: Role.Manager }),
    ).rejects.toMatchObject(beyond)
    expect(await db.membership.count({ where: { role: Role.Manager } })).toBe(1)
  })

  it('cannot touch a manager’s account in any way', async () => {
    const attempts = [
      () =>
        resetStaffPassword({
          tx: tx(),
          ctx: delegate,
          membershipId: M_MANAGER,
          password: 'a-long-password',
        }),
      () => deactivateMembership({ tx: tx(), ctx: delegate, membershipId: M_MANAGER }),
      () => activateMembership({ tx: tx(), ctx: delegate, membershipId: M_MANAGER }),
      () =>
        updateStaffProfile({
          tx: tx(),
          ctx: delegate,
          membershipId: M_MANAGER,
          firstName: 'x',
          lastName: 'y',
        }),
      () =>
        changeMembershipRole({
          tx: tx(),
          ctx: delegate,
          membershipId: M_MANAGER,
          role: Role.Doctor,
        }),
    ]
    for (const attempt of attempts) {
      await expect(attempt()).rejects.toBeInstanceOf(DomainError)
    }
    const row = await db.user.findUniqueOrThrow({ where: { id: MANAGER } })
    expect(row).toMatchObject({ passwordHash: 'original', firstName: 'کاربر' })
    expect(await db.membership.findUniqueOrThrow({ where: { id: M_MANAGER } })).toMatchObject({
      role: Role.Manager,
      isActive: true,
    })
  })

  it('grants only what they hold themselves', async () => {
    const given = await updateMembershipPermissions({
      tx: tx(),
      ctx: delegate,
      membershipId: M_DOCTOR,
      granted: [Permission.ManageCampaigns, Permission.ViewDebts],
      revoked: [],
    })
    expect(given.overrides.granted).toEqual(
      expect.arrayContaining([Permission.ManageCampaigns, Permission.ViewDebts]),
    )

    // `manage_services` and `manage_clinic_settings` were never ticked for the delegate.
    await expect(
      updateMembershipPermissions({
        tx: tx(),
        ctx: delegate,
        membershipId: M_DOCTOR,
        granted: [Permission.ManageCampaigns, Permission.ViewDebts, Permission.ManageServices],
        revoked: [],
      }),
    ).rejects.toMatchObject(beyond)
    await expect(
      updateMembershipPermissions({
        tx: tx(),
        ctx: delegate,
        membershipId: M_DOCTOR,
        granted: [Permission.ManageClinicSettings],
        revoked: [],
      }),
    ).rejects.toMatchObject(beyond)
  })

  it('keeps a grant a manager made when saving the person’s other ticks', async () => {
    await updateMembershipPermissions({
      tx: tx(),
      ctx: manager,
      membershipId: M_DOCTOR,
      granted: [Permission.ManageServices],
      revoked: [],
    })
    // The modal sends the whole set back; the manager's own grant is in it and is not new.
    const saved = await updateMembershipPermissions({
      tx: tx(),
      ctx: delegate,
      membershipId: M_DOCTOR,
      granted: [Permission.ManageServices, Permission.ViewDebts],
      revoked: [],
    })
    expect(saved.overrides.granted).toEqual(
      expect.arrayContaining([Permission.ManageServices, Permission.ViewDebts]),
    )
  })
})

describe('everyone else', () => {
  it('a manager is not limited by any of it', async () => {
    const second = await inviteStaff({
      tx: tx(),
      ctx: manager,
      mobile: '09120000297',
      firstName: 'مدیر',
      lastName: 'دوم',
      password: 'a-long-password',
      role: Role.Manager,
    })
    expect(second.role).toBe(Role.Manager)
    await updateMembershipPermissions({
      tx: tx(),
      ctx: manager,
      membershipId: M_DOCTOR,
      granted: Object.values(Permission),
      revoked: [],
    })
  })

  it('a secretary without the permission reaches none of it', async () => {
    await expect(
      resetStaffPassword({
        tx: tx(),
        ctx: plainSecretary,
        membershipId: M_DOCTOR,
        password: 'a-long-password',
      }),
    ).rejects.toBeInstanceOf(PermissionError)
  })
})
