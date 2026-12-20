import { useEffect } from 'react'
import { ArrowLeft, X } from 'lucide-react'
import { Link, NavLink } from 'react-router-dom'
import { Logo } from '../brand/Logo'
import { COORDINATOR_NAV_ITEMS } from './navItems'

export interface CoordinatorSidebarProps {
  mobileOpen: boolean
  onClose: () => void
}

export function CoordinatorSidebar({
  mobileOpen,
  onClose,
}: CoordinatorSidebarProps) {
  useEffect(() => {
    if (!mobileOpen) {
      return
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        onClose()
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [mobileOpen, onClose])

  const navContent = (
    <div className="flex h-full flex-col bg-navy text-white">
      <div className="flex-1 overflow-y-auto">
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
          <Link
            to="/coordinator"
            onClick={onClose}
            className="rounded-control focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            <Logo variant="full" theme="dark" />
          </Link>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close coordinator sidebar"
            className="rounded-control p-1.5 text-slate-300 transition-colors hover:bg-slate-800 hover:text-white lg:hidden"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <div className="px-4 pt-5 pb-2">
          <p className="px-3 text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
            Coordination Workspace
          </p>
        </div>

        <nav
          aria-label="Coordinator dashboard navigation"
          className="space-y-1 px-3"
        >
          {COORDINATOR_NAV_ITEMS.map((item) => {
            const Icon = item.icon
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                onClick={onClose}
                className={({ isActive }) =>
                  [
                    'flex items-center gap-3 rounded-control px-3 py-2.5 text-sm font-medium transition-colors',
                    isActive
                      ? 'bg-primary text-white shadow-xs'
                      : 'text-slate-300 hover:bg-slate-800/80 hover:text-white',
                  ].join(' ')
                }
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{item.label}</span>
              </NavLink>
            )
          })}
        </nav>
      </div>

      <div className="border-t border-slate-800 p-4">
        <Link
          to="/"
          onClick={onClose}
          className="flex items-center gap-2 rounded-control border border-slate-700 bg-slate-800/70 px-3.5 py-2.5 text-sm font-medium text-slate-200 transition-colors hover:bg-slate-800 hover:text-white"
        >
          <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Return to Public Website</span>
        </Link>
        <p className="mt-3 px-1 text-[11px] text-slate-400">
          Dev navigation mode • Auth not enabled
        </p>
      </div>
    </div>
  )

  return (
    <>
      <aside className="hidden w-68 shrink-0 border-r border-slate-800 bg-navy lg:block">
        <div className="sticky top-0 h-dvh">{navContent}</div>
      </aside>

      {mobileOpen ? (
        <div
          className="fixed inset-0 z-40 flex lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Coordinator navigation drawer"
        >
          <div
            className="fixed inset-0 bg-navy/60 backdrop-blur-xs"
            onClick={onClose}
            aria-hidden="true"
          />
          <aside className="relative z-50 w-72 max-w-[85vw] shadow-elevated">
            {navContent}
          </aside>
        </div>
      ) : null}
    </>
  )
}
