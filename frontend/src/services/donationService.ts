import type {
  CreateDonationPayload,
  Donation,
  DonationAvailability,
  DonationStatus,
  DonorType,
  HandoverPreference,
  ResourceCondition,
} from '../types/donation'
import type { ResourceItemType } from '../types/relief'

import { isValidDonationTransition } from '../utils/statusTransitions'

/**
 * Service contract for winter resource donations.
 *
 * Future FastAPI integration mapping (provisional; requires backend agreement):
 * - createDonation(payload) -> POST /api/donations
 * - getDonations() -> GET /api/donations
 * - updateDonationStatus(id, status) -> PATCH /api/donations/{id}/status
 */
export interface DonationService {
  createDonation(payload: CreateDonationPayload): Promise<Donation>
  getDonations(): Promise<Donation[]>
  updateDonationStatus(id: string, status: DonationStatus): Promise<Donation>
}

export class DonationServiceError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'DonationServiceError'
  }
}

export const DEMO_DONATIONS_STORAGE_KEY = 'blanket-run.demo.donations.v1'

const VALID_DONOR_TYPES = new Set<DonorType>([
  'individual',
  'organization',
  'business',
  'community_group',
])

const VALID_ITEM_TYPES = new Set<ResourceItemType>([
  'blanket',
  'winter_coat',
  'thermal_wear',
  'winter_kit',
])

const VALID_CONDITIONS = new Set<ResourceCondition>(['new', 'gently_used'])

const VALID_AVAILABILITY = new Set<DonationAvailability>([
  'available_now',
  'within_3_days',
  'within_7_days',
])

const VALID_HANDOVER = new Set<HandoverPreference>([
  'drop_off',
  'pickup_requested',
  'flexible',
])

const VALID_STATUSES = new Set<DonationStatus>([
  'pledged',
  'received',
  'verified',
  'allocated',
  'cancelled',
])

function generateDemoDonationId(): string {
  if (
    typeof crypto !== 'undefined' &&
    typeof crypto.randomUUID === 'function'
  ) {
    return crypto.randomUUID()
  }

  if (
    typeof crypto !== 'undefined' &&
    typeof crypto.getRandomValues === 'function'
  ) {
    const bytes = new Uint8Array(16)
    crypto.getRandomValues(bytes)
    bytes[6] = (bytes[6] & 0x0f) | 0x40
    bytes[8] = (bytes[8] & 0x3f) | 0x80
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join(
      '',
    )
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
  }

  return `don-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
}

function isValidStoredDonation(value: unknown): value is Donation {
  if (typeof value !== 'object' || value === null) {
    return false
  }

  const candidate = value as Record<string, unknown>

  if (
    typeof candidate.id !== 'string' ||
    typeof candidate.created_at !== 'string' ||
    (candidate.updated_at !== undefined &&
      typeof candidate.updated_at !== 'string') ||
    typeof candidate.donor_name !== 'string' ||
    typeof candidate.city !== 'string' ||
    typeof candidate.locality !== 'string' ||
    typeof candidate.notes !== 'string'
  ) {
    return false
  }

  if (
    !VALID_DONOR_TYPES.has(candidate.donor_type as DonorType) ||
    !VALID_CONDITIONS.has(candidate.condition as ResourceCondition) ||
    !VALID_AVAILABILITY.has(candidate.availability as DonationAvailability) ||
    !VALID_HANDOVER.has(candidate.handover_preference as HandoverPreference) ||
    !VALID_STATUSES.has(candidate.status as DonationStatus)
  ) {
    return false
  }

  if (!Array.isArray(candidate.items) || candidate.items.length === 0) {
    return false
  }

  return candidate.items.every((item) => {
    if (typeof item !== 'object' || item === null) {
      return false
    }
    const itemRecord = item as Record<string, unknown>
    return (
      VALID_ITEM_TYPES.has(itemRecord.item_type as ResourceItemType) &&
      typeof itemRecord.quantity === 'number' &&
      Number.isSafeInteger(itemRecord.quantity) &&
      itemRecord.quantity >= 1
    )
  })
}

function readStoredDonations(): Donation[] {
  if (typeof window === 'undefined' || !window.localStorage) {
    throw new DonationServiceError(
      'Browser local storage is unavailable in this environment.',
    )
  }

  let raw: string | null
  try {
    raw = window.localStorage.getItem(DEMO_DONATIONS_STORAGE_KEY)
  } catch {
    throw new DonationServiceError(
      'Unable to access browser local storage. Check storage permissions and try again.',
    )
  }

  if (!raw) {
    return []
  }

  try {
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) {
      return []
    }
    return parsed.filter(isValidStoredDonation)
  } catch {
    // Recover gracefully if demo storage was manually corrupted
    return []
  }
}

function writeStoredDonations(donations: Donation[]): void {
  if (typeof window === 'undefined' || !window.localStorage) {
    throw new DonationServiceError(
      'Browser local storage is unavailable in this environment.',
    )
  }

  try {
    window.localStorage.setItem(
      DEMO_DONATIONS_STORAGE_KEY,
      JSON.stringify(donations),
    )
  } catch {
    throw new DonationServiceError(
      'Unable to persist the demonstration pledge in browser local storage. Please check storage availability or quota.',
    )
  }
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    window.setTimeout(resolve, ms)
  })
}

const localMockDonationService: DonationService = {
  async createDonation(payload: CreateDonationPayload): Promise<Donation> {
    await delay(150)

    const existing = readStoredDonations()
    const newRecord: Donation = {
      ...payload,
      donor_name: payload.donor_name.trim(),
      city: payload.city.trim(),
      locality: payload.locality.trim(),
      notes: payload.notes.trim(),
      items: payload.items.map((item) => ({ ...item })),
      id: generateDemoDonationId(),
      created_at: new Date().toISOString(),
      status: 'pledged',
    }

    writeStoredDonations([newRecord, ...existing])
    return newRecord
  },

  async getDonations(): Promise<Donation[]> {
    await delay(80)
    return readStoredDonations()
  },

  async updateDonationStatus(
    id: string,
    nextStatus: DonationStatus,
  ): Promise<Donation> {
    await delay(120)

    if (!VALID_STATUSES.has(nextStatus)) {
      throw new DonationServiceError(
        `Invalid donation status: "${String(nextStatus)}".`,
      )
    }

    if (nextStatus === 'allocated') {
      throw new DonationServiceError(
        'Manual allocation is not supported in this phase.',
      )
    }

    const existing = readStoredDonations()
    const targetIndex = existing.findIndex((item) => item.id === id)
    if (targetIndex === -1) {
      throw new DonationServiceError(
        `Donation "${id}" could not be found in demonstration storage.`,
      )
    }

    const current = existing[targetIndex]
    if (!isValidDonationTransition(current.status, nextStatus)) {
      throw new DonationServiceError(
        `Status transition from "${current.status}" to "${nextStatus}" is not permitted.`,
      )
    }

    const updatedRecord: Donation = {
      ...current,
      items: current.items.map((item) => ({ ...item })),
      status: nextStatus,
      updated_at: new Date().toISOString(),
    }

    const nextRecords = existing.map((record, index) =>
      index === targetIndex ? updatedRecord : record,
    )
    writeStoredDonations(nextRecords)
    return updatedRecord
  },
}

export const donationService: DonationService = localMockDonationService

export function createDonation(
  payload: CreateDonationPayload,
): Promise<Donation> {
  return donationService.createDonation(payload)
}

export function getDonations(): Promise<Donation[]> {
  return donationService.getDonations()
}

export function updateDonationStatus(
  id: string,
  status: DonationStatus,
): Promise<Donation> {
  return donationService.updateDonationStatus(id, status)
}
