import type { Distribution, DistributionStatus } from '../types/distribution'
import type { ResourceItemType } from '../types/relief'

/**
 * Low-level fail-closed storage helper for the authoritative distribution
 * allocation ledger. Kept free of service imports to avoid circular dependencies.
 */

export const DEMO_DISTRIBUTIONS_STORAGE_KEY =
  'blanket-run.demo.distributions.v1'

export class DistributionStorageError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'DistributionStorageError'
  }
}

const VALID_DISTRIBUTION_STATUSES = new Set<DistributionStatus>([
  'allocated',
  'dispatched',
  'delivered',
  'cancelled',
])

const VALID_ITEM_TYPES = new Set<ResourceItemType>([
  'blanket',
  'winter_coat',
  'thermal_wear',
  'winter_kit',
])

export function isValidStoredDistribution(
  value: unknown,
): value is Distribution {
  if (typeof value !== 'object' || value === null) {
    return false
  }

  const candidate = value as Record<string, unknown>

  if (
    typeof candidate.id !== 'string' ||
    !candidate.id.trim() ||
    typeof candidate.recommendation_id !== 'string' ||
    !candidate.recommendation_id.trim() ||
    typeof candidate.request_id !== 'string' ||
    !candidate.request_id.trim() ||
    typeof candidate.requester_name !== 'string' ||
    typeof candidate.city !== 'string' ||
    typeof candidate.locality !== 'string' ||
    typeof candidate.created_at !== 'string' ||
    typeof candidate.updated_at !== 'string'
  ) {
    return false
  }

  if (
    !VALID_DISTRIBUTION_STATUSES.has(candidate.status as DistributionStatus)
  ) {
    return false
  }

  if (
    typeof candidate.people_count !== 'number' ||
    !Number.isSafeInteger(candidate.people_count) ||
    candidate.people_count < 1 ||
    typeof candidate.total_allocated_units !== 'number' ||
    !Number.isSafeInteger(candidate.total_allocated_units) ||
    candidate.total_allocated_units < 1
  ) {
    return false
  }

  if (
    !Array.isArray(candidate.allocation_items) ||
    candidate.allocation_items.length === 0
  ) {
    return false
  }

  const seenLineKeys = new Set<string>()
  let summedUnits = 0

  for (const item of candidate.allocation_items) {
    if (typeof item !== 'object' || item === null) {
      return false
    }
    const line = item as Record<string, unknown>
    if (
      !VALID_ITEM_TYPES.has(line.item_type as ResourceItemType) ||
      typeof line.source_donation_id !== 'string' ||
      !line.source_donation_id.trim() ||
      typeof line.donor_name !== 'string' ||
      typeof line.allocated_quantity !== 'number' ||
      !Number.isSafeInteger(line.allocated_quantity) ||
      line.allocated_quantity < 1
    ) {
      return false
    }

    const lineKey = `${line.source_donation_id}::${line.item_type}`
    if (seenLineKeys.has(lineKey)) {
      return false
    }
    seenLineKeys.add(lineKey)
    summedUnits += line.allocated_quantity
  }

  if (summedUnits !== candidate.total_allocated_units) {
    return false
  }

  if (!Array.isArray(candidate.status_history)) {
    return false
  }

  return candidate.status_history.every((entry) => {
    if (typeof entry !== 'object' || entry === null) {
      return false
    }
    const record = entry as Record<string, unknown>
    return (
      VALID_DISTRIBUTION_STATUSES.has(record.status as DistributionStatus) &&
      typeof record.timestamp === 'string'
    )
  })
}

export function readStoredDistributionsStrict(): Distribution[] {
  if (typeof window === 'undefined' || !window.localStorage) {
    throw new DistributionStorageError(
      'Browser local storage is unavailable in this environment.',
    )
  }

  let raw: string | null
  try {
    raw = window.localStorage.getItem(DEMO_DISTRIBUTIONS_STORAGE_KEY)
  } catch {
    throw new DistributionStorageError(
      'Unable to access browser local storage for distribution records.',
    )
  }

  if (raw === null || raw === '') {
    return []
  }

  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    throw new DistributionStorageError(
      'Stored distribution ledger data is corrupted (invalid JSON). Refusing to discard allocation records to protect inventory integrity.',
    )
  }

  if (!Array.isArray(parsed)) {
    throw new DistributionStorageError(
      'Stored distribution ledger data is corrupted (expected an array). Refusing to discard allocation records.',
    )
  }

  for (let i = 0; i < parsed.length; i += 1) {
    if (!isValidStoredDistribution(parsed[i])) {
      throw new DistributionStorageError(
        `Stored distribution ledger contains a malformed record at index ${i}. Refusing to discard allocation records to prevent releasing consumed stock.`,
      )
    }
  }

  return parsed as Distribution[]
}

export function writeStoredDistributionsStrict(
  distributions: readonly Distribution[],
): void {
  if (typeof window === 'undefined' || !window.localStorage) {
    throw new DistributionStorageError(
      'Browser local storage is unavailable in this environment.',
    )
  }

  try {
    window.localStorage.setItem(
      DEMO_DISTRIBUTIONS_STORAGE_KEY,
      JSON.stringify(distributions),
    )
  } catch {
    throw new DistributionStorageError(
      'Unable to persist distribution records in browser local storage. Check storage availability or quota.',
    )
  }
}
