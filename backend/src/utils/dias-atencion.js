import { ApiError } from './ApiError.js';

// Weekday numbers follow JavaScript: Sunday=0, Monday=1, ... Saturday=6.
export const DIAS_ATENCION_DEFAULT = [1, 2, 3, 4, 5, 6];
export function normalizarDiasAtencion(value = DIAS_ATENCION_DEFAULT) {
  let dias = value;
  if (typeof dias === 'string') {
    try { dias = JSON.parse(dias); } catch { throw new ApiError(400, 'Revisa los días de atención.'); }
  }
  if (!Array.isArray(dias) || dias.length > 7 || dias.some(d => !Number.isInteger(d) || d < 0 || d > 6) || new Set(dias).size !== dias.length)
    throw new ApiError(400, 'Selecciona días válidos de lunes a domingo.');
  return [...dias].sort((a, b) => a - b);
}
export const atiendeEnFecha = (fecha, dias) => normalizarDiasAtencion(dias).includes(new Date(fecha + 'T12:00:00Z').getUTCDay());
