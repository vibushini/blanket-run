import { ArrowRight, PackageCheck, ShieldAlert } from 'lucide-react'
import { Link } from 'react-router-dom'
import { DonationForm } from '../../components/donation/DonationForm'
import { Badge } from '../../components/ui/Badge'
import { Card } from '../../components/ui/Card'
import { IS_PUBLIC_SANDBOX } from '../../config/publicDemo'

export function DonatePage() {
  return (
    <div className="space-y-8">
      {/* Page Heading & Privacy Notice */}
      <section aria-labelledby="donate-essentials-heading" className="space-y-4">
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
          id="donate-essentials-heading"
          className="text-3xl font-bold tracking-tight text-navy sm:text-4xl"
        >
          Donate Winter Essentials
        </h1>

        <p className="max-w-3xl text-base leading-relaxed text-slate-700">
          Submit a synthetic resource pledge to demonstrate how community
          donors, businesses, and local groups offer blankets, coats, and
          cold-weather gear within Blanket Run.
        </p>

        <Card tone="surface" className="border-red-200 bg-red-50/70">
          <div className="flex items-start gap-3">
            <ShieldAlert
              className="mt-0.5 h-5 w-5 shrink-0 text-danger"
              aria-hidden="true"
            />
            <div className="space-y-1 text-sm text-slate-800">
              <p className="font-semibold text-navy">
                Do not enter real personal, contact, or financial information
              </p>
              <p className="leading-relaxed">
                This hackathon prototype does not process monetary donations or
                connect to an encrypted backend. Never enter real names, exact
                residential addresses, phone numbers, email addresses, GPS
                coordinates, identification documents, or payment details.
              </p>
            </div>
          </div>
        </Card>
      </section>

      {/* Two-Column Donation Form & Supporting Guidance */}
      <div className="grid gap-8 lg:grid-cols-12 lg:items-start">
        <div className="lg:col-span-8">
          <DonationForm />
        </div>

        <aside
          aria-label="Donation guidance"
          className="space-y-4 lg:sticky lg:top-24 lg:col-span-4"
        >
          <Card tone="surface" className="space-y-3">
            <h2 className="text-base font-semibold text-navy">
              What happens after submission?
            </h2>
            <ul className="space-y-2.5 text-sm leading-relaxed text-slate-700">
              <li>
                • Your synthetic pledge is{' '}
                {IS_PUBLIC_SANDBOX
                  ? 'saved in your private, temporary server-side FastAPI/SQLite sandbox'
                  : 'saved to the local FastAPI/SQLite backend'}{' '}
                with an initial{' '}
                <span className="font-mono text-xs font-semibold text-navy">
                  pledged
                </span>{' '}
                status.
              </li>
              <li>
                • A pledged donation is not confirmed physical inventory and is
                not automatically marked as received, verified, or distributed.
              </li>
              <li>
                • Pledges route to the coordinator workflow for physical
                verification and hub intake.
              </li>
            </ul>
          </Card>

          <Card tone="surface" className="space-y-3">
            <div className="flex items-center gap-2 text-emerald-700">
              <PackageCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
              <h2 className="text-sm font-semibold text-navy">
                Condition &amp; Availability Guidance
              </h2>
            </div>
            <ul className="space-y-2 text-sm leading-relaxed text-muted">
              <li>
                • Only clean, intact, and usable winter essentials should be
                pledged.
              </li>
              <li>
                • Submit separate pledges when donating both new and gently used
                items.
              </li>
              <li>
                • Availability windows and handover preferences help future
                coordinators plan, but do not guarantee a scheduled pickup.
              </li>
            </ul>
          </Card>

          <Card tone="surface" className="space-y-3">
            <h2 className="text-base font-semibold text-navy">
              Explore the full workflow
            </h2>
            <p className="text-sm leading-relaxed text-muted">
              See how community pledges, requests, and human-reviewed
              coordination fit together.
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
