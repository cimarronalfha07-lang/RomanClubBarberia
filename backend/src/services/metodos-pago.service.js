import { ApiError } from '../utils/ApiError.js';
export const EFECTIVO = Object.freeze({
  codigo: 'EFECTIVO',
  entidad: 'Efectivo',
  titular: '',
  numero_cuenta: '',
  activo: 1,
});

// Hold a shared lock until the charge commits, so its account snapshot and
// availability cannot change halfway through a multi-item checkout.
export async function resolverMetodo(conn, codigo = 'EFECTIVO') {
  if (codigo === 'EFECTIVO') return { ...EFECTIVO };
  if (typeof codigo !== 'string' || !/^MP_[a-f0-9]{32}$/.test(codigo))
    throw new ApiError(400, 'Selecciona un método de pago configurado.');
  const [[m]] = await conn.query(
    'SELECT codigo,entidad,titular,numero_cuenta,activo FROM negocio_metodos_pago WHERE codigo=? AND activo=1 LOCK IN SHARE MODE',
    [codigo],
  );
  if (!m)
    throw new ApiError(
      400,
      'El método de pago ya no está disponible. Actualiza y selecciona otro.',
    );
  return m;
}
export function etiquetaMetodo(m) {
  return m.codigo === 'EFECTIVO'
    ? 'Efectivo'
    : `${m.entidad} · ${m.titular} · ${m.numero_cuenta}`;
}
