import type { Donation } from '../types/donation'
import type { InventorySummary } from '../types/inventory'
import type { ResourceItemType } from '../types/relief'
import { RESOURCE_ITEM_OPTIONS } from '../types/relief'
import { donationService } from './donationService'
import type { DonationService } from './donationService'

/**
 * Inventory aggregation service.
 *
 * Future FastAPI integration mapping (provisional; requires backend agreement):
 * - getInventorySummary() -> GET /api/inventory
 *
 * Mutually exclusive status buckets per resource category:
 * - pledgedUnits: status === 'pledged'
 * - receivedUnverifiedUnits: status === 'received'
 * - verifiedAvailableUnits: status === 'verified'
 * - allocatedUnits: status === 'allocated'
 * - status === 'cancelled' is excluded from all active supply buckets.
 */
export interface InventoryService {
  getInventorySummary(): Promise<InventorySummary>
}

export function buildInventorySummary(
  donations: readonly Donation[],
): InventorySummary {
  const pledgedByType: Record<ResourceItemType, number> = {
    blanket: 0,
    winter_coat: 0,
    thermal_wear: 0,
    winter_kit: 0,
  }
  const receivedByType: Record<ResourceItemType, number> = {
    blanket: 0,
    winter_coat: 0,
    thermal_wear: 0,
    winter_kit: 0,
  }
  const verifiedByType: Record<ResourceItemType, number> = {
    blanket: 0,
    winter_coat: 0,
    thermal_wear: 0,
    winter_kit: 0,
  }
  const allocatedByType: Record<ResourceItemType, number> = {
    blanket: 0,
    winter_coat: 0,
    thermal_wear: 0,
    winter_kit: 0,
  }

  let pledgedDonationCount = 0
  let receivedDonationCount = 0
  let verifiedDonationCount = 0
  let allocatedDonationCount = 0
  let cancelledDonationCount = 0

  for (const donation of donations) {
    if (donation.status === 'cancelled') {
      cancelledDonationCount += 1
      continue
    }

    if (donation.status === 'pledged') {
      pledgedDonationCount += 1
      for (const item of donation.items) {
        pledgedByType[item.item_type] += item.quantity
      }
    } else if (donation.status === 'received') {
      receivedDonationCount += 1
      for (const item of donation.items) {
        receivedByType[item.item_type] += item.quantity
      }
    } else if (donation.status === 'verified') {
      verifiedDonationCount += 1
      for (const item of donation.items) {
        verifiedByType[item.item_type] += item.quantity
      }
    } else if (donation.status === 'allocated') {
      allocatedDonationCount += 1
      for (const item of donation.items) {
        allocatedByType[item.item_type] += item.quantity
      }
    }
  }

  const categories = RESOURCE_ITEM_OPTIONS.map((option) => ({
    itemType: option.value,
    label: option.label,
    description: option.description,
    pledgedUnits: pledgedByType[option.value],
    receivedUnverifiedUnits: receivedByType[option.value],
    verifiedAvailableUnits: verifiedByType[option.value],
    allocatedUnits: allocatedByType[option.value],
  }))

  const totalPledgedUnits = categories.reduce(
    (sum, item) => sum + item.pledgedUnits,
    0,
  )
  const totalReceivedUnverifiedUnits = categories.reduce(
    (sum, item) => sum + item.receivedUnverifiedUnits,
    0,
  )
  const totalVerifiedAvailableUnits = categories.reduce(
    (sum, item) => sum + item.verifiedAvailableUnits,
    0,
  )
  const totalAllocatedUnits = categories.reduce(
    (sum, item) => sum + item.allocatedUnits,
    0,
  )

  return {
    categories,
    totals: {
      totalStoredDonations: donations.length,
      pledgedDonationCount,
      receivedDonationCount,
      verifiedDonationCount,
      allocatedDonationCount,
      cancelledDonationCount,
      totalPledgedUnits,
      totalReceivedUnverifiedUnits,
      totalVerifiedAvailableUnits,
      totalAllocatedUnits,
    },
  }
}

export function createInventoryService(
  donationSvc: DonationService = donationService,
): InventoryService {
  return {
    async getInventorySummary(): Promise<InventorySummary> {
      const donations = await donationSvc.getDonations()
      return buildInventorySummary(donations)
    },
  }
}

export const inventoryService: InventoryService = createInventoryService()
