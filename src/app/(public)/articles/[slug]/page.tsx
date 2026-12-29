import { copy } from '@/app/_operations/catalog'
import { notFound } from 'next/navigation'
import { Block, published } from '@/app/_operations/published'
type Props = { params: Promise<{ slug: string }> }
async function article(props: Props) {
  const { slug } = await props.params
  const d = (await published()).find((x) => x.slug === slug && x.page === copy.articles)
  if (!d) notFound()
  return d
}
export async function generateMetadata(props: Props) {
  const d = await article(props)
  return { title: d.title, description: d.seo || d.body?.slice(0, 160) }
}
export default async function Page(props: Props) {
  return <Block d={await article(props)} />
}
