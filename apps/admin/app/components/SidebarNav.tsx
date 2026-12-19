'use client'

import Link from 'next/link'
import Image from 'next/image'
import { usePathname } from 'next/navigation'
import { copy } from '@/lib/copy'
import { adminLogout } from '@/app/actions/auth'

// The Admin Cockpit is its own group. Keeping it visually separate matters:
// People, Cases and Testing mode act on professional authority, and they
// should not read as three more entries in a list of content pages.
const cockpitLinks = [
  { href: '/people',       label: copy.nav.people },
  { href: '/cases',        label: copy.nav.cases },
  { href: '/testing-mode', label: copy.nav.testingMode },
]

const navLinks = [
  { href: '/dashboard',     label: copy.nav.dashboard },
  { href: '/applications',  label: copy.nav.applications },
  { href: '/practitioners', label: copy.nav.practitioners },
  { href: '/support',       label: copy.nav.support },
  { href: '/enquiries',     label: copy.nav.enquiries },
  { href: '/workshops',     label: copy.nav.workshops },
  { href: '/resources',     label: copy.nav.resources },
  { href: '/members',       label: copy.nav.members },
  { href: '/requests',      label: copy.nav.requests },
  { href: '/review-packs',  label: copy.nav.reviewPacks },
  { href: '/route-map',     label: copy.nav.routeMap },
  { href: '/security',      label: copy.nav.security },
]

const isDev = process.env.NODE_ENV !== 'production'

export default function SidebarNav() {
  const pathname = usePathname()

  function NavLink({ href, label }: { href: string; label: string }) {
    const isActive = pathname === href || pathname.startsWith(href + '/')
    return (
      <Link
        href={href}
        className={[
          'flex items-center px-3 py-2 rounded-md text-sm font-medium transition-colors',
          isActive
            ? 'bg-sidebar-bgHover text-sidebar-textActive'
            : 'text-sidebar-textMuted hover:text-sidebar-text hover:bg-sidebar-bgHover',
        ].join(' ')}
      >
        {label}
      </Link>
    )
  }

  return (
    <aside className="w-64 flex-shrink-0 min-h-screen bg-sidebar-bg flex flex-col">
      <div className="px-6 py-5 border-b border-sidebar-border">
        <Image
          src="/images/NI_logo_thumb_transparent.png"
          alt="Natural Intelligence"
          width={28}
          height={28}
          className="h-7 w-auto"
          style={{ filter: 'invert(1)' }}
        />
      </div>

      <nav className="flex-1 px-3 py-4 space-y-0.5">
        {navLinks.map(({ href, label }) => (
          <NavLink key={href} href={href} label={label} />
        ))}

        <div className="pt-4 mt-4 border-t border-sidebar-border">
          <p className="px-3 pb-1.5 text-[10px] font-semibold tracking-[0.14em] uppercase text-sidebar-textMuted">
            {copy.nav.cockpit}
          </p>
          {cockpitLinks.map(({ href, label }) => (
            <NavLink key={href} href={href} label={label} />
          ))}
        </div>

        {isDev && (
          <div className="pt-4 mt-4 border-t border-sidebar-border">
            <NavLink href="/dev/seed" label={copy.nav.dev} />
          </div>
        )}
      </nav>

      <div className="px-3 py-4 border-t border-sidebar-border">
        <form action={adminLogout}>
          <button
            type="submit"
            className="w-full flex items-center px-3 py-2 rounded-md text-sm font-medium text-sidebar-textMuted hover:text-sidebar-text hover:bg-sidebar-bgHover transition-colors"
          >
            {copy.nav.logout}
          </button>
        </form>
      </div>
    </aside>
  )
}
