import { useState } from 'react'
import { Logo } from './components/brand/Logo'
import { Badge } from './components/ui/Badge'
import { Button } from './components/ui/Button'
import { Card } from './components/ui/Card'
import { Input } from './components/ui/Input'

interface PaletteSwatch {
  name: string
  token: string
  hex: string
  swatchClass: string
}

const PALETTE_SWATCHES: readonly PaletteSwatch[] = [
  {
    name: 'Primary Orange',
    token: '--color-primary',
    hex: '#EA580C',
    swatchClass: 'bg-primary',
  },
  {
    name: 'Midnight Navy',
    token: '--color-navy',
    hex: '#0F172A',
    swatchClass: 'bg-navy',
  },
  {
    name: 'Warm Cream',
    token: '--color-cream',
    hex: '#FFF7ED',
    swatchClass: 'bg-cream border border-orange-200',
  },
  {
    name: 'Dashboard Background',
    token: '--color-dashboard',
    hex: '#F8FAFC',
    swatchClass: 'bg-dashboard border border-border',
  },
  {
    name: 'White Surface',
    token: '--color-surface',
    hex: '#FFFFFF',
    swatchClass: 'bg-surface border border-border',
  },
  {
    name: 'Success Green',
    token: '--color-success',
    hex: '#059669',
    swatchClass: 'bg-success',
  },
  {
    name: 'Emergency Red',
    token: '--color-danger',
    hex: '#DC2626',
    swatchClass: 'bg-danger',
  },
  {
    name: 'Secondary Text',
    token: '--color-muted',
    hex: '#64748B',
    swatchClass: 'bg-muted',
  },
  {
    name: 'Border',
    token: '--color-border',
    hex: '#E2E8F0',
    swatchClass: 'bg-border',
  },
]

function App() {
  const [postalCode, setPostalCode] = useState('')
  const [contactEmail, setContactEmail] = useState('coordinator@example')

  const emailError =
    contactEmail.trim().length > 0 && !contactEmail.includes('.')
      ? 'Enter a valid email address including a domain (e.g. name@org.org).'
      : undefined

  return (
    <div className="min-h-screen bg-dashboard text-navy">
      <header className="border-b border-border bg-surface">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-4 sm:px-6">
          <Logo variant="full" theme="light" />
          <div className="flex flex-wrap items-center gap-2.5">
            <Badge variant="info">Design System Preview</Badge>
            <Badge variant="neutral">Phase 3 • Not Final App</Badge>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-8 px-4 py-8 sm:px-6">
        <section
          aria-labelledby="preview-intro-heading"
          className="rounded-card border border-border bg-surface p-5 shadow-card sm:p-6"
        >
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h1
                id="preview-intro-heading"
                className="text-xl font-bold tracking-tight text-navy sm:text-2xl"
              >
                Blanket Run Design System Preview
              </h1>
              <p className="mt-1 text-sm text-muted">
                Temporary Phase 3 preview demonstrating brand tokens, hybrid UI
                surfaces, and reusable primitives before feature implementation.
              </p>
            </div>
            <Badge variant="warning">Preview Only</Badge>
          </div>
        </section>

        <section aria-labelledby="branding-heading" className="space-y-4">
          <h2
            id="branding-heading"
            className="text-lg font-semibold text-navy"
          >
            Brand Identity &amp; Colour Tokens
          </h2>

          <div className="grid gap-4 md:grid-cols-2">
            <Card tone="surface" className="flex flex-col justify-between gap-4">
              <div>
                <p className="text-xs font-semibold tracking-wider text-muted uppercase">
                  Logo on Light Surface
                </p>
                <div className="mt-4 flex flex-wrap items-center justify-between gap-4">
                  <Logo variant="full" theme="light" />
                  <Logo variant="compact" theme="light" />
                </div>
              </div>
              <p className="text-xs text-muted">
                Full and compact variants for light headers and cards.
              </p>
            </Card>

            <div className="flex flex-col justify-between gap-4 rounded-card border border-slate-800 bg-navy p-5 text-white shadow-card sm:p-6">
              <div>
                <p className="text-xs font-semibold tracking-wider text-slate-400 uppercase">
                  Logo on Dark Navy Surface
                </p>
                <div className="mt-4 flex flex-wrap items-center justify-between gap-4">
                  <Logo variant="full" theme="dark" />
                  <Logo variant="compact" theme="dark" />
                </div>
              </div>
              <p className="text-xs text-slate-300">
                High-contrast lockups for dark navigation and footer regions.
              </p>
            </div>
          </div>

          <Card tone="surface">
            <h3 className="text-sm font-semibold text-navy">Core Palette</h3>
            <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
              {PALETTE_SWATCHES.map((swatch) => (
                <div
                  key={swatch.token}
                  className="rounded-control border border-border bg-dashboard/60 p-2.5"
                >
                  <div
                    className={`h-10 w-full rounded-md ${swatch.swatchClass}`}
                  />
                  <p className="mt-2 text-xs font-semibold text-navy">
                    {swatch.name}
                  </p>
                  <p className="font-mono text-[11px] text-muted">
                    {swatch.hex}
                  </p>
                </div>
              ))}
            </div>
          </Card>
        </section>

        <section aria-labelledby="hybrid-ui-heading" className="space-y-4">
          <h2
            id="hybrid-ui-heading"
            className="text-lg font-semibold text-navy"
          >
            Hybrid UI Direction
          </h2>

          <div className="grid gap-6 lg:grid-cols-2">
            <Card tone="warm" className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <Badge variant="warning">Public-Facing Style</Badge>
                  <h3 className="mt-2 text-lg font-bold text-navy">
                    Warm, Compassionate Outreach
                  </h3>
                </div>
              </div>
              <p className="text-sm text-slate-700">
                Designed for donors, volunteers, and community members seeking
                or offering winter warmth with low-friction forms and welcoming
                cream surfaces.
              </p>

              <div className="space-y-4 rounded-card border border-orange-200/80 bg-surface p-4">
                <Input
                  label="Community Postal Code"
                  placeholder="e.g. 98101"
                  value={postalCode}
                  onChange={(event) => setPostalCode(event.target.value)}
                  hint="Used to match nearby warming hubs and blanket drives."
                />
                <Input
                  label="Volunteer Contact Email"
                  type="email"
                  required
                  value={contactEmail}
                  onChange={(event) => setContactEmail(event.target.value)}
                  error={emailError}
                  hint="Edit to clear or trigger validation feedback."
                />
                <div className="flex flex-wrap gap-2.5 pt-1">
                  <Button variant="primary">Offer Blankets</Button>
                  <Button variant="outline">Find Warming Hub</Button>
                </div>
              </div>
            </Card>

            <Card tone="surface" className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <Badge variant="info">Coordinator Dashboard Style</Badge>
                  <h3 className="mt-2 text-lg font-bold text-navy">
                    Clean Operational Controls
                  </h3>
                </div>
              </div>
              <p className="text-sm text-muted">
                Built for dispatchers and relief coordinators tracking urgent
                cold-weather alerts, inventory status, and rapid actions.
              </p>

              <div className="space-y-4 rounded-card border border-border bg-dashboard p-4">
                <div>
                  <p className="mb-2 text-xs font-semibold tracking-wider text-muted uppercase">
                    Status Badges
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <Badge variant="neutral">Queued</Badge>
                    <Badge variant="success">Delivered</Badge>
                    <Badge variant="warning">Low Stock</Badge>
                    <Badge variant="danger">Urgent Freeze</Badge>
                    <Badge variant="info">AI Routed</Badge>
                  </div>
                </div>

                <div className="border-t border-border pt-4">
                  <p className="mb-2 text-xs font-semibold tracking-wider text-muted uppercase">
                    Button Variants &amp; States
                  </p>
                  <div className="flex flex-wrap gap-2.5">
                    <Button variant="primary" size="sm">
                      Dispatch Run
                    </Button>
                    <Button variant="secondary" size="sm">
                      Assign Hub
                    </Button>
                    <Button variant="outline" size="sm">
                      Export Log
                    </Button>
                    <Button variant="danger" size="sm">
                      Escalate Alert
                    </Button>
                    <Button variant="primary" size="sm" disabled>
                      Disabled
                    </Button>
                  </div>
                </div>
              </div>
            </Card>
          </div>
        </section>
      </main>

      <footer className="border-t border-border bg-surface py-5 text-center text-xs text-muted">
        Blanket Run • Phase 3 Design System Preview • Built by KV_sparkz
      </footer>
    </div>
  )
}

export default App
