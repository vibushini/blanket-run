import { AlertTriangle, ArrowRight, ShieldAlert } from 'lucide-react'
import { Link } from 'react-router-dom'
import { ReliefRequestForm } from '../../components/relief/ReliefRequestForm'
import { Badge } from '../../components/ui/Badge'
import { Card } from '../../components/ui/Card'
import { IS_PUBLIC_SANDBOX } from '../../config/publicDemo'

export function RequestReliefPage() {
  return (
    <div className="space-y-8">
      {/* Page Heading & Demo Notice */}
      <section aria-labelledby="request-relief-heading" className="space-y-4">
        <div className="flex flex-wrap items-center gap-2.5">
          <Badge
            variant="warning"
            className="border-orange-300 bg-orange-100 text-orange-900"
          >
            Demo Mode • Hackathon Prototype
          </Badge>
          <Badge variant="neutral">Synthetic Demo Data Only</Badge>
        </div>

        <h1
          id="request-relief-heading"
          className="text-3xl font-bold tracking-tight text-navy sm:text-4xl"
        >
          Request Winter Relief
        </h1>

        <p className="max-w-3xl text-base leading-relaxed text-slate-700">
          Submit a synthetic winter relief request to demonstrate how
          individuals, families, and outreach groups specify blanket and
          cold-weather gear needs in Blanket Run.
        </p>

        <Card tone="surface" className="border-red-200 bg-red-50/70">
          <div className="flex items-start gap-3">
            <ShieldAlert
              className="mt-0.5 h-5 w-5 shrink-0 text-danger"
              aria-hidden="true"
            />
            <div className="space-y-1 text-sm text-slate-800">
              <p className="font-semibold text-navy">
                Do not enter real personal or sensitive information
              </p>
              <p className="leading-relaxed">
                This hackathon prototype does not connect to an emergency
                response service or encrypted backend. Never submit real full
                names, exact street addresses, GPS coordinates, government IDs,
                phone numbers, or personal email addresses.
              </p>
            </div>
          </div>
        </Card>
      </section>

      {/* Two-Column Form & Supporting Guidance */}
      <div className="grid gap-8 lg:grid-cols-12 lg:items-start">
        <div className="lg:col-span-8">
          <ReliefRequestForm />
        </div>

        <aside
          aria-label="Relief request guidance"
          className="space-y-4 lg:sticky lg:top-24 lg:col-span-4"
        >
          <Card tone="surface" className="space-y-3">
            <h2 className="text-base font-semibold text-navy">
              What happens after submission?
            </h2>
            <ul className="space-y-2.5 text-sm leading-relaxed text-slate-700">
              <li>
                • Your synthetic request is saved to{' '}
                {IS_PUBLIC_SANDBOX
                  ? 'your private, temporary sandbox on the FastAPI/SQLite backend'
                  : 'the local FastAPI/SQLite backend'}{' '}
                with an initial{' '}
                <span className="font-mono text-xs font-semibold text-navy">
                  submitted
                </span>{' '}
                status.
              </li>
              <li>
                • Submitted requests enter the coordinator workflow for review,
                deterministic matching, human approval, and distribution.
              </li>
              <li>
                • Local demonstration prototype only — no authentication or
                automated emergency dispatch.
              </li>
            </ul>
          </Card>

          <Card tone="surface" className="space-y-3">
            <div className="flex items-center gap-2 text-amber-800">
              <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <h2 className="text-sm font-semibold text-navy">
                About Urgency &amp; Availability
              </h2>
            </div>
            <p className="text-sm leading-relaxed text-muted">
              Selecting an urgency level records your self-reported need. It is
              not an automated AI priority score and does not guarantee relief
              availability or delivery timing.
            </p>
          </Card>

          <Card tone="surface" className="space-y-3">
            <h2 className="text-base font-semibold text-navy">
              Need more context?
            </h2>
            <p className="text-sm leading-relaxed text-muted">
              Review the four-stage coordination workflow, responsible AI
              principles, and prototype boundaries.
            </p>
            <Link
              to="/how-it-works"
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-primary-hover transition-colors hover:text-navy"
            >
              <span>Read How It Works</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </Card>
        </aside>
      </div>
    </div>
  )
}
