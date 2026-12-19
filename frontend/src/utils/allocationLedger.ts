import type {
  Distribution,
  DistributionStatus,
  DistributionSummaryMetrics,
} from '../types/distribution'
import type { Donation } from '../types/donation'
import type { ReliefRequest, RequestStatus, ResourceItemType } from '../types/relief'

/**
 * Pure shared allocation ledger utilities used across inventory,
 * recommendation, request, dashboard, and distribution services.
 */

export interface LedgerConsumption {
  allocatedByType: Record<ResourceItemType, number>
  dispatchedByType: Record<ResourceItemType, number>
  deliveredByType: Record<ResourceItemType, number>
  consumedByDonationAndType: Map<string, number>
  allocatedByDonation: Map<string, number>
  dispatchedByDonation: Map<string, number>
  deliveredByDonation: Map<string, number>
}

export function donationItemKey(
  donationId: string,
  itemType: ResourceItemType,
): string {
  return `${donationId}::${itemType}`
}

export function isConsumingDistributionStatus(
  status: DistributionStatus,
): boolean {
  return (
    status === 'allocated' ||
    status === 'dispatched' ||
    status === 'delivered'
  )
}

export function isActivePreCompletionStatus(
  status: DistributionStatus,
): boolean {
  return status === 'allocated' || status === 'dispatched'
}

function emptyTypeRecord(): Record<ResourceItemType, number> {
  return {
    blanket: 0,
    winter_coat: 0,
    thermal_wear: 0,
    winter_kit: 0,
  }
}

export function computeLedgerConsumption(
  distributions: readonly Distribution[],
): LedgerConsumption {
  const allocatedByType = emptyTypeRecord()
  const dispatchedByType = emptyTypeRecord()
  const deliveredByType = emptyTypeRecord()
  const consumedByDonationAndType = new Map<string, number>()
  const allocatedByDonation = new Map<string, number>()
  const dispatchedByDonation = new Map<string, number>()
  const deliveredByDonation = new Map<string, number>()

  for (const dist of distributions) {
    if (!isConsumingDistributionStatus(dist.status)) {
      continue
    }

    for (const item of dist.allocation_items) {
      const key = donationItemKey(item.source_donation_id, item.item_type)
      consumedByDonationAndType.set(
        key,
        (consumedByDonationAndType.get(key) ?? 0) + item.allocated_quantity,
      )

      if (dist.status === 'allocated') {
        allocatedByType[item.item_type] += item.allocated_quantity
        allocatedByDonation.set(
          item.source_donation_id,
          (allocatedByDonation.get(item.source_donation_id) ?? 0) +
            item.allocated_quantity,
        )
      } else if (dist.status === 'dispatched') {
        dispatchedByType[item.item_type] += item.allocated_quantity
        dispatchedByDonation.set(
          item.source_donation_id,
          (dispatchedByDonation.get(item.source_donation_id) ?? 0) +
            item.allocated_quantity,
        )
      } else if (dist.status === 'delivered') {
        deliveredByType[item.item_type] += item.allocated_quantity
        deliveredByDonation.set(
          item.source_donation_id,
          (deliveredByDonation.get(item.source_donation_id) ?? 0) +
            item.allocated_quantity,
        )
      }
    }
  }

  return {
    allocatedByType,
    dispatchedByType,
    deliveredByType,
    consumedByDonationAndType,
    allocatedByDonation,
    dispatchedByDonation,
    deliveredByDonation,
  }
}

export function getRemainingVerifiedForDonationItem(
  donation: Donation,
  itemType: ResourceItemType,
  ledger: LedgerConsumption,
): number {
  if (donation.status !== 'verified') {
    return 0
  }

  const original = donation.items
    .filter((item) => item.item_type === itemType)
    .reduce((sum, item) => sum + item.quantity, 0)

  const consumed =
    ledger.consumedByDonationAndType.get(
      donationItemKey(donation.id, itemType),
    ) ?? 0

  return Math.max(original - consumed, 0)
}

export function hasOverAllocatedLedger(
  donations: readonly Donation[],
  distributions: readonly Distribution[],
): boolean {
  const ledger = computeLedgerConsumption(distributions)
  const originalVerifiedByKey = new Map<string, number>()

  for (const donation of donations) {
    if (donation.status !== 'verified') {
      continue
    }
    for (const item of donation.items) {
      const key = donationItemKey(donation.id, item.item_type)
      originalVerifiedByKey.set(
        key,
        (originalVerifiedByKey.get(key) ?? 0) + item.quantity,
      )
    }
  }

  for (const [key, consumed] of ledger.consumedByDonationAndType.entries()) {
    const original = originalVerifiedByKey.get(key) ?? 0
    if (consumed > original) {
      return true
    }
  }

  return false
}

export interface EffectiveRequestState {
  effectiveStatus: RequestStatus
  activeDistribution: Distribution | null
  hasActiveAllocation: boolean
}

export function getEffectiveRequestState(
  request: ReliefRequest,
  distributions: readonly Distribution[],
): EffectiveRequestState {
  const nonCancelled = distributions.find(
    (dist) => dist.request_id === request.id && dist.status !== 'cancelled',
  )

  if (!nonCancelled) {
    return {
      effectiveStatus: request.status,
      activeDistribution: null,
      hasActiveAllocation: false,
    }
  }

  if (nonCancelled.status === 'delivered') {
    return {
      effectiveStatus: 'completed',
      activeDistribution: nonCancelled,
      hasActiveAllocation: false,
    }
  }

  if (nonCancelled.status === 'dispatched') {
    return {
      effectiveStatus: 'dispatched',
      activeDistribution: nonCancelled,
      hasActiveAllocation: true,
    }
  }

  return {
    effectiveStatus: request.status,
    activeDistribution: nonCancelled,
    hasActiveAllocation: true,
  }
}

export function applyEffectiveRequestStatuses(
  requests: readonly ReliefRequest[],
  distributions: readonly Distribution[],
): ReliefRequest[] {
  return requests.map((request) => {
    const { effectiveStatus } = getEffectiveRequestState(request, distributions)
    if (effectiveStatus === request.status) {
      return request
    }
    return {
      ...request,
      status: effectiveStatus,
    }
  })
}

export function buildDistributionSummaryMetrics(
  distributions: readonly Distribution[],
): DistributionSummaryMetrics {
  let allocatedDistributions = 0
  let dispatchedDistributions = 0
  let deliveredDistributions = 0
  let cancelledDistributions = 0
  let allocatedUnits = 0
  let dispatchedUnits = 0
  let deliveredUnits = 0

  for (const dist of distributions) {
    if (dist.status === 'allocated') {
      allocatedDistributions += 1
      allocatedUnits += dist.total_allocated_units
    } else if (dist.status === 'dispatched') {
      dispatchedDistributions += 1
      dispatchedUnits += dist.total_allocated_units
    } else if (dist.status === 'delivered') {
      deliveredDistributions += 1
      deliveredUnits += dist.total_allocated_units
    } else if (dist.status === 'cancelled') {
      cancelledDistributions += 1
    }
  }

  return {
    total_distributions: distributions.length,
    allocated_distributions: allocatedDistributions,
    dispatched_distributions: dispatchedDistributions,
    delivered_distributions: deliveredDistributions,
    cancelled_distributions: cancelledDistributions,
    allocated_units: allocatedUnits,
    dispatched_units: dispatchedUnits,
    delivered_units: deliveredUnits,
  }
}
