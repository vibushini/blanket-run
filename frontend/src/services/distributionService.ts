import type {
  CreateDistributionPayload,
  Distribution,
  DistributionAllocationItem,
  DistributionStatus,
  DistributionSummaryMetrics,
} from '../types/distribution'
import type { AiRecommendation } from '../types/recommendation'
import type { ResourceItemType } from '../types/relief'
import {
  buildDistributionSummaryMetrics,
  computeLedgerConsumption,
  donationItemKey,
  getRemainingVerifiedForDonationItem,
  hasOverAllocatedLedger,
} from '../utils/allocationLedger'
import { ITEM_LABEL_BY_TYPE } from '../utils/coordinatorLabels'
import { evaluateRecommendationConsistency } from '../utils/recommendationEngine'
import { isValidDistributionTransition } from '../utils/statusTransitions'
import {
  readStoredDistributionsStrict,
  writeStoredDistributionsStrict,
} from './distributionStorage'
import { donationService } from './donationService'
import type { DonationService } from './donationService'
import { recommendationService } from './recommendationService'
import type { RecommendationService } from './recommendationService'
import { reliefService } from './reliefService'
import type { ReliefService } from './reliefService'

/**
 * Service contract for resource allocation and distribution tracking.
 *
 * Future FastAPI integration mapping (provisional; requires backend agreement):
 * - GET /api/distributions
 * - POST /api/distributions
 * - PATCH /api/distributions/{id}/status
 * - GET /api/inventory
 *
 * Note: Real backend allocation must enforce transactional database locking
 * and concurrency protection. Browser localStorage does not provide multi-user
 * locking or ACID transactions.
 */
export interface EligibleRecommendationEntry {
  recommendation: AiRecommendation
  isEligible: boolean
  ineligibleReason?: string
}

export interface DistributionService {
  getDistributions(): Promise<Distribution[]>
  getEligibleRecommendations(): Promise<EligibleRecommendationEntry[]>
  createDistribution(payload: CreateDistributionPayload): Promise<Distribution>
  updateDistributionStatus(
    id: string,
    status: DistributionStatus,
    notes?: string,
  ): Promise<Distribution>
  getDistributionSummary(): Promise<DistributionSummaryMetrics>
}

export class DistributionServiceError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'DistributionServiceError'
  }
}

function generateDemoDistributionId(): string {
  if (
    typeof crypto !== 'undefined' &&
    typeof crypto.randomUUID === 'function'
  ) {
    return `dist-${crypto.randomUUID().slice(0, 8).toUpperCase()}`
  }

  const timePart = Date.now().toString(36).toUpperCase()
  const randomPart = Math.random().toString(36).slice(2, 6).toUpperCase()
  return `dist-${timePart}-${randomPart}`
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    window.setTimeout(resolve, ms)
  })
}

export function createDistributionService(
  reliefSvc: ReliefService = reliefService,
  donationSvc: DonationService = donationService,
  recommendationSvc: RecommendationService = recommendationService,
  readDistributions: () => Distribution[] = readStoredDistributionsStrict,
  writeDistributions: (
    records: readonly Distribution[],
  ) => void = writeStoredDistributionsStrict,
): DistributionService {
  async function loadAllSources() {
    const [batch, requests, donations] = await Promise.all([
      recommendationSvc.getRecommendations(),
      reliefSvc.getReliefRequests(),
      donationSvc.getDonations(),
    ])
    const distributions = readDistributions()
    return {
      recommendations: batch.recommendations,
      requests,
      donations,
      distributions,
    }
  }

  function validateAllocationEligibility(
    recommendation: AiRecommendation,
    requests: Awaited<ReturnType<ReliefService['getReliefRequests']>>,
    donations: Awaited<ReturnType<DonationService['getDonations']>>,
    distributions: readonly Distribution[],
  ): {
    ok: boolean
    reason?: string
    allocationItems: DistributionAllocationItem[]
    totalUnits: number
  } {
    if (recommendation.review_status !== 'accepted') {
      return {
        ok: false,
        reason: `Recommendation ${recommendation.id} is "${recommendation.review_status}". Only human-accepted recommendations can be allocated.`,
        allocationItems: [],
        totalUnits: 0,
      }
    }

    const existingForRec = distributions.find(
      (dist) =>
        dist.recommendation_id === recommendation.id &&
        dist.status !== 'cancelled',
    )
    if (existingForRec) {
      return {
        ok: false,
        reason: `Recommendation ${recommendation.id} already produced distribution ${existingForRec.id} (${existingForRec.status}).`,
        allocationItems: [],
        totalUnits: 0,
      }
    }

    const existingForReq = distributions.find(
      (dist) =>
        dist.request_id === recommendation.request_id &&
        dist.status !== 'cancelled',
    )
    if (existingForReq) {
      return {
        ok: false,
        reason: `Relief request ${recommendation.request_id} already has an active distribution (${existingForReq.id}, status "${existingForReq.status}").`,
        allocationItems: [],
        totalUnits: 0,
      }
    }

    const consistency = evaluateRecommendationConsistency(
      recommendation,
      requests,
      donations,
      distributions,
    )
    if (consistency.isStale) {
      return {
        ok: false,
        reason:
          consistency.staleReason ??
          'Recommendation is stale and must be regenerated before allocation.',
        allocationItems: [],
        totalUnits: 0,
      }
    }

    const request = requests.find((req) => req.id === recommendation.request_id)
    if (!request) {
      return {
        ok: false,
        reason: `Relief request ${recommendation.request_id} no longer exists.`,
        allocationItems: [],
        totalUnits: 0,
      }
    }

    if (request.status !== 'approved') {
      return {
        ok: false,
        reason: `Relief request ${request.id} is "${request.status}" and must remain approved before allocation.`,
        allocationItems: [],
        totalUnits: 0,
      }
    }

    if (
      recommendation.coverage_status !== 'fully_matched' ||
      recommendation.total_shortage_units > 0 ||
      recommendation.total_matched_units <= 0
    ) {
      return {
        ok: false,
        reason:
          'Only fully matched recommendations can be allocated in this MVP. Partial fulfillment is deferred.',
        allocationItems: [],
        totalUnits: 0,
      }
    }

    // Verify requested quantities match recommendation item_matches
    const requestQtyByType = new Map<ResourceItemType, number>()
    for (const item of request.items) {
      requestQtyByType.set(
        item.item_type,
        (requestQtyByType.get(item.item_type) ?? 0) + item.quantity,
      )
    }

    if (requestQtyByType.size !== recommendation.item_matches.length) {
      return {
        ok: false,
        reason:
          'Requested resource items changed relative to the accepted recommendation.',
        allocationItems: [],
        totalUnits: 0,
      }
    }

    const ledger = computeLedgerConsumption(distributions)
    const donationById = new Map(donations.map((don) => [don.id, don]))
    const seenKeys = new Set<string>()
    const allocationItems: DistributionAllocationItem[] = []
    let totalUnits = 0

    for (const itemMatch of recommendation.item_matches) {
      const expectedQty = requestQtyByType.get(itemMatch.item_type)
      if (
        expectedQty === undefined ||
        expectedQty !== itemMatch.requested_quantity ||
        itemMatch.matched_quantity !== expectedQty
      ) {
        return {
          ok: false,
          reason: `Requested quantity for ${ITEM_LABEL_BY_TYPE[itemMatch.item_type]} does not match the fully matched recommendation.`,
          allocationItems: [],
          totalUnits: 0,
        }
      }

      let summedForItem = 0
      for (const source of itemMatch.source_donations) {
        if (
          !Number.isSafeInteger(source.proposed_quantity) ||
          source.proposed_quantity < 1
        ) {
          return {
            ok: false,
            reason: `Invalid proposed allocation quantity for ${ITEM_LABEL_BY_TYPE[itemMatch.item_type]}.`,
            allocationItems: [],
            totalUnits: 0,
          }
        }

        const lineKey = donationItemKey(source.donation_id, source.item_type)
        if (seenKeys.has(lineKey)) {
          return {
            ok: false,
            reason: `Duplicate allocation line detected for donation ${source.donation_id} and ${ITEM_LABEL_BY_TYPE[source.item_type]}.`,
            allocationItems: [],
            totalUnits: 0,
          }
        }
        seenKeys.add(lineKey)

        const sourceDonation = donationById.get(source.donation_id)
        if (!sourceDonation) {
          return {
            ok: false,
            reason: `Source donation ${source.donation_id} could not be found.`,
            allocationItems: [],
            totalUnits: 0,
          }
        }

        if (sourceDonation.status !== 'verified') {
          return {
            ok: false,
            reason: `Source donation ${source.donation_id} is "${sourceDonation.status}" and is no longer verified.`,
            allocationItems: [],
            totalUnits: 0,
          }
        }

        const remainingAvailable = getRemainingVerifiedForDonationItem(
          sourceDonation,
          source.item_type,
          ledger,
        )

        if (source.proposed_quantity > remainingAvailable) {
          return {
            ok: false,
            reason: `Insufficient unallocated verified ${ITEM_LABEL_BY_TYPE[source.item_type]} in ${sourceDonation.donor_name} (${sourceDonation.id}): needs ${source.proposed_quantity}, ${remainingAvailable} remaining.`,
            allocationItems: [],
            totalUnits: 0,
          }
        }

        allocationItems.push({
          item_type: source.item_type,
          source_donation_id: sourceDonation.id,
          donor_name: sourceDonation.donor_name,
          allocated_quantity: source.proposed_quantity,
        })
        summedForItem += source.proposed_quantity
        totalUnits += source.proposed_quantity
      }

      if (summedForItem !== expectedQty) {
        return {
          ok: false,
          reason: `Source donation lines for ${ITEM_LABEL_BY_TYPE[itemMatch.item_type]} do not sum to requested quantity (${expectedQty}).`,
          allocationItems: [],
          totalUnits: 0,
        }
      }
    }

    if (allocationItems.length === 0 || totalUnits < 1) {
      return {
        ok: false,
        reason: 'Recommendation has no positive allocatable resource lines.',
        allocationItems: [],
        totalUnits: 0,
      }
    }

    return {
      ok: true,
      allocationItems,
      totalUnits,
    }
  }

  return {
    async getDistributions(): Promise<Distribution[]> {
      await delay(80)
      return readDistributions()
    },

    async getEligibleRecommendations(): Promise<EligibleRecommendationEntry[]> {
      await delay(80)
      const { recommendations, requests, donations, distributions } =
        await loadAllSources()

      const acceptedRecommendations = recommendations.filter(
        (rec) => rec.review_status === 'accepted',
      )

      return acceptedRecommendations.map((rec) => {
        const validation = validateAllocationEligibility(
          rec,
          requests,
          donations,
          distributions,
        )
        return {
          recommendation: rec,
          isEligible: validation.ok,
          ineligibleReason: validation.reason,
        }
      })
    },

    async createDistribution(
      payload: CreateDistributionPayload,
    ): Promise<Distribution> {
      await delay(140)
      const { recommendations, requests, donations, distributions } =
        await loadAllSources()

      if (hasOverAllocatedLedger(donations, distributions)) {
        throw new DistributionServiceError(
          'Existing distribution ledger exceeds original verified donation quantities. Allocation blocked.',
        )
      }

      const targetRecommendation = recommendations.find(
        (rec) => rec.id === payload.recommendation_id,
      )
      if (!targetRecommendation) {
        throw new DistributionServiceError(
          `Accepted recommendation "${payload.recommendation_id}" could not be found.`,
        )
      }

      const validation = validateAllocationEligibility(
        targetRecommendation,
        requests,
        donations,
        distributions,
      )

      if (!validation.ok) {
        throw new DistributionServiceError(
          validation.reason ??
            'Recommendation is not eligible for resource allocation.',
        )
      }

      const now = new Date().toISOString()
      const trimmedNotes = payload.coordinator_notes?.trim()

      const newDistribution: Distribution = {
        id: generateDemoDistributionId(),
        recommendation_id: targetRecommendation.id,
        request_id: targetRecommendation.request_id,
        requester_name: targetRecommendation.requester_name,
        city: targetRecommendation.city,
        locality: targetRecommendation.locality,
        people_count: targetRecommendation.people_count,
        allocation_items: validation.allocationItems,
        total_allocated_units: validation.totalUnits,
        status: 'allocated',
        created_at: now,
        updated_at: now,
        coordinator_notes: trimmedNotes || undefined,
        status_history: [
          {
            status: 'allocated',
            timestamp: now,
            notes: trimmedNotes || 'Resources allocated from accepted plan.',
          },
        ],
      }

      writeDistributions([newDistribution, ...distributions])
      return newDistribution
    },

    async updateDistributionStatus(
      id: string,
      nextStatus: DistributionStatus,
      notes?: string,
    ): Promise<Distribution> {
      await delay(120)
      const distributions = readDistributions()
      const targetIndex = distributions.findIndex((dist) => dist.id === id)

      if (targetIndex === -1) {
        throw new DistributionServiceError(
          `Distribution "${id}" could not be found in demonstration storage.`,
        )
      }

      const current = distributions[targetIndex]
      if (!isValidDistributionTransition(current.status, nextStatus)) {
        throw new DistributionServiceError(
          `Distribution status transition from "${current.status}" to "${nextStatus}" is not permitted.`,
        )
      }

      const trimmedNotes = notes?.trim()
      if (nextStatus === 'cancelled' && !trimmedNotes) {
        throw new DistributionServiceError(
          'A cancellation reason is required when cancelling a pre-dispatch distribution.',
        )
      }

      if (nextStatus === 'dispatched') {
        const donations = await donationSvc.getDonations()
        if (hasOverAllocatedLedger(donations, distributions)) {
          throw new DistributionServiceError(
            'Cannot dispatch distribution because ledger allocations exceed verified donation quantities.',
          )
        }
      }

      const now = new Date().toISOString()
      const updatedRecord: Distribution = {
        ...current,
        allocation_items: current.allocation_items.map((item) => ({ ...item })),
        status: nextStatus,
        updated_at: now,
        dispatched_at:
          nextStatus === 'dispatched' ? now : current.dispatched_at,
        delivered_at: nextStatus === 'delivered' ? now : current.delivered_at,
        cancelled_at: nextStatus === 'cancelled' ? now : current.cancelled_at,
        cancellation_reason:
          nextStatus === 'cancelled'
            ? trimmedNotes
            : current.cancellation_reason,
        status_history: [
          ...current.status_history,
          {
            status: nextStatus,
            timestamp: now,
            notes: trimmedNotes || undefined,
          },
        ],
      }

      const nextDistributions = distributions.map((dist, index) =>
        index === targetIndex ? updatedRecord : dist,
      )
      writeDistributions(nextDistributions)
      return updatedRecord
    },

    async getDistributionSummary(): Promise<DistributionSummaryMetrics> {
      await delay(80)
      const distributions = readDistributions()
      return buildDistributionSummaryMetrics(distributions)
    },
  }
}

import { httpDistributionService } from './httpAdapters'

export const distributionService: DistributionService =
  httpDistributionService
