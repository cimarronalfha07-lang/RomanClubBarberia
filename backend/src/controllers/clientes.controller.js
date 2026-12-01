import { limitar } from '../services/auth-seguridad.service.js';
import { ipKeyGenerator } from 'express-rate-limit';
import { pool } from "../config/db.js";
import { ApiError, asyncHandler } from "../utils/ApiError.js";

// Inserta o actualiza un cliente por su documento. Devuelve el id_cliente.
// Reutilizable desde citas (reserva pública o manual). Acepta una conexión (transacción).
export async function upsertCliente(
  { documento, nombre, telefono },
  conn = pool,
  actualizarExistente = true,
) {
  if (!documento) return null;
  const [r] = await conn.query(
    `
    INSERT INTO clientes (documento, nombre, telefono)
    VALUES (?,?,?)
    ON DUPLICATE KEY UPDATE
      ${actualizarExistente ? "nombre = VALUES(nombre), telefono = COALESCE(VALUES(telefono), telefono)" : "id_cliente = LAST_INSERT_ID(id_cliente)"}
  `,
    [documento, nombre || "Sin nombre", telefono || null],
  );
  if (r.insertId) return r.insertId;
  const [row] = await conn.query(
    "SELECT id_cliente FROM clientes WHERE documento = ?",
    [documento],
  );
  return row[0]?.id_cliente || null;
}

// Public booking convenience only; never grants access to history or the internal panel.
// Persistent limits constrain document enumeration.
export const autocompletarPublic = asyncHandler(async (req,res) => {
  const start=Date.now(), documento=req.body.documento;
  if (typeof documento!=='string' || !documento.trim() || documento.length>40)
    throw new ApiError(400,'Escribe un documento válido.');
  await limitar('cliente-autocompletar-ip',ipKeyGenerator(req.ip),30);
  await limitar('cliente-autocompletar-documento',documento.trim(),10);
  const [[cliente]]=await pool.query('SELECT nombre,telefono FROM clientes WHERE documento=? LIMIT 1',[documento.trim()]);
  await new Promise(resolve=>setTimeout(resolve,Math.max(0,150-(Date.now()-start))));
  res.json(cliente ? {ok:true,coincide:true,nombre:cliente.nombre,telefono:cliente.telefono || ''} : {ok:true,coincide:false});
});

// GET /api/clientes  (panel) - lista con conteo de citas y última visita
export const listar = asyncHandler(async (req, res) => {
  const { q } = req.query;
  const where = [];
  const params = [req.user.id];
  if (q) {
    where.push("(c.documento LIKE ? OR c.nombre LIKE ? OR c.telefono LIKE ?)");
    params.push(`%${q}%`, `%${q}%`, `%${q}%`);
  }
  const [rows] = await pool.query(
    `
    SELECT c.id_cliente,c.documento,c.nombre,c.telefono,
           COUNT(ci.id_cita) AS total_citas,
           MAX(ci.fecha) AS ultima_visita
    FROM clientes c
    LEFT JOIN citas ci ON ci.id_cliente = c.id_cliente AND ci.id_empleado = ?
    ${where.length ? "WHERE " + where.join(" AND ") : ""}
    GROUP BY c.id_cliente
    ORDER BY c.nombre
  `,
    params,
  );
  res.json({ ok: true, data: rows });
});

// GET /api/clientes/:id - detalle + historial de citas
export const obtener = asyncHandler(async (req, res) => {
  const pagina = req.query.pagina ?? '1', limite = req.query.limite ?? '5';
  if (typeof pagina !== 'string' || !/^[1-9]\d{0,5}$/.test(pagina) ||
      typeof limite !== 'string' || !/^[1-9]\d?$/.test(limite) || Number(limite)>20)
    throw new ApiError(400, 'Selecciona una página válida del historial.');
  const [rows] = await pool.query(
    'SELECT id_cliente,documento,nombre,telefono FROM clientes WHERE id_cliente = ?',
    [req.params.id],
  );
  if (!rows[0]) throw new ApiError(404, 'Cliente no encontrado.');
  const [[conteo]] = await pool.query(
    'SELECT COUNT(*) total FROM citas WHERE id_cliente=? AND id_empleado=?',
    [req.params.id, req.user.id],
  );
  const paginas = Math.max(1, Math.ceil(Number(conteo.total)/Number(limite)));
  const actual = Math.min(Number(pagina), paginas);
  const [citas] = await pool.query(
    `SELECT ci.id_cita, ci.fecha, ci.hora_inicio, ci.estado, ci.precio_final, ci.precio_estimado,
           s.nombre AS servicio_nombre, u.nombre AS empleado_nombre
    FROM citas ci
    LEFT JOIN servicios s ON s.id_servicio = ci.id_servicio
    LEFT JOIN usuarios u ON u.id_usuario = ci.id_empleado
    WHERE ci.id_cliente = ? AND ci.id_empleado = ?
    ORDER BY ci.fecha DESC, ci.hora_inicio DESC, ci.id_cita DESC LIMIT ? OFFSET ?`,
    [req.params.id, req.user.id, Number(limite), (actual-1)*Number(limite)],
  );
  res.json({ ok: true, data: {...rows[0], historial: citas, total_citas: Number(conteo.total),
    historial_pagina: actual, historial_limite: Number(limite), historial_paginas: paginas} });
});

// POST /api/clientes  (ADMIN)
export const crear = asyncHandler(async (req, res) => {
  const { documento, nombre, telefono } = req.body;
  if (!documento || !nombre)
    throw new ApiError(400, "Documento y nombre son obligatorios.");
  const [r] = await pool.query(
    "INSERT INTO clientes (documento, nombre, telefono) VALUES (?,?,?)",
    [documento, nombre, telefono || null],
  );
  res
    .status(201)
    .json({ ok: true, id: r.insertId, message: "Cliente registrado." });
});

// PUT /api/clientes/:id  (ADMIN)
export const actualizar = asyncHandler(async (req, res) => {
  const { documento, nombre, telefono } = req.body;
  const [r] = await pool.query(
    `
    UPDATE clientes SET
      documento = COALESCE(?, documento),
      nombre = COALESCE(?, nombre),
      telefono = ?
    WHERE id_cliente = ?
  `,
    [documento ?? null, nombre ?? null, telefono ?? null, req.params.id],
  );
  if (!r.affectedRows) throw new ApiError(404, "Cliente no encontrado.");
  res.json({ ok: true, message: "Cliente actualizado." });
});

// DELETE /api/clientes/:id  (ADMIN)
export const eliminar = asyncHandler(async (req, res) => {
  const [r] = await pool.query("DELETE FROM clientes WHERE id_cliente = ?", [
    req.params.id,
  ]);
  if (!r.affectedRows) throw new ApiError(404, "Cliente no encontrado.");
  res.json({ ok: true, message: "Cliente eliminado." });
});
