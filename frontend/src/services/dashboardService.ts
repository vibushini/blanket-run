import type {
  DashboardSummary,
  ResourceComparisonItem,
  UrgencyBreakdownItem,
} from '../types/dashboard'
import type { Donation } from '../types/donation'
import type {
  ReliefRequest,
  ResourceItemType,
  UrgencyLevel,
} from '../types/relief'
import { RESOURCE_ITEM_OPTIONS } from '../types/relief'
import { donationService } from './donationService'
import type { DonationService } from './donationService'
import { buildInventorySummary } from './inventoryService'
import { reliefService } from './reliefService'
import type { ReliefService } from './reliefService'

/**
 * Dashboard aggregation service contract.
 *
 * Future FastAPI integration mapping (provisional):
 * - getDashboardSummary() -> GET /api/dashboard
 *
 * Aggregation rules applied in the client-side mock layer:
 * - Outstanding relief demand excludes `completed`, `cancelled`, and
 *   `dispatched` requests.
 * - Unallocated supply excludes `cancelled` and `allocated` donations, and
 *   preserves separate counts for `pledged`, `received` (unverified), and
 *   `verified` (available) units so they are not treated as interchangeable.
 * - Initial values before status updates match Phase 5D totals identically.
 */
export interface DashboardService {
  getDashboardSummary(): Promise<DashboardSummary>
}

const URGENCY_DISPLAY_ORDER: readonly {
  level: UrgencyLevel
  label: string
}[] = [
  { level: 'critical', label: 'Critical' },
  { level: 'high', label: 'High' },
  { level: 'medium', label: 'Medium' },
  { level: 'low', label: 'Low' },
]

export function isActiveReliefRequest(request: ReliefRequest): boolean {
  return (
    request.status !== 'completed' &&
    request.status !== 'cancelled' &&
    request.status !== 'dispatched'
  )
}

export function isActiveDonationPledge(donation: Donation): boolean {
  return donation.status !== 'cancelled' && donation.status !== 'allocated'
}

export function sumItemQuantities(
  items: readonly { item_type: ResourceItemType; quantity: number }[],
): number {
  return items.reduce((sum, item) => sum + item.quantity, 0)
}

function compareByCreatedAtDesc(
  a: { created_at: string },
  b: { created_at: string },
): number {
  const timeA = Date.parse(a.created_at)
  const timeB = Date.parse(b.created_at)

  if (Number.isNaN(timeA) && Number.isNaN(timeB)) {
    return 0
  }
  if (Number.isNaN(timeA)) {
    return 1
  }
  if (Number.isNaN(timeB)) {
    return -1
  }
  return timeB - timeA
}

export function buildDashboardSummary(
  requests: readonly ReliefRequest[],
  donations: readonly Donation[],
  refreshedAt: string = new Date().toISOString(),
): DashboardSummary {
  const activeRequests = requests.filter(isActiveReliefRequest)
  const activeDonations = donations.filter(isActiveDonationPledge)

  const requestedByType: Record<ResourceItemType, number> = {
    blanket: 0,
    winter_coat: 0,
    thermal_wear: 0,
    winter_kit: 0,
  }

  for (const request of activeRequests) {
    for (const item of request.items) {
      requestedByType[item.item_type] += item.quantity
    }
  }

  const inventorySummary = buildInventorySummary(donations)
  const inventoryByType = new Map(
    inventorySummary.categories.map((cat) => [cat.itemType, cat]),
  )

  const resourceComparison: ResourceComparisonItem[] =
    RESOURCE_ITEM_OPTIONS.map((option) => {
      const requestedQuantity = requestedByType[option.value]
      const catInventory = inventoryByType.get(option.value)
      const pledgedUnits = catInventory?.pledgedUnits ?? 0
      const receivedUnverifiedUnits =
        catInventory?.receivedUnverifiedUnits ?? 0
      const verifiedAvailableUnits = catInventory?.verifiedAvailableUnits ?? 0
      const totalUnallocatedSupply =
        pledgedUnits + receivedUnverifiedUnits + verifiedAvailableUnits

      return {
        itemType: option.value,
        label: option.label,
        description: option.description,
        requestedQuantity,
        pledgedQuantity: totalUnallocatedSupply,
        pledgedUnits,
        receivedUnverifiedUnits,
        verifiedAvailableUnits,
        shortfall: Math.max(requestedQuantity - totalUnallocatedSupply, 0),
        surplus: Math.max(totalUnallocatedSupply - requestedQuantity, 0),
      }
    })

  const urgencyCounts: Record<UrgencyLevel, number> = {
    critical: 0,
    high: 0,
    medium: 0,
    low: 0,
  }

  for (const request of activeRequests) {
    urgencyCounts[request.urgency] += 1
  }

  const totalActiveRequests = activeRequests.length
  const urgencyBreakdown: UrgencyBreakdownItem[] = URGENCY_DISPLAY_ORDER.map(
    ({ level, label }) => {
      const count = urgencyCounts[level]
      const percentage =
        totalActiveRequests === 0
          ? 0
          : Math.round((count / totalActiveRequests) * 1000) / 10
      return {
        level,
        label,
        count,
        percentage,
      }
    },
  )

  const peopleRepresented = activeRequests.reduce(
    (sum, request) => sum + request.people_count,
    0,
  )

  const totalRequestedQuantity = activeRequests.reduce(
    (sum, request) => sum + sumItemQuantities(request.items),
    0,
  )

  const totalPledgedQuantity = activeDonations.reduce(
    (sum, donation) => sum + sumItemQuantities(donation.items),
    0,
  )

  const highAndCriticalRequests =
    urgencyCounts.critical + urgencyCounts.high

  const recentRequests = [...requests]
    .sort(compareByCreatedAtDesc)
    .slice(0, 5)

  const recentDonations = [...donations]
    .sort(compareByCreatedAtDesc)
    .slice(0, 5)

  return {
    lastRefreshedAt: refreshedAt,
    kpis: {
      activeReliefRequests: totalActiveRequests,
      totalStoredRequests: requests.length,
      peopleRepresented,
      totalRequestedQuantity,
      activeDonationPledges: activeDonations.length,
      totalStoredDonations: donations.length,
      totalPledgedQuantity,
      highAndCriticalRequests,
    },
    resourceComparison,
    urgencyBreakdown,
    recentRequests,
    recentDonations,
  }
}

export function createDashboardService(
  reliefSvc: ReliefService = reliefService,
  donationSvc: DonationService = donationService,
): DashboardService {
  return {
    async getDashboardSummary(): Promise<DashboardSummary> {
      const [requests, donations] = await Promise.all([
        reliefSvc.getReliefRequests(),
        donationSvc.getDonations(),
      ])

      return buildDashboardSummary(requests, donations)
    },
  }
}

export const dashboardService: DashboardService = createDashboardService()

export function getDashboardSummary(): Promise<DashboardSummary> {
  return dashboardService.getDashboardSummary()
}
