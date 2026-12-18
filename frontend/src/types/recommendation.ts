import type { DistributionStatus } from './distribution'
import type {
  RequestStatus,
  RequesterType,
  ResourceItemType,
  UrgencyLevel,
} from './relief'

/**
 * Provisional frontend TypeScript contracts for Blanket Run AI-assisted
 * recommendations and human review history.
 *
 * Future backend integration endpoints (provisional; require backend agreement):
 * - POST /api/ai/assess
 * - POST /api/ai/match
 * - GET /api/recommendations
 * - PATCH /api/recommendations/{id}/review
 *
 * Note: In Phase 5F, all recommendations are produced by a deterministic mock
 * engine (`source: 'deterministic_mock'`). No real AI model inference occurs.
 */

export type RecommendationReviewStatus = 'pending' | 'accepted' | 'rejected'

export type RecommendationSource = 'deterministic_mock' | 'backend_ai'

export type CoverageClassification =
  | 'fully_matched'
  | 'partially_matched'
  | 'no_verified_match'

export interface SourceDonationAllocation {
  donation_id: string
  donor_name: string
  item_type: ResourceItemType
  proposed_quantity: number
}

export interface RecommendationItemMatch {
  item_type: ResourceItemType
  requested_quantity: number
  matched_quantity: number
  shortage_quantity: number
  source_donations: SourceDonationAllocation[]
}

export interface RecommendationSourceSnapshot {
  fingerprint: string
  request_signature: string
  verified_inventory_signature: string
  request_status_at_generation: RequestStatus
  request_urgency_at_generation: UrgencyLevel
  request_updated_at_at_generation?: string
}

export interface AiRecommendation {
  id: string
  request_id: string
  requester_name: string
  requester_type: RequesterType
  city: string
  locality: string
  people_count: number
  request_status_at_generation: RequestStatus
  self_reported_urgency: UrgencyLevel
  suggested_urgency: UrgencyLevel
  urgency_explanation: string
  item_matches: RecommendationItemMatch[]
  total_requested_units: number
  total_matched_units: number
  total_shortage_units: number
  coverage_percentage: number
  coverage_status: CoverageClassification
  explanation: string
  review_status: RecommendationReviewStatus
  source: RecommendationSource
  generated_at: string
  reviewed_at?: string
  reviewer_notes?: string
  source_snapshot: RecommendationSourceSnapshot
  is_stale?: boolean
  stale_reason?: string
  linked_distribution_id?: string
  linked_distribution_status?: DistributionStatus
}

export interface ResourceShortageSummaryItem {
  item_type: ResourceItemType
  label: string
  description: string
  verified_available_units: number
  proposed_matched_units: number
  remaining_unmet_demand_units: number
  pledged_unverified_units: number
  received_unverified_units: number
}

export interface RecommendationSummaryMetrics {
  requests_assessed: number
  pending_recommendations: number
  accepted_recommendations: number
  rejected_recommendations: number
  requests_with_shortages: number
  verified_available_units: number
}

export interface RecommendationBatchResult {
  recommendations: AiRecommendation[]
  last_generated_at: string | null
  created_count: number
  superseded_count: number
}
