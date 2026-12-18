import { Link } from 'react-router-dom'
import { PageScaffold } from '../../components/ui/PageScaffold'

export function DonatePage() {
  return (
    <PageScaffold
      title="Donate Winter Resources"
      description="Pledge blankets, winter coats, thermal layers, or volunteer delivery capacity to support cold-weather relief efforts."
      badgeLabel="Contribute Warmth"
      badgeVariant="success"
      tone="warm"
      purposeSummary="This page will enable donors and community organizations to pledge winter supplies, specify item quantities and condition, and coordinate drop-off or pickup logistics."
      plannedFocus={[
        'Resource pledge form for blankets, coats, and cold-weather kits',
        'Drop-off hub selection and availability windows',
        'Optional volunteer transport offer',
        'Pledge confirmation summary for donors',
      ]}
      actions={
        <Link
          to="/how-it-works"
          className="inline-flex items-center rounded-control border border-orange-300 bg-surface px-4 py-2 text-sm font-semibold text-navy transition-colors hover:bg-orange-50"
        >
          See How Donations Are Matched
        </Link>
      }
    />
  )
}
