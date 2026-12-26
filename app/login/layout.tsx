import type { Metadata } from 'next'
import { DevBadge } from '@/components/ui/DevBadge'

export const metadata: Metadata = {
  title: 'Sign In',
}

export default function LoginLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <>
      <DevBadge className="absolute top-4 right-4" />
      {children}
    </>
  )
}
