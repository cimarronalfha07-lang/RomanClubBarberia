import { usaAlquilerSillas } from '../config/modelo-negocio.js';
import { normalizarDiasAtencion } from '../utils/dias-atencion.js';
import { limitar } from "../services/auth-seguridad.service.js";
import { normalizarEmail, validarPassword } from "../utils/credenciales.js";
import bcrypt from "bcrypt";
import { pool } from "../config/db.js";
import { ApiError, asyncHandler } from "../utils/ApiError.js";

// Normaliza un array que puede llegar como array, string suelto o JSON (multipart)
function normalizarServicios(servicios) {
  if (servicios === undefined) return undefined;
  let arr = servicios;
  if (typeof arr === "string") {
    try {
      const j = JSON.parse(arr);
      arr = Array.isArray(j) ? j : [arr];
    } catch {
      arr = arr ? [arr] : [];
    }
  }
  return (arr || []).map(Number).filter(Boolean);
}
const esVerdadero = (v) => v === 1 || v === "1" || v === true || v === "true";

// GET /api/usuarios/public/equipo - datos no sensibles para la web
export const equipoPublic = asyncHandler(async (_req, res) => {
  const [rows] = await pool.query(`
    SELECT u.id_usuario, u.nombre, CASE WHEN p.especialidad IN ('BARBERO','MANICURISTA') THEN u.telefono ELSE NULL END telefono, u.rol, p.especialidad, p.bio, p.foto_url, p.dias_atencion,p.hora_apertura,p.hora_cierre
    FROM usuarios u
    LEFT JOIN empleados_perfiles p ON p.id_usuario = u.id_usuario
    WHERE u.estado = 'ACTIVO'
    ORDER BY (u.rol = 'ADMIN') DESC, u.nombre
  `);
  rows.forEach(u => { u.dias_atencion = normalizarDiasAtencion(u.dias_atencion ?? undefined); });
  res.json({ ok: true, data: rows });
});

// GET /api/usuarios  (ADMIN) - lista empleados/usuarios con su perfil
export const listar = asyncHandler(async (_req, res) => {
  const [rows] = await pool.query(`
    SELECT u.id_usuario, u.nombre, u.email, u.telefono, u.rol, u.estado, u.fecha_creacion,
           p.especialidad, p.bio, p.foto_url, p.hora_apertura, p.hora_cierre, p.dias_atencion, p.puede_completar_citas
    FROM usuarios u
    LEFT JOIN empleados_perfiles p ON p.id_usuario = u.id_usuario
    WHERE u.rol = 'EMPLEADO' ORDER BY u.fecha_creacion DESC
  `);
  const [asignaciones] =
    await pool.query(`SELECT es.id_usuario,es.id_servicio FROM empleado_servicios es
    JOIN servicios s ON s.id_servicio=es.id_servicio JOIN empleados_perfiles p ON p.id_usuario=es.id_usuario
    WHERE s.categoria=CASE p.especialidad WHEN 'BARBERO' THEN 'BARBERIA' WHEN 'MANICURISTA' THEN 'MANICURISMO' ELSE 'OTRO' END`);
  rows.forEach((u) => {
    u.dias_atencion = normalizarDiasAtencion(u.dias_atencion ?? undefined);
    u.servicios = asignaciones
      .filter((a) => a.id_usuario === u.id_usuario)
      .map((a) => a.id_servicio);
  });
  res.json({ ok: true, data: rows });
});

// GET /api/usuarios/:id
export const obtener = asyncHandler(async (req, res) => {
  const [rows] = await pool.query(
    `
    SELECT u.id_usuario, u.nombre, u.email, u.telefono, u.rol, u.estado,
           p.especialidad, p.bio, p.foto_url, p.hora_apertura, p.hora_cierre, p.dias_atencion, p.puede_completar_citas
    FROM usuarios u
    LEFT JOIN empleados_perfiles p ON p.id_usuario = u.id_usuario
    WHERE u.id_usuario = ? LIMIT 1
  `,
    [req.params.id || req.user.id],
  );
  if (!rows[0]) throw new ApiError(404, "Usuario no encontrado.");

  // Servicios asignados
  const [servicios] = await pool.query(
    `SELECT es.id_servicio FROM empleado_servicios es
     JOIN servicios sv ON sv.id_servicio=es.id_servicio
     JOIN empleados_perfiles p ON p.id_usuario=es.id_usuario
     WHERE es.id_usuario = ? AND sv.categoria = CASE p.especialidad WHEN 'BARBERO' THEN 'BARBERIA' WHEN 'MANICURISTA' THEN 'MANICURISMO' ELSE 'OTRO' END`,
    [req.params.id || req.user.id],
  );
  rows[0].dias_atencion = normalizarDiasAtencion(rows[0].dias_atencion ?? undefined);
  rows[0].servicios = servicios.map((s) => s.id_servicio);
  const [[comision]] = await pool.query('SELECT porcentaje FROM negocio_comisiones WHERE id_usuario=?', [rows[0].id_usuario]);
  rows[0].comision_configurada = rows[0].rol === 'ADMIN' || usaAlquilerSillas() || comision?.porcentaje != null;


  res.json({ ok: true, data: rows[0] });
});

// POST /api/usuarios  (ADMIN) - crear empleado que puede iniciar sesión
export const crear = asyncHandler(async (req, res) => {
  const {
    nombre,
    email,
    password,
    telefono,
    rol = "EMPLEADO",
    especialidad = "OTRO",
    bio = null,
    hora_apertura = "09:00",
    hora_cierre = "20:00",
    puede_completar_citas = 1,
  } = req.body;
  const servicios = normalizarServicios(req.body.servicios) || [];
  const foto_url = req.file ? `/uploads/team/${req.file.filename}` : null;

  if (!nombre || !email || !password) {
    throw new ApiError(400, "Nombre, email y contraseña son obligatorios.");
  }
  validarPassword(password);
  const correo = normalizarEmail(email);
  if (!["ADMIN", "EMPLEADO"].includes(rol))
    throw new ApiError(400, "Rol inválido.");

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const hash = await bcrypt.hash(password, 12);
    const [result] = await conn.query(
      "INSERT INTO usuarios (nombre, email, password_hash, telefono, rol) VALUES (?,?,?,?,?)",
      [nombre, correo, hash, telefono || null, rol],
    );
    const id = result.insertId;

    await conn.query(
      "INSERT INTO empleados_perfiles (id_usuario, especialidad, bio, foto_url, hora_apertura, hora_cierre, puede_completar_citas) VALUES (?,?,?,?,?,?,?)",
      [
        id,
        especialidad,
        bio,
        foto_url,
        hora_apertura,
        hora_cierre,
        esVerdadero(puede_completar_citas) ? 1 : 0,
      ],
    );

    if (servicios.length) {
      const values = servicios.map((sid) => [id, sid]);
      await conn.query(
        "INSERT INTO empleado_servicios (id_usuario, id_servicio) VALUES ?",
        [values],
      );
    }

    await conn.commit();
    res
      .status(201)
      .json({ ok: true, id, message: "Empleado creado correctamente." });
  } catch (e) {
    await conn.rollback();
    throw e;
  } finally {
    conn.release();
  }
});

// Each account edits its own profile; roles have a separate administrator endpoint.
export const actualizar = asyncHandler(async (req, res) => {
  if (
    req.body.rol !== undefined ||
    req.body.puede_completar_citas !== undefined
  )
    throw new ApiError(
      403,
      "Los permisos solo los administra el administrador.",
    );
  const id = req.user.id;
  const [rows] = await pool.query(
    `SELECT u.*, p.especialidad, p.bio, p.foto_url, p.hora_apertura, p.hora_cierre, p.dias_atencion
    FROM usuarios u LEFT JOIN empleados_perfiles p ON p.id_usuario = u.id_usuario WHERE u.id_usuario = ?`,
    [id],
  );
  const old = rows[0];
  const b = req.body;
  const nombre = (b.nombre ?? old.nombre).trim();
  const email = normalizarEmail(b.email ?? old.email);
  const cambiaEmail = email !== old.email.toLowerCase();
  const especialidad = b.especialidad ?? old.especialidad ?? "BARBERO";
  const apertura = b.hora_apertura ?? old.hora_apertura ?? "09:00";
  const cierre = b.hora_cierre ?? old.hora_cierre ?? "20:00";
  const dias = normalizarDiasAtencion(b.dias_atencion === undefined ? old.dias_atencion ?? undefined : b.dias_atencion);
  if (!nombre || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
    throw new ApiError(400, "Revisa tu nombre y correo.");
  if (!["BARBERO", "MANICURISTA", "OTRO"].includes(especialidad))
    throw new ApiError(400, "Profesión inválida.");
  if (
    !/^([01]\d|2[0-3]):[0-5]\d(:00)?$/.test(apertura) ||
    !/^([01]\d|2[0-3]):[0-5]\d(:00)?$/.test(cierre) ||
    apertura.slice(0, 5) >= cierre.slice(0, 5)
  )
    throw new ApiError(400, "La jornada debe terminar después de su inicio.");
  if (cambiaEmail || b.password)
    await limitar("profile-security", String(id), 10);
  let hash = old.password_hash;
  if (b.password) {
    validarPassword(b.password);
    if (!(await bcrypt.compare(b.current_password || "", old.password_hash)))
      throw new ApiError(400, "La contraseña actual no es correcta.");
    hash = await bcrypt.hash(b.password, 12);
  }
  if (
    cambiaEmail &&
    !(await bcrypt.compare(b.current_password || "", old.password_hash))
  )
    throw new ApiError(
      400,
      "Para cambiar el correo escribe tu contraseña actual.",
    );
  const servicios = normalizarServicios(b.servicios);
  const categoria =
    especialidad === "BARBERO"
      ? "BARBERIA"
      : especialidad === "MANICURISTA"
        ? "MANICURISMO"
        : "OTRO";
  if (servicios?.length) {
    const [valid] = await pool.query(
      "SELECT id_servicio FROM servicios WHERE categoria = ?",
      [categoria],
    );
    if (servicios.some((id) => !valid.some((s) => s.id_servicio === id)))
      throw new ApiError(400, "Selecciona servicios de tu profesión.");
  }
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [actualizado] = await conn.query(
      "UPDATE usuarios SET nombre = ?, email = ?, telefono = ?, password_hash = ?, auth_version=auth_version+?, email_verified_at=IF(?,NULL,email_verified_at) WHERE id_usuario = ? AND password_hash = ?",
      [
        nombre,
        email,
        b.telefono ?? old.telefono,
        hash,
        cambiaEmail || !!b.password ? 1 : 0,
        cambiaEmail ? 1 : 0,
        id,
        old.password_hash,
      ],
    );
    if (!actualizado.affectedRows)
      throw new ApiError(409, "Tu cuenta cambió. Inicia sesión de nuevo.");
    if (cambiaEmail || b.password)
      await conn.query("DELETE FROM auth_codigos WHERE id_usuario=?", [id]);
    await conn.query(
      `INSERT INTO empleados_perfiles (id_usuario,especialidad,bio,foto_url,hora_apertura,hora_cierre,dias_atencion)
      VALUES (?,?,?,?,?,?,?) ON DUPLICATE KEY UPDATE especialidad=VALUES(especialidad),bio=VALUES(bio),foto_url=VALUES(foto_url),hora_apertura=VALUES(hora_apertura),hora_cierre=VALUES(hora_cierre),dias_atencion=VALUES(dias_atencion)`,
      [
        id,
        especialidad,
        b.bio ?? old.bio ?? null,
        req.file
          ? "/uploads/team/" + req.file.filename
          : b.eliminar_foto === "1"
            ? null
            : (old.foto_url ?? null),
        apertura,
        cierre,
        JSON.stringify(dias),
      ],
    );
    if (servicios !== undefined) {
      await conn.query("DELETE FROM empleado_servicios WHERE id_usuario = ?", [
        id,
      ]);
      if (servicios.length)
        await conn.query(
          "INSERT INTO empleado_servicios (id_usuario,id_servicio) VALUES ?",
          [[...new Set(servicios)].map((sid) => [id, sid])],
        );
    } else if (especialidad !== old.especialidad) {
      await conn.query(
        "DELETE es FROM empleado_servicios es JOIN servicios s ON s.id_servicio = es.id_servicio WHERE es.id_usuario = ? AND s.categoria <> ?",
        [id, categoria],
      );
    }
    await conn.commit();
    res.json({
      ok: true,
      requiere_login: cambiaEmail || !!b.password,
      message: "Tu perfil fue actualizado.",
    });
  } catch (e) {
    await conn.rollback();
    throw e;
  } finally {
    conn.release();
  }
});

export const cambiarRol = asyncHandler(async (req, res) => {
  const { rol } = req.body;
  if (!["ADMIN", "EMPLEADO"].includes(rol))
    throw new ApiError(400, "Rol inválido.");
  if (Number(req.params.id) === req.user.id)
    throw new ApiError(400, "No puedes cambiar tu propio rol.");
  const [r] = await pool.query(
    "UPDATE usuarios SET rol = ? WHERE id_usuario = ?",
    [rol, req.params.id],
  );
  if (!r.affectedRows) throw new ApiError(404, "Usuario no encontrado.");
  res.json({ ok: true, message: "Rol actualizado." });
});

// PUT /api/usuarios/:id/estado  (ADMIN)
export const cambiarEstado = asyncHandler(async (req, res) => {
  const { estado } = req.body;
  if (!["ACTIVO", "INACTIVO"].includes(estado)) {
    throw new ApiError(400, "Estado inválido.");
  }
  const [r] = await pool.query(
    "UPDATE usuarios SET estado = ?, auth_version=auth_version+1 WHERE id_usuario = ?",
    [estado, req.params.id],
  );
  if (!r.affectedRows) throw new ApiError(404, "Usuario no encontrado.");
  res.json({ ok: true, message: `Usuario marcado como ${estado}.` });
});

// DELETE /api/usuarios/:id  (ADMIN)
export const eliminar = asyncHandler(async (req, res) => {
  if (Number(req.params.id) === Number(req.user.id)) {
    throw new ApiError(400, "No puedes eliminar tu propia cuenta.");
  }
  const conn=await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [[usuario]]=await conn.query('SELECT id_usuario FROM usuarios WHERE id_usuario=? FOR UPDATE',[req.params.id]);
    if(!usuario)throw new ApiError(404,'Usuario no encontrado.');
    const id=usuario.id_usuario;
    const [[historia]]=await conn.query(`SELECT
      EXISTS(SELECT 1 FROM negocio_entregas WHERE id_persona=? OR id_propietario=? OR id_registro=?) OR
      EXISTS(SELECT 1 FROM negocio_propietarios WHERE id_usuario=?) OR
      EXISTS(SELECT 1 FROM servicios_realizados WHERE id_empleado=? OR id_propietario=?) OR
      EXISTS(SELECT 1 FROM negocio_operaciones WHERE id_usuario=? OR
        CAST(JSON_UNQUOTE(JSON_EXTRACT(reparto_areas,'$.BARBERIA.id_propietario')) AS UNSIGNED)=? OR
        CAST(JSON_UNQUOTE(JSON_EXTRACT(reparto_areas,'$.MANICURISMO.id_propietario')) AS UNSIGNED)=?) OR
      EXISTS(SELECT 1 FROM negocio_gastos_fijos WHERE
        CAST(JSON_UNQUOTE(JSON_EXTRACT(reparto_areas,'$.BARBERIA.id_propietario')) AS UNSIGNED)=? OR
        CAST(JSON_UNQUOTE(JSON_EXTRACT(reparto_areas,'$.MANICURISMO.id_propietario')) AS UNSIGNED)=?) registrada`,Array(11).fill(id));
    if(historia.registrada)throw new ApiError(400,'Esta cuenta tiene asignaciones o historial financiero. Márcala como inactiva para conservar los resultados y comprobantes.');
    await conn.query('DELETE FROM usuarios WHERE id_usuario=?',[id]);
    await conn.commit();
  } catch(e){await conn.rollback();throw e;} finally{conn.release();}
  res.json({ ok: true, message: "Usuario eliminado." });
});
