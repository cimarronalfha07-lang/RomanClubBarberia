import { Select } from './ui';
import { toHHMM, toHora12, toMin } from '../utils/horario';

export default function TimeField({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  const current = value.slice(0, 5);
  const horas = Array.from({ length: 96 }, (_, i) => toHHMM(i * 15));
  // Preserve previously saved times even when they aren't a quarter-hour boundary.
  if (/^([01]\d|2[0-3]):[0-5]\d$/.test(current) && !horas.includes(current)) horas.push(current);
  return <Select label={label} value={current} onChange={e => onChange(e.target.value)}>
    <option value="" disabled>Seleccionar hora</option>
    {horas.sort().map(h => <option key={h} value={h}>{toHora12(toMin(h))}</option>)}
  </Select>;
}
