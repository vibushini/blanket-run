import { HeartHandshake } from 'lucide-react'

type LogoVariant = 'full' | 'compact'
type LogoTheme = 'light' | 'dark'

export interface LogoProps {
  variant?: LogoVariant
  theme?: LogoTheme
  className?: string
}

export function Logo({
  variant = 'full',
  theme = 'light',
  className = '',
}: LogoProps) {
  const isDark = theme === 'dark'

  const titleClasses = isDark ? 'text-white' : 'text-navy'
  const subtitleClasses = isDark ? 'text-slate-300' : 'text-muted'
  const iconContainerClasses = isDark
    ? 'bg-primary text-white ring-1 ring-orange-400/40'
    : 'bg-primary text-white shadow-xs'

  return (
    <div className={`inline-flex items-center gap-2.5 ${className}`.trim()}>
      <span
        className={`flex shrink-0 items-center justify-center rounded-lg ${
          variant === 'compact' ? 'h-8 w-8' : 'h-10 w-10'
        } ${iconContainerClasses}`}
      >
        <HeartHandshake
          className={variant === 'compact' ? 'h-4 w-4' : 'h-5 w-5'}
          aria-hidden="true"
        />
      </span>

      <span className="flex flex-col text-left leading-tight">
        <span
          className={`font-bold tracking-tight ${
            variant === 'compact' ? 'text-base' : 'text-lg'
          } ${titleClasses}`}
        >
          Blanket Run
        </span>
        {variant === 'full' ? (
          <span className={`text-xs font-medium ${subtitleClasses}`}>
            Bringing Warmth
          </span>
        ) : null}
      </span>
    </div>
  )
}
