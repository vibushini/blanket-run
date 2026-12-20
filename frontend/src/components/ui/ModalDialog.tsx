import { useEffect, useId, useRef } from 'react'
import type { ReactNode } from 'react'
import { X } from 'lucide-react'

export interface ModalDialogProps {
  open: boolean
  onClose: () => void
  title: string
  subtitle?: string
  role?: 'dialog' | 'alertdialog'
  disableClose?: boolean
  maxWidthClass?: string
  children: ReactNode
  footer?: ReactNode
}

function getFocusableElements(container: HTMLElement): HTMLElement[] {
  const selectors = [
    'a[href]',
    'button:not([disabled])',
    'input:not([disabled])',
    'select:not([disabled])',
    'textarea:not([disabled])',
    '[tabindex]:not([tabindex="-1"])',
  ].join(',')

  return Array.from(container.querySelectorAll<HTMLElement>(selectors)).filter(
    (el) => el.offsetParent !== null || el === document.activeElement,
  )
}

export function ModalDialog({
  open,
  onClose,
  title,
  subtitle,
  role = 'dialog',
  disableClose = false,
  maxWidthClass = 'max-w-2xl',
  children,
  footer,
}: ModalDialogProps) {
  const titleId = useId()
  const panelRef = useRef<HTMLDivElement>(null)
  const closeButtonRef = useRef<HTMLButtonElement>(null)
  const previousFocusRef = useRef<HTMLElement | null>(null)

  useEffect(() => {
    if (!open) {
      return
    }

    previousFocusRef.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null

    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'

    const focusTimer = window.setTimeout(() => {
      if (closeButtonRef.current && !disableClose) {
        closeButtonRef.current.focus()
      } else {
        panelRef.current?.focus()
      }
    }, 0)

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        if (!disableClose) {
          event.preventDefault()
          onClose()
        }
        return
      }

      if (event.key === 'Tab' && panelRef.current) {
        const focusable = getFocusableElements(panelRef.current)
        if (focusable.length === 0) {
          event.preventDefault()
          panelRef.current.focus()
          return
        }

        const first = focusable[0]
        const last = focusable[focusable.length - 1]
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault()
          last.focus()
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault()
          first.focus()
        }
      }
    }

    window.addEventListener('keydown', handleKeyDown)

    return () => {
      window.clearTimeout(focusTimer)
      window.removeEventListener('keydown', handleKeyDown)
      document.body.style.overflow = previousOverflow
      previousFocusRef.current?.focus()
    }
  }, [open, disableClose, onClose])

  if (!open) {
    return null
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6"
      role={role}
      aria-modal="true"
      aria-labelledby={titleId}
    >
      <div
        className="fixed inset-0 bg-navy/60 backdrop-blur-xs"
        onClick={() => {
          if (!disableClose) {
            onClose()
          }
        }}
        aria-hidden="true"
      />

      <div
        ref={panelRef}
        tabIndex={-1}
        className={`relative z-10 flex max-h-[90vh] w-full flex-col overflow-hidden rounded-card border border-border bg-surface shadow-elevated focus:outline-none ${maxWidthClass}`}
      >
        <div className="flex items-start justify-between gap-4 border-b border-border px-5 py-4 sm:px-6">
          <div className="min-w-0 space-y-0.5">
            <h2
              id={titleId}
              className="text-lg font-bold tracking-tight text-navy"
            >
              {title}
            </h2>
            {subtitle ? (
              <p className="break-all font-mono text-xs text-muted">
                {subtitle}
              </p>
            ) : null}
          </div>

          <button
            ref={closeButtonRef}
            type="button"
            disabled={disableClose}
            onClick={onClose}
            aria-label={`Close ${title}`}
            className="rounded-control p-1.5 text-muted transition-colors hover:bg-dashboard hover:text-navy disabled:cursor-not-allowed disabled:opacity-50"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-5 sm:px-6">
          {children}
        </div>

        {footer ? (
          <div className="border-t border-border bg-dashboard/60 px-5 py-4 sm:px-6">
            {footer}
          </div>
        ) : null}
      </div>
    </div>
  )
}
