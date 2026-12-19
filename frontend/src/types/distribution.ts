import type { ResourceItemType } from './relief'

/**
 * Provisional frontend TypeScript contracts for Blanket Run resource
 * allocation and distribution tracking.
 *
 * Future backend integration endpoints (provisional; require backend agreement):
 * - GET /api/distributions
 * - POST /api/distributions
 * - PATCH /api/distributions/{id}/status
 * - GET /api/inventory
 */

export type DistributionStatus =
  | 'allocated'
  | 'dispatched'
  | 'delivered'
  | 'cancelled'

export interface DistributionAllocationItem {
  item_type: ResourceItemType
  source_donation_id: string
  donor_name: string
  allocated_quantity: number
}

export interface DistributionStatusHistoryEntry {
  status: DistributionStatus
  timestamp: string
  notes?: string
}

export interface CreateDistributionPayload {
  recommendation_id: string
  coordinator_notes?: string
}

export interface Distribution {
  id: string
  recommendation_id: string
  request_id: string
  requester_name: string
  city: string
  locality: string
  people_count: number
  allocation_items: DistributionAllocationItem[]
  total_allocated_units: number
  status: DistributionStatus
  created_at: string
  updated_at: string
  dispatched_at?: string
  delivered_at?: string
  cancelled_at?: string
  coordinator_notes?: string
  cancellation_reason?: string
  status_history: DistributionStatusHistoryEntry[]
}

export interface DistributionSummaryMetrics {
  total_distributions: number
  allocated_distributions: number
  dispatched_distributions: number
  delivered_distributions: number
  cancelled_distributions: number
  allocated_units: number
  dispatched_units: number
  delivered_units: number
}
