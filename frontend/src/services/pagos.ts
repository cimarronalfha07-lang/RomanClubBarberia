import { api } from './api';
export interface MetodoPago {
  codigo: string;
  entidad: string;
  titular: string;
  numero_cuenta: string;
  activo: number;
}
export const efectivo: MetodoPago = {
  codigo: 'EFECTIVO',
  entidad: 'Efectivo',
  titular: '',
  numero_cuenta: '',
  activo: 1,
};
export const metodosPagoApi = {
  listar: (todos = false) =>
    api
      .get('/finanzas/metodos-pago', { params: todos ? { todos: '1' } : {} })
      .then((r) => r.data.data as MetodoPago[]),
  crear: (datos: Pick<MetodoPago, 'entidad' | 'titular' | 'numero_cuenta'>) =>
    api.post('/finanzas/metodos-pago', datos).then((r) => r.data),
  editar: (
    codigo: string,
    datos: Pick<MetodoPago, 'entidad' | 'titular' | 'numero_cuenta'>,
  ) => api.put(`/finanzas/metodos-pago/${codigo}`, datos),
  estado: (codigo: string, activo: boolean) =>
    api.put(`/finanzas/metodos-pago/${codigo}/estado`, { activo }),
};
function leerMetodo(detalle: MetodoPago | string | null | undefined) {
  return typeof detalle === 'string'
    ? (JSON.parse(detalle) as MetodoPago)
    : detalle;
}
export function nombreMetodo(
  codigo: string,
  detalle?: MetodoPago | string | null,
) {
  const m = leerMetodo(detalle);
  if (!m) return codigo === 'EFECTIVO' ? 'Efectivo' : codigo;
  return m.codigo === 'EFECTIVO'
    ? 'Efectivo'
    : `${m.entidad} · ${m.titular} · ${m.numero_cuenta}`;
}
export const cambioMetodos = () =>
  window.dispatchEvent(new Event('metodos-pago:cambio'));
