import { dashboardService } from '../src/services/dashboardService.ts'
import {
  DEMO_DISTRIBUTIONS_STORAGE_KEY,
  DistributionStorageError,
} from '../src/services/distributionStorage.ts'
import {
  DistributionServiceError,
  distributionService,
} from '../src/services/distributionService.ts'
import {
  DEMO_DONATIONS_STORAGE_KEY,
  donationService,
} from '../src/services/donationService.ts'
import { inventoryService } from '../src/services/inventoryService.ts'
import {
  DEMO_RECOMMENDATIONS_STORAGE_KEY,
  RecommendationServiceError,
  recommendationService,
} from '../src/services/recommendationService.ts'
import {
  DEMO_REQUESTS_STORAGE_KEY,
  ReliefServiceError,
  reliefService,
} from '../src/services/reliefService.ts'
import type { Donation } from '../src/types/donation.ts'
import type { ReliefRequest } from '../src/types/relief.ts'
import { applyEffectiveRequestStatuses } from '../src/utils/allocationLedger.ts'

class MockLocalStorage {
  private store = new Map<string, string>()
  public failWrites = false

  getItem(key: string): string | null {
    return this.store.has(key) ? (this.store.get(key) ?? null) : null
  }

  setItem(key: string, value: string): void {
    if (this.failWrites) {
      throw new Error('QuotaExceededError: simulated write failure')
    }
    this.store.set(key, value)
  }

  removeItem(key: string): void {
    this.store.delete(key)
  }

  clear(): void {
    this.store.clear()
  }
}

const mockStorage = new MockLocalStorage()

Object.defineProperty(globalThis, 'window', {
  value: {
    localStorage: mockStorage,
    setTimeout: globalThis.setTimeout.bind(globalThis),
  },
  configurable: true,
})

function assert(condition: boolean, message: string): void {
  if (!condition) {
    throw new Error(message)
  }
}

function assertEqual<T>(actual: T, expected: T, label: string): void {
  if (actual !== expected) {
    throw new Error(
      `${label}: expected ${String(expected)}, received ${String(actual)}`,
    )
  }
}

async function assertRejects(
  fn: () => Promise<unknown>,
  predicate: (error: unknown) => boolean,
  label: string,
): Promise<void> {
  try {
    await fn()
  } catch (error) {
    if (!predicate(error)) {
      const msg = error instanceof Error ? error.message : String(error)
      throw new Error(`${label}: rejected with unexpected error "${msg}"`, {
        cause: error,
      })
    }
    return
  }
  throw new Error(`${label}: expected promise rejection but resolved`)
}

function seedRequests(records: ReliefRequest[]): void {
  mockStorage.setItem(DEMO_REQUESTS_STORAGE_KEY, JSON.stringify(records))
}

function seedDonations(records: Donation[]): void {
  mockStorage.setItem(DEMO_DONATIONS_STORAGE_KEY, JSON.stringify(records))
}

function seedDemoScenario(): void {
  seedRequests([
    {
      id: 'req-community-shelter',
      requester_name: 'Demo Community Shelter',
      requester_type: 'shelter',
      city: 'Demo City',
      locality: 'Central District',
      people_count: 50,
      items: [
        { item_type: 'blanket', quantity: 25 },
        { item_type: 'winter_coat', quantity: 15 },
        { item_type: 'thermal_wear', quantity: 10 },
      ],
      urgency: 'high',
      notes: '',
      created_at: '2026-12-01T10:00:00.000Z',
      status: 'approved',
    },
    {
      id: 'req-winter-shelter',
      requester_name: 'Demo Winter Shelter',
      requester_type: 'shelter',
      city: 'Demo City',
      locality: 'North District',
      people_count: 20,
      items: [
        { item_type: 'blanket', quantity: 10 },
        { item_type: 'winter_kit', quantity: 10 },
      ],
      urgency: 'medium',
      notes: '',
      created_at: '2026-12-01T11:00:00.000Z',
      status: 'submitted',
    },
  ])

  seedDonations([
    {
      id: 'don-warmth-foundation',
      donor_name: 'Demo Warmth Foundation',
      donor_type: 'organization',
      city: 'Demo City',
      locality: 'Main Hub',
      items: [
        { item_type: 'blanket', quantity: 50 },
        { item_type: 'winter_coat', quantity: 20 },
        { item_type: 'thermal_wear', quantity: 15 },
      ],
      condition: 'new',
      availability: 'available_now',
      handover_preference: 'drop_off',
      notes: '',
      created_at: '2026-12-01T08:00:00.000Z',
      status: 'verified',
    },
    {
      id: 'don-community-helpers',
      donor_name: 'Demo Community Helpers',
      donor_type: 'community_group',
      city: 'Demo City',
      locality: 'East Hub',
      items: [
        { item_type: 'blanket', quantity: 20 },
        { item_type: 'winter_kit', quantity: 15 },
      ],
      condition: 'gently_used',
      availability: 'available_now',
      handover_preference: 'drop_off',
      notes: '',
      created_at: '2026-12-01T08:30:00.000Z',
      status: 'pledged',
    },
  ])
}

interface TestOutcome {
  name: string
  passed: boolean
  detail: string
}

const outcomes: TestOutcome[] = []

async function runTest(name: string, fn: () => Promise<string>): Promise<void> {
  mockStorage.failWrites = false
  mockStorage.clear()
  try {
    const detail = await fn()
    outcomes.push({ name, passed: true, detail })
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    outcomes.push({ name, passed: false, detail: msg })
  }
}

/* ---------------- Phase 5G Tests (1–19) ---------------- */

await runTest(
  '5G-1. Only eligible accepted recommendations can create distributions',
  async () => {
    seedDemoScenario()
    const batch = await recommendationService.generateRecommendations()
    const communityRec = batch.recommendations.find(
      (r) => r.request_id === 'req-community-shelter',
    )!

    // Pending recommendation cannot create a distribution
    await assertRejects(
      () =>
        distributionService.createDistribution({
          recommendation_id: communityRec.id,
        }),
      (err) =>
        err instanceof DistributionServiceError &&
        /accepted/i.test(err.message),
      'pending recommendation allocation',
    )

    // Accept then allocate
    await recommendationService.reviewRecommendation(communityRec.id, 'accepted')
    const eligible = await distributionService.getEligibleRecommendations()
    assertEqual(
      eligible.filter((e) => e.isEligible).length,
      1,
      'eligible count',
    )
    const dist = await distributionService.createDistribution({
      recommendation_id: communityRec.id,
    })
    assertEqual(dist.status, 'allocated', 'distribution status')
    assertEqual(dist.total_allocated_units, 50, 'allocated units')
    return 'Pending blocked; accepted created allocated distribution (50 units).'
  },
)

await runTest(
  '5G-2. Stale recommendations cannot allocate resources',
  async () => {
    seedDemoScenario()
    const batch = await recommendationService.generateRecommendations()
    const communityRec = batch.recommendations.find(
      (r) => r.request_id === 'req-community-shelter',
    )!
    await recommendationService.reviewRecommendation(communityRec.id, 'accepted')

    // Mutate request quantity directly in storage to make accepted rec stale
    const reqs = await reliefService.getReliefRequests()
    seedRequests(
      reqs.map((r) =>
        r.id === 'req-community-shelter'
          ? {
              ...r,
              items: [{ item_type: 'blanket', quantity: 26 }],
              updated_at: '2026-12-02T00:00:00.000Z',
            }
          : r,
      ),
    )

    await assertRejects(
      () =>
        distributionService.createDistribution({
          recommendation_id: communityRec.id,
        }),
      (err) => err instanceof DistributionServiceError,
      'stale recommendation allocation',
    )
    return 'Stale accepted recommendation rejected before allocation.'
  },
)

await runTest(
  '5G-3. Partial matches are blocked for this MVP',
  async () => {
    seedRequests([
      {
        id: 'req-partial-1',
        requester_name: 'Partial Shelter',
        requester_type: 'shelter',
        city: 'Demo City',
        locality: 'West',
        people_count: 20,
        items: [
          { item_type: 'blanket', quantity: 10 },
          { item_type: 'winter_kit', quantity: 10 },
        ],
        urgency: 'high',
        notes: '',
        created_at: '2026-12-01T10:00:00.000Z',
        status: 'approved',
      },
    ])
    seedDonations([
      {
        id: 'don-partial-1',
        donor_name: 'Warmth Hub',
        donor_type: 'organization',
        city: 'Demo City',
        locality: 'Hub',
        items: [{ item_type: 'blanket', quantity: 15 }],
        condition: 'new',
        availability: 'available_now',
        handover_preference: 'drop_off',
        notes: '',
        created_at: '2026-12-01T09:00:00.000Z',
        status: 'verified',
      },
    ])

    const batch = await recommendationService.generateRecommendations()
    const rec = batch.recommendations[0]
    assertEqual(rec.coverage_status, 'partially_matched', 'coverage status')
    await recommendationService.reviewRecommendation(rec.id, 'accepted')

    const eligible = await distributionService.getEligibleRecommendations()
    assertEqual(eligible[0].isEligible, false, 'partial match eligibility')

    await assertRejects(
      () =>
        distributionService.createDistribution({ recommendation_id: rec.id }),
      (err) =>
        err instanceof DistributionServiceError &&
        /fully matched/i.test(err.message),
      'partial match allocation',
    )
    return 'Partially matched accepted recommendation deferred and blocked from allocation.'
  },
)

await runTest(
  '5G-4 & 5G-5. Allocation deducts exact source item quantities & remaining donation quantities remain available',
  async () => {
    seedDemoScenario()
    const batch = await recommendationService.generateRecommendations()
    const communityRec = batch.recommendations.find(
      (r) => r.request_id === 'req-community-shelter',
    )!
    await recommendationService.reviewRecommendation(communityRec.id, 'accepted')
    await distributionService.createDistribution({
      recommendation_id: communityRec.id,
    })

    const inv = await inventoryService.getInventorySummary()
    const blankets = inv.categories.find((c) => c.itemType === 'blanket')!
    const coats = inv.categories.find((c) => c.itemType === 'winter_coat')!
    const thermal = inv.categories.find((c) => c.itemType === 'thermal_wear')!

    assertEqual(blankets.verifiedAvailableUnits, 25, 'remaining blankets')
    assertEqual(coats.verifiedAvailableUnits, 5, 'remaining coats')
    assertEqual(thermal.verifiedAvailableUnits, 5, 'remaining thermal')
    assertEqual(
      inv.totals.totalVerifiedAvailableUnits,
      35,
      'total remaining verified',
    )
    assertEqual(inv.totals.totalAllocatedUnits, 50, 'total allocated units')

    const dons = await donationService.getDonations()
    const warmthDon = dons.find((d) => d.id === 'don-warmth-foundation')!
    assertEqual(warmthDon.status, 'verified', 'original donation status')
    assertEqual(
      warmthDon.items.reduce((s, i) => s + i.quantity, 0),
      85,
      'original donation quantities preserved',
    )

    return '85 verified reduced to 35 available (25 blankets, 5 coats, 5 thermal); 50 allocated; original donation preserved.'
  },
)

await runTest('5G-6. Duplicate distributions are blocked', async () => {
  seedDemoScenario()
  const batch = await recommendationService.generateRecommendations()
  const communityRec = batch.recommendations.find(
    (r) => r.request_id === 'req-community-shelter',
  )!
  await recommendationService.reviewRecommendation(communityRec.id, 'accepted')
  await distributionService.createDistribution({
    recommendation_id: communityRec.id,
  })

  await assertRejects(
    () =>
      distributionService.createDistribution({
        recommendation_id: communityRec.id,
      }),
    (err) =>
      err instanceof DistributionServiceError &&
      /already produced distribution/i.test(err.message),
    'duplicate distribution',
  )
  return 'Second distribution creation from same accepted recommendation rejected.'
})

await runTest('5G-7. Over-allocation is rejected', async () => {
  seedRequests([
    {
      id: 'req-over-1',
      requester_name: 'Shelter 1',
      requester_type: 'shelter',
      city: 'Demo City',
      locality: 'A',
      people_count: 30,
      items: [{ item_type: 'blanket', quantity: 30 }],
      urgency: 'high',
      notes: '',
      created_at: '2026-12-01T10:00:00.000Z',
      status: 'approved',
    },
    {
      id: 'req-over-2',
      requester_name: 'Shelter 2',
      requester_type: 'shelter',
      city: 'Demo City',
      locality: 'B',
      people_count: 30,
      items: [{ item_type: 'blanket', quantity: 30 }],
      urgency: 'high',
      notes: '',
      created_at: '2026-12-01T11:00:00.000Z',
      status: 'approved',
    },
  ])
  seedDonations([
    {
      id: 'don-over-30',
      donor_name: 'Donor 30',
      donor_type: 'organization',
      city: 'Demo City',
      locality: 'Hub',
      items: [{ item_type: 'blanket', quantity: 30 }],
      condition: 'new',
      availability: 'available_now',
      handover_preference: 'drop_off',
      notes: '',
      created_at: '2026-12-01T09:00:00.000Z',
      status: 'verified',
    },
  ])

  const batch = await recommendationService.generateRecommendations()
  const rec1 = batch.recommendations.find((r) => r.request_id === 'req-over-1')!
  await recommendationService.reviewRecommendation(rec1.id, 'accepted')
  await distributionService.createDistribution({ recommendation_id: rec1.id })

  // Craft a synthetic second accepted recommendation attempting to claim the same 30 blankets
  const envelope = JSON.parse(
    mockStorage.getItem(DEMO_RECOMMENDATIONS_STORAGE_KEY)!,
  )
  envelope.recommendations.push({
    ...rec1,
    id: 'rec-over-crafted',
    request_id: 'req-over-2',
    requester_name: 'Shelter 2',
    review_status: 'accepted',
  })
  mockStorage.setItem(
    DEMO_RECOMMENDATIONS_STORAGE_KEY,
    JSON.stringify(envelope),
  )

  await assertRejects(
    () =>
      distributionService.createDistribution({
        recommendation_id: 'rec-over-crafted',
      }),
    (err) => err instanceof DistributionServiceError,
    'over-allocation attempt',
  )
  return 'Over-allocation against exhausted verified donation rejected.'
})

await runTest(
  '5G-8 & 5G-9. Allocated stock excluded from new recommendations without double-subtraction',
  async () => {
    seedDemoScenario()
    const batch1 = await recommendationService.generateRecommendations()
    const communityRec = batch1.recommendations.find(
      (r) => r.request_id === 'req-community-shelter',
    )!
    await recommendationService.reviewRecommendation(
      communityRec.id,
      'accepted',
    )
    await distributionService.createDistribution({
      recommendation_id: communityRec.id,
    })

    // Add a new approved request asking for 20 blankets (25 remain out of 50 after allocating 25)
    const reqs = await reliefService.getReliefRequests()
    seedRequests([
      ...reqs,
      {
        id: 'req-follow-up',
        requester_name: 'Follow-up Shelter',
        requester_type: 'shelter',
        city: 'Demo City',
        locality: 'West',
        people_count: 20,
        items: [{ item_type: 'blanket', quantity: 20 }],
        urgency: 'high',
        notes: '',
        created_at: '2026-12-01T12:00:00.000Z',
        status: 'approved',
      },
    ])

    const batch2 = await recommendationService.generateRecommendations()
    const followRec = batch2.recommendations.find(
      (r) => r.request_id === 'req-follow-up' && !r.is_stale,
    )!
    // If double-subtracted, 50 - 25 - 25 = 0 would happen! With fix, 25 remain -> 20 matched!
    assertEqual(
      followRec.total_matched_units,
      20,
      'matched from 25 remaining blankets (not double-subtracted)',
    )
    assertEqual(followRec.coverage_percentage, 100, 'follow-up coverage')

    // Ensure already-allocated Community Shelter did not get a duplicate pending rec
    const duplicateActiveCommunity = batch2.recommendations.filter(
      (r) =>
        r.request_id === 'req-community-shelter' &&
        r.review_status === 'pending' &&
        !r.is_stale,
    )
    assertEqual(
      duplicateActiveCommunity.length,
      0,
      'no duplicate pending rec for allocated request',
    )

    return 'Remaining 25 blankets matched 20 to new request (not double-subtracted to 0); allocated request excluded from new recs.'
  },
)

await runTest(
  '5G-10 & 5G-11. Dispatch and delivery follow valid transitions and invalid transitions are rejected',
  async () => {
    seedDemoScenario()
    const batch = await recommendationService.generateRecommendations()
    const communityRec = batch.recommendations.find(
      (r) => r.request_id === 'req-community-shelter',
    )!
    await recommendationService.reviewRecommendation(communityRec.id, 'accepted')
    const dist = await distributionService.createDistribution({
      recommendation_id: communityRec.id,
    })

    // Cannot jump straight from allocated -> delivered
    await assertRejects(
      () => distributionService.updateDistributionStatus(dist.id, 'delivered'),
      (err) => err instanceof DistributionServiceError,
      'allocated -> delivered invalid jump',
    )

    const dispatched = await distributionService.updateDistributionStatus(
      dist.id,
      'dispatched',
      'Van departed hub',
    )
    assertEqual(dispatched.status, 'dispatched', 'dispatched status')
    assert(Boolean(dispatched.dispatched_at), 'dispatched_at set')

    // Cannot transition dispatched -> allocated
    await assertRejects(
      () => distributionService.updateDistributionStatus(dist.id, 'allocated'),
      (err) => err instanceof DistributionServiceError,
      'dispatched -> allocated invalid backward',
    )

    const delivered = await distributionService.updateDistributionStatus(
      dist.id,
      'delivered',
      'Signed by shelter lead',
    )
    assertEqual(delivered.status, 'delivered', 'delivered status')
    assert(Boolean(delivered.delivered_at), 'delivered_at set')
    assertEqual(delivered.status_history.length, 3, '3 status history entries')

    return 'allocated -> dispatched -> delivered succeeded with timestamps & history; invalid jumps rejected.'
  },
)

await runTest(
  '5G-12 & 5G-13. Pre-dispatch cancellation releases exact quantities & post-dispatch cancellation is blocked',
  async () => {
    seedDemoScenario()
    const batch = await recommendationService.generateRecommendations()
    const communityRec = batch.recommendations.find(
      (r) => r.request_id === 'req-community-shelter',
    )!
    await recommendationService.reviewRecommendation(communityRec.id, 'accepted')
    const dist = await distributionService.createDistribution({
      recommendation_id: communityRec.id,
    })

    // Require cancellation reason
    await assertRejects(
      () =>
        distributionService.updateDistributionStatus(dist.id, 'cancelled', ' '),
      (err) => err instanceof DistributionServiceError,
      'missing cancellation reason',
    )

    const cancelled = await distributionService.updateDistributionStatus(
      dist.id,
      'cancelled',
      'Recipient rescheduled pickup',
    )
    assertEqual(cancelled.status, 'cancelled', 'cancelled status')

    const invAfterCancel = await inventoryService.getInventorySummary()
    assertEqual(
      invAfterCancel.totals.totalVerifiedAvailableUnits,
      85,
      'verified available restored to 85',
    )
    assertEqual(
      invAfterCancel.totals.totalAllocatedUnits,
      0,
      'allocated restored to 0',
    )

    const reqs = await reliefService.getReliefRequests()
    const communityReq = reqs.find((r) => r.id === 'req-community-shelter')!
    assertEqual(communityReq.status, 'approved', 'underlying request remains approved')

    // Re-generate, accept, allocate, dispatch -> post-dispatch cancel blocked
    const batch2 = await recommendationService.generateRecommendations()
    const freshRec = batch2.recommendations.find(
      (r) => r.request_id === 'req-community-shelter' && !r.is_stale,
    )!
    await recommendationService.reviewRecommendation(freshRec.id, 'accepted')
    const dist2 = await distributionService.createDistribution({
      recommendation_id: freshRec.id,
    })
    await distributionService.updateDistributionStatus(dist2.id, 'dispatched')

    await assertRejects(
      () =>
        distributionService.updateDistributionStatus(
          dist2.id,
          'cancelled',
          'Too late',
        ),
      (err) => err instanceof DistributionServiceError,
      'post-dispatch cancel blocked',
    )

    return 'Pre-dispatch cancellation restored 85 units and kept request approved; post-dispatch cancellation blocked.'
  },
)

await runTest(
  '5G-14. Delivered resources never return to available inventory',
  async () => {
    seedDemoScenario()
    const batch = await recommendationService.generateRecommendations()
    const communityRec = batch.recommendations.find(
      (r) => r.request_id === 'req-community-shelter',
    )!
    await recommendationService.reviewRecommendation(communityRec.id, 'accepted')
    const dist = await distributionService.createDistribution({
      recommendation_id: communityRec.id,
    })
    await distributionService.updateDistributionStatus(dist.id, 'dispatched')
    await distributionService.updateDistributionStatus(dist.id, 'delivered')

    const inv = await inventoryService.getInventorySummary()
    assertEqual(inv.totals.totalVerifiedAvailableUnits, 35, 'available remains 35')
    assertEqual(inv.totals.totalDeliveredUnits, 50, 'delivered is 50')
    assertEqual(inv.totals.totalAllocatedUnits, 0, 'allocated is 0')
    assertEqual(inv.totals.totalDispatchedUnits, 0, 'dispatched is 0')

    await assertRejects(
      () =>
        distributionService.updateDistributionStatus(
          dist.id,
          'cancelled',
          'Cannot reverse delivered',
        ),
      (err) => err instanceof DistributionServiceError,
      'delivered -> cancelled blocked',
    )
    return 'Delivered 50 units permanently retained in delivered bucket; available stayed 35.'
  },
)

await runTest(
  '5G-15. Request cancellation is blocked during active allocation',
  async () => {
    seedDemoScenario()
    const batch = await recommendationService.generateRecommendations()
    const communityRec = batch.recommendations.find(
      (r) => r.request_id === 'req-community-shelter',
    )!
    await recommendationService.reviewRecommendation(communityRec.id, 'accepted')
    await distributionService.createDistribution({
      recommendation_id: communityRec.id,
    })

    await assertRejects(
      () =>
        reliefService.updateReliefRequestStatus(
          'req-community-shelter',
          'cancelled',
        ),
      (err) =>
        err instanceof ReliefServiceError &&
        /active distribution/i.test(err.message),
      'cancel request with active allocation',
    )
    return 'Direct cancellation of approved request blocked while distribution is allocated.'
  },
)

await runTest(
  '5G-16. Inventory, dashboard, and effective request statuses remain consistent',
  async () => {
    seedDemoScenario()
    const batch = await recommendationService.generateRecommendations()
    const communityRec = batch.recommendations.find(
      (r) => r.request_id === 'req-community-shelter',
    )!
    await recommendationService.reviewRecommendation(communityRec.id, 'accepted')
    const dist = await distributionService.createDistribution({
      recommendation_id: communityRec.id,
    })

    // During allocated: dashboard excludes allocated request from unallocated demand, reports allocatedUnits=50
    const dashAllocated = await dashboardService.getDashboardSummary()
    assertEqual(dashAllocated.kpis.allocatedUnits, 50, 'dashboard allocatedUnits')
    assertEqual(
      dashAllocated.kpis.totalRequestedQuantity,
      20,
      'only Demo Winter Shelter (20 units) remains unallocated demand',
    )

    // During dispatched: effective request status is dispatched
    await distributionService.updateDistributionStatus(dist.id, 'dispatched')
    const reqs = await reliefService.getReliefRequests()
    const dists = await distributionService.getDistributions()
    const effectiveAfterDispatch = applyEffectiveRequestStatuses(reqs, dists)
    assertEqual(
      effectiveAfterDispatch.find((r) => r.id === 'req-community-shelter')!
        .status,
      'dispatched',
      'effective status dispatched',
    )
    const dashDispatched = await dashboardService.getDashboardSummary()
    assertEqual(dashDispatched.kpis.dispatchedUnits, 50, 'dashboard dispatchedUnits')

    // After delivered: effective request status is completed
    await distributionService.updateDistributionStatus(dist.id, 'delivered')
    const distsDelivered = await distributionService.getDistributions()
    const effectiveAfterDelivery = applyEffectiveRequestStatuses(
      reqs,
      distsDelivered,
    )
    assertEqual(
      effectiveAfterDelivery.find((r) => r.id === 'req-community-shelter')!
        .status,
      'completed',
      'effective status completed',
    )
    const dashDelivered = await dashboardService.getDashboardSummary()
    assertEqual(dashDelivered.kpis.deliveredUnits, 50, 'dashboard deliveredUnits')

    return 'Dashboard, inventory, and derived request statuses stayed aligned across allocated -> dispatched -> delivered.'
  },
)

await runTest(
  '5G-17. Storage failures do not create false success or expose consumed stock',
  async () => {
    seedDemoScenario()
    const batch = await recommendationService.generateRecommendations()
    const communityRec = batch.recommendations.find(
      (r) => r.request_id === 'req-community-shelter',
    )!
    await recommendationService.reviewRecommendation(communityRec.id, 'accepted')

    mockStorage.failWrites = true
    await assertRejects(
      () =>
        distributionService.createDistribution({
          recommendation_id: communityRec.id,
        }),
      (err) => err instanceof DistributionStorageError,
      'storage write failure on createDistribution',
    )
    assertEqual(
      mockStorage.getItem(DEMO_DISTRIBUTIONS_STORAGE_KEY),
      null,
      'no distribution written on failure',
    )

    mockStorage.failWrites = false
    const dist = await distributionService.createDistribution({
      recommendation_id: communityRec.id,
    })

    mockStorage.failWrites = true
    await assertRejects(
      () => distributionService.updateDistributionStatus(dist.id, 'dispatched'),
      (err) => err instanceof DistributionStorageError,
      'storage write failure on dispatch',
    )

    mockStorage.failWrites = false
    const dists = await distributionService.getDistributions()
    assertEqual(dists[0].status, 'allocated', 'status stayed allocated')

    return 'Storage write failures threw DistributionStorageError without false success or state corruption.'
  },
)

await runTest(
  '5G-18. Corrupt allocation data fails closed',
  async () => {
    seedDemoScenario()
    mockStorage.setItem(DEMO_DISTRIBUTIONS_STORAGE_KEY, '{corrupt-json')

    await assertRejects(
      () => distributionService.getDistributions(),
      (err) => err instanceof DistributionStorageError,
      'corrupt JSON in distributionService',
    )

    await assertRejects(
      () => inventoryService.getInventorySummary(),
      (err) => err instanceof DistributionStorageError,
      'corrupt JSON in inventoryService',
    )

    await assertRejects(
      () => dashboardService.getDashboardSummary(),
      (err) => err instanceof DistributionStorageError,
      'corrupt JSON in dashboardService',
    )

    // Corrupt record schema (negative quantity) also fails closed
    mockStorage.setItem(
      DEMO_DISTRIBUTIONS_STORAGE_KEY,
      JSON.stringify([{ id: 'bad', status: 'allocated' }]),
    )
    await assertRejects(
      () => inventoryService.getInventorySummary(),
      (err) => err instanceof DistributionStorageError,
      'malformed record schema fails closed',
    )

    return 'Corrupt JSON and malformed allocation records failed closed across distribution, inventory, and dashboard services.'
  },
)

/* ---------------- Phase 5F Regression Tests (1–9) ---------------- */

await runTest('5F-1. Unapproved requests cannot be accepted', async () => {
  seedDemoScenario()
  const batch = await recommendationService.generateRecommendations()
  const winterRec = batch.recommendations.find(
    (r) => r.request_id === 'req-winter-shelter',
  )!
  await assertRejects(
    () => recommendationService.reviewRecommendation(winterRec.id, 'accepted'),
    (err) =>
      err instanceof RecommendationServiceError &&
      /Approve the relief request first/i.test(err.message),
    'unapproved request accept',
  )
  return 'Unapproved Winter Shelter recommendation rejected on accept.'
})

await runTest('5F-2. Stale recommendations cannot be accepted', async () => {
  seedDemoScenario()
  const batch = await recommendationService.generateRecommendations()
  const communityRec = batch.recommendations.find(
    (r) => r.request_id === 'req-community-shelter',
  )!
  await reliefService.updateReliefRequestStatus(
    'req-community-shelter',
    'cancelled',
  )
  await assertRejects(
    () => recommendationService.reviewRecommendation(communityRec.id, 'accepted'),
    (err) =>
      err instanceof RecommendationServiceError && /stale/i.test(err.message),
    'stale rec accept',
  )
  return 'Cancelled source request marked rec stale and blocked accept.'
})

await runTest(
  '5F-3. Accepted and rejected decisions cannot be reversed',
  async () => {
    seedDemoScenario()
    await reliefService.updateReliefRequestStatus(
      'req-winter-shelter',
      'in_review',
    )
    await reliefService.updateReliefRequestStatus(
      'req-winter-shelter',
      'approved',
    )
    const batch = await recommendationService.generateRecommendations()
    const rec1 = batch.recommendations.find(
      (r) => r.request_id === 'req-community-shelter',
    )!
    const rec2 = batch.recommendations.find(
      (r) => r.request_id === 'req-winter-shelter',
    )!

    await recommendationService.reviewRecommendation(rec1.id, 'accepted')
    await recommendationService.reviewRecommendation(
      rec2.id,
      'rejected',
      'Deferred',
    )

    await assertRejects(
      () => recommendationService.reviewRecommendation(rec1.id, 'rejected'),
      (err) => err instanceof RecommendationServiceError,
      'accepted -> rejected blocked',
    )
    await assertRejects(
      () => recommendationService.reviewRecommendation(rec2.id, 'accepted'),
      (err) => err instanceof RecommendationServiceError,
      'rejected -> accepted blocked',
    )
    return 'Accepted and rejected transitions are terminal.'
  },
)

await runTest(
  '5F-4. Shared verified inventory cannot be double-counted',
  async () => {
    seedRequests([
      {
        id: 'r1',
        requester_name: 'S1',
        requester_type: 'shelter',
        city: 'C',
        locality: 'L1',
        people_count: 35,
        items: [{ item_type: 'blanket', quantity: 35 }],
        urgency: 'high',
        notes: '',
        created_at: '2026-12-01T10:00:00.000Z',
        status: 'approved',
      },
      {
        id: 'r2',
        requester_name: 'S2',
        requester_type: 'shelter',
        city: 'C',
        locality: 'L2',
        people_count: 30,
        items: [{ item_type: 'blanket', quantity: 30 }],
        urgency: 'medium',
        notes: '',
        created_at: '2026-12-01T11:00:00.000Z',
        status: 'approved',
      },
    ])
    seedDonations([
      {
        id: 'd1',
        donor_name: 'D',
        donor_type: 'organization',
        city: 'C',
        locality: 'H',
        items: [{ item_type: 'blanket', quantity: 50 }],
        condition: 'new',
        availability: 'available_now',
        handover_preference: 'drop_off',
        notes: '',
        created_at: '2026-12-01T09:00:00.000Z',
        status: 'verified',
      },
    ])
    const batch = await recommendationService.generateRecommendations()
    const m1 = batch.recommendations.find((r) => r.request_id === 'r1')!
    const m2 = batch.recommendations.find((r) => r.request_id === 'r2')!
    assertEqual(m1.total_matched_units, 35, 'r1 matched')
    assertEqual(m2.total_matched_units, 15, 'r2 matched')
    return '50 verified blankets split 35 + 15.'
  },
)

await runTest('5F-5. Conflicting accepted plans are blocked', async () => {
  seedRequests([
    {
      id: 'c1',
      requester_name: 'C1',
      requester_type: 'shelter',
      city: 'C',
      locality: 'L',
      people_count: 40,
      items: [{ item_type: 'blanket', quantity: 40 }],
      urgency: 'high',
      notes: '',
      created_at: '2026-12-01T10:00:00.000Z',
      status: 'approved',
    },
    {
      id: 'c2',
      requester_name: 'C2',
      requester_type: 'shelter',
      city: 'C',
      locality: 'L',
      people_count: 40,
      items: [{ item_type: 'blanket', quantity: 40 }],
      urgency: 'high',
      notes: '',
      created_at: '2026-12-01T11:00:00.000Z',
      status: 'approved',
    },
  ])
  seedDonations([
    {
      id: 'dc',
      donor_name: 'D',
      donor_type: 'organization',
      city: 'C',
      locality: 'H',
      items: [{ item_type: 'blanket', quantity: 40 }],
      condition: 'new',
      availability: 'available_now',
      handover_preference: 'drop_off',
      notes: '',
      created_at: '2026-12-01T09:00:00.000Z',
      status: 'verified',
    },
  ])

  const batch = await recommendationService.generateRecommendations()
  const r1 = batch.recommendations.find((r) => r.request_id === 'c1')!
  const r2 = batch.recommendations.find((r) => r.request_id === 'c2')!

  const rawEnv = JSON.parse(
    mockStorage.getItem(DEMO_RECOMMENDATIONS_STORAGE_KEY)!,
  )
  rawEnv.recommendations = rawEnv.recommendations.map((r: typeof r2) =>
    r.id === r2.id
      ? {
          ...r,
          total_matched_units: 40,
          item_matches: r1.item_matches,
        }
      : r,
  )
  mockStorage.setItem(DEMO_RECOMMENDATIONS_STORAGE_KEY, JSON.stringify(rawEnv))

  await recommendationService.reviewRecommendation(r1.id, 'accepted')
  await assertRejects(
    () => recommendationService.reviewRecommendation(r2.id, 'accepted'),
    (err) =>
      err instanceof RecommendationServiceError &&
      /Conflicting accepted plan/i.test(err.message),
    'conflicting accept blocked',
  )
  return 'Conflicting second accept blocked.'
})

await runTest(
  '5F-6. Pledged and received-unverified donations are excluded',
  async () => {
    seedDemoScenario()
    const batch = await recommendationService.generateRecommendations()
    const comm = batch.recommendations.find(
      (r) => r.request_id === 'req-community-shelter',
    )!
    const wint = batch.recommendations.find(
      (r) => r.request_id === 'req-winter-shelter',
    )!
    assertEqual(comm.coverage_percentage, 100, 'community coverage')
    assertEqual(wint.coverage_percentage, 50, 'winter coverage')
    assertEqual(wint.total_shortage_units, 10, 'winter shortage')
    return 'Pledged excluded; 100% and 50% coverage verified.'
  },
)

await runTest(
  '5F-7. Duplicate generation preserves review history',
  async () => {
    seedDemoScenario()
    const batch1 = await recommendationService.generateRecommendations()
    const comm = batch1.recommendations.find(
      (r) => r.request_id === 'req-community-shelter',
    )!
    await recommendationService.reviewRecommendation(comm.id, 'accepted', 'Good')
    const batch2 = await recommendationService.generateRecommendations()
    assertEqual(batch2.created_count, 0, 'no duplicates')
    assertEqual(
      batch2.recommendations.find((r) => r.id === comm.id)!.review_status,
      'accepted',
      'accepted preserved',
    )
    return 'Duplicate generation skipped and review history preserved.'
  },
)

await runTest(
  '5F-8. Recommendation storage write failures do not persist false success',
  async () => {
    seedDemoScenario()
    mockStorage.failWrites = true
    await assertRejects(
      () => recommendationService.generateRecommendations(),
      (err) => err instanceof RecommendationServiceError,
      'rec generation write fail',
    )
    assertEqual(
      mockStorage.getItem(DEMO_RECOMMENDATIONS_STORAGE_KEY),
      null,
      'nothing stored',
    )
    return 'Write failure threw RecommendationServiceError with no false persistence.'
  },
)

await runTest(
  '5F-9. Recommendation generation & acceptance do not mutate requests or donations',
  async () => {
    seedDemoScenario()
    const reqBefore = mockStorage.getItem(DEMO_REQUESTS_STORAGE_KEY)
    const donBefore = mockStorage.getItem(DEMO_DONATIONS_STORAGE_KEY)
    const batch = await recommendationService.generateRecommendations()
    const comm = batch.recommendations.find(
      (r) => r.request_id === 'req-community-shelter',
    )!
    await recommendationService.reviewRecommendation(comm.id, 'accepted')
    assertEqual(
      mockStorage.getItem(DEMO_REQUESTS_STORAGE_KEY),
      reqBefore,
      'requests unchanged',
    )
    assertEqual(
      mockStorage.getItem(DEMO_DONATIONS_STORAGE_KEY),
      donBefore,
      'donations unchanged',
    )
    return 'Requests and donations remained byte-for-byte unchanged.'
  },
)

const passed = outcomes.filter((o) => o.passed).length
const failed = outcomes.filter((o) => !o.passed).length

for (const outcome of outcomes) {
  console.log(
    `${outcome.passed ? 'PASS' : 'FAIL'} | ${outcome.name} -> ${outcome.detail}`,
  )
}
console.log(`SUMMARY: passed=${passed} failed=${failed}`)
if (failed > 0) {
  throw new Error(`${failed} regression test(s) failed.`)
}
