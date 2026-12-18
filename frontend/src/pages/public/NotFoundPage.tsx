import { ArrowLeft, Compass } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Badge } from '../../components/ui/Badge'
import { Card } from '../../components/ui/Card'

export function NotFoundPage() {
  return (
    <div className="mx-auto max-w-xl py-8 sm:py-12">
      <Card tone="surface" className="space-y-5 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-orange-200 bg-cream text-primary">
          <Compass className="h-6 w-6" aria-hidden="true" />
        </div>

        <div className="space-y-2">
          <Badge variant="warning">404 • Route Not Found</Badge>
          <h1 className="text-2xl font-bold tracking-tight text-navy sm:text-3xl">
            Page Not Found
          </h1>
          <p className="text-sm text-muted sm:text-base">
            The route you visited does not exist in Blanket Run. Use one of the
            links below to return to the public portal or coordinator workspace.
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          <Link
            to="/"
            className="inline-flex items-center gap-2 rounded-control bg-primary px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-primary-hover"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Return Home</span>
          </Link>
          <Link
            to="/coordinator"
            className="inline-flex items-center rounded-control border border-border bg-surface px-4 py-2.5 text-sm font-semibold text-navy transition-colors hover:bg-dashboard"
          >
            Coordinator Dashboard
          </Link>
        </div>
      </Card>
    </div>
  )
}
