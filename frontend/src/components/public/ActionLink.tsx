import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'

type ActionLinkVariant = 'primary' | 'secondary' | 'outline' | 'darkOutline'
type ActionLinkSize = 'sm' | 'md' | 'lg'

export interface ActionLinkProps {
  to: string
  variant?: ActionLinkVariant
  size?: ActionLinkSize
  className?: string
  children: ReactNode
}

const VARIANT_CLASSES: Record<ActionLinkVariant, string> = {
  primary:
    'bg-primary text-white hover:bg-primary-hover shadow-xs focus-visible:outline-primary',
  secondary:
    'bg-navy text-white hover:bg-slate-800 shadow-xs focus-visible:outline-navy',
  outline:
    'border border-orange-300 bg-surface text-navy hover:bg-orange-50 focus-visible:outline-primary',
  darkOutline:
    'border border-slate-600 bg-slate-800/70 text-white hover:bg-slate-800 focus-visible:outline-primary',
}

const SIZE_CLASSES: Record<ActionLinkSize, string> = {
  sm: 'px-3.5 py-2 text-xs',
  md: 'px-4 py-2.5 text-sm',
  lg: 'px-5 py-3 text-sm sm:text-base',
}

export function ActionLink({
  to,
  variant = 'primary',
  size = 'md',
  className = '',
  children,
}: ActionLinkProps) {
  const classes = [
    'inline-flex items-center justify-center gap-2 rounded-control font-semibold transition-colors',
    'focus-visible:outline-2 focus-visible:outline-offset-2',
    VARIANT_CLASSES[variant],
    SIZE_CLASSES[size],
    className,
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <Link to={to} className={classes}>
      {children}
    </Link>
  )
}
