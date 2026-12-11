import { X } from 'lucide-react'
import { useEffect, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { fmtMoney } from '../engine/money'

export function cx(...parts: (string | false | null | undefined)[]) {
  return parts.filter(Boolean).join(' ')
}

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'auto' | 'adapt' | 'mint'

const VARIANTS: Record<Variant, string> = {
  primary: 'bg-tomato text-white hover:bg-tomato-dark shadow-[0_2px_0_#b23c18] active:translate-y-px active:shadow-none',
  secondary: 'bg-card text-ink border border-line-strong hover:bg-paper',
  ghost: 'text-muted hover:text-ink hover:bg-paper',
  danger: 'bg-card text-bad border border-bad/40 hover:bg-bad-soft',
  auto: 'bg-auto text-white hover:brightness-110 shadow-[0_2px_0_#1f4fb0] active:translate-y-px active:shadow-none',
  adapt: 'bg-adapt text-white hover:brightness-110 shadow-[0_2px_0_#5a3fb0] active:translate-y-px active:shadow-none',
  mint: 'bg-mint text-white hover:brightness-110 shadow-[0_2px_0_#156550] active:translate-y-px active:shadow-none',
}

export function Button({
  variant = 'secondary',
  size = 'md',
  icon,
  className,
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: 'sm' | 'md'; icon?: ReactNode }) {
  return (
    <button
      type="button"
      className={cx(
        'inline-flex items-center justify-center gap-1.5 rounded-xl font-semibold whitespace-nowrap transition select-none',
        'disabled:opacity-45 disabled:pointer-events-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tomato',
        size === 'sm' ? 'h-8 px-2.5 text-[13px]' : 'h-10 px-3.5 text-sm',
        VARIANTS[variant],
        className,
      )}
      {...rest}
    >
      {icon}
      {children}
    </button>
  )
}

type Tone = 'neutral' | 'ok' | 'bad' | 'warn' | 'auto' | 'adapt' | 'tomato'

const TONES: Record<Tone, string> = {
  neutral: 'bg-paper text-muted border-line',
  ok: 'bg-mint-soft text-mint border-mint/20',
  bad: 'bg-bad-soft text-bad border-bad/20',
  warn: 'bg-mustard-soft text-[#9a6412] border-mustard/30',
  auto: 'bg-auto-soft text-auto border-auto/20',
  adapt: 'bg-adapt-soft text-adapt border-adapt/20',
  tomato: 'bg-tomato-soft text-tomato-dark border-tomato/20',
}

export function Badge({ tone = 'neutral', children, className, title }: { tone?: Tone; children: ReactNode; className?: string; title?: string }) {
  return (
    <span title={title} className={cx('inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap', TONES[tone], className)}>
      {children}
    </span>
  )
}

export function Card({
  title,
  icon,
  subtitle,
  actions,
  children,
  className,
  bodyClass,
}: {
  title?: ReactNode
  icon?: ReactNode
  subtitle?: ReactNode
  actions?: ReactNode
  children: ReactNode
  className?: string
  bodyClass?: string
}) {
  return (
    <section className={cx('card', className)}>
      {(title || actions) && (
        <header className="flex flex-wrap items-start justify-between gap-2 px-4 pt-3.5 pb-2">
          <div className="min-w-0">
            <h3 className="flex items-center gap-2 text-[15px] font-extrabold tracking-tight">
              {icon}
              {title}
            </h3>
            {subtitle && <p className="mt-0.5 text-[13px] text-muted">{subtitle}</p>}
          </div>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </header>
      )}
      <div className={cx('px-4 pb-4', !title && !actions && 'pt-4', bodyClass)}>{children}</div>
    </section>
  )
}

export function Money({ k, sign, colored, className }: { k: number; sign?: boolean; colored?: boolean; className?: string }) {
  return (
    <span className={cx('num', colored && (k > 0 ? 'text-mint' : k < 0 ? 'text-bad' : 'text-muted'), className)}>
      {fmtMoney(k, { sign })}
    </span>
  )
}

export function Alert({ tone = 'bad', title, hint, onClose }: { tone?: 'bad' | 'warn' | 'ok' | 'info'; title: ReactNode; hint?: ReactNode; onClose?: () => void }) {
  const cls = {
    bad: 'border-bad/30 bg-bad-soft text-bad',
    warn: 'border-mustard/40 bg-mustard-soft text-[#8a5a10]',
    ok: 'border-mint/30 bg-mint-soft text-mint',
    info: 'border-auto/25 bg-auto-soft text-auto',
  }[tone]
  return (
    <div role={tone === 'bad' ? 'alert' : 'status'} className={cx('pop-in flex items-start gap-2 rounded-xl border px-3 py-2 text-[13px]', cls)}>
      <div className="min-w-0 flex-1">
        <div className="font-semibold">{title}</div>
        {hint && <div className="mt-0.5 opacity-85">{hint}</div>}
      </div>
      {onClose && (
        <button type="button" aria-label="Закрыть" onClick={onClose} className="opacity-60 hover:opacity-100">
          <X size={14} />
        </button>
      )}
    </div>
  )
}

export function Modal({ title, onClose, children, wide }: { title: ReactNode; onClose?: () => void; children: ReactNode; wide?: boolean }) {
  useEffect(() => {
    if (!onClose) return
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [onClose])
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink/40 p-3 backdrop-blur-[2px] sm:items-center" onMouseDown={(e) => e.target === e.currentTarget && onClose?.()}>
      <div role="dialog" aria-modal="true" className={cx('card pop-in max-h-[92vh] w-full overflow-auto scrollbar-thin', wide ? 'max-w-2xl' : 'max-w-md')}>
        <div className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-line bg-card px-5 py-3.5">
          <h2 className="text-lg font-extrabold tracking-tight">{title}</h2>
          {onClose && (
            <button type="button" aria-label="Закрыть" onClick={onClose} className="rounded-lg p-1 text-muted hover:bg-paper hover:text-ink">
              <X size={18} />
            </button>
          )}
        </div>
        <div className="px-5 py-4">{children}</div>
      </div>
    </div>
  )
}

export function Segmented<T extends string | number>({
  value,
  options,
  onChange,
  size = 'md',
}: {
  value: T
  options: { value: T; label: ReactNode; title?: string }[]
  onChange: (v: T) => void
  size?: 'sm' | 'md'
}) {
  return (
    <div className="inline-flex rounded-xl border border-line bg-paper p-0.5">
      {options.map((o) => (
        <button
          key={String(o.value)}
          type="button"
          title={o.title}
          aria-pressed={o.value === value}
          onClick={() => onChange(o.value)}
          className={cx(
            'rounded-[10px] font-semibold transition whitespace-nowrap',
            size === 'sm' ? 'px-2 py-1 text-[12px]' : 'px-3 py-1.5 text-[13px]',
            o.value === value ? 'bg-card text-ink shadow-sm' : 'text-muted hover:text-ink',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: ReactNode }) {
  return (
    <label className="inline-flex cursor-pointer items-center gap-2 text-[13px] font-medium select-none">
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={cx('relative h-5 w-9 rounded-full transition', checked ? 'bg-mint' : 'bg-line-strong')}
      >
        <span className={cx('absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all', checked ? 'left-[18px]' : 'left-0.5')} />
      </button>
      {label}
    </label>
  )
}

export const inputCls =
  'h-9 rounded-xl border border-line-strong bg-white px-2.5 text-sm text-ink outline-none transition focus:border-tomato focus:ring-2 focus:ring-tomato/20 disabled:bg-paper disabled:text-faint'

export function Field({ label, hint, children }: { label: ReactNode; hint?: ReactNode; children: ReactNode }) {
  return (
    <label className="flex flex-col gap-1 text-[13px]">
      <span className="font-semibold text-muted">{label}</span>
      {children}
      {hint && <span className="text-[12px] text-faint">{hint}</span>}
    </label>
  )
}

export function Empty({ icon, title, hint }: { icon?: ReactNode; title: ReactNode; hint?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-1.5 rounded-2xl border border-dashed border-line-strong px-4 py-8 text-center">
      {icon && <div className="text-faint">{icon}</div>}
      <div className="font-semibold">{title}</div>
      {hint && <div className="max-w-sm text-[13px] text-muted">{hint}</div>}
    </div>
  )
}

export function Stat({ label, value, sub, tone }: { label: ReactNode; value: ReactNode; sub?: ReactNode; tone?: 'ok' | 'bad' }) {
  return (
    <div className="min-w-0">
      <div className="text-[11px] font-semibold tracking-wide text-muted uppercase">{label}</div>
      <div className={cx('num truncate text-lg font-extrabold leading-tight', tone === 'ok' && 'text-mint', tone === 'bad' && 'text-bad')}>{value}</div>
      {sub && <div className="truncate text-[12px] text-muted">{sub}</div>}
    </div>
  )
}

/** Explanation block used across tabs: what this screen does and why. */
export function Explain({ children, tone = 'neutral' }: { children: ReactNode; tone?: 'neutral' | 'auto' | 'adapt' }) {
  const cls = { neutral: 'bg-paper border-line', auto: 'bg-auto-soft/60 border-auto/15', adapt: 'bg-adapt-soft/60 border-adapt/15' }[tone]
  return <div className={cx('rounded-xl border px-3 py-2.5 text-[13px] leading-relaxed text-ink/85', cls)}>{children}</div>
}
