import { ArrowRight, HeartHandshake } from 'lucide-react'
import { Link } from 'react-router-dom'
import { PageScaffold } from '../../components/ui/PageScaffold'

export function HomePage() {
  return (
    <PageScaffold
      title="Bringing Warmth. Connecting Communities."
      description="Blanket Run is an agentic AI-powered winter relief coordination platform built to connect winter shelter needs with local donations and volunteers."
      badgeLabel="Public Portal"
      badgeVariant="warning"
      tone="warm"
      purposeSummary="This landing page will introduce Blanket Run's winter relief mission and provide direct entry points for community members requesting warmth, donors contributing supplies, and volunteers joining local runs."
      plannedFocus={[
        'Primary calls to action for relief requests and resource donations',
        'Overview of community-led winter response workflow',
        'Accessible guidance on how supplies reach local hubs',
        'Entry points to learn how coordination works',
      ]}
      actions={
        <>
          <Link
            to="/request-relief"
            className="inline-flex items-center gap-2 rounded-control bg-primary px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            <HeartHandshake className="h-4 w-4" aria-hidden="true" />
            <span>Request Relief</span>
          </Link>
          <Link
            to="/donate"
            className="inline-flex items-center gap-2 rounded-control border border-orange-300 bg-surface px-4 py-2.5 text-sm font-semibold text-navy transition-colors hover:bg-orange-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            <span>Donate Resources</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </>
      }
    />
  )
}
