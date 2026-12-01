import { createPortal } from 'react-dom';
import { useDropdownPosition } from './useDropdownPosition';
import {
  Children,
  isValidElement,
  useEffect,
  useId,
  useRef,
  useState,
  type ChangeEvent,
  type ReactElement,
} from 'react';
import type {
  ButtonHTMLAttributes,
  InputHTMLAttributes,
  ReactNode,
  SelectHTMLAttributes,
  TextareaHTMLAttributes,
} from 'react';
import { Check, ChevronDown, Inbox } from 'lucide-react';

// ---------- Button ----------
type Variant = 'gold' | 'outline' | 'ghost' | 'danger';
interface BtnProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  loading?: boolean;
}
export function Button({
  variant = 'gold',
  loading,
  children,
  className = '',
  disabled,
  ...rest
}: BtnProps) {
  const base =
    'inline-flex min-h-11 max-w-full items-center justify-center gap-2 rounded-full px-4 py-2.5 text-center sm:px-5 text-sm font-semibold transition-all duration-300 active:scale-95 disabled:opacity-50 disabled:pointer-events-none [&>svg]:shrink-0';
  const variants: Record<Variant, string> = {
    gold: 'bg-gold-gradient text-ink-900 shadow-gold-sm hover:brightness-110',
    outline: 'border border-gold/60 text-gold hover:bg-gold/10',
    ghost: 'text-gray-300 hover:bg-white/5',
    danger: 'border border-red-500/50 text-red-300 hover:bg-red-500/10',
  };
  return (
    <button
      className={`${base} ${variants[variant]} ${className}`}
      disabled={disabled || loading}
      {...rest}
    >
      {loading && (
        <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
      )}
      {children}
    </button>
  );
}

// ---------- Field wrapper ----------
function Label({ label, children }: { label?: string; children: ReactNode }) {
  return (
    <label className="block min-w-0">
      {label && (
        <span className="mb-1.5 block text-xs font-medium uppercase tracking-wide text-gray-400">
          {label}
        </span>
      )}
      {children}
    </label>
  );
}

const fieldCls =
  'min-w-0 w-full rounded-xl border border-white/10 bg-ink-50/60 px-4 py-2.5 text-sm text-gray-100 placeholder-gray-500 outline-none transition focus:border-gold/60 focus:ring-1 focus:ring-gold/40';

// ---------- Input ----------
interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string;
}
export function Input({ label, className = '', ...rest }: InputProps) {
  return (
    <Label label={label}>
      <input className={`${fieldCls} ${className}`} {...rest} />
    </Label>
  );
}

// ---------- Textarea ----------
interface TAProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string;
}
export function Textarea({ label, className = '', ...rest }: TAProps) {
  return (
    <Label label={label}>
      <textarea className={`${fieldCls} ${className}`} {...rest} />
    </Label>
  );
}

// ---------- Select ----------
interface SelProps extends SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
}
export function Select({
  label,
  className = '',
  children,
  value,
  defaultValue,
  onChange,
  disabled,
  name,
  ...rest
}: SelProps) {
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const options = Children.toArray(children)
    .filter(isValidElement)
    .map((el) => {
      const p = (
        el as ReactElement<{
          value?: string | number;
          children: ReactNode;
          disabled?: boolean;
        }>
      ).props;
      return {
        value: String(p.value ?? ''),
        label: p.children,
        disabled: p.disabled,
      };
    });
  const [internal, setInternal] = useState(
    String(defaultValue ?? options[0]?.value ?? '')
  );
  const current = String(value ?? internal);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const position = useDropdownPosition(open, trigger, 0, 240, 'below');
  useEffect(() => {
    const close = (e: PointerEvent) => {
      if (
        !root.current?.contains(e.target as Node) &&
        !list.current?.contains(e.target as Node)
      )
        setOpen(false);
    };
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, []);
  useEffect(() => {
    const panel = list.current;
    const option = document.getElementById(`${id}-${active}`);
    if (!open || !panel || !option) return;
    const top = option.offsetTop;
    const bottom = top + option.offsetHeight;
    if (top < panel.scrollTop) panel.scrollTop = top;
    else if (bottom > panel.scrollTop + panel.clientHeight)
      panel.scrollTop = bottom - panel.clientHeight;
  }, [open, active, id]);
  const choose = (index: number) => {
    const option = options[index];
    if (!option || option.disabled) return;
    setInternal(option.value);
    onChange?.({
      target: { value: option.value, name },
      currentTarget: { value: option.value, name },
    } as ChangeEvent<HTMLSelectElement>);
    setOpen(false);
    trigger.current?.focus();
  };
  return (
    <div
      ref={root}
      className="relative min-w-0 max-w-full"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false);
      }}
    >
      {label && (
        <span
          id={`${id}-label`}
          className="mb-1.5 block text-xs font-medium uppercase tracking-wide text-gray-400"
        >
          {label}
        </span>
      )}
      <button
        ref={trigger}
        id={rest.id}
        type="button"
        disabled={disabled}
        role="combobox"
        aria-label={rest['aria-label'] || label}
        aria-labelledby={label ? `${id}-label` : undefined}
        aria-haspopup="listbox"
        aria-controls={id}
        aria-expanded={open}
        aria-activedescendant={open ? `${id}-${active}` : undefined}
        className={`dropdown-trigger ${className}`}
        onClick={() => {
          setActive(
            Math.max(
              0,
              options.findIndex((o) => o.value === current)
            )
          );
          setOpen((p) => !p);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.stopPropagation();
            setOpen(false);
          } else if (e.key === 'Tab') {
            setOpen(false);
          } else if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) {
            e.preventDefault();
            setOpen(true);
            setActive((p) =>
              e.key === 'Home'
                ? 0
                : e.key === 'End'
                  ? options.length - 1
                  : Math.max(
                      0,
                      Math.min(
                        options.length - 1,
                        p + (e.key === 'ArrowDown' ? 1 : -1)
                      )
                    )
            );
          } else if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            if (open) choose(active);
            else {
              setOpen(true);
              setActive(
                Math.max(
                  0,
                  options.findIndex((o) => o.value === current)
                )
              );
            }
          } else if (e.key.length === 1) {
            const i = options.findIndex((o) =>
              String(o.label)
                .toLocaleLowerCase()
                .startsWith(e.key.toLocaleLowerCase())
            );
            if (i >= 0) {
              setOpen(true);
              setActive(i);
            }
          }
        }}
      >
        <span className="truncate">
          {options.find((o) => o.value === current)?.label || 'Selecciona'}
        </span>
        <span
          aria-hidden
          className={`text-gold transition ${open ? 'rotate-180' : ''}`}
        >
          <ChevronDown size={18} />
        </span>
      </button>
      {name && <input type="hidden" name={name} value={current} />}
      {open && createPortal(
          <div
            ref={list}
            style={position}
            id={id}
            role="listbox"
            aria-label={label}
            className="dropdown-panel p-1.5"
          >
            {options.map((o, i) => (
              <button
                id={`${id}-${i}`}
                key={o.value}
                type="button"
                role="option"
                aria-selected={o.value === current}
                disabled={o.disabled}
                tabIndex={-1}
                data-active={i === active}
                onPointerMove={() => setActive(i)}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => choose(i)}
                className="dropdown-option"
              >
                {o.label}
                {o.value === current && <Check size={16} aria-hidden className="shrink-0" />}
              </button>
            ))}
          </div>,
          document.body
        )}
    </div>
  );
}

// ---------- Card ----------
export function Card({
  children,
  className = '',
}: {
  children: ReactNode;
  className?: string;
}) {
  return <div className={`card-dark p-4 sm:p-5 ${className}`}>{children}</div>;
}

// ---------- Badge ----------
const badgeColors: Record<string, string> = {
  PENDIENTE: 'bg-yellow-500/15 text-yellow-300 border-yellow-500/30',
  CONFIRMADA: 'bg-blue-500/15 text-blue-300 border-blue-500/30',
  CANCELADA: 'bg-red-500/15 text-red-300 border-red-500/30',
  COMPLETADA: 'bg-green-500/15 text-green-300 border-green-500/30',
  REAGENDADA: 'bg-purple-500/15 text-purple-300 border-purple-500/30',
  ACTIVO: 'bg-green-500/15 text-green-300 border-green-500/30',
  INACTIVO: 'bg-gray-500/15 text-gray-400 border-gray-500/30',
  BARBERIA: 'bg-gold/15 text-gold-light border-gold/30',
  MANICURISMO: 'bg-pink-500/15 text-pink-300 border-pink-500/30',
  OTRO: 'bg-gray-500/15 text-gray-300 border-gray-500/30',
};
export function Badge({ children }: { children: string }) {
  const cls =
    badgeColors[children] || 'bg-gray-500/15 text-gray-300 border-gray-500/30';
  return (
    <span
      className={`inline-block rounded-full border px-2.5 py-0.5 text-xs font-semibold ${cls}`}
    >
      {children === 'MANICURISMO'
        ? 'Manicurismo'
        : children === 'BARBERIA'
          ? 'Barbería'
          : children}
    </span>
  );
}

// ---------- LoadingSpinner ----------
export function LoadingSpinner({ label = 'Cargando...' }: { label?: string }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 py-16 text-gray-400">
      <span className="h-8 w-8 animate-spin rounded-full border-2 border-gold border-t-transparent" />
      <span className="text-sm">{label}</span>
    </div>
  );
}

// ---------- EmptyState ----------
export function EmptyState({
  title,
  subtitle,
}: {
  title: string;
  subtitle?: string;
  icon?: string;
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-white/10 py-16 text-center">
      <Inbox className="h-10 w-10 text-gray-600" />
      <h3 className="font-display text-lg text-white">{title}</h3>
      {subtitle && <p className="max-w-sm text-sm text-gray-400">{subtitle}</p>}
    </div>
  );
}
