import { useEffect, useId, useMemo, useRef, useState } from 'react'
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Info,
  Package,
  PackageCheck,
  RefreshCw,
  Search,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import { DonationDetailModal } from '../../components/coordinator/DonationDetailModal'
import { InventoryBreakdown } from '../../components/coordinator/InventoryBreakdown'
import { MetricCard } from '../../components/dashboard/MetricCard'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { sumItemQuantities } from '../../services/dashboardService'
import { donationService, type VerifiedItemInput } from '../../services/donationService'
import { inventoryService } from '../../services/inventoryService'
import type { InventorySummary } from '../../types/inventory'
import type {
  Donation,
  DonationAvailability,
  DonationStatus,
  ResourceCondition,
} from '../../types/donation'
import {
  DONATION_AVAILABILITY_OPTIONS,
  RESOURCE_CONDITION_OPTIONS,
} from '../../types/donation'
import type { ResourceItemType } from '../../types/relief'
import { RESOURCE_ITEM_OPTIONS } from '../../types/relief'
import {
  DEFAULT_DONATION_FILTERS,
  filterAndSortDonations,
} from '../../utils/coordinatorFilters'
import type {
  DonationFilterState,
  DonationSortOption,
} from '../../utils/coordinatorFilters'
import {
  AVAILABILITY_LABEL,
  CONDITION_LABEL,
  DONATION_STATUS_BADGE,
  DONATION_STATUS_LABEL,
  ITEM_LABEL_BY_TYPE,
} from '../../utils/coordinatorLabels'
import { formatDisplayDate, formatDisplayDateTime } from '../../utils/formatDate'

const STATUS_FILTER_OPTIONS: readonly DonationStatus[] = [
  'pledged',
  'received',
  'verified',
  'allocated',
  'cancelled',
]

export function DonationsPage() {
  const filterIdPrefix = useId()

  const [donations, setDonations] = useState<Donation[] | null>(null)
  const [inventorySummary, setInventorySummary] = useState<InventorySummary | null>(null)
  const [lastRefreshedAt, setLastRefreshedAt] = useState<string | null>(null)
  const [isInitialLoading, setIsInitialLoading] = useState(true)
  const [isRefreshing, setIsRefreshing] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)

  const [filters, setFilters] = useState<DonationFilterState>(
    DEFAULT_DONATION_FILTERS,
  )

  const [selectedDonationId, setSelectedDonationId] = useState<string | null>(
    null,
  )
  const [isUpdatingStatus, setIsUpdatingStatus] = useState(false)
  const [updateError, setUpdateError] = useState<string | null>(null)
  const [updateSuccess, setUpdateSuccess] = useState<string | null>(null)

  const mountedRef = useRef(true)
  const inFlightRef = useRef(false)
  const sequenceRef = useRef(0)

  useEffect(() => {
    mountedRef.current = true
    const currentSeq = ++sequenceRef.current
    inFlightRef.current = true

    Promise.all([
      donationService.getDonations(),
      inventoryService.getInventorySummary(),
    ])
      .then(([records, invSummary]) => {
        if (!mountedRef.current || currentSeq !== sequenceRef.current) {
          return
        }
        setDonations(records)
        setInventorySummary(invSummary)
        setLastRefreshedAt(new Date().toISOString())
        setLoadError(null)
      })
      .catch((error: unknown) => {
        if (!mountedRef.current || currentSeq !== sequenceRef.current) {
          return
        }
        setLoadError(
          error instanceof Error
            ? error.message
            : 'Unable to retrieve donations from demonstration storage.',
        )
      })
      .finally(() => {
        inFlightRef.current = false
        if (mountedRef.current && currentSeq === sequenceRef.current) {
          setIsInitialLoading(false)
        }
      })

    return () => {
      mountedRef.current = false
    }
  }, [])

  async function handleRefresh() {
    if (inFlightRef.current) {
      return
    }

    inFlightRef.current = true
    const currentSeq = ++sequenceRef.current
    setIsRefreshing(true)

    try {
      const [records, invSummary] = await Promise.all([
        donationService.getDonations(),
        inventoryService.getInventorySummary(),
      ])
      if (!mountedRef.current || currentSeq !== sequenceRef.current) {
        return
      }
      setDonations(records)
      setInventorySummary(invSummary)
      setLastRefreshedAt(new Date().toISOString())
      setLoadError(null)
    } catch (error) {
      if (!mountedRef.current || currentSeq !== sequenceRef.current) {
        return
      }
      setLoadError(
        error instanceof Error
          ? error.message
          : 'Unable to refresh donations from demonstration storage.',
      )
    } finally {
      inFlightRef.current = false
      if (mountedRef.current && currentSeq === sequenceRef.current) {
        setIsInitialLoading(false)
        setIsRefreshing(false)
      }
    }
  }

  async function handleUpdateStatus(
    id: string,
    nextStatus: DonationStatus,
    verifiedItems?: VerifiedItemInput[],
  ) {
    if (isUpdatingStatus) {
      return
    }

    setIsUpdatingStatus(true)
    setUpdateError(null)
    setUpdateSuccess(null)

    try {
      const updated = await donationService.updateDonationStatus(
        id,
        nextStatus,
        verifiedItems,
      )
      if (!mountedRef.current) {
        return
      }
      setDonations((prev) =>
        prev
          ? prev.map((item) => (item.id === updated.id ? updated : item))
          : prev,
      )
      setUpdateSuccess(
        `Donation ${updated.id} status updated to ${DONATION_STATUS_LABEL[updated.status]}.`,
      )
      try {
        const refreshedInv = await inventoryService.getInventorySummary()
        if (mountedRef.current) {
          setInventorySummary(refreshedInv)
        }
      } catch {
        if (mountedRef.current) {
          setUpdateSuccess(
            `Donation ${updated.id} updated to ${DONATION_STATUS_LABEL[updated.status]}, but inventory refresh failed. Please refresh the page.`,
          )
        }
      }
    } catch (error) {
      if (!mountedRef.current) {
        return
      }
      setUpdateError(
        error instanceof Error
          ? error.message
          : 'Unable to update donation status.',
      )
    } finally {
      if (mountedRef.current) {
        setIsUpdatingStatus(false)
      }
    }
  }

  const inventory = inventorySummary ?? {
    categories: [],
    totals: {
      totalStoredDonations: 0,
      pledgedDonationCount: 0,
      receivedDonationCount: 0,
      verifiedDonationCount: 0,
      allocatedDonationCount: 0,
      cancelledDonationCount: 0,
      totalPledgedUnits: 0,
      totalReceivedUnverifiedUnits: 0,
      totalVerifiedAvailableUnits: 0,
      totalAllocatedUnits: 0,
      totalDispatchedUnits: 0,
      totalDeliveredUnits: 0,
    },
    donationConsumption: {},
  }

  const filteredDonations = useMemo(() => {
    if (!donations) {
      return []
    }
    return filterAndSortDonations(donations, filters)
  }, [donations, filters])

  const selectedDonation = useMemo(() => {
    if (!donations || !selectedDonationId) {
      return null
    }
    return donations.find((item) => item.id === selectedDonationId) ?? null
  }, [donations, selectedDonationId])

  const hasActiveFilters =
    filters.search.trim().length > 0 ||
    filters.status !== 'all' ||
    filters.resourceType !== 'all' ||
    filters.availability !== 'all' ||
    filters.condition !== 'all' ||
    filters.sortBy !== 'newest'

  function handleOpenDetails(donationId: string) {
    setUpdateError(null)
    setUpdateSuccess(null)
    setSelectedDonationId(donationId)
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <section
        aria-labelledby="donations-inventory-heading"
        className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start"
      >
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="info">Local Prototype • FastAPI + SQLite</Badge>
            {lastRefreshedAt ? (
              <span className="text-xs text-muted">
                Last refreshed:{' '}
                <time dateTime={lastRefreshedAt}>
                  {formatDisplayDateTime(lastRefreshedAt)}
                </time>
              </span>
            ) : null}
          </div>

          <h1
            id="donations-inventory-heading"
            className="text-2xl font-bold tracking-tight text-navy sm:text-3xl"
          >
            Donations &amp; Inventory Management
          </h1>
          <p className="max-w-3xl text-sm leading-relaxed text-muted">
            Track synthetic donation pledges, mark complete receipts, verify
            unallocated items, and inspect mutually exclusive status buckets.
            Pledged and received donations are excluded until physically verified.
          </p>
        </div>

        <div className="shrink-0">
          <Button
            variant="outline"
            onClick={() => void handleRefresh()}
            disabled={isInitialLoading || isRefreshing}
            aria-busy={isInitialLoading || isRefreshing}
          >
            <RefreshCw
              className={`h-4 w-4 ${isRefreshing ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            <span>{isRefreshing ? 'Refreshing...' : 'Refresh Data'}</span>
          </Button>
        </div>
      </section>

      {/* Initial loading */}
      {isInitialLoading && !donations ? (
        <Card
          tone="surface"
          padding="lg"
          role="status"
          aria-live="polite"
          className="text-center"
        >
          <p className="text-sm font-semibold text-navy">
            Loading demonstration donations and inventory...
          </p>
        </Card>
      ) : null}

      {/* Initial retrieval error */}
      {!isInitialLoading && !donations && loadError ? (
        <Card
          tone="surface"
          padding="lg"
          role="alert"
          className="border-red-200 bg-red-50/70"
        >
          <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
            <div className="flex items-start gap-3">
              <AlertCircle
                className="mt-0.5 h-5 w-5 shrink-0 text-danger"
                aria-hidden="true"
              />
              <div className="space-y-1">
                <h2 className="text-sm font-semibold text-navy">
                  Unable to load donations
                </h2>
                <p className="text-sm text-slate-700">{loadError}</p>
              </div>
            </div>
            <Button
              variant="primary"
              size="sm"
              onClick={() => void handleRefresh()}
            >
              Retry
            </Button>
          </div>
        </Card>
      ) : null}

      {/* Refresh failure keeping previous data */}
      {donations && loadError ? (
        <Card
          tone="surface"
          role="alert"
          className="border-amber-300 bg-amber-50/80"
        >
          <div className="flex flex-col items-start justify-between gap-3 sm:flex-row sm:items-center">
            <div className="flex items-start gap-3">
              <AlertTriangle
                className="mt-0.5 h-5 w-5 shrink-0 text-amber-700"
                aria-hidden="true"
              />
              <p className="text-sm text-slate-800">
                Refresh failed — displaying previously loaded donations.{' '}
                {loadError}
              </p>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => void handleRefresh()}
              disabled={isRefreshing}
            >
              Retry Refresh
            </Button>
          </div>
        </Card>
      ) : null}

      {updateSuccess && !selectedDonation ? (
        <div
          role="status"
          aria-live="polite"
          className="rounded-control border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900"
        >
          {updateSuccess}
        </div>
      ) : null}

      {donations ? (
        <>
          {/* Summary cards */}
          <section aria-label="Donation and inventory summary metrics">
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <MetricCard
                label="Total Stored Pledges"
                value={inventory.totals.totalStoredDonations}
                helperText="All synthetic donation records in browser storage."
                icon={Package}
                accent="navy"
              />
              <MetricCard
                label="Pledged Units (Unverified)"
                value={inventory.totals.totalPledgedUnits}
                helperText={`Across ${inventory.totals.pledgedDonationCount} pledged donations (not received).`}
                icon={Package}
                accent="orange"
              />
              <MetricCard
                label="Received (Unverified)"
                value={inventory.totals.totalReceivedUnverifiedUnits}
                helperText={`Across ${inventory.totals.receivedDonationCount} received donations awaiting verification.`}
                icon={PackageCheck}
                accent="navy"
              />
              <MetricCard
                label="Verified Available Units"
                value={inventory.totals.totalVerifiedAvailableUnits}
                helperText={`Remaining unallocated across ${inventory.totals.verifiedDonationCount} verified donations (${inventory.totals.totalAllocatedUnits} allocated, ${inventory.totals.totalDispatchedUnits} dispatched, ${inventory.totals.totalDeliveredUnits} delivered).`}
                icon={CheckCircle2}
                accent="emerald"
              />
            </div>
          </section>

          {/* Resource inventory breakdown */}
          <InventoryBreakdown inventory={inventory} />

          {/* Search & Filters */}
          <Card tone="surface" className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-12">
              <div className="space-y-1.5 sm:col-span-2 lg:col-span-4">
                <label
                  htmlFor={`${filterIdPrefix}-search`}
                  className="block text-xs font-semibold tracking-wide text-muted uppercase"
                >
                  Search
                </label>
                <div className="relative">
                  <Search
                    className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted"
                    aria-hidden="true"
                  />
                  <input
                    id={`${filterIdPrefix}-search`}
                    type="search"
                    value={filters.search}
                    onChange={(event) =>
                      setFilters((prev) => ({
                        ...prev,
                        search: event.target.value,
                      }))
                    }
                    placeholder="Reference, donor, city, or locality..."
                    className="w-full rounded-control border border-border bg-surface py-2 pr-3 pl-9 text-sm text-navy placeholder:text-muted focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
                  />
                </div>
              </div>

              <div className="space-y-1.5 lg:col-span-2">
                <label
                  htmlFor={`${filterIdPrefix}-status`}
                  className="block text-xs font-semibold tracking-wide text-muted uppercase"
                >
                  Status
                </label>
                <select
                  id={`${filterIdPrefix}-status`}
                  value={filters.status}
                  onChange={(event) =>
                    setFilters((prev) => ({
                      ...prev,
                      status: event.target.value as DonationStatus | 'all',
                    }))
                  }
                  className="w-full rounded-control border border-border bg-surface px-3 py-2 text-sm text-navy focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
                >
                  <option value="all">All statuses</option>
                  {STATUS_FILTER_OPTIONS.map((status) => (
                    <option key={status} value={status}>
                      {DONATION_STATUS_LABEL[status]}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5 lg:col-span-2">
                <label
                  htmlFor={`${filterIdPrefix}-resource`}
                  className="block text-xs font-semibold tracking-wide text-muted uppercase"
                >
                  Resource Type
                </label>
                <select
                  id={`${filterIdPrefix}-resource`}
                  value={filters.resourceType}
                  onChange={(event) =>
                    setFilters((prev) => ({
                      ...prev,
                      resourceType: event.target.value as
                        | ResourceItemType
                        | 'all',
                    }))
                  }
                  className="w-full rounded-control border border-border bg-surface px-3 py-2 text-sm text-navy focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
                >
                  <option value="all">All resources</option>
                  {RESOURCE_ITEM_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5 lg:col-span-2">
                <label
                  htmlFor={`${filterIdPrefix}-availability`}
                  className="block text-xs font-semibold tracking-wide text-muted uppercase"
                >
                  Availability
                </label>
                <select
                  id={`${filterIdPrefix}-availability`}
                  value={filters.availability}
                  onChange={(event) =>
                    setFilters((prev) => ({
                      ...prev,
                      availability: event.target.value as
                        | DonationAvailability
                        | 'all',
                    }))
                  }
                  className="w-full rounded-control border border-border bg-surface px-3 py-2 text-sm text-navy focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
                >
                  <option value="all">All availability</option>
                  {DONATION_AVAILABILITY_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5 lg:col-span-2">
                <label
                  htmlFor={`${filterIdPrefix}-condition`}
                  className="block text-xs font-semibold tracking-wide text-muted uppercase"
                >
                  Condition
                </label>
                <select
                  id={`${filterIdPrefix}-condition`}
                  value={filters.condition}
                  onChange={(event) =>
                    setFilters((prev) => ({
                      ...prev,
                      condition: event.target.value as
                        | ResourceCondition
                        | 'all',
                    }))
                  }
                  className="w-full rounded-control border border-border bg-surface px-3 py-2 text-sm text-navy focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
                >
                  <option value="all">All conditions</option>
                  {RESOURCE_CONDITION_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3">
              <div className="flex flex-wrap items-center gap-4">
                <p className="text-xs font-medium text-muted">
                  Showing{' '}
                  <span className="font-semibold text-navy tabular-nums">
                    {filteredDonations.length}
                  </span>{' '}
                  of{' '}
                  <span className="font-semibold text-navy tabular-nums">
                    {donations.length}
                  </span>{' '}
                  donations
                </p>

                <div className="flex items-center gap-2">
                  <label
                    htmlFor={`${filterIdPrefix}-sort`}
                    className="text-xs font-semibold text-muted uppercase"
                  >
                    Sort
                  </label>
                  <select
                    id={`${filterIdPrefix}-sort`}
                    value={filters.sortBy}
                    onChange={(event) =>
                      setFilters((prev) => ({
                        ...prev,
                        sortBy: event.target.value as DonationSortOption,
                      }))
                    }
                    className="rounded-control border border-border bg-surface px-2.5 py-1 text-xs font-medium text-navy focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
                  >
                    <option value="newest">Newest first</option>
                    <option value="oldest">Oldest first</option>
                  </select>
                </div>
              </div>

              <Button
                variant="outline"
                size="sm"
                disabled={!hasActiveFilters}
                onClick={() => setFilters(DEFAULT_DONATION_FILTERS)}
              >
                Clear Filters
              </Button>
            </div>
          </Card>

          {/* Empty dataset vs No filter matches vs Listing */}
          {donations.length === 0 ? (
            <Card tone="surface" padding="lg" role="status">
              <div className="flex flex-col items-center gap-3 text-center">
                <Info
                  className="h-6 w-6 text-primary-hover"
                  aria-hidden="true"
                />
                <h2 className="text-base font-semibold text-navy">
                  No demonstration donation pledges stored yet
                </h2>
                <p className="max-w-md text-sm text-muted">
                  Submit a synthetic pledge on the public Donate Resources page
                  to test coordinator receipt and verification workflows.
                </p>
                <Link
                  to="/donate"
                  className="inline-flex items-center rounded-control bg-primary px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-primary-hover"
                >
                  Create Demo Pledge
                </Link>
              </div>
            </Card>
          ) : filteredDonations.length === 0 ? (
            <Card tone="surface" padding="lg" role="status">
              <div className="flex flex-col items-center gap-3 text-center">
                <h2 className="text-base font-semibold text-navy">
                  No donations match your current search or filters
                </h2>
                <p className="text-sm text-muted">
                  Try clearing filters or broadening your search term.
                </p>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setFilters(DEFAULT_DONATION_FILTERS)}
                >
                  Clear Filters
                </Button>
              </div>
            </Card>
          ) : (
            <Card tone="surface" className="space-y-4">
              {/* Mobile cards */}
              <ul className="space-y-3 md:hidden">
                {filteredDonations.map((donation) => {
                  const totalUnits = sumItemQuantities(donation.items)
                  return (
                    <li
                      key={donation.id}
                      className="space-y-3 rounded-control border border-border bg-dashboard/60 p-4"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-semibold break-words text-navy">
                            {donation.donor_name}
                          </p>
                          <p className="break-all font-mono text-[11px] text-muted">
                            {donation.id}
                          </p>
                        </div>
                        <Badge variant={DONATION_STATUS_BADGE[donation.status]}>
                          {DONATION_STATUS_LABEL[donation.status]}
                        </Badge>
                      </div>

                      <dl className="grid grid-cols-2 gap-2 text-xs">
                        <div>
                          <dt className="text-muted">Location</dt>
                          <dd className="font-medium text-navy">
                            {donation.locality}, {donation.city}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-muted">Total Units</dt>
                          <dd className="font-semibold text-navy tabular-nums">
                            {totalUnits.toLocaleString()}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-muted">Condition</dt>
                          <dd className="font-medium text-navy">
                            {CONDITION_LABEL[donation.condition]}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-muted">Availability</dt>
                          <dd className="font-medium text-navy">
                            {AVAILABILITY_LABEL[donation.availability]}
                          </dd>
                        </div>
                      </dl>

                      <div className="text-xs text-slate-700">
                        <span className="font-medium text-muted">Items: </span>
                        {donation.items
                          .map(
                            (item) =>
                              `${ITEM_LABEL_BY_TYPE[item.item_type]} (${item.quantity})`,
                          )
                          .join(', ')}
                      </div>

                      <Button
                        variant="outline"
                        size="sm"
                        fullWidth
                        onClick={() => handleOpenDetails(donation.id)}
                      >
                        View Details
                      </Button>
                    </li>
                  )
                })}
              </ul>

              {/* Desktop table */}
              <div className="hidden md:block">
                <table className="w-full table-fixed border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-border text-xs font-semibold tracking-wide text-muted uppercase">
                      <th className="w-[18%] py-2.5 pr-3">Reference</th>
                      <th className="w-[16%] py-2.5 pr-3">Donor</th>
                      <th className="w-[15%] py-2.5 pr-3">Location</th>
                      <th className="w-[17%] py-2.5 pr-3">Resources</th>
                      <th className="w-[9%] py-2.5 pr-3">Condition</th>
                      <th className="w-[9%] py-2.5 pr-3">Availability</th>
                      <th className="w-[8%] py-2.5 pr-3">Status</th>
                      <th className="w-[8%] py-2.5 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {filteredDonations.map((donation) => {
                      const consumption =
                        inventory.donationConsumption[donation.id]
                      const consumedUnits = consumption
                        ? consumption.allocatedUnits +
                          consumption.dispatchedUnits +
                          consumption.deliveredUnits
                        : 0

                      return (
                        <tr key={donation.id} className="align-top">
                          <td className="py-3 pr-3">
                            <p className="font-mono text-xs break-all text-muted">
                              {donation.id}
                            </p>
                            <p className="mt-1 text-[11px] text-muted">
                              {formatDisplayDate(donation.created_at)}
                            </p>
                          </td>
                          <td className="py-3 pr-3 font-medium break-words text-navy">
                            {donation.donor_name}
                          </td>
                          <td className="py-3 pr-3 break-words text-slate-700">
                            {donation.locality}, {donation.city}
                          </td>
                          <td className="py-3 pr-3 text-xs text-slate-700">
                            <p>
                              {donation.items
                                .map(
                                  (item) =>
                                    `${ITEM_LABEL_BY_TYPE[item.item_type]} ×${item.quantity}`,
                                )
                                .join(', ')}
                            </p>
                            {consumption && consumedUnits > 0 ? (
                              <p className="mt-1 text-[11px] font-medium text-primary-hover">
                                {consumption.remainingAvailableUnits} of{' '}
                                {consumption.originalUnits} available (
                                {consumption.allocatedUnits} alloc,{' '}
                                {consumption.dispatchedUnits} disp,{' '}
                                {consumption.deliveredUnits} deliv)
                              </p>
                            ) : null}
                          </td>
                          <td className="py-3 pr-3 text-xs text-slate-700">
                            {CONDITION_LABEL[donation.condition]}
                          </td>
                          <td className="py-3 pr-3 text-xs text-slate-700">
                            {AVAILABILITY_LABEL[donation.availability]}
                          </td>
                          <td className="py-3 pr-3">
                            <Badge variant={DONATION_STATUS_BADGE[donation.status]}>
                              {DONATION_STATUS_LABEL[donation.status]}
                            </Badge>
                          </td>
                          <td className="py-3 text-right">
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => handleOpenDetails(donation.id)}
                            >
                              Details
                            </Button>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            </Card>
          )}
        </>
      ) : null}

      <DonationDetailModal
        donation={selectedDonation}
        isUpdating={isUpdatingStatus}
        updateError={updateError}
        updateSuccess={updateSuccess}
        onClose={() => {
          setSelectedDonationId(null)
          setUpdateError(null)
        }}
        onUpdateStatus={handleUpdateStatus}
      />
    </div>
  )
}
