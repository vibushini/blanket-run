import { useEffect, useId, useMemo, useRef, useState } from 'react'
import {
  AlertCircle,
  AlertTriangle,
  ClipboardList,
  Info,
  RefreshCw,
  Search,
  Users,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import { RequestDetailModal } from '../../components/coordinator/RequestDetailModal'
import { MetricCard } from '../../components/dashboard/MetricCard'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { distributionService } from '../../services/distributionService'
import { reliefService } from '../../services/reliefService'
import type { Distribution } from '../../types/distribution'
import type {
  ReliefRequest,
  RequestStatus,
  ResourceItemType,
  UrgencyLevel,
} from '../../types/relief'
import {
  RESOURCE_ITEM_OPTIONS,
  URGENCY_LEVEL_OPTIONS,
} from '../../types/relief'
import {
  applyEffectiveRequestStatuses,
  getEffectiveRequestState,
} from '../../utils/allocationLedger'
import {
  DEFAULT_REQUEST_FILTERS,
  filterAndSortRequests,
} from '../../utils/coordinatorFilters'
import type {
  RequestFilterState,
  RequestSortOption,
} from '../../utils/coordinatorFilters'
import {
  DISTRIBUTION_STATUS_BADGE,
  DISTRIBUTION_STATUS_LABEL,
  ITEM_LABEL_BY_TYPE,
  REQUEST_STATUS_BADGE,
  REQUEST_STATUS_LABEL,
  URGENCY_BADGE_VARIANT,
  URGENCY_LABEL,
} from '../../utils/coordinatorLabels'
import { formatDisplayDate, formatDisplayDateTime } from '../../utils/formatDate'

const STATUS_FILTER_OPTIONS: readonly RequestStatus[] = [
  'submitted',
  'in_review',
  'approved',
  'dispatched',
  'completed',
  'cancelled',
]

export function RequestsPage() {
  const filterIdPrefix = useId()

  const [requests, setRequests] = useState<ReliefRequest[] | null>(null)
  const [distributions, setDistributions] = useState<Distribution[]>([])
  const [lastRefreshedAt, setLastRefreshedAt] = useState<string | null>(null)
  const [isInitialLoading, setIsInitialLoading] = useState(true)
  const [isRefreshing, setIsRefreshing] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)

  const [filters, setFilters] = useState<RequestFilterState>(
    DEFAULT_REQUEST_FILTERS,
  )

  const [selectedRequestId, setSelectedRequestId] = useState<string | null>(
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
      reliefService.getReliefRequests(),
      distributionService.getDistributions(),
    ])
      .then(([records, distRecords]) => {
        if (!mountedRef.current || currentSeq !== sequenceRef.current) {
          return
        }
        setRequests(records)
        setDistributions(distRecords)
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
            : 'Unable to retrieve relief requests from demonstration storage.',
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
      const [records, distRecords] = await Promise.all([
        reliefService.getReliefRequests(),
        distributionService.getDistributions(),
      ])
      if (!mountedRef.current || currentSeq !== sequenceRef.current) {
        return
      }
      setRequests(records)
      setDistributions(distRecords)
      setLastRefreshedAt(new Date().toISOString())
      setLoadError(null)
    } catch (error) {
      if (!mountedRef.current || currentSeq !== sequenceRef.current) {
        return
      }
      setLoadError(
        error instanceof Error
          ? error.message
          : 'Unable to refresh relief requests from demonstration storage.',
      )
    } finally {
      inFlightRef.current = false
      if (mountedRef.current && currentSeq === sequenceRef.current) {
        setIsInitialLoading(false)
        setIsRefreshing(false)
      }
    }
  }

  async function handleUpdateStatus(id: string, nextStatus: RequestStatus) {
    if (isUpdatingStatus) {
      return
    }

    setIsUpdatingStatus(true)
    setUpdateError(null)
    setUpdateSuccess(null)

    try {
      const updated = await reliefService.updateReliefRequestStatus(
        id,
        nextStatus,
      )
      if (!mountedRef.current) {
        return
      }
      setRequests((prev) =>
        prev
          ? prev.map((item) => (item.id === updated.id ? updated : item))
          : prev,
      )
      setUpdateSuccess(
        `Request ${updated.id} status updated to ${REQUEST_STATUS_LABEL[updated.status]}.`,
      )
    } catch (error) {
      if (!mountedRef.current) {
        return
      }
      setUpdateError(
        error instanceof Error
          ? error.message
          : 'Unable to update relief request status.',
      )
    } finally {
      if (mountedRef.current) {
        setIsUpdatingStatus(false)
      }
    }
  }

  const effectiveRequests = useMemo(() => {
    if (!requests) {
      return null
    }
    return applyEffectiveRequestStatuses(requests, distributions)
  }, [requests, distributions])

  const filteredRequests = useMemo(() => {
    if (!effectiveRequests) {
      return []
    }
    return filterAndSortRequests(effectiveRequests, filters)
  }, [effectiveRequests, filters])

  const selectedRequest = useMemo(() => {
    if (!effectiveRequests || !selectedRequestId) {
      return null
    }
    return effectiveRequests.find((item) => item.id === selectedRequestId) ?? null
  }, [effectiveRequests, selectedRequestId])

  const activeDistByRequestId = useMemo(() => {
    const map = new Map<string, Distribution>()
    for (const dist of distributions) {
      if (dist.status !== 'cancelled') {
        map.set(dist.request_id, dist)
      }
    }
    return map
  }, [distributions])

  const metrics = useMemo(() => {
    const list = effectiveRequests ?? []
    const openActive = list.filter(
      (item) =>
        item.status !== 'completed' &&
        item.status !== 'cancelled' &&
        item.status !== 'dispatched',
    )
    const highAndCritical = openActive.filter(
      (item) => item.urgency === 'critical' || item.urgency === 'high',
    )
    const peopleInActive = openActive.reduce(
      (sum, item) => sum + item.people_count,
      0,
    )

    return {
      totalStored: list.length,
      openActiveCount: openActive.length,
      highAndCriticalCount: highAndCritical.length,
      peopleInActive,
    }
  }, [effectiveRequests])

  const hasActiveFilters =
    filters.search.trim().length > 0 ||
    filters.status !== 'all' ||
    filters.urgency !== 'all' ||
    filters.resourceType !== 'all' ||
    filters.sortBy !== 'newest'

  function handleOpenDetails(requestId: string) {
    setUpdateError(null)
    setUpdateSuccess(null)
    setSelectedRequestId(requestId)
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <section
        aria-labelledby="requests-management-heading"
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
            id="requests-management-heading"
            className="text-2xl font-bold tracking-tight text-navy sm:text-3xl"
          >
            Relief Requests Management
          </h1>
          <p className="max-w-3xl text-sm leading-relaxed text-muted">
            Review incoming demonstration relief requests, inspect requester
            needs, and advance human-verified statuses. Dispatch and completion
            workflows are reserved for Phase 5G.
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
      {isInitialLoading && !requests ? (
        <Card
          tone="surface"
          padding="lg"
          role="status"
          aria-live="polite"
          className="text-center"
        >
          <p className="text-sm font-semibold text-navy">
            Loading demonstration relief requests...
          </p>
        </Card>
      ) : null}

      {/* Initial retrieval error */}
      {!isInitialLoading && !requests && loadError ? (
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
                  Unable to load relief requests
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
      {requests && loadError ? (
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
                Refresh failed — displaying previously loaded requests.{' '}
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

      {/* Page status feedback outside modal */}
      {updateSuccess && !selectedRequest ? (
        <div
          role="status"
          aria-live="polite"
          className="rounded-control border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900"
        >
          {updateSuccess}
        </div>
      ) : null}

      {requests ? (
        <>
          {/* Summary metrics */}
          <section aria-label="Request summary metrics">
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <MetricCard
                label="Total Stored Requests"
                value={metrics.totalStored}
                helperText="All synthetic request records in browser storage."
                icon={ClipboardList}
                accent="navy"
              />
              <MetricCard
                label="Open Active Requests"
                value={metrics.openActiveCount}
                helperText="Submitted, in review, or approved (not cancelled)."
                icon={ClipboardList}
                accent="orange"
              />
              <MetricCard
                label="Critical & High (Active)"
                value={metrics.highAndCriticalCount}
                helperText="Self-reported urgency (not AI assessed)."
                icon={AlertTriangle}
                accent="danger"
              />
              <MetricCard
                label="People in Active Requests"
                value={metrics.peopleInActive}
                helperText="Total people represented in open requests."
                icon={Users}
                accent="emerald"
              />
            </div>
          </section>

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
                    placeholder="Reference, requester, city, or locality..."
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
                      status: event.target.value as RequestStatus | 'all',
                    }))
                  }
                  className="w-full rounded-control border border-border bg-surface px-3 py-2 text-sm text-navy focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
                >
                  <option value="all">All statuses</option>
                  {STATUS_FILTER_OPTIONS.map((status) => (
                    <option key={status} value={status}>
                      {REQUEST_STATUS_LABEL[status]}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5 lg:col-span-2">
                <label
                  htmlFor={`${filterIdPrefix}-urgency`}
                  className="block text-xs font-semibold tracking-wide text-muted uppercase"
                >
                  Urgency
                </label>
                <select
                  id={`${filterIdPrefix}-urgency`}
                  value={filters.urgency}
                  onChange={(event) =>
                    setFilters((prev) => ({
                      ...prev,
                      urgency: event.target.value as UrgencyLevel | 'all',
                    }))
                  }
                  className="w-full rounded-control border border-border bg-surface px-3 py-2 text-sm text-navy focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
                >
                  <option value="all">All urgencies</option>
                  {URGENCY_LEVEL_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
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
                  htmlFor={`${filterIdPrefix}-sort`}
                  className="block text-xs font-semibold tracking-wide text-muted uppercase"
                >
                  Sort By
                </label>
                <select
                  id={`${filterIdPrefix}-sort`}
                  value={filters.sortBy}
                  onChange={(event) =>
                    setFilters((prev) => ({
                      ...prev,
                      sortBy: event.target.value as RequestSortOption,
                    }))
                  }
                  className="w-full rounded-control border border-border bg-surface px-3 py-2 text-sm text-navy focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
                >
                  <option value="newest">Newest first</option>
                  <option value="oldest">Oldest first</option>
                  <option value="urgency">Urgency (Critical → Low)</option>
                </select>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3">
              <p className="text-xs font-medium text-muted">
                Showing{' '}
                <span className="font-semibold text-navy tabular-nums">
                  {filteredRequests.length}
                </span>{' '}
                of{' '}
                <span className="font-semibold text-navy tabular-nums">
                  {requests.length}
                </span>{' '}
                requests
              </p>

              <Button
                variant="outline"
                size="sm"
                disabled={!hasActiveFilters}
                onClick={() => setFilters(DEFAULT_REQUEST_FILTERS)}
              >
                Clear Filters
              </Button>
            </div>
          </Card>

          {/* Empty dataset vs No filter matches vs Listing */}
          {requests.length === 0 ? (
            <Card tone="surface" padding="lg" role="status">
              <div className="flex flex-col items-center gap-3 text-center">
                <Info
                  className="h-6 w-6 text-primary-hover"
                  aria-hidden="true"
                />
                <h2 className="text-base font-semibold text-navy">
                  No demonstration relief requests stored yet
                </h2>
                <p className="max-w-md text-sm text-muted">
                  Submit a synthetic request on the public Request Relief page
                  to test coordinator review and status transitions.
                </p>
                <Link
                  to="/request-relief"
                  className="inline-flex items-center rounded-control bg-primary px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-primary-hover"
                >
                  Create Demo Request
                </Link>
              </div>
            </Card>
          ) : filteredRequests.length === 0 ? (
            <Card tone="surface" padding="lg" role="status">
              <div className="flex flex-col items-center gap-3 text-center">
                <h2 className="text-base font-semibold text-navy">
                  No requests match your current search or filters
                </h2>
                <p className="text-sm text-muted">
                  Try clearing filters or broadening your search term.
                </p>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setFilters(DEFAULT_REQUEST_FILTERS)}
                >
                  Clear Filters
                </Button>
              </div>
            </Card>
          ) : (
            <Card tone="surface" className="space-y-4">
              {/* Mobile cards */}
              <ul className="space-y-3 md:hidden">
                {filteredRequests.map((request) => (
                  <li
                    key={request.id}
                    className="space-y-3 rounded-control border border-border bg-dashboard/60 p-4"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-semibold break-words text-navy">
                          {request.requester_name}
                        </p>
                        <p className="break-all font-mono text-[11px] text-muted">
                          {request.id}
                        </p>
                      </div>
                      <Badge variant={REQUEST_STATUS_BADGE[request.status]}>
                        {REQUEST_STATUS_LABEL[request.status]}
                      </Badge>
                    </div>

                    <dl className="grid grid-cols-2 gap-2 text-xs">
                      <div>
                        <dt className="text-muted">Location</dt>
                        <dd className="font-medium text-navy">
                          {request.locality}, {request.city}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-muted">People</dt>
                        <dd className="font-semibold text-navy tabular-nums">
                          {request.people_count}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-muted">Self-Reported Urgency</dt>
                        <dd className="mt-0.5">
                          <Badge variant={URGENCY_BADGE_VARIANT[request.urgency]}>
                            {URGENCY_LABEL[request.urgency]}
                          </Badge>
                        </dd>
                      </div>
                      <div>
                        <dt className="text-muted">Created</dt>
                        <dd className="font-medium text-navy">
                          {formatDisplayDate(request.created_at)}
                        </dd>
                      </div>
                    </dl>

                    <div className="text-xs text-slate-700">
                      <span className="font-medium text-muted">Items: </span>
                      {request.items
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
                      onClick={() => handleOpenDetails(request.id)}
                    >
                      View Details
                    </Button>
                  </li>
                ))}
              </ul>

              {/* Desktop table */}
              <div className="hidden md:block">
                <table className="w-full table-fixed border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-border text-xs font-semibold tracking-wide text-muted uppercase">
                      <th className="w-[15%] py-2.5 pr-3">Reference</th>
                      <th className="w-[18%] py-2.5 pr-3">Requester</th>
                      <th className="w-[16%] py-2.5 pr-3">Location</th>
                      <th className="w-[18%] py-2.5 pr-3">Resources</th>
                      <th className="w-[7%] py-2.5 pr-3">People</th>
                      <th className="w-[9%] py-2.5 pr-3">Urgency</th>
                      <th className="w-[9%] py-2.5 pr-3">Status</th>
                      <th className="w-[8%] py-2.5 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {filteredRequests.map((request) => (
                      <tr key={request.id} className="align-top">
                        <td className="py-3 pr-3">
                          <p className="font-mono text-xs break-all text-muted">
                            {request.id}
                          </p>
                          <p className="mt-1 text-[11px] text-muted">
                            {formatDisplayDate(request.created_at)}
                          </p>
                        </td>
                        <td className="py-3 pr-3 font-medium break-words text-navy">
                          {request.requester_name}
                        </td>
                        <td className="py-3 pr-3 break-words text-slate-700">
                          {request.locality}, {request.city}
                        </td>
                        <td className="py-3 pr-3 text-xs text-slate-700">
                          {request.items
                            .map(
                              (item) =>
                                `${ITEM_LABEL_BY_TYPE[item.item_type]} ×${item.quantity}`,
                            )
                            .join(', ')}
                        </td>
                        <td className="py-3 pr-3 font-semibold text-navy tabular-nums">
                          {request.people_count}
                        </td>
                        <td className="py-3 pr-3">
                          <Badge variant={URGENCY_BADGE_VARIANT[request.urgency]}>
                            {URGENCY_LABEL[request.urgency]}
                          </Badge>
                        </td>
                        <td className="py-3 pr-3">
                          <div className="flex flex-col items-start gap-1">
                            <Badge variant={REQUEST_STATUS_BADGE[request.status]}>
                              {REQUEST_STATUS_LABEL[request.status]}
                            </Badge>
                            {(() => {
                              const state = getEffectiveRequestState(
                                request,
                                distributions,
                              )
                              if (
                                state.activeDistribution?.status === 'allocated'
                              ) {
                                return (
                                  <Badge
                                    variant={
                                      DISTRIBUTION_STATUS_BADGE['allocated']
                                    }
                                  >
                                    {DISTRIBUTION_STATUS_LABEL['allocated']}
                                  </Badge>
                                )
                              }
                              return null
                            })()}
                          </div>
                        </td>
                        <td className="py-3 text-right">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => handleOpenDetails(request.id)}
                          >
                            Details
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}
        </>
      ) : null}

      <RequestDetailModal
        request={selectedRequest}
        activeDistribution={
          selectedRequest
            ? (activeDistByRequestId.get(selectedRequest.id) ?? null)
            : null
        }
        isUpdating={isUpdatingStatus}
        updateError={updateError}
        updateSuccess={updateSuccess}
        onClose={() => {
          setSelectedRequestId(null)
          setUpdateError(null)
        }}
        onUpdateStatus={handleUpdateStatus}
      />
    </div>
  )
}
