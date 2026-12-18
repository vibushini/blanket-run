import { PageScaffold } from '../../components/ui/PageScaffold'

export function DistributionsPage() {
  return (
    <PageScaffold
      title="Distribution Tracking"
      description="Monitor active blanket runs, volunteer dispatch assignments, and delivery completion statuses."
      badgeLabel="Logistics & Dispatch"
      badgeVariant="info"
      tone="surface"
      purposeSummary="This module will track scheduled and in-transit relief deliveries from hub departure through verified handoff to recipients or shelters."
      plannedFocus={[
        'Active dispatch and volunteer assignment list',
        'Delivery milestone status updates',
        'Hub-to-destination route and handoff notes',
        'Completed distribution archive for accountability',
      ]}
    />
  )
}
