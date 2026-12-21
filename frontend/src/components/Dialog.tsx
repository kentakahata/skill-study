import { useEffect, type ReactNode } from 'react'

interface Props {
  title: string
  children: ReactNode
  onClose: () => void
  actions?: ReactNode
}

export function Dialog({ title, children, onClose, actions }: Props) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/20 backdrop-blur-[2px]"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="w-[420px] max-w-[92vw] rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
        <h2 className="mb-3 text-base font-semibold text-slate-900">{title}</h2>
        <div className="text-sm leading-relaxed text-slate-600">{children}</div>
        {actions && <div className="mt-6 flex justify-end gap-2">{actions}</div>}
      </div>
    </div>
  )
}

export function Button({
  children,
  onClick,
  variant = 'secondary',
  autoFocus,
}: {
  children: ReactNode
  onClick: () => void
  variant?: 'primary' | 'secondary' | 'danger'
  autoFocus?: boolean
}) {
  const styles = {
    primary: 'bg-violet-600 text-white hover:bg-violet-700',
    secondary: 'bg-slate-100 text-slate-700 hover:bg-slate-200',
    danger: 'bg-rose-600 text-white hover:bg-rose-700',
  }[variant]
  return (
    <button
      autoFocus={autoFocus}
      onClick={onClick}
      className={`rounded-lg px-3.5 py-2 text-sm font-medium transition outline-none focus-visible:ring-3 focus-visible:ring-violet-200 ${styles}`}
    >
      {children}
    </button>
  )
}
