// src/app/(public)/page.tsx

/**
 * «خانه» — `02-architecture.md` §9's `index.html`.
 */

import Link from 'next/link'
import Image from 'next/image'

import { prisma, runInTenantReadScope } from '@/core/db'
import { resolveTenantId } from '@/app/_shell/tenant'
import { PublicCardImage } from '@/app/_public/card-image'
import { Icon } from '@/core/components/icons'
import {
  formatMoney,
  PERSIAN_LIST_SEPARATOR,
  renderMessage,
  toPersianDigits,
} from '@/core/localization'

import {
  PUBLIC_HOME,
  publicBeforeAfter,
  publicClinicImages,
  publicDoctors,
  publicServices,
  type PublicDoctor,
  type PublicService,
  type TrustItem,
} from '@/modules/public-site'

export const metadata = { title: PUBLIC_HOME.hero.title }

import {Block,published} from '@/app/_operations/published'
import {shortcuts,copy,design} from '@/app/_operations/catalog'
export default async function HomePage() {
  const tenantId = await resolveTenantId()
  const { services, doctors, gallery, clinic } = await readHome(tenantId)
  const hasGallery = gallery.length > 0
  const blocks=await published()
  const home=blocks.filter(d=>d.page===design.home)
  const hero=home.find(d=>d.type===design.hero)
  const layout=blocks.find(d=>d.heroOrder)
  const team=(
      <div className="bg-bg px-[var(--content-pad)] py-12 panel:px-[var(--content-pad-sm)]">
        <div className={`mx-auto grid max-w-[1200px] gap-8 ${hasGallery ? 'panel:grid-cols-2' : ''}`}>
          {hasGallery && <BeforeAfterSection gallery={gallery} />}
          <DoctorsSection doctors={doctors} fullWidth={!hasGallery} />
        </div>
      </div>
  )
  const sections=[
    {order:Number(layout?.heroOrder??0),node:hero?<Block d={hero}/>:<Hero heroImageUrl={clinic?.heroImageUrl}/>},
    ...home.filter(d=>d!==hero).map(d=>({order:Number(d.position),node:<Block d={d}/> })),
    {order:Number(layout?.trustOrder??100),node:layout?.trust!==design.hidden&&<TrustBar/>},
    {order:Number(layout?.servicesOrder??200),node:layout?.listServices!==design.hidden&&<ServicesSection services={services}/>},
    {order:Number(layout?.teamOrder??300),node:layout?.team!==design.hidden&&team}
  ]
  return <>{sections.sort((a,b)=>a.order-b.order).map((part,i)=><div key={i}>{part.node}</div>)}
  {blocks.some(d=>d.page===copy.articles)&&<Link href="/articles" className="mx-auto block w-fit p-4 font-bold text-brand">{shortcuts.articles}</Link>}</>
}

/** §30 — the gradient banner, the two actions and the 16/11 media. */
function Hero({ heroImageUrl }: { readonly heroImageUrl?: string | null }) {
  const hero = PUBLIC_HOME.hero
  return (
    <section
      className="px-[var(--content-pad)] py-[72px] panel:px-[var(--content-pad-sm)]"
      style={{ backgroundImage: 'linear-gradient(105deg, var(--brand-50) 0%, var(--bg-alt) 55%, var(--surface-sunken) 100%)' }}
    >
      <div className={`mx-auto grid w-full max-w-[1200px] items-center gap-10 ${heroImageUrl ? 'panel:grid-cols-2' : ''}`}>
        <div className="flex flex-col gap-5">
          <span className="inline-flex w-fit items-center rounded-full bg-surface/70 px-3.5 py-1.5 text-xs font-semibold text-brand-700">
            {hero.badge}
          </span>
          <h1 className="text-[42px] font-extrabold leading-[1.45] text-ink">
            {hero.title}
            <span className="block text-brand">{hero.titleHighlight}</span>
          </h1>
          <p className="max-w-[520px] text-base leading-8 text-ink-2">{hero.lead}</p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link
              href={hero.primaryCta.href}
              className="inline-flex items-center justify-center rounded-lg bg-brand-btn px-6 py-3 text-sm font-semibold text-ink-inverse no-underline transition-colors hover:bg-brand"
            >
              {hero.primaryCta.label}
            </Link>
            <Link
              href={hero.secondaryCta.href}
              className="inline-flex items-center justify-center rounded-lg border border-line bg-surface px-6 py-3 text-sm font-semibold text-ink no-underline transition-colors hover:border-brand-300"
            >
              {hero.secondaryCta.label}
            </Link>
          </div>
        </div>
        {heroImageUrl ? (
          <div className="relative aspect-[16/11] overflow-hidden rounded-[24px] bg-brand-50">
            <Image
              src={heroImageUrl}
              alt=""
              fill
              sizes="(max-width: 768px) 100vw, 50vw"
              className="object-cover"
              priority
            />
          </div>
        ) : null}
      </div>
    </section>
  )
}

/** §31 — four facts, a vertical divider between them, an icon and two lines each. */
function TrustBar() {
  const items: readonly TrustItem[] = PUBLIC_HOME.trust.items
  return (
    <section className="border-b border-line bg-surface px-[var(--content-pad)] py-6 panel:px-[var(--content-pad-sm)]">
      <div className="mx-auto grid w-full max-w-[1200px] gap-6 panel:grid-cols-4 panel:gap-0">
        {items.map((item, index) => (
          <div
            key={item.title}
            className="flex flex-col items-center justify-center gap-1.5 text-center panel:border-r panel:border-line panel:py-1 first:panel:border-r-0"
            style={index === 0 ? { borderRightWidth: 0 } : undefined}
          >
            <span className="grid size-[26px] place-items-center text-brand">
              <Icon name={item.icon} size="compact" />
            </span>
            <span className="text-[13px] font-bold text-ink">{item.title}</span>
            <span className="text-[11.5px] text-ink-2">{item.subtitle}</span>
          </div>
        ))}
      </div>
    </section>
  )
}

function ServicesSection({ services }: { readonly services: readonly PublicService[] }) {
  const copy = PUBLIC_HOME.services
  return (
    <section className="px-[var(--content-pad)] py-16 panel:px-[var(--content-pad-sm)]">
      <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-8">
        <SectionHeader title={copy.title} lead={copy.lead} action={{ href: '/services', label: copy.viewAll }} />
        {services.length === 0 ? (
          <p className="text-sm text-ink-2">{copy.empty}</p>
        ) : (
          <div className="grid grid-cols-2 gap-3 panel:grid-cols-6">
            {services.slice(0, 6).map((service) => (
              <ServiceCard key={service.id} service={service} copy={copy} />
            ))}
          </div>
        )}
      </div>
    </section>
  )
}

function ServiceCard({
  service,
  copy,
}: {
  readonly service: PublicService
  readonly copy: typeof PUBLIC_HOME.services
}) {
  return (
    <Link
      href={`/service/${service.id}`}
      className="group relative flex flex-col overflow-hidden rounded-[18px] border border-line bg-surface no-underline transition-[transform,box-shadow,border-color] duration-200 hover:-translate-y-[3px] hover:border-brand-300 hover:shadow-2"
    >
      <PublicCardImage kind="service" src={service.imageUrl} />
      <div className="flex flex-1 flex-col items-center gap-2 p-3 text-center">
        <h3 className="text-sm font-bold text-ink">{service.name}</h3>
        <p className="line-clamp-2 text-xs leading-6 text-ink-2">
          {service.siteDescription ?? service.category}
        </p>
        <div className="mt-1 flex items-center gap-2 text-[11.5px] text-ink-2">
          <span className="flex items-center gap-1">
            <Icon name="clock" size="compact" />
            {renderMessage(copy.duration, { minutes: toPersianDigits(service.durationMinutes) })}
          </span>
        </div>
        <p className="mt-auto pt-1 text-[13px] font-bold text-brand-700">
          {service.showPriceOnSite ? `${copy.priceFrom} ${formatMoney(service.price)}` : copy.priceFrom}
        </p>
      </div>
    </Link>
  )
}

/** §33 — the team's cards, square images and an arrow that inverts on hover. */
function DoctorsSection({ doctors, fullWidth }: {
  readonly doctors: readonly PublicDoctor[]
  readonly fullWidth: boolean
}) {
  const copy = PUBLIC_HOME.doctors
  return (
    <section className="flex min-w-0 flex-col gap-4">
      <SectionHeader title={copy.title} lead={copy.lead} action={{ href: '/doctors', label: copy.viewAll }} />
      {doctors.length === 0 ? (
        <p className="text-sm text-ink-2">{copy.empty}</p>
      ) : (
        <div className={`grid grid-cols-2 gap-3 ${fullWidth ? 'panel:grid-cols-4' : ''}`}>
          {doctors.slice(0, 4).map((doctor) => (
            <DoctorCard key={doctor.id} doctor={doctor} copy={copy} />
          ))}
        </div>
      )}
    </section>
  )
}

function DoctorCard({
  doctor,
  copy,
}: {
  readonly doctor: PublicDoctor
  readonly copy: typeof PUBLIC_HOME.doctors
}) {
  return (
    <div className="flex flex-col overflow-hidden rounded-[18px] border border-line bg-surface">
      <PublicCardImage kind="doctor" src={doctor.avatarUrl} />
      <div className="flex flex-col gap-3 p-4">
        <div className="flex flex-col gap-1">
          <h3 className="text-[13px] font-bold text-ink">{doctor.name}</h3>
          <p className="text-[11.5px] text-ink-2">{doctor.specialties.join(PERSIAN_LIST_SEPARATOR)}</p>
        </div>
        <Link
          href="/booking"
          className="group inline-flex items-center justify-between gap-2 rounded-lg border border-line px-3 py-2 text-xs font-semibold text-ink no-underline transition-colors hover:border-brand"
        >
          {copy.visit}
          <span className="grid size-8 place-items-center rounded-full bg-brand-50 text-brand transition-colors group-hover:bg-brand group-hover:text-ink-inverse">
            <Icon name="chevronStart" size="compact" />
          </span>
        </Link>
      </div>
    </div>
  )
}

function BeforeAfterSection({
  gallery,
}: {
  readonly gallery: readonly { readonly id: string; readonly path: string; readonly caption: string | null }[]
}) {
  const copy = PUBLIC_HOME.beforeAfter
  return (
    <section className="flex min-w-0 flex-col gap-4">
      <SectionHeader title={copy.title} />
      <div className="grid grid-cols-2 gap-3">
        {gallery.slice(0, 6).map((image) => (
          <div key={image.id} className="relative aspect-[4/3] overflow-hidden rounded-lg bg-surface">
            <Image
              src={image.path}
              alt={image.caption ?? copy.title}
              fill
              sizes="(max-width: 1024px) 50vw, 25vw"
              className="object-contain"
            />
          </div>
        ))}
      </div>
    </section>
  )
}

function SectionHeader({
  title,
  lead,
  action,
}: {
  readonly title: string
  readonly lead?: string
  readonly action?: { readonly href: string; readonly label: string }
}) {
  return (
    <div className="flex flex-col items-start justify-between gap-3 panel:flex-row panel:items-end">
      <div className="flex flex-col gap-2">
        <h2 className="text-2xl font-bold text-ink">{title}</h2>
        {lead && <p className="text-sm text-ink-2">{lead}</p>}
      </div>
      {action === undefined ? null : (
        <Link
          href={action.href}
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand no-underline"
        >
          {action.label}
          <Icon name="chevronStart" size="compact" />
        </Link>
      )}
    </div>
  )
}

/**
 * The page's reads in one scoped transaction.
 */
async function readHome(tenantId: Awaited<ReturnType<typeof resolveTenantId>>) {
  if (tenantId === null) return { services: [], doctors: [], gallery: [], clinic: null }

  return runInTenantReadScope({ tenantId, clinicId: null, role: 'public', userId: 'public' }, prisma(), async (tx) => {
    const [services, doctors, gallery, clinic] = await Promise.all([
      publicServices(tx, tenantId),
      publicDoctors(tx, tenantId),
      publicBeforeAfter(tx, tenantId),
      publicClinicImages(tx, tenantId),
    ])
    return { services, doctors, gallery, clinic }
  })
}
