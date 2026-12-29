import Link from 'next/link'
import Image from 'next/image'
import { copy, type Data } from './catalog'
export function Block({ d }: { d: Data }) {
  const tone =
    d.tone === copy.dark
      ? 'bg-brand-700 text-white'
      : d.tone === copy.blue
        ? 'bg-brand-50 text-ink'
        : 'bg-surface text-ink'
  return (
    <article
      className={
        'mx-auto my-5 w-full max-w-[1200px] rounded-2xl p-6 ' +
        tone +
        (d.layout === copy.centered
          ? ' text-center'
          : d.layout === copy.visual
            ? ' grid gap-6 panel:grid-cols-2'
            : '')
      }
    >
      {d.image && (
        <Image
          width={1200}
          height={640}
          unoptimized
          loading="lazy"
          referrerPolicy="no-referrer"
          src={d.image}
          alt={d.alt || ''}
          className="max-h-96 w-full rounded-xl object-cover"
        />
      )}
      <div>
        {d.type === copy.faq ? (
          <details>
            <summary className="cursor-pointer font-bold">{d.title}</summary>
            <p className="mt-3 whitespace-pre-line">{d.body}</p>
          </details>
        ) : (
          <>
            <h2 className="text-2xl font-bold">{d.title}</h2>
            <p className="my-4 whitespace-pre-line leading-8">{d.body}</p>
          </>
        )}
        {d.link && (
          <Link className="underline" href={d.link}>
            {copy.more}
          </Link>
        )}
      </div>
    </article>
  )
}
