import type { LucideIcon } from 'lucide-react'
import { ClipboardEdit, Sparkles, Truck, UserCheck } from 'lucide-react'
import { Card } from '../ui/Card'

interface WorkflowStage {
  stepNumber: string
  title: string
  summary: string
  detail: string
  icon: LucideIcon
}

const WORKFLOW_STAGES: readonly WorkflowStage[] = [
  {
    stepNumber: '01',
    title: 'Submit relief needs or pledge resources',
    summary:
      'Individuals, outreach partners, and donors submit winter requests or pledge blankets and thermal gear.',
    detail:
      'Intake captures essential item categories, quantities, neighborhood context, and urgency indicators without unnecessary complexity.',
    icon: ClipboardEdit,
  },
  {
    stepNumber: '02',
    title: 'AI-assisted urgency assessment and resource matching',
    summary:
      'Agentic AI tools are designed to organize incoming requests and surface potential matches with available pledges.',
    detail:
      'Rather than acting autonomously, the system prepares structured priority cues and matching rationales for human review.',
    icon: Sparkles,
  },
  {
    stepNumber: '03',
    title: 'Human coordinator reviews and approves recommendations',
    summary:
      'Relief coordinators evaluate AI-generated suggestions, verify hub capacity, and approve dispatch plans.',
    detail:
      'Coordinators retain final authority to adjust quantities, reprioritize urgent cases, or override recommendations.',
    icon: UserCheck,
  },
  {
    stepNumber: '04',
    title: 'Relief supplies are dispatched and delivery status is tracked',
    summary:
      'Approved runs move into coordinated distribution with clear milestone tracking from pickup to handoff.',
    detail:
      'Coordinators monitor each dispatch stage to keep deliveries accountable and identify remaining gaps early.',
    icon: Truck,
  },
]

export interface CoordinationWorkflowProps {
  variant?: 'compact' | 'detailed'
}

export function CoordinationWorkflow({
  variant = 'compact',
}: CoordinationWorkflowProps) {
  return (
    <ol className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      {WORKFLOW_STAGES.map((stage) => {
        const Icon = stage.icon
        return (
          <li key={stage.stepNumber} className="flex">
            <Card
              tone="surface"
              className="flex w-full flex-col justify-between gap-4"
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-orange-200 bg-cream text-primary-hover">
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <span className="font-mono text-xs font-bold tracking-wider text-primary-hover">
                    STEP {stage.stepNumber}
                  </span>
                </div>

                <h3 className="text-base font-semibold leading-snug text-navy">
                  {stage.title}
                </h3>

                <p className="text-sm leading-relaxed text-muted">
                  {stage.summary}
                </p>

                {variant === 'detailed' ? (
                  <p className="border-t border-border pt-3 text-xs leading-relaxed text-slate-700">
                    {stage.detail}
                  </p>
                ) : null}
              </div>
            </Card>
          </li>
        )
      })}
    </ol>
  )
}
