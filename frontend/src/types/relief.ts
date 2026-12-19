/**
 * Provisional frontend TypeScript contracts for Blanket Run relief requests.
 *
 * Note: These snake_case contracts are aligned with intended FastAPI payloads
 * (POST /api/requests, GET /api/requests) and have not yet been finalized or
 * approved by the backend developer.
 */

export type RequesterType =
  | 'individual'
  | 'family'
  | 'shelter'
  | 'community_organization'

export type ResourceItemType =
  | 'blanket'
  | 'winter_coat'
  | 'thermal_wear'
  | 'winter_kit'

export type UrgencyLevel = 'low' | 'medium' | 'high' | 'critical'

export type RequestStatus =
  | 'submitted'
  | 'in_review'
  | 'approved'
  | 'dispatched'
  | 'completed'
  | 'cancelled'

export interface ReliefRequestItem {
  item_type: ResourceItemType
  quantity: number
}

export interface CreateReliefRequestPayload {
  requester_name: string
  requester_type: RequesterType
  city: string
  locality: string
  people_count: number
  items: ReliefRequestItem[]
  urgency: UrgencyLevel
  notes: string
}

/**
 * Reserved for future backend-generated AI triage output, kept separate from
 * the requester-selected `urgency` field.
 */
export interface ProvisionalAiAssessment {
  assessed_urgency?: UrgencyLevel
  rationale?: string
  assessed_at?: string
}

export interface ReliefRequest extends CreateReliefRequestPayload {
  id: string
  created_at: string
  updated_at?: string
  status: RequestStatus
  ai_assessment?: ProvisionalAiAssessment
}

export const REQUESTER_TYPE_OPTIONS: readonly {
  value: RequesterType
  label: string
  description: string
}[] = [
  {
    value: 'individual',
    label: 'Individual',
    description: 'Single person needing winter essentials',
  },
  {
    value: 'family',
    label: 'Family',
    description: 'Household or multi-person family unit',
  },
  {
    value: 'shelter',
    label: 'Shelter',
    description: 'Warming center or temporary shelter site',
  },
  {
    value: 'community_organization',
    label: 'Community Organization',
    description: 'Neighborhood mutual aid or outreach group',
  },
]

export const RESOURCE_ITEM_OPTIONS: readonly {
  value: ResourceItemType
  label: string
  description: string
}[] = [
  {
    value: 'blanket',
    label: 'Blanket',
    description: 'Thermal or heavy fleece blankets',
  },
  {
    value: 'winter_coat',
    label: 'Winter Coat',
    description: 'Insulated outerwear for cold weather',
  },
  {
    value: 'thermal_wear',
    label: 'Thermal Wear',
    description: 'Base layers, socks, gloves, and hats',
  },
  {
    value: 'winter_kit',
    label: 'Winter Kit',
    description: 'Bundled cold-weather essentials pack',
  },
]

export const URGENCY_LEVEL_OPTIONS: readonly {
  value: UrgencyLevel
  label: string
  description: string
}[] = [
  {
    value: 'low',
    label: 'Low',
    description: 'Upcoming seasonal need without immediate exposure risk',
  },
  {
    value: 'medium',
    label: 'Medium',
    description: 'Needed soon to maintain adequate winter warmth',
  },
  {
    value: 'high',
    label: 'High',
    description: 'Urgent shortage affecting overnight warmth',
  },
  {
    value: 'critical',
    label: 'Critical',
    description: 'Severe cold exposure risk (not an emergency 911 dispatch)',
  },
]
