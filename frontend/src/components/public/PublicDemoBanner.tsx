import { useEffect, useState } from 'react'
import { ChevronDown, ChevronUp, Info, Play, RotateCcw, TriangleAlert } from 'lucide-react'
import {
  IS_PUBLIC_DEMO,
  IS_PUBLIC_SANDBOX,
  PUBLIC_DEMO_VIDEO_URL,
  SANDBOX_EXPIRED_EVENT,
} from '../../config/publicDemo'
import { ApiError, apiClient, ensureSandboxSession } from '../../services/apiClient'
import { Button } from '../ui/Button'
import { ModalDialog } from '../ui/ModalDialog'

function VideoLink() {
  return (
    <a
      href={PUBLIC_DEMO_VIDEO_URL}
      target="_blank"
      rel="noreferrer"
      className="font-semibold text-primary underline"
    >
      demo video
    </a>
  )
}

function ReadOnlyBanner() {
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
          the local build and is shown in our <VideoLink />. Free hosting: the first visit after
          idle can take about a minute.
        </p>
      </div>
    </div>
  )
}

function SandboxBanner() {
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [detailsOpen, setDetailsOpen] = useState(false)
  const [resetting, setResetting] = useState(false)
  const [resetError, setResetError] = useState<string | null>(null)
  const [expired, setExpired] = useState(false)

  useEffect(() => {
    const onExpired = () => setExpired(true)
    window.addEventListener(SANDBOX_EXPIRED_EVENT, onExpired)
    // Create (or confirm) this visitor's sandbox before any page action.
    ensureSandboxSession().catch(() => undefined)
    return () => window.removeEventListener(SANDBOX_EXPIRED_EVENT, onExpired)
  }, [])

  const handleReset = async () => {
    setResetting(true)
    setResetError(null)
    try {
      await apiClient.post('/sandbox/reset')
      window.location.reload()
    } catch (error) {
      setResetError(error instanceof ApiError ? error.message : 'Reset failed. Please try again.')
      setResetting(false)
    }
  }

  return (
    <>
      <div
        role="note"
        className="border-b border-orange-200 bg-orange-50 px-4 py-2.5 text-xs text-navy sm:px-6 sm:text-sm"
      >
        <div className="mx-auto flex max-w-6xl flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <Info className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
            <span className="font-semibold">Interactive Demo</span>
            <span className="text-slate-700">· Fictional data only · Live AI disabled</span>
            <button
              type="button"
              aria-expanded={detailsOpen}
              onClick={() => setDetailsOpen((prev) => !prev)}
              className="inline-flex items-center gap-1 font-medium text-primary underline underline-offset-2 hover:text-navy"
            >
              <span>{detailsOpen ? 'Hide details' : 'Details'}</span>
              {detailsOpen ? (
                <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
              )}
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <a
              href="https://youtu.be/GnwHe8VZIhE"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-control border border-orange-300 bg-cream px-3 py-1.5 text-xs font-semibold text-navy transition-colors hover:bg-orange-100"
            >
              <Play className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              <span>Watch Demo</span>
            </a>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="shrink-0"
              onClick={() => setConfirmOpen(true)}
            >
              <RotateCcw className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
              Reset Demo
            </Button>
          </div>
        </div>
        {detailsOpen ? (
          <div className="mx-auto mt-2 max-w-6xl rounded-control border border-orange-200 bg-cream/80 px-3 py-2 text-xs leading-relaxed text-slate-700">
            Your changes go to a private, temporary sandbox that only you can see. Use fictional
            data only. AI inference is off here, so recommendations come from the deterministic
            matcher (source <code>ai_disabled</code>). Live AWS Strands Agents + local Ollama
            execution runs in the local application and is shown in our demo video. Free hosting:
            the first visit after idle can take about a minute, and sandboxes are deleted after an
            hour of inactivity or when the server restarts.
          </div>
        ) : null}
        {expired ? (
          <div
            role="alert"
            className="mx-auto mt-2 flex max-w-6xl items-start gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-red-800"
          >
            <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <p>
              Your sandbox session expired, so your recent changes are gone.{' '}
              <button
                type="button"
                className="font-semibold underline"
                onClick={() => window.location.reload()}
              >
                Reload to start a fresh sandbox
              </button>
              .
            </p>
          </div>
        ) : null}
      </div>
      <ModalDialog
        open={confirmOpen}
        onClose={() => (resetting ? undefined : setConfirmOpen(false))}
        title="Reset your demo sandbox?"
        role="alertdialog"
        disableClose={resetting}
        maxWidthClass="max-w-md"
        footer={
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setConfirmOpen(false)}
              disabled={resetting}
            >
              Cancel
            </Button>
            <Button type="button" variant="danger" onClick={handleReset} disabled={resetting}>
              {resetting ? 'Resetting...' : 'Reset Demo'}
            </Button>
          </div>
        }
      >
        <p className="text-sm text-navy">
          This discards every request, donation, approval and distribution you created and
          restores the original demonstration data. It only affects your own sandbox; other
          visitors are not affected.
        </p>
        {resetError ? (
          <p role="alert" className="mt-3 text-sm text-red-700">
            {resetError}
          </p>
        ) : null}
      </ModalDialog>
    </>
  )
}

/** Shown only in hosted public builds (VITE_PUBLIC_DEMO=true or VITE_PUBLIC_SANDBOX=true). */
export function PublicDemoBanner() {
  if (IS_PUBLIC_DEMO) return <ReadOnlyBanner />
  if (IS_PUBLIC_SANDBOX) return <SandboxBanner />
  return null
}
