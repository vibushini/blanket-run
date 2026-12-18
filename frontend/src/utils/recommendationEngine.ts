import type { Distribution } from '../types/distribution'
import type { Donation } from '../types/donation'
import type {
  AiRecommendation,
  CoverageClassification,
  RecommendationItemMatch,
  RecommendationSourceSnapshot,
  ResourceShortageSummaryItem,
  SourceDonationAllocation,
} from '../types/recommendation'
import type {
  ReliefRequest,
  ResourceItemType,
  UrgencyLevel,
} from '../types/relief'
import { RESOURCE_ITEM_OPTIONS } from '../types/relief'
import { buildInventorySummary } from '../services/inventoryService'
import {
  computeLedgerConsumption,
  getEffectiveRequestState,
  getRemainingVerifiedForDonationItem,
} from './allocationLedger'
import { ITEM_LABEL_BY_TYPE, URGENCY_LABEL } from './coordinatorLabels'

const URGENCY_PRIORITY: Record<UrgencyLevel, number> = {
  critical: 0,
  high: 1,
  medium: 2,
  low: 3,
}

function parseTimestampMs(iso: string): number {
  const parsed = Date.parse(iso)
  return Number.isNaN(parsed) ? Number.MAX_SAFE_INTEGER : parsed
}

export function isEligibleRequestForRecommendation(
  request: ReliefRequest,
  distributions: readonly Distribution[] = [],
): boolean {
  const effective = getEffectiveRequestState(request, distributions)
  if (effective.activeDistribution) {
    return false
  }
  return (
    effective.effectiveStatus !== 'cancelled' &&
    effective.effectiveStatus !== 'completed' &&
    effective.effectiveStatus !== 'dispatched'
  )
}

/**
 * Provisional demo priority policy (NOT a real emergency triage policy):
 * 1. Approved requests before unapproved (submitted / in_review) requests.
 * 2. Self-reported urgency: critical, high, medium, low.
 * 3. Older requests first (by created_at) when priority is equal.
 * 4. Larger people_count first as transparent tie-breaker, then stable ID sort.
 */
export function sortRequestsForMatching(
  requests: readonly ReliefRequest[],
): ReliefRequest[] {
  return [...requests].sort((a, b) => {
    const aApproved = a.status === 'approved' ? 0 : 1
    const bApproved = b.status === 'approved' ? 0 : 1
    if (aApproved !== bApproved) {
      return aApproved - bApproved
    }

    const urgencyDiff =
      URGENCY_PRIORITY[a.urgency] - URGENCY_PRIORITY[b.urgency]
    if (urgencyDiff !== 0) {
      return urgencyDiff
    }

    const timeDiff =
      parseTimestampMs(a.created_at) - parseTimestampMs(b.created_at)
    if (timeDiff !== 0) {
      return timeDiff
    }

    if (a.people_count !== b.people_count) {
      return b.people_count - a.people_count
    }

    return a.id.localeCompare(b.id)
  })
}

export function buildRequestSignature(request: ReliefRequest): string {
  const sortedItems = [...request.items]
    .sort((a, b) => a.item_type.localeCompare(b.item_type))
    .map((item) => `${item.item_type}:${item.quantity}`)
    .join(',')

  return [
    request.id,
    request.status,
    request.urgency,
    request.people_count,
    request.updated_at ?? request.created_at,
    sortedItems,
  ].join('|')
}

export function buildVerifiedInventorySignature(
  donations: readonly Donation[],
  distributions: readonly Distribution[] = [],
): string {
  const ledger = computeLedgerConsumption(distributions)
  const verified = donations
    .filter((donation) => donation.status === 'verified')
    .sort((a, b) => a.id.localeCompare(b.id))

  if (verified.length === 0) {
    return 'none'
  }

  return verified
    .map((donation) => {
      const sortedItems = [...donation.items]
        .sort((a, b) => a.item_type.localeCompare(b.item_type))
        .map((item) => {
          const remaining = getRemainingVerifiedForDonationItem(
            donation,
            item.item_type,
            ledger,
          )
          return `${item.item_type}:${remaining}`
        })
        .join(',')
      return `${donation.id}|${donation.status}|${donation.updated_at ?? donation.created_at}|${sortedItems}`
    })
    .join(';')
}

export function buildSourceSnapshot(
  request: ReliefRequest,
  donations: readonly Donation[],
  distributions: readonly Distribution[] = [],
): RecommendationSourceSnapshot {
  const requestSignature = buildRequestSignature(request)
  const verifiedInventorySignature = buildVerifiedInventorySignature(
    donations,
    distributions,
  )

  return {
    fingerprint: `${requestSignature}::${verifiedInventorySignature}`,
    request_signature: requestSignature,
    verified_inventory_signature: verifiedInventorySignature,
    request_status_at_generation: request.status,
    request_urgency_at_generation: request.urgency,
    request_updated_at_at_generation: request.updated_at,
  }
}

export function classifyCoverage(
  totalRequested: number,
  totalMatched: number,
): CoverageClassification {
  if (totalRequested <= 0 || totalMatched <= 0) {
    return 'no_verified_match'
  }
  if (totalMatched >= totalRequested) {
    return 'fully_matched'
  }
  return 'partially_matched'
}

export function calculateCoveragePercentage(
  totalRequested: number,
  totalMatched: number,
): number {
  if (totalRequested <= 0 || totalMatched <= 0) {
    return 0
  }
  return Math.round((totalMatched / totalRequested) * 1000) / 10
}

export function findLinkedDistribution(
  recommendationId: string,
  distributions: readonly Distribution[],
): Distribution | undefined {
  const active = distributions.find(
    (dist) =>
      dist.recommendation_id === recommendationId && dist.status !== 'cancelled',
  )
  if (active) {
    return active
  }
  return distributions.find(
    (dist) => dist.recommendation_id === recommendationId,
  )
}

export function evaluateRecommendationConsistency(
  recommendation: AiRecommendation,
  currentRequests: readonly ReliefRequest[],
  currentDonations: readonly Donation[],
  distributions: readonly Distribution[] = [],
): {
  isStale: boolean
  staleReason?: string
  linkedDistribution?: Distribution
} {
  const linkedDist = findLinkedDistribution(recommendation.id, distributions)

  // If this recommendation already produced an active (allocated/dispatched/delivered)
  // distribution, preserve its linked status without marking it stale from its own allocation.
  if (linkedDist && linkedDist.status !== 'cancelled') {
    return {
      isStale: false,
      linkedDistribution: linkedDist,
    }
  }

  // If its prior distribution was cancelled, require current-data revalidation before reallocation.
  if (linkedDist && linkedDist.status === 'cancelled') {
    return {
      isStale: true,
      staleReason: `Linked distribution (${linkedDist.id}) was cancelled. Revalidate current request and verified inventory by generating a fresh recommendation before reallocating.`,
      linkedDistribution: linkedDist,
    }
  }

  if (recommendation.is_stale) {
    return {
      isStale: true,
      staleReason:
        recommendation.stale_reason ??
        'This recommendation was marked stale after source data changed.',
    }
  }

  const currentRequest = currentRequests.find(
    (req) => req.id === recommendation.request_id,
  )

  if (!currentRequest) {
    return {
      isStale: true,
      staleReason: 'Source relief request no longer exists in storage.',
    }
  }

  const effective = getEffectiveRequestState(currentRequest, distributions)
  if (effective.activeDistribution) {
    return {
      isStale: true,
      staleReason: `Source relief request already has an active distribution (${effective.activeDistribution.id}, status "${effective.activeDistribution.status}").`,
    }
  }

  if (
    effective.effectiveStatus === 'cancelled' ||
    effective.effectiveStatus === 'completed' ||
    effective.effectiveStatus === 'dispatched'
  ) {
    return {
      isStale: true,
      staleReason: `Source relief request status is now "${effective.effectiveStatus}" and is no longer eligible for matching.`,
    }
  }

  const currentRequestSig = buildRequestSignature(currentRequest)
  if (currentRequestSig !== recommendation.source_snapshot.request_signature) {
    return {
      isStale: true,
      staleReason:
        'Source relief request status, urgency, quantities, or timestamp changed since generation.',
    }
  }

  const currentInventorySig = buildVerifiedInventorySignature(
    currentDonations,
    distributions,
  )
  if (
    currentInventorySig !==
    recommendation.source_snapshot.verified_inventory_signature
  ) {
    return {
      isStale: true,
      staleReason:
        'Verified donation availability or source donation timestamps changed since generation.',
    }
  }

  return { isStale: false }
}

export interface RemainingDonationPool {
  donation: Donation
  remainingByType: Record<ResourceItemType, number>
}

export function createVerifiedDonationPool(
  donations: readonly Donation[],
  distributions: readonly Distribution[] = [],
): RemainingDonationPool[] {
  const ledger = computeLedgerConsumption(distributions)

  return donations
    .filter((donation) => donation.status === 'verified')
    .sort((a, b) => {
      const timeDiff =
        parseTimestampMs(a.created_at) - parseTimestampMs(b.created_at)
      return timeDiff !== 0 ? timeDiff : a.id.localeCompare(b.id)
    })
    .map((donation) => {
      const remainingByType: Record<ResourceItemType, number> = {
        blanket: getRemainingVerifiedForDonationItem(
          donation,
          'blanket',
          ledger,
        ),
        winter_coat: getRemainingVerifiedForDonationItem(
          donation,
          'winter_coat',
          ledger,
        ),
        thermal_wear: getRemainingVerifiedForDonationItem(
          donation,
          'thermal_wear',
          ledger,
        ),
        winter_kit: getRemainingVerifiedForDonationItem(
          donation,
          'winter_kit',
          ledger,
        ),
      }
      return { donation, remainingByType }
    })
}

export function deductAcceptedAllocationsFromPool(
  pool: readonly RemainingDonationPool[],
  acceptedRecommendations: readonly AiRecommendation[],
  distributions: readonly Distribution[] = [],
): void {
  const poolById = new Map(pool.map((entry) => [entry.donation.id, entry]))
  const recommendationIdsAlreadyAllocated = new Set(
    distributions
      .filter((dist) => dist.status !== 'cancelled')
      .map((dist) => dist.recommendation_id),
  )

  for (const rec of acceptedRecommendations) {
    if (rec.review_status !== 'accepted' || rec.is_stale) {
      continue
    }
    // Avoid subtracting the same quantities twice when the distribution ledger
    // has already deducted them from `createVerifiedDonationPool`.
    if (recommendationIdsAlreadyAllocated.has(rec.id)) {
      continue
    }

    for (const itemMatch of rec.item_matches) {
      for (const allocation of itemMatch.source_donations) {
        const poolEntry = poolById.get(allocation.donation_id)
        if (!poolEntry) {
          continue
        }
        const currentRemaining = poolEntry.remainingByType[allocation.item_type]
        poolEntry.remainingByType[allocation.item_type] = Math.max(
          currentRemaining - allocation.proposed_quantity,
          0,
        )
      }
    }
  }
}

export function findAcceptanceInventoryConflicts(
  candidate: AiRecommendation,
  existingAccepted: readonly AiRecommendation[],
  verifiedDonations: readonly Donation[],
  distributions: readonly Distribution[] = [],
): string[] {
  const pool = createVerifiedDonationPool(verifiedDonations, distributions)
  deductAcceptedAllocationsFromPool(pool, existingAccepted, distributions)

  const poolById = new Map(pool.map((entry) => [entry.donation.id, entry]))
  const conflicts: string[] = []

  for (const itemMatch of candidate.item_matches) {
    for (const source of itemMatch.source_donations) {
      if (source.proposed_quantity <= 0) {
        continue
      }
      const entry = poolById.get(source.donation_id)
      const available = entry ? entry.remainingByType[source.item_type] : 0
      if (source.proposed_quantity > available) {
        conflicts.push(
          `${ITEM_LABEL_BY_TYPE[source.item_type]} from ${source.donor_name} (${source.donation_id}): needs ${source.proposed_quantity}, only ${available} unaccepted verified units remain.`,
        )
      }
    }
  }

  return conflicts
}

export function matchRequestAgainstPool(
  request: ReliefRequest,
  pool: readonly RemainingDonationPool[],
  donations: readonly Donation[],
  generatedAt: string,
  generateId: () => string,
  distributions: readonly Distribution[] = [],
): AiRecommendation {
  const itemMatches: RecommendationItemMatch[] = request.items.map((reqItem) => {
    let remainingNeed = reqItem.quantity
    let matchedQty = 0
    const sourceDonations: SourceDonationAllocation[] = []

    for (const poolEntry of pool) {
      if (remainingNeed <= 0) {
        break
      }
      const availableInDonation = poolEntry.remainingByType[reqItem.item_type]
      if (availableInDonation <= 0) {
        continue
      }

      const take = Math.min(remainingNeed, availableInDonation)
      poolEntry.remainingByType[reqItem.item_type] -= take
      remainingNeed -= take
      matchedQty += take

      sourceDonations.push({
        donation_id: poolEntry.donation.id,
        donor_name: poolEntry.donation.donor_name,
        item_type: reqItem.item_type,
        proposed_quantity: take,
      })
    }

    return {
      item_type: reqItem.item_type,
      requested_quantity: reqItem.quantity,
      matched_quantity: matchedQty,
      shortage_quantity: reqItem.quantity - matchedQty,
      source_donations: sourceDonations,
    }
  })

  const totalRequestedUnits = itemMatches.reduce(
    (sum, item) => sum + item.requested_quantity,
    0,
  )
  const totalMatchedUnits = itemMatches.reduce(
    (sum, item) => sum + item.matched_quantity,
    0,
  )
  const totalShortageUnits = totalRequestedUnits - totalMatchedUnits
  const coveragePercentage = calculateCoveragePercentage(
    totalRequestedUnits,
    totalMatchedUnits,
  )
  const coverageStatus = classifyCoverage(
    totalRequestedUnits,
    totalMatchedUnits,
  )

  const urgencyLabel = URGENCY_LABEL[request.urgency]
  const urgencyExplanation = `Retains requester-selected "${urgencyLabel}" urgency (${request.people_count} ${request.people_count === 1 ? 'person' : 'people'} represented). Deterministic demo policy only; no independent AI assessment or clinical/vulnerability inference has occurred.`

  const approvalClause =
    request.status === 'approved'
      ? 'Request is approved and eligible for coordinator review.'
      : `Request is currently "${request.status}" — informational match only; acceptance is blocked until the request is approved.`

  const itemSummaryClause = itemMatches
    .map((item) => {
      const label = ITEM_LABEL_BY_TYPE[item.item_type]
      if (item.shortage_quantity === 0) {
        return `${label}: ${item.matched_quantity}/${item.requested_quantity} matched`
      }
      return `${label}: ${item.matched_quantity}/${item.requested_quantity} matched (${item.shortage_quantity} short)`
    })
    .join('; ')

  const explanation = `${approvalClause} Matched ${totalMatchedUnits} of ${totalRequestedUnits} requested resource units (${coveragePercentage}% unit coverage) from verified inventory only. ${itemSummaryClause}.`

  return {
    id: generateId(),
    request_id: request.id,
    requester_name: request.requester_name,
    requester_type: request.requester_type,
    city: request.city,
    locality: request.locality,
    people_count: request.people_count,
    request_status_at_generation: request.status,
    self_reported_urgency: request.urgency,
    suggested_urgency: request.urgency,
    urgency_explanation: urgencyExplanation,
    item_matches: itemMatches,
    total_requested_units: totalRequestedUnits,
    total_matched_units: totalMatchedUnits,
    total_shortage_units: totalShortageUnits,
    coverage_percentage: coveragePercentage,
    coverage_status: coverageStatus,
    explanation,
    review_status: 'pending',
    source: 'deterministic_mock',
    generated_at: generatedAt,
    source_snapshot: buildSourceSnapshot(request, donations, distributions),
    is_stale: false,
  }
}

export function buildResourceShortageSummary(
  recommendations: readonly AiRecommendation[],
  donations: readonly Donation[],
  distributions: readonly Distribution[] = [],
): ResourceShortageSummaryItem[] {
  const inventorySummary = buildInventorySummary(donations, distributions)
  const inventoryByType = new Map(
    inventorySummary.categories.map((cat) => [cat.itemType, cat]),
  )

  const allocatedRecommendationIds = new Set(
    distributions
      .filter((dist) => dist.status !== 'cancelled')
      .map((dist) => dist.recommendation_id),
  )

  const proposedByType: Record<ResourceItemType, number> = {
    blanket: 0,
    winter_coat: 0,
    thermal_wear: 0,
    winter_kit: 0,
  }

  const unmetByType: Record<ResourceItemType, number> = {
    blanket: 0,
    winter_coat: 0,
    thermal_wear: 0,
    winter_kit: 0,
  }

  for (const rec of recommendations) {
    if (rec.is_stale || allocatedRecommendationIds.has(rec.id)) {
      continue
    }

    if (rec.review_status === 'pending' || rec.review_status === 'accepted') {
      for (const item of rec.item_matches) {
        proposedByType[item.item_type] += item.matched_quantity
        unmetByType[item.item_type] += item.shortage_quantity
      }
    } else if (rec.review_status === 'rejected') {
      for (const item of rec.item_matches) {
        unmetByType[item.item_type] += item.requested_quantity
      }
    }
  }

  return RESOURCE_ITEM_OPTIONS.map((option) => {
    const inv = inventoryByType.get(option.value)
    return {
      item_type: option.value,
      label: option.label,
      description: option.description,
      verified_available_units: inv?.verifiedAvailableUnits ?? 0,
      proposed_matched_units: proposedByType[option.value],
      remaining_unmet_demand_units: unmetByType[option.value],
      pledged_unverified_units: inv?.pledgedUnits ?? 0,
      received_unverified_units: inv?.receivedUnverifiedUnits ?? 0,
    }
  })
}
