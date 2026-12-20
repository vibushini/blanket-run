import { Info } from 'lucide-react'
import { IS_PUBLIC_DEMO, PUBLIC_DEMO_VIDEO_URL } from '../../config/publicDemo'

/** Shown only in the hosted public demo build (VITE_PUBLIC_DEMO=true). */
export function PublicDemoBanner() {
  if (!IS_PUBLIC_DEMO) return null
  return (
    <div
      role="note"
      className="border-b border-orange-200 bg-orange-50 px-4 py-2.5 text-xs text-navy sm:px-6 sm:text-sm"
    >
      <div className="mx-auto flex max-w-6xl items-start gap-2">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
        <p>
          <span className="font-semibold">Public read-only demo.</span> Synthetic data only:
          browse every page, but submissions and coordinator actions are disabled. AI inference
          is off here, so recommendations come from the deterministic matcher (source{' '}
          <code>ai_disabled</code>). Live AWS Strands Agents + local Ollama execution runs in
          the local build and is shown in our{' '}
          <a
            href={PUBLIC_DEMO_VIDEO_URL}
            target="_blank"
            rel="noreferrer"
            className="font-semibold text-primary underline"
          >
            demo video
          </a>
          . Free hosting: the first visit after idle can take about a minute.
        </p>
      </div>
    </div>
  )
}
