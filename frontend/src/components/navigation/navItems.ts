import type { LucideIcon } from 'lucide-react'
import {
  ClipboardList,
  LayoutDashboard,
  Package,
  Sparkles,
  Truck,
} from 'lucide-react'

export interface PublicNavItem {
  label: string
  to: string
  end?: boolean
}

export interface CoordinatorNavItem {
  label: string
  to: string
  icon: LucideIcon
  end?: boolean
}

export const PUBLIC_NAV_ITEMS: readonly PublicNavItem[] = [
  { label: 'Home', to: '/', end: true },
  { label: 'Request Relief', to: '/request-relief' },
  { label: 'Donate', to: '/donate' },
  { label: 'How It Works', to: '/how-it-works' },
]

export const COORDINATOR_NAV_ITEMS: readonly CoordinatorNavItem[] = [
  {
    label: 'Overview',
    to: '/coordinator',
    icon: LayoutDashboard,
    end: true,
  },
  {
    label: 'Relief Requests',
    to: '/coordinator/requests',
    icon: ClipboardList,
  },
  {
    label: 'Donations & Inventory',
    to: '/coordinator/donations',
    icon: Package,
  },
  {
    label: 'AI Recommendations',
    to: '/coordinator/ai-recommendations',
    icon: Sparkles,
  },
  {
    label: 'Distribution Tracking',
    to: '/coordinator/distributions',
    icon: Truck,
  },
]
