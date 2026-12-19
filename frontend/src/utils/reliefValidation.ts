import type {
  CreateReliefRequestPayload,
  ReliefRequestItem,
  RequesterType,
  ResourceItemType,
  UrgencyLevel,
} from '../types/relief'
import {
  REQUESTER_TYPE_OPTIONS,
  RESOURCE_ITEM_OPTIONS,
  URGENCY_LEVEL_OPTIONS,
} from '../types/relief'

export const MAX_NOTES_LENGTH = 500

export interface ReliefFormState {
  requesterName: string
  requesterType: RequesterType | ''
  city: string
  locality: string
  peopleCount: string
  selectedItems: Partial<Record<ResourceItemType, boolean>>
  itemQuantities: Record<ResourceItemType, string>
  urgency: UrgencyLevel | ''
  notes: string
  acknowledgedPrototype: boolean
}

export interface ReliefFormErrors {
  requesterName?: string
  requesterType?: string
  city?: string
  locality?: string
  peopleCount?: string
  items?: string
  itemQuantities: Partial<Record<ResourceItemType, string>>
  urgency?: string
  notes?: string
  acknowledgedPrototype?: string
}

export function createInitialReliefFormState(): ReliefFormState {
  return {
    requesterName: '',
    requesterType: '',
    city: '',
    locality: '',
    peopleCount: '1',
    selectedItems: {},
    itemQuantities: {
      blanket: '1',
      winter_coat: '1',
      thermal_wear: '1',
      winter_kit: '1',
    },
    urgency: '',
    notes: '',
    acknowledgedPrototype: false,
  }
}

const VALID_REQUESTER_TYPES = new Set<string>(
  REQUESTER_TYPE_OPTIONS.map((option) => option.value),
)
const VALID_URGENCY_LEVELS = new Set<string>(
  URGENCY_LEVEL_OPTIONS.map((option) => option.value),
)

function parsePositiveInteger(raw: string): number | null {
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

export function validateReliefForm(state: ReliefFormState): {
  isValid: boolean
  errors: ReliefFormErrors
  payload: CreateReliefRequestPayload | null
} {
  const errors: ReliefFormErrors = {
    itemQuantities: {},
  }

  const trimmedName = state.requesterName.trim()
  if (!trimmedName) {
    errors.requesterName = 'Enter a synthetic requester or organization name.'
  }

  if (!state.requesterType || !VALID_REQUESTER_TYPES.has(state.requesterType)) {
    errors.requesterType = 'Select a requester type.'
  }

  const trimmedCity = state.city.trim()
  if (!trimmedCity) {
    errors.city = 'Enter a city or district.'
  }

  const trimmedLocality = state.locality.trim()
  if (!trimmedLocality) {
    errors.locality = 'Enter a locality or general neighborhood.'
  }

  const parsedPeopleCount = parsePositiveInteger(state.peopleCount)
  if (parsedPeopleCount === null) {
    errors.peopleCount =
      'Enter a whole number of 1 or more people needing assistance.'
  }

  const items: ReliefRequestItem[] = []
  let hasSelectedAnyItem = false

  for (const option of RESOURCE_ITEM_OPTIONS) {
    if (state.selectedItems[option.value]) {
      hasSelectedAnyItem = true
      const qty = parsePositiveInteger(state.itemQuantities[option.value] ?? '')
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
    errors.items = 'Select at least one winter resource item.'
  }

  if (!state.urgency || !VALID_URGENCY_LEVELS.has(state.urgency)) {
    errors.urgency = 'Select an urgency level.'
  }

  const trimmedNotes = state.notes.trim()
  if (trimmedNotes.length > MAX_NOTES_LENGTH) {
    errors.notes = `Keep additional notes within ${MAX_NOTES_LENGTH} characters.`
  }

  if (!state.acknowledgedPrototype) {
    errors.acknowledgedPrototype =
      'Confirm that this is a prototype and only synthetic demonstration data is being submitted.'
  }

  const hasQuantityErrors = Object.keys(errors.itemQuantities).length > 0
  const isValid =
    !errors.requesterName &&
    !errors.requesterType &&
    !errors.city &&
    !errors.locality &&
    !errors.peopleCount &&
    !errors.items &&
    !hasQuantityErrors &&
    !errors.urgency &&
    !errors.notes &&
    !errors.acknowledgedPrototype

  if (
    !isValid ||
    !state.requesterType ||
    !state.urgency ||
    parsedPeopleCount === null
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
      requester_name: trimmedName,
      requester_type: state.requesterType,
      city: trimmedCity,
      locality: trimmedLocality,
      people_count: parsedPeopleCount,
      items,
      urgency: state.urgency,
      notes: trimmedNotes,
    },
  }
}
