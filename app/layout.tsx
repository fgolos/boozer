import type { Metadata, Viewport } from 'next'
import './globals.css'
import { PURCHASE_CARD_CSS } from '@/supabase/functions/boozer-mcp/shared/purchase-card-style'
import { GeoProvider } from '@/lib/context/GeoContext'

export const metadata: Metadata = {
  title: {
    default: 'Boozer',
    template: '%s | Boozer',
  },
  description: 'Track your liquor & wine purchases',
  manifest: '/manifest.json',
  icons: {
    apple: [
      { url: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
    ],
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: 'Boozer',
  },
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  viewportFit: 'cover',
  themeColor: '#4f46e5',
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="en">
      <head><style>{PURCHASE_CARD_CSS}</style></head>
      <body className="bg-gray-50 text-gray-900 min-h-screen antialiased">
        <GeoProvider>
          {children}
        </GeoProvider>
      </body>
    </html>
  )
}
