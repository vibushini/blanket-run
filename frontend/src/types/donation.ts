import type { ResourceItemType } from './relief'

/**
 * Provisional frontend TypeScript contracts for Blanket Run winter resource donations.
 *
 * Note: These snake_case contracts are aligned with intended FastAPI payloads
 * (POST /api/donations, GET /api/donations) and have not yet been finalized or
 * approved by the backend developer.
 *
 * Important: A `pledged` donation represents an unverified offer of support,
 * NOT confirmed physical inventory. It must not be treated as received, verified,
 * reserved, or distributed automatically.
 */

export type DonorType =
  | 'individual'
  | 'organization'
  | 'business'
  | 'community_group'

export type ResourceCondition = 'new' | 'gently_used'

export type DonationAvailability =
  | 'available_now'
  | 'within_3_days'
  | 'within_7_days'

export type HandoverPreference = 'drop_off' | 'pickup_requested' | 'flexible'

export type DonationStatus =
  | 'pledged'
  | 'received'
  | 'verified'
  | 'allocated'
  | 'cancelled'

export interface DonationItem {
  item_type: ResourceItemType
  quantity: number
}

export interface CreateDonationPayload {
  donor_name: string
  donor_type: DonorType
  city: string
  locality: string
  items: DonationItem[]
  condition: ResourceCondition
  availability: DonationAvailability
  handover_preference: HandoverPreference
  notes: string
}

export interface Donation extends CreateDonationPayload {
  id: string
  created_at: string
  updated_at?: string
  status: DonationStatus
}

export const DONOR_TYPE_OPTIONS: readonly {
  value: DonorType
  label: string
  description: string
}[] = [
  {
    value: 'individual',
    label: 'Individual',
    description: 'Single household donor sharing winter essentials',
  },
  {
    value: 'organization',
    label: 'Organization',
    description: 'Nonprofit, faith group, or civic organization',
  },
  {
    value: 'business',
    label: 'Business',
    description: 'Local company or retailer contributing stock',
  },
  {
    value: 'community_group',
    label: 'Community Group',
    description: 'Neighborhood drive, school club, or mutual aid group',
  },
]

export const RESOURCE_CONDITION_OPTIONS: readonly {
  value: ResourceCondition
  label: string
  description: string
}[] = [
  {
    value: 'new',
    label: 'New',
    description: 'Unused winter items in original or clean new condition',
  },
  {
    value: 'gently_used',
    label: 'Gently Used',
    description: 'Clean, intact, and ready-to-wear winter essentials',
  },
]

export const DONATION_AVAILABILITY_OPTIONS: readonly {
  value: DonationAvailability
  label: string
  description: string
}[] = [
  {
    value: 'available_now',
    label: 'Available Now',
    description: 'Ready for immediate handover coordination',
  },
  {
    value: 'within_3_days',
    label: 'Within 3 Days',
    description: 'Prepared for drop-off or pickup within three days',
  },
  {
    value: 'within_7_days',
    label: 'Within 7 Days',
    description: 'Available within the next seven days',
  },
]

export const HANDOVER_PREFERENCE_OPTIONS: readonly {
  value: HandoverPreference
  label: string
  description: string
}[] = [
  {
    value: 'drop_off',
    label: 'Drop Off',
    description: 'Donor prefers to bring items to a local hub',
  },
  {
    value: 'pickup_requested',
    label: 'Pickup Requested',
    description: 'Donor prefers volunteer pickup when feasible',
  },
  {
    value: 'flexible',
    label: 'Flexible',
    description: 'Either drop-off or pickup can work depending on need',
  },
]
