import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react';
import { DIAS_SEMANA, MESES, ymd } from '../utils/horario';
import { useDropdownPosition } from './useDropdownPosition';

const date = (value: string) => new Date(value + 'T12:00:00');
const valid = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(date(value).getTime()) && ymd(date(value)) === value;

export default function DateField({ label, value, onChange, min, max, disabled = false }: {
  label: string; value: string; onChange: (value: string) => void;
  min?: string; max?: string; disabled?: boolean;
}) {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [focused, setFocused] = useState(valid(value) ? value : ymd(new Date()));
  const [month, setMonth] = useState(date(focused));
  const position = useDropdownPosition(open, trigger, 320, 420);
  const allowed = (d: string) => (!min || d >= min) && (!max || d <= max);
  const close = (restore = false) => { setOpen(false); if (restore) trigger.current?.focus(); };
  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => {
      if (!panel.current?.contains(e.target as Node) && !trigger.current?.contains(e.target as Node)) setOpen(false);
    };
    const focus = requestAnimationFrame(() => panel.current?.querySelector<HTMLButtonElement>(`[data-date="${focused}"]`)?.focus());
    document.addEventListener('pointerdown', outside);
    return () => { cancelAnimationFrame(focus); document.removeEventListener('pointerdown', outside); };
  }, [open, focused, month]);
  const choose = (d: string) => { if (allowed(d)) { onChange(d); close(true); } };
  const moveMonth = (delta: number) => {
    const d = new Date(month.getFullYear(), month.getMonth() + delta, 1, 12);
    setMonth(d); setFocused(ymd(d));
  };
  const first = new Date(month.getFullYear(), month.getMonth(), 1, 12);
  const offset = (first.getDay() + 6) % 7;
  const days = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  return <div className="min-w-0">
    <span id={`${id}-label`} className="mb-1.5 block text-xs font-medium uppercase tracking-wide text-gray-400">{label}</span>
    <button ref={trigger} type="button" disabled={disabled} aria-labelledby={`${id}-label ${id}-value`} aria-haspopup="dialog" aria-expanded={open} aria-controls={open ? id : undefined} className="dropdown-trigger" onClick={() => {
      const d = valid(value) ? value : ymd(new Date());
      setFocused(d); setMonth(date(d)); setOpen(p => !p);
    }} onKeyDown={e => {
      if (e.key === 'Escape') { e.stopPropagation(); close(); }
      if (e.key === 'ArrowDown') { e.preventDefault(); const d = valid(value) ? value : ymd(new Date()); setFocused(d); setMonth(date(d)); setOpen(true); }
    }}>
      <span id={`${id}-value`} className="truncate">{valid(value) ? date(value).toLocaleDateString('es-CO', { day: 'numeric', month: 'long', year: 'numeric' }) : 'Seleccionar fecha'}</span>
      <CalendarDays size={18} className="shrink-0 text-gold" />
    </button>
    {open && createPortal(<div ref={panel} id={id} role="dialog" aria-label={label} className="dropdown-panel p-3" style={position} onBlur={e => {
      if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget) && !trigger.current?.contains(e.relatedTarget)) close();
    }} onKeyDown={e => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(true); }
    }}>
      <div className="mb-3 flex items-center justify-between gap-2">
        <button type="button" aria-label="Mes anterior" className="calendar-nav" onClick={() => moveMonth(-1)}><ChevronLeft size={18} /></button>
        <p aria-live="polite" className="text-center text-sm font-semibold text-white">{MESES[month.getMonth()]} {month.getFullYear()}</p>
        <button type="button" aria-label="Mes siguiente" className="calendar-nav" onClick={() => moveMonth(1)}><ChevronRight size={18} /></button>
      </div>
      <div className="calendar-weekdays">{DIAS_SEMANA.map(d => <span key={d}>{d}</span>)}</div>
      <div className="grid grid-cols-7 gap-1" onKeyDown={e => {
        const delta: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
        const day = date(focused);
        if (e.key in delta) day.setDate(day.getDate() + delta[e.key]);
        else if (e.key === 'Home') day.setDate(day.getDate() - (day.getDay() + 6) % 7);
        else if (e.key === 'End') day.setDate(day.getDate() + 6 - (day.getDay() + 6) % 7);
        else if (e.key === 'PageUp' || e.key === 'PageDown') { moveMonth(e.key === 'PageUp' ? -1 : 1); e.preventDefault(); return; }
        else return;
        e.preventDefault();
        const next = ymd(day);
        if (allowed(next)) { setFocused(next); setMonth(day); }
      }}>
        {Array.from({ length: offset }, (_, i) => <span key={`empty-${i}`} />)}
        {Array.from({ length: days }, (_, i) => {
          const d = ymd(new Date(month.getFullYear(), month.getMonth(), i + 1, 12));
          return <button key={d} type="button" data-date={d} data-selected={d === value} aria-pressed={d === value} aria-current={d === ymd(new Date()) ? 'date' : undefined} aria-label={date(d).toLocaleDateString('es-CO', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })} disabled={!allowed(d)} tabIndex={d === focused ? 0 : -1} className="calendar-day" onClick={() => choose(d)} onFocus={() => { if (focused !== d) setFocused(d); }}>{i + 1}</button>;
        })}
      </div>
      <div className="mt-3 flex justify-between border-t border-white/10 pt-2 text-sm">
        <button type="button" className="rounded-lg px-3 py-2 text-gold disabled:opacity-40" disabled={!allowed(ymd(new Date()))} onClick={() => choose(ymd(new Date()))}>Hoy</button>
        <button type="button" className="rounded-lg px-3 py-2 text-gray-400 hover:text-gold" onClick={() => close(true)}>Cerrar</button>
      </div>
    </div>, document.body)}
  </div>;
}
