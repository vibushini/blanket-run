import type {
  AiRecommendation,
  CoverageClassification,
  RecommendationReviewStatus,
} from '../types/recommendation'
import type { UrgencyLevel } from '../types/relief'

export type RecommendationSortOption = 'priority' | 'newest'

export interface RecommendationFilterState {
  search: string
  reviewStatus: RecommendationReviewStatus | 'all'
  urgency: UrgencyLevel | 'all'
  coverage: CoverageClassification | 'all'
  sortBy: RecommendationSortOption
}

export const DEFAULT_RECOMMENDATION_FILTERS: RecommendationFilterState = {
  search: '',
  reviewStatus: 'all',
  urgency: 'all',
  coverage: 'all',
  sortBy: 'priority',
}

const URGENCY_PRIORITY: Record<UrgencyLevel, number> = {
  critical: 0,
  high: 1,
  medium: 2,
  low: 3,
}

const REVIEW_ORDER: Record<RecommendationReviewStatus, number> = {
  pending: 0,
  accepted: 1,
  rejected: 2,
}

function parseTimestamp(iso: string): number {
  const parsed = Date.parse(iso)
  return Number.isNaN(parsed) ? 0 : parsed
}

export function filterAndSortRecommendations(
  recommendations: readonly AiRecommendation[],
  filters: RecommendationFilterState,
): AiRecommendation[] {
  const query = filters.search.trim().toLowerCase()

  const filtered = recommendations.filter((rec) => {
    if (
      filters.reviewStatus !== 'all' &&
      rec.review_status !== filters.reviewStatus
    ) {
      return false
    }
    if (
      filters.urgency !== 'all' &&
      rec.suggested_urgency !== filters.urgency
    ) {
      return false
    }
    if (
      filters.coverage !== 'all' &&
      rec.coverage_status !== filters.coverage
    ) {
      return false
    }
    if (query) {
      const haystack = [
        rec.id,
        rec.request_id,
        rec.requester_name,
        rec.city,
        rec.locality,
      ]
        .join(' ')
        .toLowerCase()
      if (!haystack.includes(query)) {
        return false
      }
    }
    return true
  })

  return [...filtered].sort((a, b) => {
    if (filters.sortBy === 'newest') {
      const timeDiff =
        parseTimestamp(b.generated_at) - parseTimestamp(a.generated_at)
      return timeDiff !== 0 ? timeDiff : a.id.localeCompare(b.id)
    }

    const aStale = a.is_stale ? 1 : 0
    const bStale = b.is_stale ? 1 : 0
    if (aStale !== bStale) {
      return aStale - bStale
    }

    const reviewDiff =
      REVIEW_ORDER[a.review_status] - REVIEW_ORDER[b.review_status]
    if (reviewDiff !== 0) {
      return reviewDiff
    }

    const aApproved = a.request_status_at_generation === 'approved' ? 0 : 1
    const bApproved = b.request_status_at_generation === 'approved' ? 0 : 1
    if (aApproved !== bApproved) {
      return aApproved - bApproved
    }

    const urgencyDiff =
      URGENCY_PRIORITY[a.suggested_urgency] -
      URGENCY_PRIORITY[b.suggested_urgency]
    if (urgencyDiff !== 0) {
      return urgencyDiff
    }

    const timeDiff =
      parseTimestamp(b.generated_at) - parseTimestamp(a.generated_at)
    return timeDiff !== 0 ? timeDiff : a.id.localeCompare(b.id)
  })
}
