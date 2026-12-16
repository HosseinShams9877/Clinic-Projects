import { Icon } from '@/core/components/icons'

export function PublicCardImage({ kind, src, compactPlaceholder = false }: {
  readonly kind: 'service' | 'doctor'
  readonly src: string | null
  readonly compactPlaceholder?: boolean
}) {
  const aspect = kind === 'service' ? 'aspect-[4/3]' : 'aspect-square'
  const frameSize = !src && compactPlaceholder ? 'h-32 panel:h-36' : aspect

  return (
    <div className={`overflow-hidden ${frameSize}`}>
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="" loading="lazy" className="size-full object-cover" />
      ) : (
        <div aria-hidden="true" className="relative grid size-full place-items-center overflow-hidden border-b border-brand-100 bg-[radial-gradient(ellipse_at_center,var(--surface),var(--brand-50)_60%,var(--brand-100))]">
          <span className="absolute -start-6 -top-12 size-32 rounded-full border border-brand-200/45" />
          <span className="absolute -end-6 -bottom-12 size-32 rounded-full border border-brand-200/45" />
          <span className="relative grid size-12 place-items-center rounded-full bg-surface/90 text-brand-700 ring-1 ring-brand-200/65">
            <Icon name="clinic" size="action" />
          </span>
        </div>
      )}
    </div>
  )
}
