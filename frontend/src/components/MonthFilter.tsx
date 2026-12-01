import { Select } from './ui';
import { fechaLocal } from '../services/finanzas';

const meses = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];

export default function MonthFilter({ value, onChange, fullWidth = false }: { value: string; onChange: (value: string) => void; fullWidth?: boolean }) {
  const [year, month] = value.split('-');
  const actual = Number(fechaLocal().slice(0, 4));
  const desde = Math.min(actual - 10, Number(year));
  const hasta = Math.max(actual + 2, Number(year));
  return (
    <div className={`grid w-full max-w-full min-w-0 grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] gap-2 ${fullWidth ? '' : 'sm:w-72'}`} role="group" aria-label="Filtrar por mes">
      <Select label="Mes" value={month} onChange={e => onChange(`${year}-${e.target.value}`)}>
        {meses.map((nombre, i) => <option key={nombre} value={String(i + 1).padStart(2, '0')}>{nombre}</option>)}
      </Select>
      <Select label="Año" value={year} onChange={e => onChange(`${e.target.value}-${month}`)}>
        {Array.from({ length: hasta - desde + 1 }, (_, i) => hasta - i).map(y => <option key={y} value={String(y)}>{y}</option>)}
      </Select>
    </div>
  );
}
