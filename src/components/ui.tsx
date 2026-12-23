import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode } from 'react';

export function Logo() {
  return (
    <span className="inline-flex items-center gap-2.5" aria-label="Vid Gen">
      <span className="gradient-btn flex h-9 w-9 items-center justify-center rounded-xl text-lg font-bold text-white shadow-lg shadow-fuchsia-900/40">
        ▶
      </span>
      <span className="text-xl font-extrabold tracking-tight">
        Vid<span className="gradient-text">Gen</span>
      </span>
    </span>
  );
}

export function DemoBadge() {
  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/40 bg-amber-400/10 px-3 py-1 text-xs font-semibold text-amber-300"
      title="No Firebase configuration found. Data is stored only in this browser and AI output is simulated locally."
    >
      <span className="h-2 w-2 rounded-full bg-amber-400 pulse-soft" aria-hidden />
      Demo mode
    </span>
  );
}

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'ghost' | 'danger';
  loading?: boolean;
}

export function Button({ variant = 'primary', loading, children, className = '', disabled, ...rest }: ButtonProps) {
  const styles =
    variant === 'primary'
      ? 'gradient-btn text-white shadow-lg shadow-fuchsia-900/30'
      : variant === 'danger'
        ? 'border border-red-400/40 bg-red-500/10 text-red-300 hover:bg-red-500/20'
        : 'border border-white/15 bg-white/5 text-slate-200 hover:bg-white/10';
  return (
    <button
      className={`inline-flex items-center justify-center gap-2 rounded-xl px-5 py-2.5 font-semibold transition ${styles} ${className}`}
      disabled={disabled || loading}
      {...rest}
    >
      {loading && <Spinner />}
      {children}
    </button>
  );
}

export function Spinner() {
  return (
    <span
      className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent"
      role="status"
      aria-label="Loading"
    />
  );
}

interface FieldProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
}

export function Field({ label, id, ...rest }: FieldProps) {
  const fieldId = id ?? `field-${label.replace(/\W+/g, '-').toLowerCase()}`;
  return (
    <div>
      <label htmlFor={fieldId} className="mb-1.5 block text-sm font-medium text-slate-300">
        {label}
      </label>
      <input id={fieldId} className="input" {...rest} />
    </div>
  );
}

export function ErrorBox({ message }: { message: string }) {
  return (
    <div role="alert" className="rounded-xl border border-red-400/40 bg-red-500/10 px-4 py-3 text-sm text-red-200">
      {message}
    </div>
  );
}

export function EmptyState({ title, hint, children }: { title: string; hint: string; children?: ReactNode }) {
  return (
    <div className="card flex flex-col items-center gap-2 px-6 py-14 text-center">
      <div className="text-4xl" aria-hidden>🎬</div>
      <h3 className="text-lg font-semibold">{title}</h3>
      <p className="max-w-sm text-sm text-slate-400">{hint}</p>
      {children}
    </div>
  );
}

export interface Toast { id: number; kind: 'success' | 'error' | 'info'; text: string; }

export function Toasts({ toasts }: { toasts: Toast[] }) {
  return (
    <div className="pointer-events-none fixed bottom-5 right-5 z-50 flex w-80 max-w-[calc(100vw-2.5rem)] flex-col gap-2" aria-live="polite">
      {toasts.map((t) => (
        <div
          key={t.id}
          className={`toast-in rounded-xl border px-4 py-3 text-sm shadow-xl ${
            t.kind === 'success'
              ? 'border-emerald-400/40 bg-emerald-950/90 text-emerald-100'
              : t.kind === 'error'
                ? 'border-red-400/40 bg-red-950/90 text-red-100'
                : 'border-white/15 bg-panel2/95 text-slate-100'
          }`}
        >
          {t.text}
        </div>
      ))}
    </div>
  );
}

export function CreditsPill({ credits }: { credits: number }) {
  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-full border border-violet-400/40 bg-violet-500/10 px-3 py-1 text-sm font-semibold text-violet-200"
      title="Prompt generation costs 1 credit. Video generation costs 5 credits."
    >
      <span aria-hidden>✦</span> {credits} credits
    </span>
  );
}
