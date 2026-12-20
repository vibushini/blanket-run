import { useState } from 'react'
import { ArrowLeft, Menu } from 'lucide-react'
import { Link, Outlet, useLocation } from 'react-router-dom'
import { CoordinatorSidebar } from '../components/navigation/CoordinatorSidebar'
import { COORDINATOR_NAV_ITEMS } from '../components/navigation/navItems'
import { PublicDemoBanner } from '../components/public/PublicDemoBanner'
import { Badge } from '../components/ui/Badge'

export function CoordinatorLayout() {
  const { pathname } = useLocation()
  const [openPath, setOpenPath] = useState<string | null>(null)
  const mobileSidebarOpen = openPath === pathname

  const activeNavItem = COORDINATOR_NAV_ITEMS.find((item) =>
    item.end ? pathname === item.to : pathname.startsWith(item.to),
  )

  return (
    <div className="flex min-h-dvh overflow-x-clip bg-dashboard text-navy">
      <CoordinatorSidebar
        mobileOpen={mobileSidebarOpen}
        onClose={() => setOpenPath(null)}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <PublicDemoBanner />
        <header className="sticky top-0 z-20 border-b border-border bg-surface">
          <div className="flex items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
            <div className="flex min-w-0 items-center gap-3">
              <button
                type="button"
                onClick={() => setOpenPath(pathname)}
                aria-label="Open coordinator navigation"
                aria-expanded={mobileSidebarOpen}
                className="inline-flex items-center justify-center rounded-control border border-border bg-surface p-2 text-navy transition-colors hover:bg-dashboard lg:hidden"
              >
                <Menu className="h-5 w-5" aria-hidden="true" />
              </button>

              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-navy sm:text-base">
                  {activeNavItem?.label ?? 'Coordinator Dashboard'}
                </p>
                <p className="hidden text-xs text-muted sm:block">
                  Blanket Run Operations Portal
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2.5">
              <Badge variant="neutral" className="hidden sm:inline-flex">
                Dev Navigation • No Auth
              </Badge>
              <Link
                to="/"
                className="inline-flex items-center gap-1.5 rounded-control border border-border bg-surface px-3 py-1.5 text-xs font-semibold text-navy transition-colors hover:bg-dashboard sm:text-sm"
              >
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Public Website</span>
              </Link>
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 sm:py-8">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
