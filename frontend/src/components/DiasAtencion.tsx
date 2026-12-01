export const DIAS_ATENCION = [
  { id: 1, nombre: 'Lunes' }, { id: 2, nombre: 'Martes' }, { id: 3, nombre: 'Miércoles' },
  { id: 4, nombre: 'Jueves' }, { id: 5, nombre: 'Viernes' }, { id: 6, nombre: 'Sábado' }, { id: 0, nombre: 'Domingo' },
];

export default function DiasAtencion({ value, onChange }: { value: number[]; onChange: (dias: number[]) => void }) {
  return <fieldset className="mt-5 space-y-3">
    <legend className="text-sm font-medium text-gray-300">Días que atiendo</legend>
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
      {DIAS_ATENCION.map(d => <button key={d.id} type="button" aria-pressed={value.includes(d.id)} onClick={() => onChange(value.includes(d.id) ? value.filter(id => id !== d.id) : [...value, d.id].sort((a, b) => a - b))} className={`min-h-11 min-w-0 rounded-xl border px-2 py-2 text-sm transition ${value.includes(d.id) ? 'border-gold/60 bg-gold/15 text-gold' : 'border-white/10 text-gray-400 hover:border-gold/30'}`}>{d.nombre}</button>)}
    </div>
    <p className="text-xs text-gray-400">Tu jornada se aplica a los días seleccionados.{!value.length ? ' Sin días seleccionados no recibirás nuevas reservas.' : ''} Las citas ya agendadas se conservan.</p>
  </fieldset>;
}
