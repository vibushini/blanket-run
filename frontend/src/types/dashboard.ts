import type { Donation } from './donation'
import type { ReliefRequest, ResourceItemType, UrgencyLevel } from './relief'

/**
 * Provisional frontend dashboard aggregation types.
 *
 * Future backend integration target: GET /api/dashboard
 */

export interface DashboardKpis {
  activeReliefRequests: number
  allocatedReliefRequests: number
  totalStoredRequests: number
  peopleRepresented: number
  totalRequestedQuantity: number
  activeDonationPledges: number
  totalStoredDonations: number
  totalPledgedQuantity: number
  allocatedUnits: number
  dispatchedUnits: number
  deliveredUnits: number
  highAndCriticalRequests: number
}

export interface ResourceComparisonItem {
  itemType: ResourceItemType
  label: string
  description: string
  requestedQuantity: number
  pledgedQuantity: number
  pledgedUnits: number
  receivedUnverifiedUnits: number
  verifiedAvailableUnits: number
  shortfall: number
  surplus: number
}

export interface UrgencyBreakdownItem {
  level: UrgencyLevel
  label: string
  count: number
  percentage: number
}

export interface DashboardSummary {
  lastRefreshedAt: string
  kpis: DashboardKpis
  resourceComparison: ResourceComparisonItem[]
  urgencyBreakdown: UrgencyBreakdownItem[]
  recentRequests: ReliefRequest[]
  recentDonations: Donation[]
}
