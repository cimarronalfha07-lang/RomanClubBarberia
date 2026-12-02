import { etiquetaMetodo } from '../services/metodos-pago.service.js';
import { pool } from '../config/db.js';
import { ApiError, asyncHandler } from '../utils/ApiError.js';
import { repartirServicios } from '../services/reparto.service.js';

// GET /api/dashboard/resumen
// Cada usuario consulta únicamente su actividad.
export const resumen = asyncHandler(async (req, res) => {
  let idEmp = req.user.id;
  if (req.query.id_empleado !== undefined) {
    if (req.user.rol !== 'ADMIN') throw new ApiError(403, 'Solo puedes consultar tu actividad.');
    if (typeof req.query.id_empleado !== 'string' || !/^\d+$/.test(req.query.id_empleado)) throw new ApiError(400, 'Selecciona un profesional válido.');
    const id = Number(req.query.id_empleado);
    if (!Number.isSafeInteger(id) || id < 1) throw new ApiError(400, 'Selecciona un profesional válido.');
    if (id !== req.user.id) {
      const [[empleado]] = await pool.query("SELECT id_usuario FROM usuarios WHERE id_usuario=? AND rol='EMPLEADO'", [id]);
      if (!empleado) throw new ApiError(404, 'Profesional no encontrado.');
    }
    idEmp = id;
  }
  const mes = req.query.mes ?? new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Bogota' }).format(new Date()).slice(0, 7);
  if (typeof mes !== 'string' || !/^(20\d{2})-(0[1-9]|1[0-2])$/.test(mes))
    throw new ApiError(400, 'Selecciona un mes válido.');
  const desde = mes + '-01';
  const [anio, numeroMes] = mes.split('-').map(Number);
  const hasta = new Date(Date.UTC(anio, numeroMes, 1)).toISOString().slice(0, 10);
  // filtro por empleado reutilizable
  const filtroCita = 'AND id_empleado = ?';
  const filtroSr = 'AND id_empleado = ?';
  const p = [idEmp];

  const conn = await pool.getConnection();
  try {
    await conn.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ');
    await conn.beginTransaction();
    // Conteo de citas de hoy por estado
    const [hoy] = await conn.query(
      `
      SELECT estado, COUNT(*) AS total
      FROM citas WHERE fecha = CURDATE() ${filtroCita}
      GROUP BY estado
    `,
      p
    );
    const citasHoy = { PENDIENTE: 0, COMPLETADA: 0, CANCELADA: 0 };
    hoy.forEach((r) => {
      if (r.estado in citasHoy) citasHoy[r.estado] = r.total;
    });
    // "Citas hoy" = solo las activas (agendadas + completadas), SIN contar las canceladas
    const totalHoy = citasHoy.PENDIENTE + citasHoy.COMPLETADA;
    const [mensuales] = await conn.query(
      'SELECT estado,COUNT(*) AS total FROM citas WHERE id_empleado=? AND fecha>=? AND fecha<? GROUP BY estado',
      [idEmp, desde, hasta],
    );
    const citasMes = { PENDIENTE: 0, COMPLETADA: 0, CANCELADA: 0 };
    mensuales.forEach(r => { if (r.estado in citasMes) citasMes[r.estado] = Number(r.total); });

    // Ingresos del día y del mes (servicios_realizados)
    const [[ingresoDia]] = await conn.query(
      `
      SELECT COALESCE(SUM(precio_cobrado),0) AS total
      FROM servicios_realizados WHERE fecha_realizado>=CURDATE() AND fecha_realizado<DATE_ADD(CURDATE(),INTERVAL 1 DAY) ${filtroSr}
    `,
      p
    );
    const [[ingresoMes]] = await conn.query(
      `
      SELECT COALESCE(SUM(precio_cobrado),0) AS total
      FROM servicios_realizados
      WHERE fecha_realizado>=? AND fecha_realizado<? ${filtroSr}
    `,
      [desde, hasta, idEmp]
    );

    // Servicios personales del mes seleccionado.
    const [serviciosMes] = req.query.ligero==='1'?[[]]:await conn.query(
      `SELECT sr.id_servicio_realizado,sr.id_cita,sr.fecha_realizado,sr.nombre_cliente,
       sr.precio_cobrado,sr.comision,sr.comision_porcentaje,s.nombre AS servicio_nombre
       FROM servicios_realizados sr LEFT JOIN servicios s ON s.id_servicio=sr.id_servicio
       WHERE sr.id_empleado=? AND sr.fecha_realizado>=? AND sr.fecha_realizado<?
       ORDER BY sr.fecha_realizado DESC,sr.id_servicio_realizado DESC`,
      [idEmp, desde, hasta],
    );
    let repartoMes = repartirServicios(serviciosMes);
    if(req.query.ligero==='1'){
      const [[r]]=await conn.query(`SELECT COALESCE(SUM(precio_cobrado),0) total,COALESCE(SUM(comision),0) empleado,
        COALESCE(SUM(IF(comision IS NULL,precio_cobrado,0)),0) sinRepartir,SUM(comision IS NULL) sinConfigurar
        FROM servicios_realizados WHERE id_empleado=? AND fecha_realizado>=? AND fecha_realizado<?`,[idEmp,desde,hasta]);
      repartoMes={total:Number(r.total),paraDueno:Math.round((Number(r.total)-Number(r.empleado)-Number(r.sinRepartir))*100)/100,paraEmpleado:Number(r.empleado),sinRepartir:Number(r.sinRepartir),sinConfigurar:Number(r.sinConfigurar || 0),detalle:[]};
    }
    const [masVendidos] = await conn.query(
      `
      SELECT s.nombre, COUNT(*) AS cantidad, COALESCE(SUM(sr.precio_cobrado),0) AS ingresos
      FROM servicios_realizados sr
      LEFT JOIN servicios s ON s.id_servicio = sr.id_servicio
      WHERE sr.fecha_realizado>=? AND sr.fecha_realizado<? ${filtroSr}
      GROUP BY sr.id_servicio, s.nombre
      ORDER BY cantidad DESC LIMIT 5
    `,
      [desde, hasta, idEmp]
    );

    // Próximas citas (confirmadas/pendientes futuras)
    const [proximas] = await conn.query(
      `
      SELECT c.id_cita, c.nombre_cliente, c.fecha, c.hora_inicio, c.estado,
             s.nombre AS servicio_nombre, u.nombre AS empleado_nombre
      FROM citas c
      LEFT JOIN servicios s ON s.id_servicio = c.id_servicio
      LEFT JOIN usuarios u ON u.id_usuario = c.id_empleado
      WHERE c.estado = 'PENDIENTE'
        AND (c.fecha > CURDATE() OR (c.fecha = CURDATE() AND c.hora_inicio >= CURTIME()))
        AND c.id_empleado = ?
      ORDER BY c.fecha ASC, c.hora_inicio ASC LIMIT 8
    `,
      [idEmp]
    );

    // Alertas de inventario (solo ADMIN)
    let alertasInventario = [];
    let resumenEmpleados = [];
    if (req.user.rol === 'ADMIN' && idEmp === req.user.id) {
      const [al] = await conn.query(`
        SELECT nombre, stock_actual, stock_minimo, unidad
        FROM inventario_productos
        WHERE activo = 1 AND stock_actual <= stock_minimo
        ORDER BY (stock_minimo - stock_actual) DESC LIMIT 10
      `);
      alertasInventario = al;
    }

    await conn.commit();
    res.json({
      ok: true,
      data: {
        citasHoy: { ...citasHoy, total: totalHoy },
        citasMes,
        mes,
        ingresoDia: Number(ingresoDia.total),
        ingresoMes: Number(ingresoMes.total),
        repartoMes,
        masVendidos,
        proximas,
        alertasInventario,
        resumenEmpleados,
      },
    });
  } catch(e) { await conn.rollback(); throw e; }
  finally { conn.release(); }
});

// GET /api/dashboard/reportes - HISTORIAL DE PAGOS (citas completadas, cobro en el local)
// El EMPLEADO solo ve lo suyo (se fuerza su id_empleado).
export const reportes = asyncHandler(async (req, res) => {
  const hasta = req.query.hasta || null;
  const desde = req.query.desde || null;
  const idEmpleado = req.user.id;
  const idServicio = req.query.id_servicio || null;

  const SERVICIOS_SUB = `(SELECT GROUP_CONCAT(sv.nombre SEPARATOR ' + ')
      FROM cita_servicios cs JOIN servicios sv ON sv.id_servicio = cs.id_servicio
     WHERE cs.id_cita = c.id_cita)`;

  // UNA fila por cita completada: total cobrado + método de pago en el local.
  const w = ["c.estado = 'COMPLETADA'"];
  const p = [];
  if (desde) {
    w.push('c.fecha >= ?');
    p.push(desde);
  }
  if (hasta) {
    w.push('c.fecha <= ?');
    p.push(hasta);
  }
  if (!desde && !hasta)
    w.push('c.fecha >= DATE_SUB(CURDATE(), INTERVAL 30 DAY)');
  if (idEmpleado) {
    w.push('c.id_empleado = ?');
    p.push(idEmpleado);
  }
  if (idServicio) {
    w.push(
      'EXISTS (SELECT 1 FROM cita_servicios cz WHERE cz.id_cita = c.id_cita AND cz.id_servicio = ?)'
    );
    p.push(idServicio);
  }

  const [rows] = await pool.query(
    `
    SELECT c.id_cita AS id, c.nombre_cliente, c.fecha, c.hora_inicio,
           c.precio_final, c.precio_estimado,
           u.nombre AS profesional, ${SERVICIOS_SUB} AS servicio,
           sr.total_cobrado, pago.metodo_pago AS metodo, pago.metodo_detalle
    FROM citas c
    LEFT JOIN usuarios u ON u.id_usuario = c.id_empleado
    LEFT JOIN (
      SELECT id_cita, SUM(precio_cobrado) AS total_cobrado,
             MIN(id_servicio_realizado) AS primer_pago
      FROM servicios_realizados GROUP BY id_cita
    ) sr ON sr.id_cita = c.id_cita
    LEFT JOIN servicios_realizados pago ON pago.id_servicio_realizado=sr.primer_pago
    WHERE ${w.join(' AND ')}
    ORDER BY c.fecha DESC, c.hora_inicio DESC
    LIMIT 200
  `,
    p
  );

  const historialPagos = rows.map((r) => ({
    id: r.id,
    fecha: r.fecha,
    hora_inicio: r.hora_inicio,
    nombre_cliente: r.nombre_cliente,
    servicio: r.servicio,
    profesional: r.profesional,
    metodo: r.metodo_detalle ? etiquetaMetodo(typeof r.metodo_detalle==='string'?JSON.parse(r.metodo_detalle):r.metodo_detalle) : r.metodo || null,
    total: Number(r.total_cobrado ?? r.precio_final ?? r.precio_estimado) || 0,
  }));

  const total = historialPagos.reduce((a, r) => a + r.total, 0);

  res.json({ ok: true, data: { historialPagos, total } });
});
