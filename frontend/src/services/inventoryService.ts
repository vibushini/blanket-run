import { apiClient } from './apiClient'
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

interface BackendCategoryInventory {
  item_type: ResourceItemType
  pledged_qty: number
  received_unverified_qty: number
  verified_qty: number
  reserved_qty: number
  distributed_qty: number
  available_qty: number
}

interface BackendInventorySummary {
  categories: BackendCategoryInventory[]
  totals: {
    pledged_qty: number
    received_unverified_qty: number
    verified_qty: number
    reserved_qty: number
    distributed_qty: number
    available_qty: number
  }
  donation_status_counts?: Record<string, number>
}

export const httpInventoryService: InventoryService = {
  async getInventorySummary(): Promise<InventorySummary> {
    const [data, dists, plans] = await Promise.all([
      apiClient.get<BackendInventorySummary>('/inventory'),
      apiClient.get<{ allocation_plan_id: string; status: string }[]>('/distributions'),
      apiClient.get<{ id: string; items: { item_type: ResourceItemType; quantity: number }[] }[]>(
        '/allocations',
      ),
    ])
    const inTransitPlanIds = new Set(
      dists.filter((d) => d.status === 'in_transit').map((d) => d.allocation_plan_id),
    )
    const dispatchedByType = new Map<ResourceItemType, number>()
    for (const plan of plans) {
      if (!inTransitPlanIds.has(plan.id)) continue
      for (const item of plan.items) {
        dispatchedByType.set(
          item.item_type,
          (dispatchedByType.get(item.item_type) ?? 0) + item.quantity,
        )
      }
    }

    const optionByType = new Map(
      RESOURCE_ITEM_OPTIONS.map((opt) => [opt.value, opt]),
    )
    let totalDispatchedUnits = 0
    const categories = data.categories.map((cat) => {
      const opt = optionByType.get(cat.item_type)
      const dispatchedUnits = dispatchedByType.get(cat.item_type) ?? 0
      totalDispatchedUnits += dispatchedUnits
      return {
        itemType: cat.item_type,
        label: opt?.label ?? cat.item_type,
        description: opt?.description ?? '',
        pledgedUnits: cat.pledged_qty,
        receivedUnverifiedUnits: cat.received_unverified_qty,
        verifiedAvailableUnits: cat.available_qty,
        allocatedUnits: Math.max(0, cat.reserved_qty - dispatchedUnits),
        dispatchedUnits,
        deliveredUnits: cat.distributed_qty,
      }
    })
    const counts = data.donation_status_counts ?? {}
    const pledgedDonationCount = counts.pledged ?? 0
    const receivedDonationCount = counts.received ?? 0
    const verifiedDonationCount = counts.verified ?? 0
    const allocatedDonationCount = counts.allocated ?? 0
    const cancelledDonationCount = counts.cancelled ?? 0

    return {
      categories,
      totals: {
        totalStoredDonations:
          pledgedDonationCount +
          receivedDonationCount +
          verifiedDonationCount +
          allocatedDonationCount +
          cancelledDonationCount,
        pledgedDonationCount,
        receivedDonationCount,
        verifiedDonationCount,
        allocatedDonationCount,
        cancelledDonationCount,
        totalPledgedUnits: data.totals.pledged_qty,
        totalReceivedUnverifiedUnits: data.totals.received_unverified_qty,
        totalVerifiedAvailableUnits: data.totals.available_qty,
        totalAllocatedUnits: Math.max(0, data.totals.reserved_qty - totalDispatchedUnits),
        totalDispatchedUnits,
        totalDeliveredUnits: data.totals.distributed_qty,
      },
      donationConsumption: {},
    }
  },
}

export const inventoryService: InventoryService = httpInventoryService
