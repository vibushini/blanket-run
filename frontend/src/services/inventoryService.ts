import type { Distribution } from '../types/distribution'
import type { Donation } from '../types/donation'
import type {
  DonationConsumptionSummary,
  InventorySummary,
} from '../types/inventory'
import type { ResourceItemType } from '../types/relief'
import { RESOURCE_ITEM_OPTIONS } from '../types/relief'
import {
  computeLedgerConsumption,
  donationItemKey,
} from '../utils/allocationLedger'
import { readStoredDistributionsStrict } from './distributionStorage'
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
 * - verifiedAvailableUnits: verified units minus allocated, dispatched, and delivered ledger consumption
 * - allocatedUnits: reserved units in `allocated` distributions awaiting dispatch
 * - dispatchedUnits: units in `dispatched` distributions in transit
 * - deliveredUnits: units in `delivered` distributions
 * - cancelled donations and cancelled distributions are excluded from active consumption.
 */
export interface InventoryService {
  getInventorySummary(): Promise<InventorySummary>
}

export function buildInventorySummary(
  donations: readonly Donation[],
  distributions: readonly Distribution[] = [],
): InventorySummary {
  const ledger = computeLedgerConsumption(distributions)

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
  const verifiedAvailableByType: Record<ResourceItemType, number> = {
    blanket: 0,
    winter_coat: 0,
    thermal_wear: 0,
    winter_kit: 0,
  }
  const legacyAllocatedByType: Record<ResourceItemType, number> = {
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

  const donationConsumption: Record<string, DonationConsumptionSummary> = {}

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

      let originalUnits = 0
      const itemQtyByType: Partial<Record<ResourceItemType, number>> = {}
      for (const item of donation.items) {
        originalUnits += item.quantity
        itemQtyByType[item.item_type] =
          (itemQtyByType[item.item_type] ?? 0) + item.quantity
      }

      for (const [typeKey, qty] of Object.entries(itemQtyByType) as [
        ResourceItemType,
        number,
      ][]) {
        const consumed =
          ledger.consumedByDonationAndType.get(
            donationItemKey(donation.id, typeKey),
          ) ?? 0
        verifiedAvailableByType[typeKey] += Math.max(qty - consumed, 0)
      }

      const allocatedUnits = ledger.allocatedByDonation.get(donation.id) ?? 0
      const dispatchedUnits = ledger.dispatchedByDonation.get(donation.id) ?? 0
      const deliveredUnits = ledger.deliveredByDonation.get(donation.id) ?? 0
      const remainingAvailableUnits = Math.max(
        originalUnits - (allocatedUnits + dispatchedUnits + deliveredUnits),
        0,
      )

      donationConsumption[donation.id] = {
        donationId: donation.id,
        originalUnits,
        allocatedUnits,
        dispatchedUnits,
        deliveredUnits,
        remainingAvailableUnits,
      }
    } else if (donation.status === 'allocated') {
      allocatedDonationCount += 1
      for (const item of donation.items) {
        legacyAllocatedByType[item.item_type] += item.quantity
      }
    }
  }

  const categories = RESOURCE_ITEM_OPTIONS.map((option) => ({
    itemType: option.value,
    label: option.label,
    description: option.description,
    pledgedUnits: pledgedByType[option.value],
    receivedUnverifiedUnits: receivedByType[option.value],
    verifiedAvailableUnits: verifiedAvailableByType[option.value],
    allocatedUnits:
      ledger.allocatedByType[option.value] +
      legacyAllocatedByType[option.value],
    dispatchedUnits: ledger.dispatchedByType[option.value],
    deliveredUnits: ledger.deliveredByType[option.value],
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
  const totalDispatchedUnits = categories.reduce(
    (sum, item) => sum + item.dispatchedUnits,
    0,
  )
  const totalDeliveredUnits = categories.reduce(
    (sum, item) => sum + item.deliveredUnits,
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
      totalDispatchedUnits,
      totalDeliveredUnits,
    },
    donationConsumption,
  }
}

export function createInventoryService(
  donationSvc: DonationService = donationService,
  getDistributions: () => Promise<Distribution[]> | Distribution[] = readStoredDistributionsStrict,
): InventoryService {
  return {
    async getInventorySummary(): Promise<InventorySummary> {
      const [donations, distributions] = await Promise.all([
        donationSvc.getDonations(),
        Promise.resolve(getDistributions()),
      ])
      return buildInventorySummary(donations, distributions)
    },
  }
}

export const inventoryService: InventoryService = createInventoryService()
