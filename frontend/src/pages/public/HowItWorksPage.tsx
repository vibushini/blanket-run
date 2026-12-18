import { Link } from 'react-router-dom'
import { PageScaffold } from '../../components/ui/PageScaffold'

export function HowItWorksPage() {
  return (
    <PageScaffold
      title="How Blanket Run Works"
      description="Understand how community relief requests, resource pledges, and agentic AI-assisted coordination come together during winter weather events."
      badgeLabel="Platform Guide"
      badgeVariant="info"
      tone="warm"
      purposeSummary="This informational page will walk visitors through each stage of the winter relief workflow—from submitting a need or pledge to coordinator-verified dispatch and delivery."
      plannedFocus={[
        'Step-by-step overview for requesters and donors',
        'Transparent explanation of human-in-the-loop AI triage',
        'Privacy and safety commitments for community submissions',
        'Frequently asked questions about winter supply coordination',
      ]}
      actions={
        <>
          <Link
            to="/request-relief"
            className="inline-flex items-center rounded-control bg-primary px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-primary-hover"
          >
            Request Relief
          </Link>
          <Link
            to="/donate"
            className="inline-flex items-center rounded-control border border-orange-300 bg-surface px-4 py-2 text-sm font-semibold text-navy transition-colors hover:bg-orange-50"
          >
            Donate Resources
          </Link>
        </>
      }
    />
  )
}
