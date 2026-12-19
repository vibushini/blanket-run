import type { HTMLAttributes } from 'react'

type CardTone = 'surface' | 'warm'
type CardPadding = 'none' | 'sm' | 'md' | 'lg'

export interface CardProps extends HTMLAttributes<HTMLDivElement> {
  tone?: CardTone
  padding?: CardPadding
}

const TONE_CLASSES: Record<CardTone, string> = {
  surface: 'bg-surface border-border text-navy',
  warm: 'bg-cream border-orange-200 text-navy',
}

const PADDING_CLASSES: Record<CardPadding, string> = {
  none: '',
  sm: 'p-4',
  md: 'p-5 sm:p-6',
  lg: 'p-6 sm:p-8',
}

export function Card({
  tone = 'surface',
  padding = 'md',
  className = '',
  children,
  ...props
}: CardProps) {
  const classes = [
    'rounded-card border shadow-card',
    TONE_CLASSES[tone],
    PADDING_CLASSES[padding],
    className,
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <div className={classes} {...props}>
      {children}
    </div>
  )
}
