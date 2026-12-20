import { Link, Outlet } from 'react-router-dom'
import { Logo } from '../components/brand/Logo'
import { PUBLIC_NAV_ITEMS } from '../components/navigation/navItems'
import { PublicNavbar } from '../components/navigation/PublicNavbar'
import { PublicDemoBanner } from '../components/public/PublicDemoBanner'

export function PublicLayout() {
  return (
    <div className="flex min-h-screen flex-col overflow-x-hidden bg-cream text-navy">
      <PublicDemoBanner />
      <PublicNavbar />

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6 sm:py-10">
        <Outlet />
      </main>

      <footer className="border-t border-orange-200/80 bg-surface">
        <div className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-8 sm:px-6 md:flex-row md:items-center md:justify-between">
          <div className="space-y-2">
            <Logo variant="compact" theme="light" />
            <p className="max-w-md text-xs text-muted">
              Agentic AI-powered winter relief coordination connecting
              communities, volunteers, and warming resources.
            </p>
          </div>

          <div className="flex flex-col gap-3 md:items-end">
            <nav
              aria-label="Footer navigation"
              className="flex flex-wrap gap-x-5 gap-y-2 text-xs font-medium text-navy/80"
            >
              {PUBLIC_NAV_ITEMS.map((item) => (
                <Link
                  key={item.to}
                  to={item.to}
                  className="transition-colors hover:text-primary"
                >
                  {item.label}
                </Link>
              ))}
              <Link
                to="/coordinator"
                className="transition-colors hover:text-primary"
              >
                Coordinator Dashboard
              </Link>
            </nav>
            <p className="text-xs text-muted">
              Blanket Run • Developed by team{' '}
              <span className="font-semibold text-navy">KV_sparkz</span>
            </p>
          </div>
        </div>
      </footer>
    </div>
  )
}
