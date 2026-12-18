import { Link } from 'react-router-dom'
import { PageScaffold } from '../../components/ui/PageScaffold'

export function RequestReliefPage() {
  return (
    <PageScaffold
      title="Request Winter Relief"
      description="Submit a request for blankets, thermal gear, or winter essentials for individuals, families, or community shelters."
      badgeLabel="Community Support"
      badgeVariant="danger"
      tone="warm"
      purposeSummary="This page will host an accessible intake flow allowing individuals or outreach partners to submit location, urgency, and winter supply needs for coordinator triage."
      plannedFocus={[
        'Accessible relief request intake form with clear validation',
        'Urgency and item-type selection for winter essentials',
        'Neighborhood or drop-off location specification',
        'Clear confirmation and follow-up guidance',
      ]}
      actions={
        <Link
          to="/how-it-works"
          className="inline-flex items-center rounded-control border border-orange-300 bg-surface px-4 py-2 text-sm font-semibold text-navy transition-colors hover:bg-orange-50"
        >
          Learn How Requests Are Prioritized
        </Link>
      }
    />
  )
}
