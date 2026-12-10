import { NextResponse, type NextRequest } from 'next/server'
import { getNeonAuth } from '@/lib/neon/auth-server'

export async function POST(request: NextRequest) {
  const { error } = await getNeonAuth().signOut()
  if (error) return new NextResponse('Sign out failed', { status: 500 })
  const url = new URL('/login', request.url)
  return NextResponse.redirect(url, 303)
}