import { PageScaffold } from '../../components/ui/PageScaffold'

export function RequestsPage() {
  return (
    <PageScaffold
      title="Relief Requests"
      description="Review, filter, and triage incoming winter relief requests submitted by individuals and partner shelters."
      badgeLabel="Request Triage"
      badgeVariant="danger"
      tone="surface"
      purposeSummary="This module will display incoming community relief requests with urgency levels, requested supply quantities, and coordinator assignment controls."
      plannedFocus={[
        'Filterable request table by urgency, region, and status',
        'Detailed request inspection drawer or view',
        'Verification and status transition actions',
        'Matching requests to available hub inventory',
      ]}
    />
  )
}
