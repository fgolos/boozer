import Link from 'next/link'

type Props = {
  href: string
}

export default function CancelLink({ href }: Props) {
  return (
    <Link
      href={href}
      className="inline-flex min-h-11 min-w-11 items-center justify-center px-4 py-2 border border-gray-300 text-gray-700 rounded-xl text-sm font-semibold hover:bg-gray-50 transition-colors"
    >
      Cancel
    </Link>
  )
}
