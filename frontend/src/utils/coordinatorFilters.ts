import type {
  Donation,
  DonationAvailability,
  DonationStatus,
  ResourceCondition,
} from '../types/donation'
import type {
  ReliefRequest,
  RequestStatus,
  ResourceItemType,
  UrgencyLevel,
} from '../types/relief'

export type RequestSortOption = 'newest' | 'oldest' | 'urgency'
export type DonationSortOption = 'newest' | 'oldest'

export interface RequestFilterState {
  search: string
  status: RequestStatus | 'all'
  urgency: UrgencyLevel | 'all'
  resourceType: ResourceItemType | 'all'
  sortBy: RequestSortOption
}

export interface DonationFilterState {
  search: string
  status: DonationStatus | 'all'
  resourceType: ResourceItemType | 'all'
  availability: DonationAvailability | 'all'
  condition: ResourceCondition | 'all'
  sortBy: DonationSortOption
}

export const DEFAULT_REQUEST_FILTERS: RequestFilterState = {
  search: '',
  status: 'all',
  urgency: 'all',
  resourceType: 'all',
  sortBy: 'newest',
}

export const DEFAULT_DONATION_FILTERS: DonationFilterState = {
  search: '',
  status: 'all',
  resourceType: 'all',
  availability: 'all',
  condition: 'all',
  sortBy: 'newest',
}

const URGENCY_PRIORITY: Record<UrgencyLevel, number> = {
  critical: 0,
  high: 1,
  medium: 2,
  low: 3,
}

function parseTimestamp(iso: string): number | null {
  const time = Date.parse(iso)
  return Number.isNaN(time) ? null : time
}

function compareCreatedAtDesc(a: string, b: string): number {
  const timeA = parseTimestamp(a)
  const timeB = parseTimestamp(b)
  if (timeA === null && timeB === null) return 0
  if (timeA === null) return 1
  if (timeB === null) return -1
  return timeB - timeA
}

function compareCreatedAtAsc(a: string, b: string): number {
  const timeA = parseTimestamp(a)
  const timeB = parseTimestamp(b)
  if (timeA === null && timeB === null) return 0
  if (timeA === null) return 1
  if (timeB === null) return -1
  return timeA - timeB
}

export function filterAndSortRequests(
  requests: readonly ReliefRequest[],
  filters: RequestFilterState,
): ReliefRequest[] {
  const query = filters.search.trim().toLowerCase()

  const filtered = requests.filter((request) => {
    if (filters.status !== 'all' && request.status !== filters.status) {
      return false
    }
    if (filters.urgency !== 'all' && request.urgency !== filters.urgency) {
      return false
    }
    if (
      filters.resourceType !== 'all' &&
      !request.items.some((item) => item.item_type === filters.resourceType)
    ) {
      return false
    }
    if (query) {
      const haystack = [
        request.id,
        request.requester_name,
        request.city,
        request.locality,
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
    if (filters.sortBy === 'oldest') {
      const diff = compareCreatedAtAsc(a.created_at, b.created_at)
      return diff !== 0 ? diff : a.id.localeCompare(b.id)
    }

    if (filters.sortBy === 'urgency') {
      const urgencyDiff =
        URGENCY_PRIORITY[a.urgency] - URGENCY_PRIORITY[b.urgency]
      if (urgencyDiff !== 0) {
        return urgencyDiff
      }
      const timeDiff = compareCreatedAtDesc(a.created_at, b.created_at)
      return timeDiff !== 0 ? timeDiff : a.id.localeCompare(b.id)
    }

    const diff = compareCreatedAtDesc(a.created_at, b.created_at)
    return diff !== 0 ? diff : a.id.localeCompare(b.id)
  })
}

export function filterAndSortDonations(
  donations: readonly Donation[],
  filters: DonationFilterState,
): Donation[] {
  const query = filters.search.trim().toLowerCase()

  const filtered = donations.filter((donation) => {
    if (filters.status !== 'all' && donation.status !== filters.status) {
      return false
    }
    if (
      filters.resourceType !== 'all' &&
      !donation.items.some((item) => item.item_type === filters.resourceType)
    ) {
      return false
    }
    if (
      filters.availability !== 'all' &&
      donation.availability !== filters.availability
    ) {
      return false
    }
    if (
      filters.condition !== 'all' &&
      donation.condition !== filters.condition
    ) {
      return false
    }
    if (query) {
      const haystack = [
        donation.id,
        donation.donor_name,
        donation.city,
        donation.locality,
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
    if (filters.sortBy === 'oldest') {
      const diff = compareCreatedAtAsc(a.created_at, b.created_at)
      return diff !== 0 ? diff : a.id.localeCompare(b.id)
    }
    const diff = compareCreatedAtDesc(a.created_at, b.created_at)
    return diff !== 0 ? diff : a.id.localeCompare(b.id)
  })
}
