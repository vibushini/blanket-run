import type { Distribution, DistributionStatus } from '../types/distribution'

export interface DistributionFilterState {
  search: string
  status: DistributionStatus | 'all'
}

export const DEFAULT_DISTRIBUTION_FILTERS: DistributionFilterState = {
  search: '',
  status: 'all',
}

function parseTimestamp(iso: string): number {
  const parsed = Date.parse(iso)
  return Number.isNaN(parsed) ? 0 : parsed
}

export function filterAndSortDistributions(
  distributions: readonly Distribution[],
  filters: DistributionFilterState,
): Distribution[] {
  const query = filters.search.trim().toLowerCase()

  const filtered = distributions.filter((dist) => {
    if (filters.status !== 'all' && dist.status !== filters.status) {
      return false
    }
    if (query) {
      const haystack = [
        dist.id,
        dist.request_id,
        dist.recommendation_id,
        dist.requester_name,
        dist.city,
        dist.locality,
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
    const timeDiff = parseTimestamp(b.created_at) - parseTimestamp(a.created_at)
    return timeDiff !== 0 ? timeDiff : a.id.localeCompare(b.id)
  })
}
