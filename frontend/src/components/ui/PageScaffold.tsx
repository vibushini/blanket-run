import type { ReactNode } from 'react'
import { Badge } from './Badge'
import { Card } from './Card'

export interface PageScaffoldProps {
  title: string
  description: string
  badgeLabel: string
  badgeVariant?: 'neutral' | 'success' | 'warning' | 'danger' | 'info'
  tone?: 'warm' | 'surface'
  purposeSummary: string
  plannedFocus?: readonly string[]
  actions?: ReactNode
}

export function PageScaffold({
  title,
  description,
  badgeLabel,
  badgeVariant = 'info',
  tone = 'surface',
  purposeSummary,
  plannedFocus = [],
  actions,
}: PageScaffoldProps) {
  return (
    <div className="space-y-6">
      <div className="space-y-3">
        <Badge variant={badgeVariant}>{badgeLabel}</Badge>
        <h1 className="text-2xl font-bold tracking-tight text-navy sm:text-3xl">
          {title}
        </h1>
        <p className="max-w-2xl text-sm text-muted sm:text-base">
          {description}
        </p>
        {actions ? (
          <div className="flex flex-wrap gap-3 pt-1">{actions}</div>
        ) : null}
      </div>

      <Card tone={tone} className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-navy">
            Module Scaffold
          </h2>
          <Badge variant="neutral">Feature Implementation Upcoming</Badge>
        </div>

        <p className="text-sm leading-relaxed text-slate-700">
          {purposeSummary}
        </p>

        {plannedFocus.length > 0 ? (
          <div className="border-t border-border/80 pt-4">
            <h3 className="text-xs font-semibold tracking-wider text-muted uppercase">
              Planned Scope for This Route
            </h3>
            <ul className="mt-2.5 grid gap-2 text-sm text-slate-700 sm:grid-cols-2">
              {plannedFocus.map((item) => (
                <li
                  key={item}
                  className="flex items-start gap-2 rounded-control border border-border/70 bg-surface/80 px-3 py-2"
                >
                  <span
                    className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-primary"
                    aria-hidden="true"
                  />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </Card>
    </div>
  )
}
