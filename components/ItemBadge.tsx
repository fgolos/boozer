import type { Item } from '@/lib/types'
import Link from 'next/link'
import { route } from '@/lib/routes'

type Props = {
  item: Item
  linkable?: boolean
}

export default function ItemBadge({ item, linkable = true }: Props) {
  const content = (
    <span className="inline-flex items-center gap-1 text-xs bg-amber-100 text-amber-800 rounded-full px-2.5 py-0.5">
      <span className="font-medium">{item.name}</span>
      {item.category && (
        <>
          <span className="opacity-50">·</span>
          <span>{item.category}</span>
        </>
      )}
    </span>
  )

  if (linkable) {
    return <Link href={route.itemDetail(item.id)}>{content}</Link>
  }
  return content
}
