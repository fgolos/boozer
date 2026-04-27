'use client'

import { useSearchParams } from 'next/navigation'
import type { ReactNode } from 'react'

type Props = {
  children: ReactNode
}

export default function HideWhenSearching({ children }: Props) {
  const searchParams = useSearchParams()
  const hasQuery = !!searchParams.get('q')?.trim()
  if (hasQuery) return null
  return <>{children}</>
}
