import { copy } from '@/app/_operations/catalog'
import { Published } from '@/app/_operations/published'
export default function Page() {
  return <Published page={copy.articles} />
}
