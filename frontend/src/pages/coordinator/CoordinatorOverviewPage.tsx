import { PageScaffold } from '../../components/ui/PageScaffold'

export function CoordinatorOverviewPage() {
  return (
    <PageScaffold
      title="Coordinator Dashboard Overview"
      description="Central operational workspace for monitoring winter relief requests, supply availability, AI-assisted recommendations, and active distributions."
      badgeLabel="Operations Overview"
      badgeVariant="info"
      tone="surface"
      purposeSummary="This overview page will aggregate live operational metrics, urgent freeze alerts, and prioritized coordinator actions once backend services are connected."
      plannedFocus={[
        'Summary cards for open requests, inventory health, and active runs',
        'Priority queue highlighting time-sensitive cold-weather needs',
        'Quick navigation into AI triage recommendations',
        'Recent operational activity feed',
      ]}
    />
  )
}
