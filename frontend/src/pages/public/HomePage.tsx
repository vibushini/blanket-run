import type { LucideIcon } from 'lucide-react'
import {
  AlertTriangle,
  ArrowRight,
  Clock,
  Eye,
  HeartHandshake,
  Layers,
  MapPin,
  Package,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  UserCheck,
  Users,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import winterReliefHero from '../../assets/winter-relief-hero.svg'
import { ActionLink } from '../../components/public/ActionLink'
import { ClosingCtaSection } from '../../components/public/ClosingCtaSection'
import { CoordinationWorkflow } from '../../components/public/CoordinationWorkflow'
import { Badge } from '../../components/ui/Badge'
import { Card } from '../../components/ui/Card'

interface ProblemItem {
  title: string
  description: string
  icon: LucideIcon
}

interface AiCapability {
  title: string
  description: string
  icon: LucideIcon
}

interface ParticipationRole {
  role: string
  description: string
  ctaLabel: string
  to: string
  icon: LucideIcon
  badgeText?: string
}

const PROBLEM_ITEMS: readonly ProblemItem[] = [
  {
    title: 'Delayed identification of urgent winter relief needs',
    description:
      'During sudden cold snaps, requests from exposed households and neighborhood shelters can remain buried across disconnected phone calls, forms, and messages.',
    icon: Clock,
  },
  {
    title: 'Fragmented donation and supply information',
    description:
      'Available blankets, winter coats, and thermal kits are often tracked informally across separate volunteers and hubs, making supply visibility hard to maintain.',
    icon: Layers,
  },
  {
    title: 'Difficulty coordinating limited resources and last-mile deliveries',
    description:
      'Without clear triage and routing context, coordinators struggle to match finite supplies with priority needs and schedule reliable last-mile runs.',
    icon: MapPin,
  },
]

const AI_CAPABILITIES: readonly AiCapability[] = [
  {
    title: 'Urgency assessment',
    description:
      'Intended to flag time-sensitive winter needs based on submitted household context and supply urgency indicators so critical requests surface first.',
    icon: AlertTriangle,
  },
  {
    title: 'Resource matching',
    description:
      'Intended to propose practical pairings between requested winter items and nearby pledged inventory or hub stock.',
    icon: SlidersHorizontal,
  },
  {
    title: 'Explainable recommendations',
    description:
      'Designed to present clear reasoning behind every suggested match or priority score rather than opaque automated outputs.',
    icon: Eye,
  },
  {
    title: 'Human-in-the-loop approval',
    description:
      'Coordinators review, adjust, or reject recommendations before any dispatch happens—AI assists humans and never independently decides who receives relief.',
    icon: UserCheck,
  },
]

const PARTICIPATION_ROLES: readonly ParticipationRole[] = [
  {
    role: 'People requesting relief',
    description:
      'Individuals, families, or community outreach partners seeking blankets, winter coats, and essential cold-weather warmth.',
    ctaLabel: 'Go to Request Relief',
    to: '/request-relief',
    icon: HeartHandshake,
  },
  {
    role: 'Donors contributing winter resources',
    description:
      'Neighbors and local groups ready to pledge clean blankets, thermal layers, or supply drop-offs for winter relief runs.',
    ctaLabel: 'Go to Donate Resources',
    to: '/donate',
    icon: Package,
  },
  {
    role: 'Relief coordinators managing operations',
    description:
      'Operations volunteers reviewing needs, checking supply capacity, evaluating AI recommendations, and tracking dispatches.',
    ctaLabel: 'Open Coordinator Demo',
    to: '/coordinator',
    icon: Users,
    badgeText: 'Development / Demo Access (No Auth)',
  },
]

export function HomePage() {
  return (
    <div className="space-y-14 sm:space-y-20">
      {/* A. Hero Section */}
      <section aria-labelledby="hero-heading" className="pt-2 sm:pt-4">
        <div className="grid items-center gap-8 lg:grid-cols-12 lg:gap-10">
          <div className="space-y-6 lg:col-span-7">
            <Badge
              variant="warning"
              className="border-orange-300 bg-orange-100 px-3 py-1 text-orange-900"
            >
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              <span>AI-Assisted Winter Relief</span>
            </Badge>

            <h1
              id="hero-heading"
              className="text-3xl font-bold tracking-tight text-navy sm:text-4xl lg:text-5xl lg:leading-[1.12]"
            >
              Bringing warmth where it&apos;s needed most.
            </h1>

            <p className="max-w-2xl text-base leading-relaxed text-slate-700 sm:text-lg">
              Blanket Run connects people needing winter essentials with local
              donors and coordinated relief operations—pairing compassionate
              community support with structured, human-led triage.
            </p>

            <div className="flex flex-col gap-3 pt-1 sm:flex-row sm:flex-wrap">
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

          <div className="lg:col-span-5">
            <div className="mx-auto max-w-md lg:max-w-none">
              <img
                src={winterReliefHero}
                alt="Illustration showing winter blankets, a local shelter hub, and coordinated community relief delivery"
                className="h-auto w-full rounded-2xl shadow-card"
              />
            </div>
          </div>
        </div>
      </section>

      {/* B. Problem Section */}
      <section aria-labelledby="problem-heading" className="space-y-6">
        <div className="max-w-2xl space-y-2">
          <p className="text-xs font-semibold tracking-wider text-primary-hover uppercase">
            Why Coordination Matters
          </p>
          <h2
            id="problem-heading"
            className="text-2xl font-bold tracking-tight text-navy sm:text-3xl"
          >
            Closing the gap between winter needs and community resources
          </h2>
          <p className="text-sm leading-relaxed text-muted sm:text-base">
            Cold-weather outreach often depends on goodwill across scattered
            channels. Blanket Run is designed to address three recurring
            operational bottlenecks.
          </p>
        </div>

        <div className="grid gap-4 md:grid-cols-3">
          {PROBLEM_ITEMS.map((item) => {
            const Icon = item.icon
            return (
              <Card key={item.title} tone="surface" className="space-y-3">
                <div className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-orange-200 bg-cream text-primary-hover">
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </div>
                <h3 className="text-base font-semibold leading-snug text-navy">
                  {item.title}
                </h3>
                <p className="text-sm leading-relaxed text-muted">
                  {item.description}
                </p>
              </Card>
            )
          })}
        </div>
      </section>

      {/* C. How Blanket Run Works */}
      <section aria-labelledby="workflow-heading" className="space-y-6">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div className="max-w-2xl space-y-2">
            <p className="text-xs font-semibold tracking-wider text-primary-hover uppercase">
              Coordination Workflow
            </p>
            <h2
              id="workflow-heading"
              className="text-2xl font-bold tracking-tight text-navy sm:text-3xl"
            >
              How Blanket Run works
            </h2>
            <p className="text-sm leading-relaxed text-muted sm:text-base">
              A four-stage workflow designed to turn community requests and
              pledged supplies into accountable deliveries.
            </p>
          </div>

          <Link
            to="/how-it-works"
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-primary-hover transition-colors hover:text-navy"
          >
            <span>Explore the full workflow</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>

        <CoordinationWorkflow variant="compact" />
      </section>

      {/* D. Agentic AI Capabilities */}
      <section
        aria-labelledby="ai-capabilities-heading"
        className="rounded-2xl border border-slate-800 bg-navy px-5 py-8 text-white shadow-elevated sm:px-8 sm:py-10"
      >
        <div className="space-y-8">
          <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
            <div className="max-w-2xl space-y-2.5">
              <div className="inline-flex items-center gap-2 rounded-pill border border-orange-400/40 bg-orange-500/15 px-3 py-1 text-xs font-semibold text-orange-200">
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Intended Agentic AI Capabilities</span>
              </div>
              <h2
                id="ai-capabilities-heading"
                className="text-2xl font-bold tracking-tight text-white sm:text-3xl"
              >
                Decision support built around human coordinators
              </h2>
              <p className="text-sm leading-relaxed text-slate-300 sm:text-base">
                Blanket Run&apos;s planned agentic AI layer is designed to
                assist coordinators—never to independently decide who receives
                relief. Deterministic matching and human-in-the-loop approval
                run against local SQLite inventory, with optional AWS Strands
                Agents SDK + local Ollama advisory support.
              </p>
            </div>

            <span className="inline-flex w-fit items-center rounded-pill border border-slate-700 bg-slate-800/80 px-3 py-1 text-xs font-medium text-slate-200">
              Local-first Full-stack Prototype
            </span>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            {AI_CAPABILITIES.map((capability) => {
              const Icon = capability.icon
              return (
                <div
                  key={capability.title}
                  className="rounded-card border border-slate-800 bg-slate-900/80 p-5"
                >
                  <div className="flex items-start gap-3.5">
                    <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-orange-400/30 bg-orange-500/15 text-orange-300">
                      <Icon className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <div className="space-y-1.5">
                      <h3 className="text-base font-semibold text-white">
                        {capability.title}
                      </h3>
                      <p className="text-sm leading-relaxed text-slate-300">
                        {capability.description}
                      </p>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      </section>

      {/* E. Community Participation */}
      <section aria-labelledby="participation-heading" className="space-y-6">
        <div className="max-w-2xl space-y-2">
          <p className="text-xs font-semibold tracking-wider text-primary-hover uppercase">
            Get Involved
          </p>
          <h2
            id="participation-heading"
            className="text-2xl font-bold tracking-tight text-navy sm:text-3xl"
          >
            Built for everyone taking part in winter relief
          </h2>
          <p className="text-sm leading-relaxed text-muted sm:text-base">
            Explore the dedicated entry points for community members, donors,
            and relief coordinators.
          </p>
        </div>

        <div className="grid gap-4 md:grid-cols-3">
          {PARTICIPATION_ROLES.map((item) => {
            const Icon = item.icon
            return (
              <Card
                key={item.role}
                tone="surface"
                className="flex flex-col justify-between gap-5"
              >
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-orange-200 bg-cream text-primary-hover">
                      <Icon className="h-5 w-5" aria-hidden="true" />
                    </span>
                    {item.badgeText ? (
                      <Badge variant="neutral">{item.badgeText}</Badge>
                    ) : null}
                  </div>

                  <h3 className="text-lg font-semibold text-navy">
                    {item.role}
                  </h3>
                  <p className="text-sm leading-relaxed text-muted">
                    {item.description}
                  </p>
                </div>

                <div>
                  <Link
                    to={item.to}
                    className="inline-flex items-center gap-1.5 text-sm font-semibold text-primary-hover transition-colors hover:text-navy"
                  >
                    <span>{item.ctaLabel}</span>
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                </div>
              </Card>
            )
          })}
        </div>
      </section>

      {/* F. Final Call to Action */}
      <ClosingCtaSection />
    </div>
  )
}
