import {
  AlertCircle,
  ChevronDown,
  GitCompareArrows,
  HeartHandshake,
  Lock,
  ShieldCheck,
  Sparkles,
  UserCheck,
} from 'lucide-react'
import { ActionLink } from '../../components/public/ActionLink'
import { ClosingCtaSection } from '../../components/public/ClosingCtaSection'
import { CoordinationWorkflow } from '../../components/public/CoordinationWorkflow'
import { Badge } from '../../components/ui/Badge'
import { Card } from '../../components/ui/Card'

interface FaqItem {
  question: string
  answer: string
}

const FAQ_ITEMS: readonly FaqItem[] = [
  {
    question: 'Is Blanket Run an emergency response service?',
    answer:
      'No. Blanket Run is a hackathon prototype built by team KV_sparkz to demonstrate winter relief coordination workflows. If someone is experiencing a life-threatening cold-weather emergency or medical crisis, contact local emergency services or municipal crisis lines immediately.',
  },
  {
    question: 'Are AI recommendations or AWS backend services live right now?',
    answer:
      'Not yet. The current frontend demonstrates the public interface, navigation structure, and coordinator portal layout while backend APIs, AI triage models, and live data persistence are still pending integration.',
  },
  {
    question: 'Does AI decide who receives blankets or winter supplies?',
    answer:
      'No. In the Blanket Run design, AI is strictly an assistive tool that summarizes needs, highlights potential urgency, and suggests matches with available inventory. Human coordinators review the rationale and retain final authority over every approval and dispatch.',
  },
  {
    question: 'Does submitting a request or pledge guarantee delivery or stock?',
    answer:
      'No. Because Blanket Run is a prototype platform reliant on community supply availability and volunteer coordination, it cannot guarantee resource availability, response times, or delivery completion.',
  },
  {
    question: 'How should I treat personal information on this prototype?',
    answer:
      'Because this is a hackathon prototype without production authentication or backend security controls enabled, do not enter sensitive personal, medical, or confidential data, and note that personal data security cannot be guaranteed in this preview.',
  },
]

export function HowItWorksPage() {
  return (
    <div className="space-y-12 sm:space-y-16">
      {/* Introductory Hero & Page Heading */}
      <section aria-labelledby="how-hero-heading" className="space-y-5">
        <div className="flex flex-wrap items-center gap-2.5">
          <Badge
            variant="warning"
            className="border-orange-300 bg-orange-100 text-orange-900"
          >
            Platform Workflow &amp; Guidance
          </Badge>
          <Badge variant="neutral">Hackathon Prototype</Badge>
        </div>

        <h1
          id="how-hero-heading"
          className="max-w-3xl text-3xl font-bold tracking-tight text-navy sm:text-4xl"
        >
          How Blanket Run coordinates winter relief from request to handoff
        </h1>

        <p className="max-w-3xl text-base leading-relaxed text-slate-700 sm:text-lg">
          Blanket Run is designed by team KV_sparkz to bring clarity to
          community winter relief—connecting incoming needs, pledged resources,
          and coordinator-led dispatch without replacing human judgment.
        </p>

        <div className="flex flex-col gap-3 pt-1 sm:flex-row sm:flex-wrap">
          <ActionLink to="/request-relief" variant="primary" size="md">
            <HeartHandshake className="h-4 w-4" aria-hidden="true" />
            <span>Request Relief</span>
          </ActionLink>
          <ActionLink to="/donate" variant="outline" size="md">
            <span>Donate Resources</span>
          </ActionLink>
        </div>
      </section>

      {/* Prototype & Emergency Notice */}
      <section aria-label="Prototype scope notice">
        <Card
          tone="surface"
          className="border-amber-200 bg-amber-50/70"
        >
          <div className="flex items-start gap-3.5">
            <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-amber-300 bg-surface text-amber-800">
              <AlertCircle className="h-5 w-5" aria-hidden="true" />
            </span>
            <div className="space-y-1">
              <h2 className="text-sm font-semibold text-navy sm:text-base">
                Hackathon Prototype Notice — Not an Emergency Response Service
              </h2>
              <p className="text-sm leading-relaxed text-slate-700">
                Blanket Run is an AWS hackathon prototype currently in frontend
                development. It is not an emergency dispatch service and does
                not guarantee supply delivery, response times, resource
                availability, or personal data security.
              </p>
            </div>
          </div>
        </Card>
      </section>

      {/* Detailed Four-Stage Workflow */}
      <section aria-labelledby="detailed-workflow-heading" className="space-y-6">
        <div className="max-w-2xl space-y-2">
          <p className="text-xs font-semibold tracking-wider text-primary-hover uppercase">
            End-to-End Flow
          </p>
          <h2
            id="detailed-workflow-heading"
            className="text-2xl font-bold tracking-tight text-navy sm:text-3xl"
          >
            Four-stage relief coordination workflow
          </h2>
          <p className="text-sm leading-relaxed text-muted sm:text-base">
            Each stage pairs clear community intake with structured
            human-in-the-loop review before supplies move.
          </p>
        </div>

        <CoordinationWorkflow variant="detailed" />
      </section>

      {/* Requests <-> Donations Connection & AI + Human Review */}
      <section
        aria-labelledby="coordination-mechanics-heading"
        className="space-y-6"
      >
        <div className="max-w-2xl space-y-2">
          <p className="text-xs font-semibold tracking-wider text-primary-hover uppercase">
            Coordination Mechanics
          </p>
          <h2
            id="coordination-mechanics-heading"
            className="text-2xl font-bold tracking-tight text-navy sm:text-3xl"
          >
            Connecting requests, AI decision support, and human approval
          </h2>
        </div>

        <div className="grid gap-4 lg:grid-cols-3">
          <Card tone="surface" className="space-y-3">
            <div className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-orange-200 bg-cream text-primary-hover">
              <GitCompareArrows className="h-5 w-5" aria-hidden="true" />
            </div>
            <h3 className="text-base font-semibold text-navy">
              How requests and donations connect
            </h3>
            <p className="text-sm leading-relaxed text-muted">
              Relief requests capture needed winter items, quantities, and
              neighborhood context, while donor pledges record available
              blankets, coats, and drop-off hubs. Blanket Run is structured to
              normalize both streams into one shared operational view so gaps
              and surpluses are visible side by side.
            </p>
          </Card>

          <Card tone="surface" className="space-y-3">
            <div className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-orange-200 bg-cream text-primary-hover">
              <Sparkles className="h-5 w-5" aria-hidden="true" />
            </div>
            <h3 className="text-base font-semibold text-navy">
              AI-assisted prioritization and matching
            </h3>
            <p className="text-sm leading-relaxed text-muted">
              Pending backend integration, the agentic AI layer is intended to
              evaluate submitted urgency cues, group nearby requests, and
              propose supply matches from available hub stock—accompanied by
              concise explanations for why a match was suggested.
            </p>
          </Card>

          <Card tone="surface" className="space-y-3">
            <div className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-orange-200 bg-cream text-primary-hover">
              <UserCheck className="h-5 w-5" aria-hidden="true" />
            </div>
            <h3 className="text-base font-semibold text-navy">
              Human coordinator review and approval
            </h3>
            <p className="text-sm leading-relaxed text-muted">
              Every AI-suggested priority or allocation waits in a coordinator
              queue. Human coordinators verify inventory counts, apply local
              knowledge, edit quantities or routes as needed, and explicitly
              approve or dismiss recommendations before dispatch begins.
            </p>
          </Card>
        </div>
      </section>

      {/* Privacy and Responsible AI Guidance */}
      <section
        aria-labelledby="responsible-ai-heading"
        className="rounded-2xl border border-slate-800 bg-navy px-5 py-8 text-white shadow-elevated sm:px-8 sm:py-10"
      >
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="space-y-3">
            <div className="inline-flex items-center gap-2 rounded-pill border border-orange-400/40 bg-orange-500/15 px-3 py-1 text-xs font-semibold text-orange-200">
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Responsible AI Design</span>
            </div>
            <h2
              id="responsible-ai-heading"
              className="text-2xl font-bold tracking-tight text-white"
            >
              Human oversight and transparent limits
            </h2>
            <p className="text-sm leading-relaxed text-slate-300">
              Automated systems should never act as a silent gatekeeper for
              essential warmth. Blanket Run separates AI recommendation
              generation from final approval so coordinators can inspect the
              reasoning and override any suggestion.
            </p>
          </div>

          <div className="rounded-card border border-slate-800 bg-slate-900/80 p-5 space-y-3">
            <div className="flex items-center gap-2.5 text-orange-300">
              <Lock className="h-4 w-4 shrink-0" aria-hidden="true" />
              <h3 className="text-base font-semibold text-white">
                Privacy &amp; Prototype Boundaries
              </h3>
            </div>
            <ul className="space-y-2 text-sm leading-relaxed text-slate-300">
              <li>
                • Designed to request only essential coordination details such
                as item needs and general neighborhood area.
              </li>
              <li>
                • Because this is a hackathon prototype, backend encryption,
                authenticated access controls, and data retention guarantees are
                not yet implemented.
              </li>
              <li>
                • Do not treat this preview as a guaranteed relief channel or
                secure store for sensitive personal information.
              </li>
            </ul>
          </div>
        </div>
      </section>

      {/* Frequently Asked Questions */}
      <section aria-labelledby="faq-heading" className="space-y-5">
        <div className="max-w-2xl space-y-2">
          <p className="text-xs font-semibold tracking-wider text-primary-hover uppercase">
            Questions &amp; Answers
          </p>
          <h2
            id="faq-heading"
            className="text-2xl font-bold tracking-tight text-navy sm:text-3xl"
          >
            Frequently asked questions
          </h2>
          <p className="text-sm text-muted sm:text-base">
            Clear answers on how the prototype works and what is currently
            supported.
          </p>
        </div>

        <div className="space-y-3">
          {FAQ_ITEMS.map((item) => (
            <details
              key={item.question}
              className="group rounded-card border border-border bg-surface shadow-card"
            >
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 px-5 py-4 text-left text-sm font-semibold text-navy transition-colors hover:bg-dashboard/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary sm:text-base [&::-webkit-details-marker]:hidden">
                <span>{item.question}</span>
                <ChevronDown
                  className="h-4 w-4 shrink-0 text-muted transition-transform group-open:rotate-180"
                  aria-hidden="true"
                />
              </summary>
              <div className="border-t border-border px-5 py-4 text-sm leading-relaxed text-slate-700">
                {item.answer}
              </div>
            </details>
          ))}
        </div>
      </section>

      {/* Final Calls to Action */}
      <ClosingCtaSection
        heading="Ready to explore Blanket Run?"
        description="Visit the upcoming Request Relief or Donate Resources pages, or continue reviewing the platform workflow."
      />
    </div>
  )
}
