import type {
  CreateReliefRequestPayload,
  ReliefRequest,
  RequesterType,
  ResourceItemType,
  RequestStatus,
  UrgencyLevel,
} from '../types/relief'

import { apiClient } from './apiClient'
import { isValidRequestTransition } from '../utils/statusTransitions'


/**
 * Service contract for relief requests.
 *
 * Future FastAPI integration mapping (provisional; requires backend agreement):
 * - createReliefRequest(payload) -> POST /api/requests
 * - getReliefRequests() -> GET /api/requests
 * - updateReliefRequestStatus(id, status) -> PATCH /api/requests/{id}/status
 */
export interface ReliefService {
  createReliefRequest(
    payload: CreateReliefRequestPayload,
  ): Promise<ReliefRequest>
  getReliefRequests(): Promise<ReliefRequest[]>
  updateReliefRequestStatus(
    id: string,
    status: RequestStatus,
  ): Promise<ReliefRequest>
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
    (candidate.updated_at !== undefined &&
      typeof candidate.updated_at !== 'string') ||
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

export const localMockReliefService: ReliefService = {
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

  async updateReliefRequestStatus(
    id: string,
    nextStatus: RequestStatus,
  ): Promise<ReliefRequest> {
    await delay(120)

    if (!VALID_STATUSES.has(nextStatus)) {
      throw new ReliefServiceError(
        `Invalid relief request status: "${String(nextStatus)}".`,
      )
    }

    if (nextStatus === 'dispatched' || nextStatus === 'completed') {
      throw new ReliefServiceError(
        `Status "${nextStatus}" cannot be assigned manually in this phase.`,
      )
    }

    const existing = readStoredRequests()
    const targetIndex = existing.findIndex((item) => item.id === id)
    if (targetIndex === -1) {
      throw new ReliefServiceError(
        `Relief request "${id}" could not be found in demonstration storage.`,
      )
    }

    const current = existing[targetIndex]

    if (!isValidRequestTransition(current.status, nextStatus)) {
      throw new ReliefServiceError(
        `Status transition from "${current.status}" to "${nextStatus}" is not permitted.`,
      )
    }

    const updatedRecord: ReliefRequest = {
      ...current,
      items: current.items.map((item) => ({ ...item })),
      status: nextStatus,
      updated_at: new Date().toISOString(),
    }

    const nextRecords = existing.map((record, index) =>
      index === targetIndex ? updatedRecord : record,
    )
    writeStoredRequests(nextRecords)
    return updatedRecord
  },
}

export const httpReliefService: ReliefService = {
  createReliefRequest(payload: CreateReliefRequestPayload): Promise<ReliefRequest> {
    return apiClient.post<ReliefRequest>('/requests', payload)
  },
  getReliefRequests(): Promise<ReliefRequest[]> {
    return apiClient.get<ReliefRequest[]>('/requests')
  },
  updateReliefRequestStatus(id: string, status: RequestStatus): Promise<ReliefRequest> {
    return apiClient.patch<ReliefRequest>(`/requests/${id}/status`, { status })
  },
}

export const reliefService: ReliefService = httpReliefService

export function createReliefRequest(
  payload: CreateReliefRequestPayload,
): Promise<ReliefRequest> {
  return reliefService.createReliefRequest(payload)
}

export function getReliefRequests(): Promise<ReliefRequest[]> {
  return reliefService.getReliefRequests()
}

export function updateReliefRequestStatus(
  id: string,
  status: RequestStatus,
): Promise<ReliefRequest> {
  return reliefService.updateReliefRequestStatus(id, status)
}
