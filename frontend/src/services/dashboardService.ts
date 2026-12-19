import type {
  DashboardSummary,
  ResourceComparisonItem,
  UrgencyBreakdownItem,
} from '../types/dashboard'
import type { Distribution } from '../types/distribution'
import type { Donation } from '../types/donation'
import type {
  ReliefRequest,
  ResourceItemType,
  UrgencyLevel,
} from '../types/relief'
import { RESOURCE_ITEM_OPTIONS } from '../types/relief'
import {
  applyEffectiveRequestStatuses,
  getEffectiveRequestState,
} from '../utils/allocationLedger'
import { distributionService } from './distributionService'
import { donationService } from './donationService'
import type { DonationService } from './donationService'
import { buildInventorySummary, inventoryService } from './inventoryService'
import { reliefService } from './reliefService'
import type { ReliefService } from './reliefService'

/**
 * Dashboard aggregation service contract.
 *
 * Future FastAPI integration mapping (provisional):
 * - getDashboardSummary() -> GET /api/dashboard
 *
 * Aggregation rules applied in the client-side mock layer:
 * - Effective request status is derived from the distribution ledger
 *   (dispatched distribution -> dispatched; delivered distribution -> completed).
 * - Unallocated demand excludes `completed`, `cancelled`, `dispatched`, and
 *   requests that currently have an active `allocated` distribution.
 * - Unallocated supply uses remaining unallocated verified units (after
 *   deducting allocated, dispatched, and delivered distribution quantities) plus
 *   unverified pledged/received units, preserving separate status buckets.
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

export function isActiveReliefRequest(
  request: ReliefRequest,
  distributions: readonly Distribution[] = [],
): boolean {
  const effective = getEffectiveRequestState(request, distributions)
  if (effective.hasActiveAllocation) {
    return false
  }
  return (
    effective.effectiveStatus !== 'completed' &&
    effective.effectiveStatus !== 'cancelled' &&
    effective.effectiveStatus !== 'dispatched'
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
  distributionsOrRefreshedAt: readonly Distribution[] | string = [],
  maybeRefreshedAt?: string,
): DashboardSummary {
  const distributions: readonly Distribution[] = Array.isArray(
    distributionsOrRefreshedAt,
  )
    ? distributionsOrRefreshedAt
    : []
  const refreshedAt =
    typeof distributionsOrRefreshedAt === 'string'
      ? distributionsOrRefreshedAt
      : (maybeRefreshedAt ?? new Date().toISOString())

  const effectiveRequests = applyEffectiveRequestStatuses(requests, distributions)
  const activeUnallocatedRequests = requests.filter((req) =>
    isActiveReliefRequest(req, distributions),
  )
  const allocatedReliefRequests = requests.filter((req) => {
    const state = getEffectiveRequestState(req, distributions)
    return state.activeDistribution?.status === 'allocated'
  }).length
  const activeDonations = donations.filter(isActiveDonationPledge)

  const requestedByType: Record<ResourceItemType, number> = {
    blanket: 0,
    winter_coat: 0,
    thermal_wear: 0,
    winter_kit: 0,
  }

  for (const request of activeUnallocatedRequests) {
    for (const item of request.items) {
      requestedByType[item.item_type] += item.quantity
    }
  }

  const inventorySummary = buildInventorySummary(donations, distributions)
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

  for (const request of activeUnallocatedRequests) {
    urgencyCounts[request.urgency] += 1
  }

  const totalActiveRequests = activeUnallocatedRequests.length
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

  const peopleRepresented = activeUnallocatedRequests.reduce(
    (sum, request) => sum + request.people_count,
    0,
  )

  const totalRequestedQuantity = activeUnallocatedRequests.reduce(
    (sum, request) => sum + sumItemQuantities(request.items),
    0,
  )

  const totalPledgedQuantity =
    inventorySummary.totals.totalPledgedUnits +
    inventorySummary.totals.totalReceivedUnverifiedUnits +
    inventorySummary.totals.totalVerifiedAvailableUnits

  const highAndCriticalRequests =
    urgencyCounts.critical + urgencyCounts.high

  const recentRequests = [...effectiveRequests]
    .sort(compareByCreatedAtDesc)
    .slice(0, 5)

  const recentDonations = [...donations]
    .sort(compareByCreatedAtDesc)
    .slice(0, 5)

  return {
    lastRefreshedAt: refreshedAt,
    kpis: {
      activeReliefRequests: totalActiveRequests,
      allocatedReliefRequests,
      totalStoredRequests: requests.length,
      peopleRepresented,
      totalRequestedQuantity,
      activeDonationPledges: activeDonations.length,
      totalStoredDonations: donations.length,
      totalPledgedQuantity,
      allocatedUnits: inventorySummary.totals.totalAllocatedUnits,
      dispatchedUnits: inventorySummary.totals.totalDispatchedUnits,
      deliveredUnits: inventorySummary.totals.totalDeliveredUnits,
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
  getDistributions: () => Promise<Distribution[]> | Distribution[] = () =>
    distributionService.getDistributions(),
): DashboardService {
  return {
    async getDashboardSummary(): Promise<DashboardSummary> {
      const [requests, donations, distributions, invSummary] = await Promise.all([
        reliefSvc.getReliefRequests(),
        donationSvc.getDonations(),
        Promise.resolve(getDistributions()),
        inventoryService.getInventorySummary(),
      ])

      const summary = buildDashboardSummary(requests, donations, distributions)
      const invByType = new Map(invSummary.categories.map((c) => [c.itemType, c]))
      const resourceComparison = summary.resourceComparison.map((item) => {
        const cat = invByType.get(item.itemType)
        if (!cat) return item
        return {
          ...item,
          pledgedQuantity: cat.verifiedAvailableUnits,
          pledgedUnits: cat.pledgedUnits,
          receivedUnverifiedUnits: cat.receivedUnverifiedUnits,
          verifiedAvailableUnits: cat.verifiedAvailableUnits,
          shortfall: Math.max(0, item.requestedQuantity - cat.verifiedAvailableUnits),
          surplus: Math.max(0, cat.verifiedAvailableUnits - item.requestedQuantity),
        }
      })

      return {
        ...summary,
        kpis: {
          ...summary.kpis,
          totalPledgedQuantity: invSummary.totals.totalVerifiedAvailableUnits,
          allocatedUnits: invSummary.totals.totalAllocatedUnits,
          dispatchedUnits: invSummary.totals.totalDispatchedUnits,
          deliveredUnits: invSummary.totals.totalDeliveredUnits,
        },
        resourceComparison,
      }
    },
  }
}

export const dashboardService: DashboardService = createDashboardService()

export function getDashboardSummary(): Promise<DashboardSummary> {
  return dashboardService.getDashboardSummary()
}
