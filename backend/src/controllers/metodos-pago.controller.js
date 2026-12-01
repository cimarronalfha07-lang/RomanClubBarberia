import { randomUUID } from 'node:crypto';
import { pool } from '../config/db.js';
import { ApiError, asyncHandler } from '../utils/ApiError.js';
import { EFECTIVO } from '../services/metodos-pago.service.js';

function campos(b) {
  return [
    ['entidad', 100, 'Nombre de la entidad'],
    ['titular', 120, 'Titular'],
    ['numero_cuenta', 80, 'Número de cuenta'],
  ].map(([k, max, nombre]) => {
    if (typeof b[k] !== 'string' || !b[k].trim() || b[k].trim().length > max)
      throw new ApiError(
        400,
        `${nombre}: completa el campo (máximo ${max} caracteres).`,
      );
    const valor = b[k].trim();
    if (k === 'entidad' && valor.toLocaleUpperCase() === 'EFECTIVO')
      throw new ApiError(400, 'Efectivo ya existe como método predeterminado.');
    return valor;
  });
}
function editable(codigo) {
  if (codigo === 'EFECTIVO')
    throw new ApiError(
      400,
      'Efectivo es predeterminado y no se puede modificar ni archivar.',
    );
}
export const listar = asyncHandler(async (req, res) => {
  const todos = req.user.rol === 'ADMIN' && req.query.todos === '1';
  const [rows] = await pool.query(
    `SELECT codigo,entidad,titular,numero_cuenta,activo FROM negocio_metodos_pago ${todos ? '' : 'WHERE activo=1'} ORDER BY entidad,titular`,
  );
  res.json({ ok: true, data: [EFECTIVO, ...rows] });
});
export const crear = asyncHandler(async (req, res) => {
  const datos = campos(req.body),
    codigo = 'MP_' + randomUUID().replaceAll('-', '');
  await pool.query(
    'INSERT INTO negocio_metodos_pago (codigo,entidad,titular,numero_cuenta) VALUES (?,?,?,?)',
    [codigo, ...datos],
  );
  res.status(201).json({ ok: true, codigo });
});
export const editar = asyncHandler(async (req, res) => {
  editable(req.params.codigo);
  const datos = campos(req.body);
  const [r] = await pool.query(
    'UPDATE negocio_metodos_pago SET entidad=?,titular=?,numero_cuenta=? WHERE codigo=?',
    [...datos, req.params.codigo],
  );
  if (!r.affectedRows) throw new ApiError(404, 'Método no encontrado.');
  res.json({ ok: true });
});
export const estado = asyncHandler(async (req, res) => {
  editable(req.params.codigo);
  if (typeof req.body.activo !== 'boolean')
    throw new ApiError(400, 'Estado inválido.');
  const [r] = await pool.query(
    'UPDATE negocio_metodos_pago SET activo=? WHERE codigo=?',
    [req.body.activo ? 1 : 0, req.params.codigo],
  );
  if (!r.affectedRows) throw new ApiError(404, 'Método no encontrado.');
  res.json({ ok: true });
});
