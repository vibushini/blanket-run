import type {
  CreateReliefRequestPayload,
  ReliefRequest,
  RequesterType,
  ResourceItemType,
  RequestStatus,
  UrgencyLevel,
} from '../types/relief'

/**
 * Service contract for relief requests.
 *
 * Future FastAPI integration mapping (provisional):
 * - createReliefRequest(payload) -> POST /api/requests
 * - getReliefRequests() -> GET /api/requests
 */
export interface ReliefService {
  createReliefRequest(
    payload: CreateReliefRequestPayload,
  ): Promise<ReliefRequest>
  getReliefRequests(): Promise<ReliefRequest[]>
}

export class ReliefServiceError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ReliefServiceError'
  }
}

export const DEMO_REQUESTS_STORAGE_KEY = 'blanket-run.demo.requests.v1'

const VALID_REQUESTER_TYPES = new Set<RequesterType>([
  'individual',
  'family',
  'shelter',
  'community_organization',
])

const VALID_ITEM_TYPES = new Set<ResourceItemType>([
  'blanket',
  'winter_coat',
  'thermal_wear',
  'winter_kit',
])

const VALID_URGENCY_LEVELS = new Set<UrgencyLevel>([
  'low',
  'medium',
  'high',
  'critical',
])

const VALID_STATUSES = new Set<RequestStatus>([
  'submitted',
  'in_review',
  'approved',
  'dispatched',
  'completed',
  'cancelled',
])

function generateDemoRequestId(): string {
  if (
    typeof crypto !== 'undefined' &&
    typeof crypto.randomUUID === 'function'
  ) {
    return `demo-${crypto.randomUUID().slice(0, 8).toUpperCase()}`
  }

  const timePart = Date.now().toString(36).toUpperCase()
  const randomPart = Math.random().toString(36).slice(2, 6).toUpperCase()
  return `demo-${timePart}-${randomPart}`
}

function isValidStoredRequest(value: unknown): value is ReliefRequest {
  if (typeof value !== 'object' || value === null) {
    return false
  }

  const candidate = value as Record<string, unknown>

  if (
    typeof candidate.id !== 'string' ||
    typeof candidate.created_at !== 'string' ||
    typeof candidate.requester_name !== 'string' ||
    typeof candidate.city !== 'string' ||
    typeof candidate.locality !== 'string' ||
    typeof candidate.notes !== 'string'
  ) {
    return false
  }

  if (
    !VALID_REQUESTER_TYPES.has(candidate.requester_type as RequesterType) ||
    !VALID_URGENCY_LEVELS.has(candidate.urgency as UrgencyLevel) ||
    !VALID_STATUSES.has(candidate.status as RequestStatus)
  ) {
    return false
  }

  if (
    typeof candidate.people_count !== 'number' ||
    !Number.isInteger(candidate.people_count) ||
    candidate.people_count < 1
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
      Number.isInteger(itemRecord.quantity) &&
      itemRecord.quantity >= 1
    )
  })
}

function readStoredRequests(): ReliefRequest[] {
  if (typeof window === 'undefined' || !window.localStorage) {
    throw new ReliefServiceError(
      'Browser local storage is unavailable in this environment.',
    )
  }

  let raw: string | null
  try {
    raw = window.localStorage.getItem(DEMO_REQUESTS_STORAGE_KEY)
  } catch {
    throw new ReliefServiceError(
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
    return parsed.filter(isValidStoredRequest)
  } catch {
    // Recover gracefully if demo storage was manually corrupted
    return []
  }
}

function writeStoredRequests(requests: ReliefRequest[]): void {
  if (typeof window === 'undefined' || !window.localStorage) {
    throw new ReliefServiceError(
      'Browser local storage is unavailable in this environment.',
    )
  }

  try {
    window.localStorage.setItem(
      DEMO_REQUESTS_STORAGE_KEY,
      JSON.stringify(requests),
    )
  } catch {
    throw new ReliefServiceError(
      'Unable to persist the demonstration request in browser local storage. Please check storage availability or quota.',
    )
  }
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    window.setTimeout(resolve, ms)
  })
}

const localMockReliefService: ReliefService = {
  async createReliefRequest(
    payload: CreateReliefRequestPayload,
  ): Promise<ReliefRequest> {
    await delay(150)

    const existing = readStoredRequests()
    const newRecord: ReliefRequest = {
      ...payload,
      requester_name: payload.requester_name.trim(),
      city: payload.city.trim(),
      locality: payload.locality.trim(),
      notes: payload.notes.trim(),
      items: payload.items.map((item) => ({ ...item })),
      id: generateDemoRequestId(),
      created_at: new Date().toISOString(),
      status: 'submitted',
    }

    writeStoredRequests([newRecord, ...existing])
    return newRecord
  },

  async getReliefRequests(): Promise<ReliefRequest[]> {
    await delay(80)
    return readStoredRequests()
  },
}

export const reliefService: ReliefService = localMockReliefService

export function createReliefRequest(
  payload: CreateReliefRequestPayload,
): Promise<ReliefRequest> {
  return reliefService.createReliefRequest(payload)
}

export function getReliefRequests(): Promise<ReliefRequest[]> {
  return reliefService.getReliefRequests()
}
