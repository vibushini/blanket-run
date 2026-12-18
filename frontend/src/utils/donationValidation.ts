import type {
  CreateDonationPayload,
  DonationAvailability,
  DonationItem,
  DonorType,
  HandoverPreference,
  ResourceCondition,
} from '../types/donation'
import {
  DONATION_AVAILABILITY_OPTIONS,
  DONOR_TYPE_OPTIONS,
  HANDOVER_PREFERENCE_OPTIONS,
  RESOURCE_CONDITION_OPTIONS,
} from '../types/donation'
import type { ResourceItemType } from '../types/relief'
import { RESOURCE_ITEM_OPTIONS } from '../types/relief'

export const MAX_DONATION_NOTES_LENGTH = 500

export interface DonationFormState {
  donorName: string
  donorType: DonorType | ''
  city: string
  locality: string
  selectedItems: Partial<Record<ResourceItemType, boolean>>
  itemQuantities: Record<ResourceItemType, string>
  condition: ResourceCondition | ''
  availability: DonationAvailability | ''
  handoverPreference: HandoverPreference | ''
  notes: string
  acknowledgedPrototype: boolean
}

export interface DonationFormErrors {
  donorName?: string
  donorType?: string
  city?: string
  locality?: string
  items?: string
  itemQuantities: Partial<Record<ResourceItemType, string>>
  condition?: string
  availability?: string
  handoverPreference?: string
  notes?: string
  acknowledgedPrototype?: string
}

export function createInitialDonationFormState(): DonationFormState {
  return {
    donorName: '',
    donorType: '',
    city: '',
    locality: '',
    selectedItems: {},
    itemQuantities: {
      blanket: '1',
      winter_coat: '1',
      thermal_wear: '1',
      winter_kit: '1',
    },
    condition: '',
    availability: '',
    handoverPreference: '',
    notes: '',
    acknowledgedPrototype: false,
  }
}

const VALID_DONOR_TYPES = new Set<string>(
  DONOR_TYPE_OPTIONS.map((option) => option.value),
)
const VALID_CONDITIONS = new Set<string>(
  RESOURCE_CONDITION_OPTIONS.map((option) => option.value),
)
const VALID_AVAILABILITY = new Set<string>(
  DONATION_AVAILABILITY_OPTIONS.map((option) => option.value),
)
const VALID_HANDOVER = new Set<string>(
  HANDOVER_PREFERENCE_OPTIONS.map((option) => option.value),
)

function parsePositiveSafeInteger(raw: string): number | null {
  const trimmed = raw.trim()
  if (!/^\d+$/.test(trimmed)) {
    return null
  }
  const parsed = Number(trimmed)
  if (!Number.isSafeInteger(parsed) || parsed < 1) {
    return null
  }
  return parsed
}

export function validateDonationForm(state: DonationFormState): {
  isValid: boolean
  errors: DonationFormErrors
  payload: CreateDonationPayload | null
} {
  const errors: DonationFormErrors = {
    itemQuantities: {},
  }

  const trimmedDonorName = state.donorName.trim()
  if (!trimmedDonorName) {
    errors.donorName = 'Enter a synthetic donor or organization name.'
  }

  if (!state.donorType || !VALID_DONOR_TYPES.has(state.donorType)) {
    errors.donorType = 'Select a donor type.'
  }

  const trimmedCity = state.city.trim()
  if (!trimmedCity) {
    errors.city = 'Enter a city or district.'
  }

  const trimmedLocality = state.locality.trim()
  if (!trimmedLocality) {
    errors.locality = 'Enter a locality or general neighborhood.'
  }

  const items: DonationItem[] = []
  let hasSelectedAnyItem = false

  for (const option of RESOURCE_ITEM_OPTIONS) {
    if (state.selectedItems[option.value]) {
      hasSelectedAnyItem = true
      const qty = parsePositiveSafeInteger(
        state.itemQuantities[option.value] ?? '',
      )
      if (qty === null) {
        errors.itemQuantities[option.value] =
          `Enter a positive whole-number quantity for ${option.label}.`
      } else {
        items.push({
          item_type: option.value,
          quantity: qty,
        })
      }
    }
  }

  if (!hasSelectedAnyItem) {
    errors.items = 'Select at least one winter resource item to pledge.'
  }

  if (!state.condition || !VALID_CONDITIONS.has(state.condition)) {
    errors.condition = 'Select a resource condition.'
  }

  if (!state.availability || !VALID_AVAILABILITY.has(state.availability)) {
    errors.availability = 'Select an availability window.'
  }

  if (
    !state.handoverPreference ||
    !VALID_HANDOVER.has(state.handoverPreference)
  ) {
    errors.handoverPreference = 'Select a handover preference.'
  }

  const trimmedNotes = state.notes.trim()
  if (trimmedNotes.length > MAX_DONATION_NOTES_LENGTH) {
    errors.notes = `Keep additional notes within ${MAX_DONATION_NOTES_LENGTH} characters.`
  }

  if (!state.acknowledgedPrototype) {
    errors.acknowledgedPrototype =
      'Confirm that this is a prototype demo pledge and only synthetic data is being submitted.'
  }

  const hasQuantityErrors = Object.keys(errors.itemQuantities).length > 0
  const isValid =
    !errors.donorName &&
    !errors.donorType &&
    !errors.city &&
    !errors.locality &&
    !errors.items &&
    !hasQuantityErrors &&
    !errors.condition &&
    !errors.availability &&
    !errors.handoverPreference &&
    !errors.notes &&
    !errors.acknowledgedPrototype

  if (
    !isValid ||
    !state.donorType ||
    !state.condition ||
    !state.availability ||
    !state.handoverPreference
  ) {
    return {
      isValid: false,
      errors,
      payload: null,
    }
  }

  return {
    isValid: true,
    errors,
    payload: {
      donor_name: trimmedDonorName,
      donor_type: state.donorType,
      city: trimmedCity,
      locality: trimmedLocality,
      items,
      condition: state.condition,
      availability: state.availability,
      handover_preference: state.handoverPreference,
      notes: trimmedNotes,
    },
  }
}
