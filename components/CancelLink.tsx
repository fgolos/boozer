import Link from 'next/link'

type Props = {
  href: string
}

export default function CancelLink({ href }: Props) {
  return (
    <Link
      href={href}
      className="inline-flex min-h-11 items-center text-sm font-semibold text-gray-500 hover:text-gray-700 active:text-gray-800 transition-colors"
    >
      Cancel
    </Link>
  )
}
