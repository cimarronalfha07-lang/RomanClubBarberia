import type { InputHTMLAttributes } from 'react';
import { Input } from './ui';

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'value' | 'onChange'> & {
  label?: string;
  value: string | number;
  onValueChange: (value: string) => void;
};

export default function PesosInput({ value, onValueChange, ...props }: Props) {
  const mostrar = (v: string | number) => v === '' ? '' : Math.round(Number(v)).toLocaleString('es-CO', { maximumFractionDigits: 0 });
  return <Input {...props} type="text" inputMode="numeric" value={mostrar(value)} onChange={e => {
    const input = e.currentTarget;
    const escrito = input.value;
    if (/[^\d.,$\s]/.test(escrito)) return;
    // Accept Colombian thousands separators and pasted amounts such as $25.000,00.
    const entero = escrito.split(',')[0].replace(/\D/g, '');
    const antes = escrito.slice(0, input.selectionStart ?? escrito.length).split(',')[0].replace(/\D/g, '').length;
    onValueChange(entero);
    requestAnimationFrame(() => {
      if (document.activeElement !== input) return;
      const texto = mostrar(entero);
      let posicion = 0, digitos = 0;
      while (posicion < texto.length && digitos < antes) {
        if (/\d/.test(texto[posicion])) digitos++;
        posicion++;
      }
      input.setSelectionRange(posicion, posicion);
    });
  }} />;
}
