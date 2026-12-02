import { notificarCita } from '../services/alertas-panel.service.js';
import { atiendeEnFecha } from '../utils/dias-atencion.js';
import { leerCobro, corregirCobro } from "../services/cobros-citas.service.js";
import { resolverMetodo } from "../services/metodos-pago.service.js";
import {
  registrarOperacion,
  asegurarComisionConfigurada,
  guardarComision,
} from "../services/finanzas.service.js";
import {
  registrarCambioCita,
  procesarNotificaciones,
} from "../services/notificaciones-citas.service.js";
import {
  programarRecordatorios,
  inicioCita,
} from "../services/recordatorios.service.js";
import { pool } from "../config/db.js";
import { ApiError, asyncHandler } from "../utils/ApiError.js";
import { upsertCliente } from "./clientes.controller.js";
import { enviarWhatsapp } from "../services/whatsapp.service.js";
import { msgConfirmacion } from "../services/mensajes.js";

const SELECT_CITA = `SELECT c.*, (SELECT COALESCE(SUM(o.total),0) FROM negocio_operaciones o WHERE o.id_cita=c.id_cita AND o.tipo='VENTA' AND o.anulada=0) AS productos_total, s.nombre AS servicio_nombre, s.categoria AS servicio_categoria,
 u.nombre AS empleado_nombre,
 (SELECT GROUP_CONCAT(sv.nombre SEPARATOR ' + ') FROM cita_servicios cs JOIN servicios sv ON sv.id_servicio=cs.id_servicio WHERE cs.id_cita=c.id_cita) AS servicios_nombres
 FROM citas c LEFT JOIN servicios s ON s.id_servicio=c.id_servicio LEFT JOIN usuarios u ON u.id_usuario=c.id_empleado`;
const toMin = (hora) => {
  const [h, m] = String(hora).split(":").map(Number);
  return h * 60 + m;
};
function sumarMinutos(hora, minutos) {
  const total = toMin(hora) + Number(minutos);
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}:00`;
}
async function hayChoque(
  { id_empleado, fecha, hora_inicio, hora_fin, excluirId = null },
  conn = pool,
) {
  const [rows] = await conn.query(
    `SELECT id_cita FROM citas WHERE id_empleado=? AND fecha=? AND estado='PENDIENTE'
 AND (? IS NULL OR id_cita<>?) AND hora_inicio<? AND COALESCE(hora_fin,hora_inicio)>?`,
    [id_empleado, fecha, excluirId, excluirId, hora_fin, hora_inicio],
  );
  return rows.length > 0;
}
async function resolverServicios(
  { servicios, id_servicio },
  conn = pool,
) {
  const ids = [
    ...new Set(
      (Array.isArray(servicios)
        ? servicios
        : id_servicio
          ? [id_servicio]
          : []
      ).map(Number),
    ),
  ];
  if (
    !ids.length ||
    ids.length > 20 ||
    ids.some((id) => !Number.isInteger(id) || id < 1)
  )
    throw new ApiError(400, "Selecciona al menos un servicio.");
  const [detalles] = await conn.query(
    `SELECT * FROM servicios WHERE id_servicio IN (${ids.map(() => "?").join(",")})`,
    ids,
  );
  if (detalles.length !== ids.length)
    throw new ApiError(400, "Uno de los servicios no está disponible.");
  return {
    detalles,
    totalDur: detalles.reduce((n, s) => n + s.duracion_minutos, 0),
    totalPrecio: detalles.reduce((n, s) => n + Number(s.precio), 0),
  };
}
async function guardarCitaServicios(conn, id, detalles) {
  await conn.query(
    "INSERT INTO cita_servicios (id_cita,id_servicio,precio,duracion_minutos) VALUES ?",
    [detalles.map((s) => [id, s.id_servicio, s.precio, s.duracion_minutos])],
  );
}
async function validarReserva(conn, b, empleado, excluirId = null) {
  // Serialize bookings for this professional to prevent concurrent reservations taking the same slot.
  const [users] = await conn.query(
    "SELECT id_usuario FROM usuarios WHERE id_usuario=? AND estado='ACTIVO' FOR UPDATE",
    [empleado],
  );
  if (!users.length)
    throw new ApiError(400, "Elige un profesional disponible.");
  await asegurarComisionConfigurada(conn, empleado);
  const [perfiles] = await conn.query(
    "SELECT * FROM empleados_perfiles WHERE id_usuario=?",
    [empleado],
  );
  const perfil = perfiles[0];
  if (!perfil)
    throw new ApiError(
      400,
      "Configura primero tu profesión, servicios y horario en Usuario.",
    );
  const info = await resolverServicios(b, conn);
  const [asign] = await conn.query(
    "SELECT id_servicio FROM empleado_servicios WHERE id_usuario=?",
    [empleado],
  );
  const categoria =
    perfil.especialidad === "BARBERO"
      ? "BARBERIA"
      : perfil.especialidad === "MANICURISTA"
        ? "MANICURISMO"
        : "OTRO";
  if (
    info.detalles.some(
      (s) =>
        s.categoria !== categoria ||
        !asign.some((a) => a.id_servicio === s.id_servicio),
    )
  )
    throw new ApiError(
      400,
      "Selecciona servicios que ofrezca este profesional.",
    );
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(b.fecha || "") ||
    !/^([01]\d|2[0-3]):[0-5]\d(:00)?$/.test(b.hora_inicio || "")
  )
    throw new ApiError(400, "Revisa la fecha y la hora.");
  const objetivo = inicioCita(b);
  const fechaReal = new Date(b.fecha + 'T12:00:00Z');
  if (!Number.isFinite(objetivo) || !Number.isFinite(fechaReal.getTime()) || fechaReal.toISOString().slice(0, 10) !== b.fecha || objetivo <= Date.now())
    throw new ApiError(400, "Selecciona una fecha y hora futuras.");
  if (!atiendeEnFecha(b.fecha, perfil.dias_atencion ?? undefined))
    throw new ApiError(400, "El profesional no atiende ese día. Selecciona uno de sus días de atención.");
  const inicio = toMin(b.hora_inicio),
    fin = inicio + info.totalDur;
  if (inicio < toMin(perfil.hora_apertura) || fin > toMin(perfil.hora_cierre))
    throw new ApiError(400, "La cita debe quedar dentro de tu jornada.");
  const hora_fin = sumarMinutos(b.hora_inicio, info.totalDur);
  if (
    await hayChoque(
      {
        id_empleado: empleado,
        fecha: b.fecha,
        hora_inicio: b.hora_inicio,
        hora_fin,
        excluirId,
      },
      conn,
    )
  )
    throw new ApiError(409, "Ese horario ya está ocupado. Elige otro.");
  return { ...info, hora_fin };
}
async function confirmarWhatsapp(id, b, empleado, detalles) {
  try {
    const [[u]] = await pool.query(
      "SELECT nombre FROM usuarios WHERE id_usuario=?",
      [empleado],
    );
    const ok = await enviarWhatsapp(
      empleado,
      b.telefono_cliente,
      msgConfirmacion({
        nombre: b.nombre_cliente,
        fecha: b.fecha,
        hora: b.hora_inicio,
        servicios: detalles.map((s) => s.nombre).join(" + "),
        profesional: u?.nombre,
      }),
      {
        vence: inicioCita(b),
        vigente: async () => {
          const [[c]] = await pool.query(
            "SELECT id_cita FROM citas WHERE id_cita=? AND estado='PENDIENTE' AND fecha=? AND hora_inicio=? AND confirmacion_enviada=0 AND NOT EXISTS (SELECT 1 FROM cita_notificaciones n WHERE n.id_cita=citas.id_cita)",
            [id, b.fecha, b.hora_inicio],
          );
          return !!c;
        },
      },
    );
    if (ok)
      await pool.query(
        "UPDATE citas SET confirmacion_enviada=1 WHERE id_cita=?",
        [id],
      );
  } catch (e) {
    console.error("Confirmación pendiente:", e.message);
  }
}
async function crearReserva(req, res, publica) {
  const b = { ...req.body },
    empleado = publica ? Number(b.id_empleado) : req.user.id;
  if (!Number.isSafeInteger(empleado) || empleado < 1)
    throw new ApiError(400, "Elige un profesional disponible.");
  if (
    typeof b.nombre_cliente !== "string" ||
    !b.nombre_cliente.trim() ||
    b.nombre_cliente.length > 120 ||
    typeof b.telefono_cliente !== "string" ||
    b.telefono_cliente.length > 30 ||
    !/^\+?[\d\s().-]+$/.test(b.telefono_cliente) ||
    !/^\d{7,15}$/.test(b.telefono_cliente.replace(/\D/g, "")) ||
    (b.documento_cliente != null &&
      (typeof b.documento_cliente !== "string" ||
        b.documento_cliente.length > 40)) ||
    (publica && !b.documento_cliente?.trim())
  )
    throw new ApiError(
      400,
      "Revisa el nombre, documento y teléfono de la reserva.",
    );
  b.nombre_cliente = b.nombre_cliente.trim();
  b.telefono_cliente = b.telefono_cliente.trim();
  b.documento_cliente = b.documento_cliente?.trim();
  if (!b.nombre_cliente?.trim() || !b.telefono_cliente?.trim())
    throw new ApiError(400, "Nombre y teléfono son obligatorios.");
  const conn = await pool.getConnection();
  let id, info;
  try {
    await conn.beginTransaction();
    info = await validarReserva(conn, b, empleado);
    const cliente = await upsertCliente(
      {
        documento: b.documento_cliente,
        nombre: b.nombre_cliente,
        telefono: b.telefono_cliente,
      },
      conn,
      !publica,
    );
    const [r] = await conn.query(
      `INSERT INTO citas (id_cliente,documento_cliente,nombre_cliente,telefono_cliente,id_servicio,id_empleado,fecha,hora_inicio,hora_fin,estado,precio_estimado,creado_por)
 VALUES (?,?,?,?,?,?,?,?,?,'PENDIENTE',?,?)`,
      [
        cliente,
        b.documento_cliente || null,
        b.nombre_cliente.trim(),
        b.telefono_cliente.trim(),
        info.detalles[0].id_servicio,
        empleado,
        b.fecha,
        b.hora_inicio,
        info.hora_fin,
        info.totalPrecio,
        publica ? "CLIENTE" : req.user.rol,
      ],
    );
    id = r.insertId;
    await guardarCitaServicios(conn, id, info.detalles);
    await programarRecordatorios(conn, id, b);
    await notificarCita(conn, id, 'NUEVA');
    await conn.commit();
  } catch (e) {
    await conn.rollback();
    throw e;
  } finally {
    conn.release();
  }
  void confirmarWhatsapp(id, b, empleado, info.detalles);
  res.status(201).json({ ok: true, id, message: "Cita reservada." });
}
export const crearPublic = asyncHandler((req, res) =>
  crearReserva(req, res, true),
);
export const crear = asyncHandler((req, res) => crearReserva(req, res, false));
export const disponibilidad = asyncHandler(async (req, res) => {
  const { id_empleado, fecha, desde, hasta } = req.query;
  const profesional = Number(id_empleado);
  if (!Number.isSafeInteger(profesional) || profesional < 1)
    throw new ApiError(400, "Indica el profesional.");
  for (const value of [fecha, desde, hasta]) {
    if (
      value !== undefined &&
      (typeof value !== "string" ||
        !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
        !Number.isFinite(Date.parse(value + "T00:00:00Z")) ||
        new Date(value + "T00:00:00Z").toISOString().slice(0, 10) !== value)
    )
      throw new ApiError(400, "Revisa las fechas de disponibilidad.");
  }
  const hoy = new Date(),
    desdePorDefecto = `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, "0")}-${String(hoy.getDate()).padStart(2, "0")}`;
  const inicio = desde || fecha || desdePorDefecto;
  const fin =
    hasta ||
    fecha ||
    new Date(Date.parse(inicio + "T00:00:00Z") + 92 * 86400000)
      .toISOString()
      .slice(0, 10);
  if (fin < inicio || Date.parse(fin) - Date.parse(inicio) > 93 * 86400000)
    throw new ApiError(400, "Consulta un rango de hasta tres meses.");
  await asegurarComisionConfigurada(pool, profesional);
  const w = ["estado='PENDIENTE'", "id_empleado=?"],
    p = [profesional];
  for (const [v, sql] of [
    [fecha, "fecha=?"],
    [inicio, "fecha>=?"],
    [fin, "fecha<=?"],
  ])
    if (v) {
      w.push(sql);
      p.push(v);
    }
  const [rows] = await pool.query(
    `SELECT fecha,hora_inicio,hora_fin FROM citas WHERE ${w.join(" AND ")} ORDER BY fecha,hora_inicio`,
    p,
  );
  res.json({ ok: true, data: rows });
});
// Checkout exposes only saleable products, never purchase costs or inventory history.
export const productosVenta = asyncHandler(async (_req, res) => {
  const [rows] = await pool.query(
    "SELECT id_producto,nombre,categoria,unidad,destino,precio_venta,stock_actual FROM inventario_productos WHERE activo=1 AND destino IN ('VENTA','AMBOS') ORDER BY nombre",
  );
  res.json({ ok: true, data: rows });
});
export const listar = asyncHandler(async (req, res) => {
  let empleado = req.user.id;
  if (req.query.id_empleado !== undefined) {
    if (typeof req.query.id_empleado !== "string" || !/^\d+$/.test(req.query.id_empleado))
      throw new ApiError(400, "Selecciona un profesional válido.");
    const solicitado = Number(req.query.id_empleado);
    if (!Number.isSafeInteger(solicitado) || solicitado < 1)
      throw new ApiError(400, "Selecciona un profesional válido.");
    if (solicitado !== req.user.id) {
      if (req.user.rol !== "ADMIN")
        throw new ApiError(403, "Solo puedes consultar tus propias citas.");
      const [[usuario]] = await pool.query(
        "SELECT id_usuario FROM usuarios WHERE id_usuario=? AND rol='EMPLEADO'",
        [solicitado],
      );
      if (!usuario) throw new ApiError(404, "Profesional no encontrado.");
      empleado = solicitado;
    }
  }
  const w = ["c.id_empleado=?"],
    p = [empleado];
  for (const [key, sql] of [
    ["estado", "c.estado=?"],
    ["fecha", "c.fecha=?"],
    ["desde", "c.fecha>=?"],
    ["hasta", "c.fecha<=?"],
  ])
    if (req.query[key]) {
      w.push(sql);
      p.push(req.query[key]);
    }
  const [rows] = await pool.query(
    `${SELECT_CITA} WHERE ${w.join(" AND ")} ORDER BY c.fecha,c.hora_inicio`,
    p,
  );
  res.json({ ok: true, data: rows });
});
export const obtener = asyncHandler(async (req, res) => {
  const [rows] = await pool.query(
    `${SELECT_CITA} WHERE c.id_cita=? AND c.id_empleado=?`,
    [req.params.id, req.user.id],
  );
  if (!rows[0]) throw new ApiError(404, "Cita no encontrada.");
  const [servicios] = await pool.query(
    "SELECT id_servicio FROM cita_servicios WHERE id_cita=?",
    [req.params.id],
  );
  res.json({
    ok: true,
    data: { ...rows[0], servicios: servicios.map((s) => s.id_servicio) },
  });
});
// A receipt belongs to the appointment's professional, including administrators.
export const obtenerCobro = asyncHandler(async (req, res) => {
  res.json({
    ok: true,
    data: await leerCobro(pool, req.params.id, req.user.id),
  });
});
export const editarCobro = asyncHandler(async (req, res) => {
  const conn = await pool.getConnection();
  try {
    await conn.query("SET TRANSACTION ISOLATION LEVEL READ COMMITTED");
    await conn.beginTransaction();
    await corregirCobro(conn, req.params.id, req.user, req.body);
    await conn.commit();
    res.json({ ok: true, message: "Cobro corregido." });
  } catch (e) {
    await conn.rollback();
    if (e.code === "ER_DUP_ENTRY")
      throw new ApiError(
        409,
        "La corrección ya fue registrada. Vuelve a abrir el cobro.",
      );
    throw e;
  } finally {
    conn.release();
  }
});
function despacharNotificaciones(req) {
  void (
    req.app.locals.procesarNotificaciones || procesarNotificaciones
  )().catch((e) => console.error("Avisos de cambios de cita:", e.message));
}
export const actualizar = asyncHandler(async (req, res) => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [[old]] = await conn.query(
      "SELECT * FROM citas WHERE id_cita=? AND id_empleado=? FOR UPDATE",
      [req.params.id, req.user.id],
    );
    if (!old) throw new ApiError(404, "Cita no encontrada.");
    if (old.estado !== "PENDIENTE")
      throw new ApiError(409, "Solo puedes editar citas pendientes.");
    const [actuales] = await conn.query(
      "SELECT id_servicio FROM cita_servicios WHERE id_cita=?",
      [old.id_cita],
    );
    const b = { ...old, ...req.body, id_empleado: old.id_empleado };
    if (
      req.body.servicios === undefined &&
      req.body.id_servicio === undefined &&
      actuales.length
    )
      b.servicios = actuales.map((s) => s.id_servicio);
    const info = await validarReserva(conn, b, req.user.id, old.id_cita);
    if (!b.nombre_cliente?.trim() || !b.telefono_cliente?.trim())
      throw new ApiError(400, "Nombre y teléfono son obligatorios.");
    b.nombre_cliente = b.nombre_cliente.trim();
    b.telefono_cliente = b.telefono_cliente.trim();
    const reagendada = inicioCita(old) !== inicioCita(b);
    const ids = (values) =>
      values
        .map(Number)
        .sort((a, b) => a - b)
        .join(",");
    const cambio =
      reagendada ||
      old.nombre_cliente !== b.nombre_cliente ||
      old.telefono_cliente !== b.telefono_cliente ||
      (old.documento_cliente || "") !== (b.documento_cliente || "") ||
      old.hora_fin !== info.hora_fin ||
      Number(old.precio_estimado) !== info.totalPrecio ||
      ids(actuales.map((s) => s.id_servicio)) !==
        ids(info.detalles.map((s) => s.id_servicio));
    await conn.query(
      `UPDATE citas SET nombre_cliente=?,telefono_cliente=?,documento_cliente=?,id_servicio=?,fecha=?,hora_inicio=?,hora_fin=?,precio_estimado=? WHERE id_cita=?`,
      [
        b.nombre_cliente,
        b.telefono_cliente,
        b.documento_cliente || null,
        info.detalles[0].id_servicio,
        b.fecha,
        b.hora_inicio,
        info.hora_fin,
        info.totalPrecio,
        old.id_cita,
      ],
    );
    await conn.query("DELETE FROM cita_servicios WHERE id_cita=?", [
      old.id_cita,
    ]);
    await guardarCitaServicios(conn, old.id_cita, info.detalles);
    if (reagendada) await programarRecordatorios(conn, old.id_cita, b);
    if (cambio)
      await registrarCambioCita(
        conn,
        old.id_cita,
        b,
        reagendada ? "REAGENDADA" : "ACTUALIZADA",
        old,
        req.user.nombre,
        info.detalles.map((s) => s.nombre).join(" + "),
      );
    if (cambio) await notificarCita(conn, old.id_cita, reagendada ? 'REAGENDADA' : 'ACTUALIZADA');
    await conn.commit();
    despacharNotificaciones(req);
    res.json({ ok: true, message: "Cita actualizada." });
  } catch (e) {
    await conn.rollback();
    throw e;
  } finally {
    conn.release();
  }
});
export const cancelar = asyncHandler(async (req, res) => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [[c]] = await conn.query(
      "SELECT * FROM citas WHERE id_cita=? AND id_empleado=? AND estado='PENDIENTE' FOR UPDATE",
      [req.params.id, req.user.id],
    );
    if (!c) throw new ApiError(404, "Cita pendiente no encontrada.");
    const [servicios] = await conn.query(
      "SELECT s.nombre FROM cita_servicios cs JOIN servicios s ON s.id_servicio=cs.id_servicio WHERE cs.id_cita=?",
      [c.id_cita],
    );
    await conn.query("UPDATE citas SET estado='CANCELADA' WHERE id_cita=?", [
      c.id_cita,
    ]);
    await conn.query(
      "UPDATE cita_recordatorios SET estado='OMITIDO' WHERE id_cita=? AND estado IN ('PENDIENTE','ENVIANDO')",
      [c.id_cita],
    );
    await registrarCambioCita(
      conn,
      c.id_cita,
      c,
      "CANCELADA",
      c,
      req.user.nombre,
      servicios.map((s) => s.nombre).join(" + "),
    );
    await notificarCita(conn, c.id_cita, 'CANCELADA');
    await conn.commit();
    despacharNotificaciones(req);
    res.json({ ok: true, message: "Cita cancelada." });
  } catch (e) {
    await conn.rollback();
    throw e;
  } finally {
    conn.release();
  }
});
export const completar = asyncHandler(async (req, res) => {
  const precio = req.body.precio_final;
  if (
    precio !== undefined &&
    (!Number.isFinite(Number(precio)) || Number(precio) < 0)
  )
    throw new ApiError(400, "Precio inválido.");
  const metodo = req.body.metodo_pago || "EFECTIVO";
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [[c]] = await conn.query(
      "SELECT * FROM citas WHERE id_cita=? AND id_empleado=? FOR UPDATE",
      [req.params.id, req.user.id],
    );
    if (!c) throw new ApiError(404, "Cita no encontrada.");
    if (c.estado !== "PENDIENTE")
      throw new ApiError(409, "La cita ya fue completada o cancelada.");
    const pago = await resolverMetodo(conn, metodo);
    const total = Number(precio ?? c.precio_estimado ?? 0);
    await conn.query(
      "UPDATE citas SET estado='COMPLETADA',precio_final=? WHERE id_cita=?",
      [total, c.id_cita],
    );
    const [servs] = await conn.query(
      "SELECT id_servicio,precio FROM cita_servicios WHERE id_cita=?",
      [c.id_cita],
    );
    if (!servs.length)
      servs.push({ id_servicio: c.id_servicio, precio: total });
    const suma = servs.reduce((n, s) => n + Number(s.precio), 0);
    let acumulado = 0;
    for (let i = 0; i < servs.length; i++) {
      const s = servs[i],
        parte =
          i === servs.length - 1
            ? Math.round((total - acumulado) * 100) / 100
            : Math.round(
                (suma
                  ? (total * Number(s.precio)) / suma
                  : total / servs.length) * 100,
              ) / 100;
      acumulado += parte;
      await conn.query(
        "INSERT INTO servicios_realizados (id_cita,id_servicio,id_empleado,nombre_cliente,telefono_cliente,precio_cobrado,metodo_pago,metodo_detalle) VALUES (?,?,?,?,?,?,?,?)",
        [
          c.id_cita,
          s.id_servicio,
          req.user.id,
          c.nombre_cliente,
          c.telefono_cliente,
          parte,
          pago.codigo,
          JSON.stringify(pago),
        ],
      );
    }
    await guardarComision(conn, c.id_cita, req.user.id);
    if (req.body.productos?.length)
      await registrarOperacion(
        conn,
        req.user,
        {
          tipo: "VENTA",
          clave: "cita-productos-" + c.id_cita,
          items: req.body.productos,
          metodo,
          concepto: "Productos · " + c.nombre_cliente,
        },
        c.id_cita,
      );
    await notificarCita(conn, c.id_cita, 'COBRADA');
    await conn.commit();
    res.json({ ok: true, message: "Cita completada." });
  } catch (e) {
    await conn.rollback();
    throw e;
  } finally {
    conn.release();
  }
});
export const eliminar = asyncHandler(async (req, res) => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [r] = await conn.query("DELETE FROM citas WHERE id_cita=? AND id_empleado=? AND estado<>'COMPLETADA'",[req.params.id,req.user.id]);
    if(!r.affectedRows)throw new ApiError(404,'Cita no encontrada o ya completada.');
    await conn.query("UPDATE alertas_panel SET resuelta_utc=UTC_TIMESTAMP(3),activa_clave=NULL WHERE origen_tipo='CITA' AND origen_id=? AND resuelta_utc IS NULL",[req.params.id]);
    await conn.commit();res.json({ok:true,message:'Cita eliminada.'});
  }catch(e){await conn.rollback();throw e;}finally{conn.release();}
});
