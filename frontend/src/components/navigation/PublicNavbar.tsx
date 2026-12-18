import { useEffect, useState } from 'react'
import { ArrowRight, Menu, X } from 'lucide-react'
import { Link, NavLink, useLocation } from 'react-router-dom'
import { Logo } from '../brand/Logo'
import { PUBLIC_NAV_ITEMS } from './navItems'

export function PublicNavbar() {
  const { pathname } = useLocation()
  const [openPath, setOpenPath] = useState<string | null>(null)
  const mobileMenuOpen = openPath === pathname

  useEffect(() => {
    if (!mobileMenuOpen) {
      return
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setOpenPath(null)
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [mobileMenuOpen])

  return (
    <header className="sticky top-0 z-30 border-b border-orange-200/80 bg-cream/95 backdrop-blur-sm">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3.5 sm:px-6">
        <Link
          to="/"
          className="rounded-control focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          aria-label="Blanket Run Home"
        >
          <Logo variant="full" theme="light" />
        </Link>

        <nav
          aria-label="Public primary navigation"
          className="hidden items-center gap-1 md:flex"
        >
          {PUBLIC_NAV_ITEMS.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                [
                  'rounded-control px-3.5 py-2 text-sm font-medium transition-colors',
                  isActive
                    ? 'bg-orange-100 font-semibold text-primary-hover'
                    : 'text-navy/80 hover:bg-orange-100/60 hover:text-navy',
                ].join(' ')
              }
            >
              {item.label}
            </NavLink>
          ))}
        </nav>

        <div className="hidden items-center gap-3 md:flex">
          <Link
            to="/coordinator"
            className="inline-flex items-center gap-1.5 rounded-control bg-navy px-3.5 py-2 text-sm font-semibold text-white transition-colors hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            <span>Coordinator Dashboard</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>

        <button
          type="button"
          onClick={() =>
            setOpenPath((prev) => (prev === pathname ? null : pathname))
          }
          aria-expanded={mobileMenuOpen}
          aria-controls="public-mobile-menu"
          aria-label={
            mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'
          }
          className="inline-flex items-center justify-center rounded-control border border-orange-200 bg-surface p-2 text-navy transition-colors hover:bg-orange-50 md:hidden"
        >
          {mobileMenuOpen ? (
            <X className="h-5 w-5" aria-hidden="true" />
          ) : (
            <Menu className="h-5 w-5" aria-hidden="true" />
          )}
        </button>
      </div>

      {mobileMenuOpen ? (
        <div
          id="public-mobile-menu"
          className="border-t border-orange-200/80 bg-surface px-4 py-4 md:hidden"
        >
          <nav
            aria-label="Mobile public navigation"
            className="flex flex-col gap-1"
          >
            {PUBLIC_NAV_ITEMS.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                onClick={() => setOpenPath(null)}
                className={({ isActive }) =>
                  [
                    'rounded-control px-3.5 py-2.5 text-sm font-medium transition-colors',
                    isActive
                      ? 'bg-orange-100 font-semibold text-primary-hover'
                      : 'text-navy hover:bg-cream',
                  ].join(' ')
                }
              >
                {item.label}
              </NavLink>
            ))}

            <div className="mt-3 border-t border-border pt-3">
              <Link
                to="/coordinator"
                onClick={() => setOpenPath(null)}
                className="flex w-full items-center justify-center gap-2 rounded-control bg-navy px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-slate-800"
              >
                <span>Coordinator Dashboard</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>
          </nav>
        </div>
      ) : null}
    </header>
  )
}
