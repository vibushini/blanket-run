import type { Distribution } from '../types/distribution'
import type {
  AiRecommendation,
  RecommendationBatchResult,
  RecommendationReviewStatus,
  RecommendationSource,
} from '../types/recommendation'
import type {
  ReliefRequest,
  RequestStatus,
  RequesterType,
  ResourceItemType,
  UrgencyLevel,
} from '../types/relief'
import {
  buildRequestSignature,
  createVerifiedDonationPool,
  deductAcceptedAllocationsFromPool,
  evaluateRecommendationConsistency,
  findAcceptanceInventoryConflicts,
  isEligibleRequestForRecommendation,
  matchRequestAgainstPool,
  sortRequestsForMatching,
} from '../utils/recommendationEngine'
import { readStoredDistributionsStrict } from './distributionStorage'
import { donationService } from './donationService'
import type { DonationService } from './donationService'
import { reliefService } from './reliefService'
import type { ReliefService } from './reliefService'

/**
 * Service contract for AI-assisted recommendations and human review.
 *
 * Future FastAPI integration mapping (provisional; requires backend agreement):
 * - POST /api/ai/assess
 * - POST /api/ai/match
 * - GET /api/recommendations
 * - PATCH /api/recommendations/{id}/review
 */
export interface RecommendationService {
  getRecommendations(): Promise<RecommendationBatchResult>
  generateRecommendations(regenerate?: boolean): Promise<RecommendationBatchResult>
  reviewRecommendation(
    id: string,
    decision: Exclude<RecommendationReviewStatus, 'pending'>,
    notes?: string,
  ): Promise<AiRecommendation>
}

export class RecommendationServiceError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'RecommendationServiceError'
  }
}

export const DEMO_RECOMMENDATIONS_STORAGE_KEY =
  'blanket-run.demo.recommendations.v1'

interface StoredRecommendationEnvelope {
  last_generated_at: string | null
  queue_signature?: string | null
  recommendations: AiRecommendation[]
}

const VALID_REVIEW_STATUSES = new Set<RecommendationReviewStatus>([
  'pending',
  'accepted',
  'rejected',
])

const VALID_SOURCES = new Set<RecommendationSource>([
  'deterministic_mock',
  'backend_ai',
])

const VALID_REQUESTER_TYPES = new Set<RequesterType>([
  'individual',
  'family',
  'shelter',
  'community_organization',
])

const VALID_URGENCY_LEVELS = new Set<UrgencyLevel>([
  'low',
  'medium',
  'high',
  'critical',
])

const VALID_REQUEST_STATUSES = new Set<RequestStatus>([
  'submitted',
  'in_review',
  'approved',
  'dispatched',
  'completed',
  'cancelled',
])

const VALID_ITEM_TYPES = new Set<ResourceItemType>([
  'blanket',
  'winter_coat',
  'thermal_wear',
  'winter_kit',
])

function generateDemoRecommendationId(): string {
  if (
    typeof crypto !== 'undefined' &&
    typeof crypto.randomUUID === 'function'
  ) {
    return `rec-${crypto.randomUUID().slice(0, 8).toUpperCase()}`
  }

  const timePart = Date.now().toString(36).toUpperCase()
  const randomPart = Math.random().toString(36).slice(2, 6).toUpperCase()
  return `rec-${timePart}-${randomPart}`
}

function isValidStoredRecommendation(value: unknown): value is AiRecommendation {
  if (typeof value !== 'object' || value === null) {
    return false
  }

  const candidate = value as Record<string, unknown>

  if (
    typeof candidate.id !== 'string' ||
    typeof candidate.request_id !== 'string' ||
    typeof candidate.requester_name !== 'string' ||
    typeof candidate.city !== 'string' ||
    typeof candidate.locality !== 'string' ||
    typeof candidate.urgency_explanation !== 'string' ||
    typeof candidate.explanation !== 'string' ||
    typeof candidate.generated_at !== 'string'
  ) {
    return false
  }

  if (
    !VALID_REQUESTER_TYPES.has(candidate.requester_type as RequesterType) ||
    !VALID_REQUEST_STATUSES.has(
      candidate.request_status_at_generation as RequestStatus,
    ) ||
    !VALID_URGENCY_LEVELS.has(
      candidate.self_reported_urgency as UrgencyLevel,
    ) ||
    !VALID_URGENCY_LEVELS.has(candidate.suggested_urgency as UrgencyLevel) ||
    !VALID_REVIEW_STATUSES.has(
      candidate.review_status as RecommendationReviewStatus,
    ) ||
    !VALID_SOURCES.has(candidate.source as RecommendationSource)
  ) {
    return false
  }

  if (
    typeof candidate.people_count !== 'number' ||
    !Number.isInteger(candidate.people_count) ||
    candidate.people_count < 1 ||
    typeof candidate.total_requested_units !== 'number' ||
    typeof candidate.total_matched_units !== 'number' ||
    typeof candidate.total_shortage_units !== 'number' ||
    typeof candidate.coverage_percentage !== 'number'
  ) {
    return false
  }

  if (
    typeof candidate.source_snapshot !== 'object' ||
    candidate.source_snapshot === null
  ) {
    return false
  }

  const snapshot = candidate.source_snapshot as Record<string, unknown>
  if (
    typeof snapshot.fingerprint !== 'string' ||
    typeof snapshot.request_signature !== 'string' ||
    typeof snapshot.verified_inventory_signature !== 'string'
  ) {
    return false
  }

  if (!Array.isArray(candidate.item_matches)) {
    return false
  }

  return candidate.item_matches.every((itemMatch) => {
    if (typeof itemMatch !== 'object' || itemMatch === null) {
      return false
    }
    const record = itemMatch as Record<string, unknown>
    return (
      VALID_ITEM_TYPES.has(record.item_type as ResourceItemType) &&
      typeof record.requested_quantity === 'number' &&
      typeof record.matched_quantity === 'number' &&
      typeof record.shortage_quantity === 'number' &&
      Array.isArray(record.source_donations)
    )
  })
}

function readStoredEnvelope(): StoredRecommendationEnvelope {
  if (typeof window === 'undefined' || !window.localStorage) {
    throw new RecommendationServiceError(
      'Browser local storage is unavailable in this environment.',
    )
  }

  let raw: string | null
  try {
    raw = window.localStorage.getItem(DEMO_RECOMMENDATIONS_STORAGE_KEY)
  } catch {
    throw new RecommendationServiceError(
      'Unable to access browser local storage. Check storage permissions and try again.',
    )
  }

  if (!raw) {
    return { last_generated_at: null, queue_signature: null, recommendations: [] }
  }

  try {
    const parsed: unknown = JSON.parse(raw)
    if (Array.isArray(parsed)) {
      return {
        last_generated_at: null,
        queue_signature: null,
        recommendations: parsed.filter(isValidStoredRecommendation),
      }
    }

    if (typeof parsed === 'object' && parsed !== null) {
      const obj = parsed as Record<string, unknown>
      const recs = Array.isArray(obj.recommendations)
        ? obj.recommendations.filter(isValidStoredRecommendation)
        : []
      const lastGenerated =
        typeof obj.last_generated_at === 'string' ? obj.last_generated_at : null
      const queueSig =
        typeof obj.queue_signature === 'string' ? obj.queue_signature : null
      return {
        last_generated_at: lastGenerated,
        queue_signature: queueSig,
        recommendations: recs,
      }
    }

    return { last_generated_at: null, queue_signature: null, recommendations: [] }
  } catch {
    return { last_generated_at: null, queue_signature: null, recommendations: [] }
  }
}

function writeStoredEnvelope(envelope: StoredRecommendationEnvelope): void {
  if (typeof window === 'undefined' || !window.localStorage) {
    throw new RecommendationServiceError(
      'Browser local storage is unavailable in this environment.',
    )
  }

  try {
    window.localStorage.setItem(
      DEMO_RECOMMENDATIONS_STORAGE_KEY,
      JSON.stringify(envelope),
    )
  } catch {
    throw new RecommendationServiceError(
      'Unable to persist recommendations in browser local storage. Check storage availability or quota.',
    )
  }
}

function buildQueueSignature(eligibleSorted: readonly ReliefRequest[]): string {
  if (eligibleSorted.length === 0) {
    return 'empty'
  }
  return eligibleSorted.map(buildRequestSignature).join(';')
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    window.setTimeout(resolve, ms)
  })
}

export function createRecommendationService(
  reliefSvc: ReliefService = reliefService,
  donationSvc: DonationService = donationService,
  getDistributions: () => Promise<Distribution[]> | Distribution[] = readStoredDistributionsStrict,
): RecommendationService {
  async function loadCurrentSources() {
    const [requests, donations, distributions] = await Promise.all([
      reliefSvc.getReliefRequests(),
      donationSvc.getDonations(),
      Promise.resolve(getDistributions()),
    ])
    return { requests, donations, distributions }
  }

  function enrichWithLiveConsistency(
    recommendations: readonly AiRecommendation[],
    requests: readonly ReliefRequest[],
    donations: Awaited<ReturnType<DonationService['getDonations']>>,
    distributions: readonly Distribution[],
  ): AiRecommendation[] {
    return recommendations.map((rec) => {
      const check = evaluateRecommendationConsistency(
        rec,
        requests,
        donations,
        distributions,
      )
      return {
        ...rec,
        is_stale: check.isStale,
        stale_reason: check.staleReason,
        linked_distribution_id: check.linkedDistribution?.id,
        linked_distribution_status: check.linkedDistribution?.status,
      }
    })
  }

  return {
    async getRecommendations(): Promise<RecommendationBatchResult> {
      await delay(80)
      const envelope = readStoredEnvelope()
      const { requests, donations, distributions } = await loadCurrentSources()

      const enriched = enrichWithLiveConsistency(
        envelope.recommendations,
        requests,
        donations,
        distributions,
      )

      return {
        recommendations: enriched,
        last_generated_at: envelope.last_generated_at,
        created_count: 0,
        superseded_count: 0,
      }
    },

    async generateRecommendations(): Promise<RecommendationBatchResult> {
      await delay(140)
      const envelope = readStoredEnvelope()
      const { requests, donations, distributions } = await loadCurrentSources()

      const eligibleRequests = sortRequestsForMatching(
        requests.filter((request) =>
          isEligibleRequestForRecommendation(request, distributions),
        ),
      )
      const currentQueueSignature = buildQueueSignature(eligibleRequests)
      const queueChanged =
        envelope.queue_signature !== null &&
        envelope.queue_signature !== currentQueueSignature

      const generatedAt = new Date().toISOString()
      let supersededCount = 0

      // 1. Evaluate consistency of existing records and supersede outdated pending recommendations
      const updatedExisting: AiRecommendation[] = envelope.recommendations.map(
        (rec) => {
          const consistency = evaluateRecommendationConsistency(
            rec,
            requests,
            donations,
            distributions,
          )

          if (rec.review_status === 'pending') {
            if (consistency.isStale || queueChanged) {
              if (!rec.is_stale) {
                supersededCount += 1
              }
              return {
                ...rec,
                is_stale: true,
                stale_reason:
                  consistency.staleReason ??
                  'Superseded because the active request queue changed.',
                linked_distribution_id: consistency.linkedDistribution?.id,
                linked_distribution_status:
                  consistency.linkedDistribution?.status,
              }
            }
            return {
              ...rec,
              is_stale: false,
              stale_reason: undefined,
              linked_distribution_id: consistency.linkedDistribution?.id,
              linked_distribution_status: consistency.linkedDistribution?.status,
            }
          }

          return {
            ...rec,
            is_stale: consistency.isStale,
            stale_reason: consistency.staleReason,
            linked_distribution_id: consistency.linkedDistribution?.id,
            linked_distribution_status: consistency.linkedDistribution?.status,
          }
        },
      )

      // 2. Build shared verified inventory pool (already deducting non-cancelled ledger distributions)
      //    and then deduct only unused non-stale accepted plans.
      const pool = createVerifiedDonationPool(donations, distributions)
      const activeAccepted = updatedExisting.filter(
        (rec) => rec.review_status === 'accepted' && !rec.is_stale,
      )
      deductAcceptedAllocationsFromPool(pool, activeAccepted, distributions)

      // Deduct kept non-stale pending recommendations (same request & unchanged queue)
      const keptPending = updatedExisting.filter(
        (rec) => rec.review_status === 'pending' && !rec.is_stale,
      )
      for (const pending of keptPending) {
        for (const itemMatch of pending.item_matches) {
          for (const allocation of itemMatch.source_donations) {
            const entry = pool.find(
              (p) => p.donation.id === allocation.donation_id,
            )
            if (entry) {
              entry.remainingByType[allocation.item_type] = Math.max(
                entry.remainingByType[allocation.item_type] -
                  allocation.proposed_quantity,
                0,
              )
            }
          }
        }
      }

      // 3. Generate deterministic recommendations for eligible requests without a current active/reviewed match
      const newRecommendations: AiRecommendation[] = []
      for (const request of eligibleRequests) {
        const candidateSnapshot = matchRequestAgainstPool(
          request,
          pool,
          donations,
          generatedAt,
          generateDemoRecommendationId,
          distributions,
        )

        const hasMatchingNonStaleRecord = updatedExisting.some(
          (existing) =>
            existing.request_id === request.id &&
            !existing.is_stale &&
            existing.source_snapshot.fingerprint ===
              candidateSnapshot.source_snapshot.fingerprint,
        )

        if (hasMatchingNonStaleRecord) {
          for (const itemMatch of candidateSnapshot.item_matches) {
            for (const allocation of itemMatch.source_donations) {
              const entry = pool.find(
                (p) => p.donation.id === allocation.donation_id,
              )
              if (entry) {
                entry.remainingByType[allocation.item_type] +=
                  allocation.proposed_quantity
              }
            }
          }
          continue
        }

        newRecommendations.push(candidateSnapshot)
      }

      const nextList = [...newRecommendations, ...updatedExisting]
      const nextEnvelope: StoredRecommendationEnvelope = {
        last_generated_at: generatedAt,
        queue_signature: currentQueueSignature,
        recommendations: nextList,
      }

      writeStoredEnvelope(nextEnvelope)

      return {
        recommendations: nextList,
        last_generated_at: generatedAt,
        created_count: newRecommendations.length,
        superseded_count: supersededCount,
      }
    },

    async reviewRecommendation(
      id: string,
      decision: Exclude<RecommendationReviewStatus, 'pending'>,
      notes?: string,
    ): Promise<AiRecommendation> {
      await delay(120)

      if (decision !== 'accepted' && decision !== 'rejected') {
        throw new RecommendationServiceError(
          `Unsupported review decision "${String(decision)}".`,
        )
      }

      const envelope = readStoredEnvelope()
      const targetIndex = envelope.recommendations.findIndex(
        (rec) => rec.id === id,
      )
      if (targetIndex === -1) {
        throw new RecommendationServiceError(
          `Recommendation "${id}" could not be found in demonstration storage.`,
        )
      }

      const target = envelope.recommendations[targetIndex]
      if (target.review_status !== 'pending') {
        throw new RecommendationServiceError(
          `Recommendation "${id}" has already been ${target.review_status} and cannot be changed.`,
        )
      }

      const { requests, donations, distributions } = await loadCurrentSources()
      const consistency = evaluateRecommendationConsistency(
        target,
        requests,
        donations,
        distributions,
      )

      const trimmedNotes = notes ? notes.trim() : undefined

      if (decision === 'accepted') {
        if (consistency.isStale) {
          throw new RecommendationServiceError(
            `Cannot accept stale recommendation: ${consistency.staleReason ?? 'Source data changed.'} Regenerate recommendations first.`,
          )
        }

        const currentRequest = requests.find(
          (req) => req.id === target.request_id,
        )
        if (!currentRequest) {
          throw new RecommendationServiceError(
            'Cannot accept recommendation because the source relief request no longer exists.',
          )
        }

        if (currentRequest.status !== 'approved') {
          throw new RecommendationServiceError(
            `Cannot accept recommendation while request status is "${currentRequest.status}". Approve the relief request first, then regenerate recommendations.`,
          )
        }

        if (target.total_matched_units <= 0) {
          throw new RecommendationServiceError(
            'Cannot accept a recommendation with 0 proposed matched units.',
          )
        }

        const otherActiveAccepted = envelope.recommendations.filter(
          (rec) =>
            rec.id !== target.id &&
            rec.review_status === 'accepted' &&
            !evaluateRecommendationConsistency(
              rec,
              requests,
              donations,
              distributions,
            ).isStale,
        )

        const verifiedDonations = donations.filter(
          (donation) => donation.status === 'verified',
        )
        const conflicts = findAcceptanceInventoryConflicts(
          target,
          otherActiveAccepted,
          verifiedDonations,
          distributions,
        )

        if (conflicts.length > 0) {
          throw new RecommendationServiceError(
            `Conflicting accepted plan detected (no inventory reservation has occurred): ${conflicts[0]}`,
          )
        }
      }

      const reviewedRecord: AiRecommendation = {
        ...target,
        review_status: decision,
        reviewed_at: new Date().toISOString(),
        reviewer_notes: trimmedNotes || undefined,
        is_stale: consistency.isStale,
        stale_reason: consistency.staleReason,
        linked_distribution_id: consistency.linkedDistribution?.id,
        linked_distribution_status: consistency.linkedDistribution?.status,
      }

      const nextList = envelope.recommendations.map((rec, index) =>
        index === targetIndex ? reviewedRecord : rec,
      )

      writeStoredEnvelope({
        ...envelope,
        recommendations: nextList,
      })

      return reviewedRecord
    },
  }
}

import { httpRecommendationService } from './httpAdapters'

export const recommendationService: RecommendationService =
  httpRecommendationService

export function getRecommendations(): Promise<RecommendationBatchResult> {
  return recommendationService.getRecommendations()
}

export function generateRecommendations(): Promise<RecommendationBatchResult> {
  return recommendationService.generateRecommendations()
}

export function reviewRecommendation(
  id: string,
  decision: Exclude<RecommendationReviewStatus, 'pending'>,
  notes?: string,
): Promise<AiRecommendation> {
  return recommendationService.reviewRecommendation(id, decision, notes)
}
