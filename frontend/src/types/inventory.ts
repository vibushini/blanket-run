import type { ResourceItemType } from './relief'

/**
 * Provisional frontend inventory summary types.
 *
 * Future backend integration target (requires backend agreement): GET /api/inventory
 *
 * Important: Browser-local verification of demonstration pledges does not
 * represent real physical stock.
 */

export interface CategoryInventoryBreakdown {
  itemType: ResourceItemType
  label: string
  description: string
  pledgedUnits: number
  receivedUnverifiedUnits: number
  verifiedAvailableUnits: number
  allocatedUnits: number
}

export interface InventoryTotals {
  totalStoredDonations: number
  pledgedDonationCount: number
  receivedDonationCount: number
  verifiedDonationCount: number
  allocatedDonationCount: number
  cancelledDonationCount: number
  totalPledgedUnits: number
  totalReceivedUnverifiedUnits: number
  totalVerifiedAvailableUnits: number
  totalAllocatedUnits: number
}

export interface InventorySummary {
  categories: CategoryInventoryBreakdown[]
  totals: InventoryTotals
}
