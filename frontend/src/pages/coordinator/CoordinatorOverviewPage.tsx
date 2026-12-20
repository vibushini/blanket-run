import { useEffect, useRef, useState } from 'react'
import {
  AlertCircle,
  AlertTriangle,
  ClipboardList,
  HeartHandshake,
  Info,
  Layers,
  Package,
  RefreshCw,
  Users,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import { MetricCard } from '../../components/dashboard/MetricCard'
import { QuickNavigation } from '../../components/dashboard/QuickNavigation'
import { RecentDonations } from '../../components/dashboard/RecentDonations'
import { RecentRequests } from '../../components/dashboard/RecentRequests'
import { ResourceComparison } from '../../components/dashboard/ResourceComparison'
import { UrgencyBreakdown } from '../../components/dashboard/UrgencyBreakdown'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { dashboardService } from '../../services/dashboardService'
import type { DashboardSummary } from '../../types/dashboard'
import { formatDisplayDateTime } from '../../utils/formatDate'

export function CoordinatorOverviewPage() {
  const [summary, setSummary] = useState<DashboardSummary | null>(null)
  const [isInitialLoading, setIsInitialLoading] = useState(true)
  const [isRefreshing, setIsRefreshing] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)

  const mountedRef = useRef(true)
  const inFlightRef = useRef(false)
  const sequenceRef = useRef(0)

  useEffect(() => {
    mountedRef.current = true
    const currentSeq = ++sequenceRef.current
    inFlightRef.current = true

    dashboardService
      .getDashboardSummary()
      .then((nextSummary) => {
        if (!mountedRef.current || currentSeq !== sequenceRef.current) {
          return
        }
        setSummary(nextSummary)
        setLoadError(null)
      })
      .catch((error: unknown) => {
        if (!mountedRef.current || currentSeq !== sequenceRef.current) {
          return
        }
        const message =
          error instanceof Error
            ? error.message
            : 'Unable to retrieve demonstration records from local storage.'
        setLoadError(message)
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
      const nextSummary = await dashboardService.getDashboardSummary()
      if (!mountedRef.current || currentSeq !== sequenceRef.current) {
        return
      }
      setSummary(nextSummary)
      setLoadError(null)
    } catch (error) {
      if (!mountedRef.current || currentSeq !== sequenceRef.current) {
        return
      }
      const message =
        error instanceof Error
          ? error.message
          : 'Unable to retrieve demonstration records from local storage.'
      setLoadError(message)
    } finally {
      inFlightRef.current = false
      if (mountedRef.current && currentSeq === sequenceRef.current) {
        setIsInitialLoading(false)
        setIsRefreshing(false)
      }
    }
  }

  const isEmptyDataset =
    summary !== null &&
    summary.kpis.totalStoredRequests === 0 &&
    summary.kpis.totalStoredDonations === 0

  return (
    <div className="space-y-6">
      {/* Header & Refresh Controls */}
      <section
        aria-labelledby="coordinator-overview-heading"
        className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start"
      >
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="info">Local Prototype • FastAPI + SQLite</Badge>
            {summary ? (
              <span className="text-xs text-muted">
                Last refreshed:{' '}
                <time dateTime={summary.lastRefreshedAt}>
                  {formatDisplayDateTime(summary.lastRefreshedAt)}
                </time>
              </span>
            ) : null}
          </div>

          <h1
            id="coordinator-overview-heading"
            className="text-2xl font-bold tracking-tight text-navy sm:text-3xl"
          >
            Coordinator Overview
          </h1>
          <p className="max-w-3xl text-sm leading-relaxed text-muted">
            Operational overview aggregating local SQLite demonstration relief
            requests and donation pledges. Statistics are computed dynamically
            from stored records; backend, AWS, and AI services are not yet
            connected.
          </p>
        </div>

        <div className="shrink-0">
          <Button
            variant="outline"
            onClick={handleRefresh}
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

      {/* Initial Loading State */}
      {isInitialLoading && !summary ? (
        <Card
          tone="surface"
          padding="lg"
          role="status"
          aria-live="polite"
          className="text-center"
        >
          <p className="text-sm font-semibold text-navy">
            Loading demonstration dashboard data...
          </p>
          <p className="mt-1 text-xs text-muted">
            Retrieving stored relief requests and donation pledges from the
            service layer.
          </p>
        </Card>
      ) : null}

      {/* Initial Load Failure (No Data Available) */}
      {!isInitialLoading && !summary && loadError ? (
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
                  Unable to load coordinator overview
                </h2>
                <p className="text-sm text-slate-700">{loadError}</p>
              </div>
            </div>
            <Button variant="primary" size="sm" onClick={handleRefresh}>
              Retry
            </Button>
          </div>
        </Card>
      ) : null}

      {/* Refresh Failure with Retained Previous Data (Stale Data Warning) */}
      {summary && loadError ? (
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
              <div className="space-y-0.5 text-sm">
                <p className="font-semibold text-navy">
                  Refresh failed — showing previously loaded data
                </p>
                <p className="text-slate-700">
                  {loadError} Last successful refresh:{' '}
                  {formatDisplayDateTime(summary.lastRefreshedAt)}.
                </p>
              </div>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={handleRefresh}
              disabled={isRefreshing}
            >
              Retry Refresh
            </Button>
          </div>
        </Card>
      ) : null}

      {/* Dashboard Content when Summary Exists */}
      {summary ? (
        <>
          {/* Empty Dataset Notice */}
          {isEmptyDataset ? (
            <Card
              tone="surface"
              className="border-orange-200 bg-cream"
              role="status"
            >
              <div className="flex flex-col items-start justify-between gap-4 lg:flex-row lg:items-center">
                <div className="flex items-start gap-3">
                  <Info
                    className="mt-0.5 h-5 w-5 shrink-0 text-primary-hover"
                    aria-hidden="true"
                  />
                  <div className="space-y-1">
                    <h2 className="text-sm font-semibold text-navy">
                      No demonstration records stored in this browser yet
                    </h2>
                    <p className="text-sm text-slate-700">
                      Submit synthetic records via the public forms and click{' '}
                      <span className="font-semibold">Refresh Data</span> to
                      verify dynamic dashboard metrics.
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2.5">
                  <Link
                    to="/request-relief"
                    className="inline-flex items-center rounded-control bg-primary px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-primary-hover"
                  >
                    Create Demo Request
                  </Link>
                  <Link
                    to="/donate"
                    className="inline-flex items-center rounded-control border border-orange-300 bg-surface px-3.5 py-2 text-xs font-semibold text-navy transition-colors hover:bg-orange-50"
                  >
                    Create Demo Pledge
                  </Link>
                </div>
              </div>
            </Card>
          ) : null}

          {/* KPI Summary Cards */}
          <section aria-labelledby="kpi-heading" className="space-y-3">
            <h2 id="kpi-heading" className="sr-only">
              Key Operational Summary Metrics
            </h2>
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              <MetricCard
                label="Unallocated Active Requests"
                value={summary.kpis.activeReliefRequests}
                helperText={`Excludes allocated (${summary.kpis.allocatedReliefRequests}), dispatched, completed, and cancelled (${summary.kpis.totalStoredRequests} total).`}
                icon={ClipboardList}
                accent="navy"
              />
              <MetricCard
                label="People (Unallocated Demand)"
                value={summary.kpis.peopleRepresented}
                helperText="People represented by unallocated outstanding requests."
                icon={Users}
                accent="orange"
              />
              <MetricCard
                label="Unallocated Requested Units"
                value={summary.kpis.totalRequestedQuantity}
                helperText={`Unallocated demand (${summary.kpis.allocatedUnits} allocated, ${summary.kpis.dispatchedUnits} dispatched, ${summary.kpis.deliveredUnits} delivered).`}
                icon={Layers}
                accent="navy"
              />
              <MetricCard
                label="Active Donation Records"
                value={summary.kpis.activeDonationPledges}
                helperText={`Pledged, received, or verified records; excludes cancelled (${summary.kpis.totalStoredDonations} total).`}
                icon={Package}
                accent="emerald"
              />
              <MetricCard
                label="Unallocated Supply Units"
                value={summary.kpis.totalPledgedQuantity}
                helperText="Remaining unallocated verified, received, and pledged units."
                icon={HeartHandshake}
                accent="emerald"
              />
              <MetricCard
                label="Critical & High Urgency"
                value={summary.kpis.highAndCriticalRequests}
                helperText="Active requests with self-reported critical or high urgency (not AI assessed)."
                icon={AlertTriangle}
                accent="danger"
              />
            </div>
          </section>

          {/* Resource Demand vs Pledged Supply & Urgency Breakdown */}
          <section
            aria-label="Resource and urgency analytics"
            className="grid gap-6 lg:grid-cols-12"
          >
            <div className="lg:col-span-7">
              <ResourceComparison items={summary.resourceComparison} />
            </div>
            <div className="lg:col-span-5">
              <UrgencyBreakdown
                items={summary.urgencyBreakdown}
                totalActiveRequests={summary.kpis.activeReliefRequests}
              />
            </div>
          </section>

          {/* Recent Requests & Recent Donations */}
          <section aria-label="Recent demonstration records" className="space-y-6">
            <RecentRequests requests={summary.recentRequests} />
            <RecentDonations donations={summary.recentDonations} />
          </section>

          {/* Quick Navigation */}
          <section aria-label="Coordinator workspace navigation">
            <QuickNavigation />
          </section>
        </>
      ) : null}
    </div>
  )
}
