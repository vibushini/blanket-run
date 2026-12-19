import { ArrowRight, HeartHandshake } from 'lucide-react'
import { Card } from '../ui/Card'
import { ActionLink } from './ActionLink'

export interface ClosingCtaSectionProps {
  heading?: string
  description?: string
}

export function ClosingCtaSection({
  heading = 'Help bring warmth to your community this winter.',
  description = 'Whether you need winter essentials for yourself or neighbors, or have blankets and cold-weather gear ready to share, Blanket Run helps connect every contribution to coordinated local relief.',
}: ClosingCtaSectionProps) {
  return (
    <section aria-labelledby="closing-cta-heading">
      <Card
        tone="surface"
        padding="lg"
        className="border-orange-200 bg-surface shadow-elevated"
      >
        <div className="flex flex-col items-start justify-between gap-6 lg:flex-row lg:items-center">
          <div className="max-w-2xl space-y-2.5">
            <p className="text-xs font-semibold tracking-wider text-primary-hover uppercase">
              Community Action
            </p>
            <h2
              id="closing-cta-heading"
              className="text-2xl font-bold tracking-tight text-navy sm:text-3xl"
            >
              {heading}
            </h2>
            <p className="text-sm leading-relaxed text-muted sm:text-base">
              {description}
            </p>
          </div>

          <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row">
            <ActionLink to="/request-relief" variant="primary" size="lg">
              <HeartHandshake className="h-4 w-4" aria-hidden="true" />
              <span>Request Relief</span>
            </ActionLink>
            <ActionLink to="/donate" variant="outline" size="lg">
              <span>Donate Resources</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </ActionLink>
          </div>
        </div>
      </Card>
    </section>
  )
}
