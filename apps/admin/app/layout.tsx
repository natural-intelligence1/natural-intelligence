import type { Metadata } from 'next'
import { dmSans } from './fonts'
import './globals.css'

export const metadata: Metadata = {
  title: 'Natural Intelligence — Admin',
  description: 'Admin portal',
}

// Bare shell — no auth check here.
// /login renders directly inside this shell (no sidebar, no redirects).
// All protected routes are wrapped by app/(protected)/layout.tsx which
// enforces auth and renders the sidebar.
export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="en" className={dmSans.variable}>
      <body>
        {children}
      </body>
    </html>
  )
}
