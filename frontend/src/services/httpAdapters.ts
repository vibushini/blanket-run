import type {
  CreateDistributionPayload,
  Distribution,
  DistributionStatus,
  DistributionSummaryMetrics,
} from '../types/distribution'
import type {
  AiRecommendation,
  CoverageClassification,
  RecommendationBatchResult,
  RecommendationReviewStatus,
} from '../types/recommendation'
import type { ReliefRequest, ResourceItemType, UrgencyLevel } from '../types/relief'
import { apiClient } from './apiClient.ts'
import type {
  DistributionService,
  EligibleRecommendationEntry,
} from './distributionService.ts'
import type { RecommendationService } from './recommendationService.ts'

interface BackendLotProposal {
  lot_id: string
  item_type: ResourceItemType
  quantity: number
}

interface BackendResourceBreakdown {
  item_type: ResourceItemType
  requested_qty: number
  proposed_qty: number
  shortage_qty: number
  lot_proposals: BackendLotProposal[]
}

interface BackendRecommendationRead {
  id: string
  request_id: string
  source: 'strands_ollama' | 'deterministic_fallback' | 'ai_disabled'
  model_name?: string | null
  declared_urgency: UrgencyLevel
  recommended_urgency: UrgencyLevel
  priority_score: number
  priority_rank: number
  match_status: 'full' | 'partial' | 'unavailable'
  proposed_items: BackendResourceBreakdown[]
  rationale: string
  status: 'pending_review' | 'approved' | 'modified' | 'rejected' | 'superseded' | 'expired'
  snapshot_at: string
  created_at: string
}

interface BackendGenerateResponse {
  generated_count: number
  reused_count: number
  superseded_count: number
  source: string
  model_name?: string | null
  fallback_reason?: string | null
  snapshot_at: string
  recommendations: BackendRecommendationRead[]
}

interface BackendAllocationPlan {
  id: string
  request_id: string
  recommendation_id?: string | null
  status: 'approved' | 'in_progress' | 'completed' | 'cancelled'
  approved_by: string
  notes: string
  items: {
    id: string
    request_item_id: string
    lot_id: string
    item_type: ResourceItemType
    quantity: number
  }[]
  created_at: string
  updated_at: string
}

interface BackendDistributionRecord {
  id: string
  allocation_plan_id: string
  status: 'scheduled' | 'in_transit' | 'delivered' | 'cancelled'
  carrier_label: string
  handoff_notes: string
  dispatched_at?: string | null
  delivered_at?: string | null
  created_at: string
  updated_at: string
}

function mapMatchStatus(status: BackendRecommendationRead['match_status']): CoverageClassification {
  if (status === 'full') return 'fully_matched'
  if (status === 'partial') return 'partially_matched'
  return 'no_verified_match'
}

function mapReviewStatus(status: BackendRecommendationRead['status']): RecommendationReviewStatus {
  if (status === 'approved' || status === 'modified') return 'accepted'
  if (status === 'rejected' || status === 'superseded' || status === 'expired') return 'rejected'
  return 'pending'
}

function mapRecommendation(
  rec: BackendRecommendationRead,
  reqById: Map<string, ReliefRequest>,
): AiRecommendation {
  const req = reqById.get(rec.request_id)
  const totalRequested = rec.proposed_items.reduce((s, i) => s + i.requested_qty, 0)
  const totalMatched = rec.proposed_items.reduce((s, i) => s + i.proposed_qty, 0)
  const totalShortage = rec.proposed_items.reduce((s, i) => s + i.shortage_qty, 0)
  const coveragePct = totalRequested > 0 ? Math.round((totalMatched / totalRequested) * 100) : 0

  return {
    id: rec.id,
    request_id: rec.request_id,
    requester_name: req?.requester_name ?? `Request ${rec.request_id.slice(0, 8)}`,
    requester_type: req?.requester_type ?? 'shelter',
    city: req?.city ?? '',
    locality: req?.locality ?? '',
    people_count: req?.people_count ?? 1,
    request_status_at_generation: req?.status ?? 'submitted',
    self_reported_urgency: rec.declared_urgency,
    suggested_urgency: rec.recommended_urgency,
    urgency_explanation: rec.rationale,
    item_matches: rec.proposed_items.map((item) => ({
      item_type: item.item_type,
      requested_quantity: item.requested_qty,
      matched_quantity: item.proposed_qty,
      shortage_quantity: item.shortage_qty,
      source_donations: item.lot_proposals.map((lp) => ({
        donation_id: lp.lot_id,
        donor_name: `Lot ${lp.lot_id.slice(0, 8)}`,
        item_type: lp.item_type,
        proposed_quantity: lp.quantity,
      })),
    })),
    total_requested_units: totalRequested,
    total_matched_units: totalMatched,
    total_shortage_units: totalShortage,
    coverage_percentage: coveragePct,
    coverage_status: mapMatchStatus(rec.match_status),
    explanation: rec.rationale,
    review_status: mapReviewStatus(rec.status),
    source: rec.source === 'strands_ollama' ? 'backend_ai' : 'deterministic_mock',
    generated_at: rec.created_at,
    reviewed_at: rec.status === 'pending_review' ? undefined : rec.created_at,
    source_snapshot: {
      fingerprint: rec.snapshot_at,
      request_signature: rec.request_id,
      verified_inventory_signature: rec.snapshot_at,
      request_status_at_generation: req?.status ?? 'submitted',
      request_urgency_at_generation: rec.declared_urgency,
    },
    is_stale: rec.status === 'superseded' || rec.status === 'expired',
  }
}

function mapDistributionStatus(status: BackendDistributionRecord['status']): DistributionStatus {
  if (status === 'scheduled') return 'allocated'
  if (status === 'in_transit') return 'dispatched'
  return status
}

function toBackendDistributionStatus(
  status: DistributionStatus,
): 'in_transit' | 'delivered' | 'cancelled' {
  if (status === 'dispatched') return 'in_transit'
  if (status === 'delivered') return 'delivered'
  if (status === 'cancelled') return 'cancelled'
  throw new Error(`Unsupported distribution status transition target: ${status}`)
}

function mapDistribution(
  d: BackendDistributionRecord,
  planById: Map<string, BackendAllocationPlan>,
  reqById: Map<string, ReliefRequest>,
): Distribution {
  const plan = planById.get(d.allocation_plan_id)
  const req = plan ? reqById.get(plan.request_id) : undefined
  const items = (plan?.items ?? []).map((item) => ({
    item_type: item.item_type,
    source_donation_id: item.lot_id,
    donor_name: `Lot ${item.lot_id.slice(0, 8)}`,
    allocated_quantity: item.quantity,
  }))
  const totalUnits = items.reduce((sum, i) => sum + i.allocated_quantity, 0)
  const mappedStatus = mapDistributionStatus(d.status)

  return {
    id: d.id,
    recommendation_id: plan?.recommendation_id ?? '',
    request_id: plan?.request_id ?? d.allocation_plan_id,
    requester_name: req?.requester_name ?? `Request ${(plan?.request_id ?? d.allocation_plan_id).slice(0, 8)}`,
    city: req?.city ?? '',
    locality: req?.locality ?? '',
    people_count: req?.people_count ?? 1,
    allocation_items: items,
    total_allocated_units: totalUnits,
    status: mappedStatus,
    created_at: d.created_at,
    updated_at: d.updated_at,
    dispatched_at: d.dispatched_at ?? undefined,
    delivered_at: d.delivered_at ?? undefined,
    coordinator_notes: d.handoff_notes || d.carrier_label,
    status_history: [
      {
        status: mappedStatus,
        timestamp: d.updated_at,
        notes: d.handoff_notes || undefined,
      },
    ],
  }
}

export const httpRecommendationService: RecommendationService = {
  async getRecommendations(): Promise<RecommendationBatchResult> {
    const [rows, requests] = await Promise.all([
      apiClient.get<BackendRecommendationRead[]>('/recommendations'),
      apiClient.get<ReliefRequest[]>('/requests'),
    ])
    const reqById = new Map(requests.map((r) => [r.id, r]))
    const mapped = rows.map((r) => mapRecommendation(r, reqById))
    return {
      recommendations: mapped,
      last_generated_at: mapped[0]?.generated_at ?? null,
      created_count: 0,
      superseded_count: 0,
    }
  },

  async generateRecommendations(regenerate = false): Promise<RecommendationBatchResult> {
    const [res, requests] = await Promise.all([
      apiClient.post<BackendGenerateResponse>('/recommendations/generate', {
        regenerate,
      }),
      apiClient.get<ReliefRequest[]>('/requests'),
    ])
    const reqById = new Map(requests.map((r) => [r.id, r]))
    return {
      recommendations: res.recommendations.map((r) => mapRecommendation(r, reqById)),
      last_generated_at: res.snapshot_at,
      created_count: res.generated_count,
      superseded_count: res.superseded_count,
    }
  },

  async reviewRecommendation(
    id: string,
    decision: Exclude<RecommendationReviewStatus, 'pending'>,
    notes?: string,
  ): Promise<AiRecommendation> {
    if (decision === 'accepted') {
      await apiClient.post<BackendAllocationPlan>(`/recommendations/${id}/approve`, {
        approved_by: 'coordinator',
        notes: notes ?? 'Approved via coordinator portal',
      })
    } else {
      await apiClient.post<BackendRecommendationRead>(`/recommendations/${id}/reject`, {
        reviewed_by: 'coordinator',
        review_notes: notes ?? 'Rejected via coordinator portal',
      })
    }
    const [all, requests] = await Promise.all([
      apiClient.get<BackendRecommendationRead[]>('/recommendations'),
      apiClient.get<ReliefRequest[]>('/requests'),
    ])
    const reqById = new Map(requests.map((r) => [r.id, r]))
    const found = all.find((r) => r.id === id)
    if (!found) {
      throw new Error(`Recommendation ${id} not found after review.`)
    }
    return mapRecommendation(found, reqById)
  },
}

export const httpDistributionService: DistributionService = {
  async getDistributions(): Promise<Distribution[]> {
    const [dists, plans, requests] = await Promise.all([
      apiClient.get<BackendDistributionRecord[]>('/distributions'),
      apiClient.get<BackendAllocationPlan[]>('/allocations'),
      apiClient.get<ReliefRequest[]>('/requests'),
    ])
    const planById = new Map(plans.map((p) => [p.id, p]))
    const reqById = new Map(requests.map((r) => [r.id, r]))
    return dists.map((d) => mapDistribution(d, planById, reqById))
  },

  async getEligibleRecommendations(): Promise<EligibleRecommendationEntry[]> {
    const [recs, plans, dists, requests] = await Promise.all([
      apiClient.get<BackendRecommendationRead[]>('/recommendations'),
      apiClient.get<BackendAllocationPlan[]>('/allocations'),
      apiClient.get<BackendDistributionRecord[]>('/distributions'),
      apiClient.get<ReliefRequest[]>('/requests'),
    ])
    const reqById = new Map(requests.map((r) => [r.id, r]))
    const activeDistPlanIds = new Set(
      dists.filter((d) => d.status !== 'cancelled').map((d) => d.allocation_plan_id),
    )

    return recs
      .filter((r) => r.status === 'approved' || r.status === 'modified')
      .map((r) => {
        const plan = plans.find((p) => p.recommendation_id === r.id)
        const hasActiveDist = plan ? activeDistPlanIds.has(plan.id) : false
        const isEligible = Boolean(plan && plan.status === 'approved' && !hasActiveDist)
        const ineligibleReason = !plan
          ? 'No approved allocation plan found.'
          : hasActiveDist
            ? 'An active distribution already exists for this allocation plan.'
            : plan.status !== 'approved'
              ? `Allocation plan is ${plan.status}.`
              : undefined
        return {
          recommendation: mapRecommendation(r, reqById),
          isEligible,
          ineligibleReason,
        }
      })
  },

  async createDistribution(payload: CreateDistributionPayload): Promise<Distribution> {
    const [plans, requests] = await Promise.all([
      apiClient.get<BackendAllocationPlan[]>('/allocations'),
      apiClient.get<ReliefRequest[]>('/requests'),
    ])
    const plan = plans.find(
      (p) => p.recommendation_id === payload.recommendation_id && p.status === 'approved',
    )
    if (!plan) {
      throw new Error(
        `No approved allocation plan found for recommendation ${payload.recommendation_id}.`,
      )
    }
    const dist = await apiClient.post<BackendDistributionRecord>('/distributions', {
      allocation_plan_id: plan.id,
      carrier_label: 'Coordinator Dispatch',
      handoff_notes: payload.coordinator_notes ?? '',
    })
    const planById = new Map([[plan.id, plan]])
    const reqById = new Map(requests.map((r) => [r.id, r]))
    return mapDistribution(dist, planById, reqById)
  },

  async updateDistributionStatus(
    id: string,
    nextStatus: DistributionStatus,
    notes?: string,
  ): Promise<Distribution> {
    const dist = await apiClient.patch<BackendDistributionRecord>(`/distributions/${id}/status`, {
      status: toBackendDistributionStatus(nextStatus),
      handoff_notes: notes ?? '',
    })
    const [plans, requests] = await Promise.all([
      apiClient.get<BackendAllocationPlan[]>('/allocations'),
      apiClient.get<ReliefRequest[]>('/requests'),
    ])
    const planById = new Map(plans.map((p) => [p.id, p]))
    const reqById = new Map(requests.map((r) => [r.id, r]))
    return mapDistribution(dist, planById, reqById)
  },

  async getDistributionSummary(): Promise<DistributionSummaryMetrics> {
    const dists = await this.getDistributions()
    const allocated = dists.filter((d) => d.status === 'allocated')
    const dispatched = dists.filter((d) => d.status === 'dispatched')
    const delivered = dists.filter((d) => d.status === 'delivered')
    const cancelled = dists.filter((d) => d.status === 'cancelled')
    return {
      total_distributions: dists.length,
      allocated_distributions: allocated.length,
      dispatched_distributions: dispatched.length,
      delivered_distributions: delivered.length,
      cancelled_distributions: cancelled.length,
      allocated_units: allocated.reduce((s, d) => s + d.total_allocated_units, 0),
      dispatched_units: dispatched.reduce((s, d) => s + d.total_allocated_units, 0),
      delivered_units: delivered.reduce((s, d) => s + d.total_allocated_units, 0),
    }
  },
}
