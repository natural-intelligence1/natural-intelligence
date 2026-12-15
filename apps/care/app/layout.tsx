import type { Metadata } from 'next'
import { dmSans, cormorantGaramond } from './fonts'
import './globals.css'

export const metadata: Metadata = {
  title: 'Natural Intelligence Care',
  description: 'Private clinical care portal',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${dmSans.variable} ${cormorantGaramond.variable}`}>
      <body>{children}</body>
    </html>
  )
}
