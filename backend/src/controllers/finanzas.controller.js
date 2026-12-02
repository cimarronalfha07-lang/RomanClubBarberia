import { prorratearMensual } from '../utils/periodos-financieros.js';
import {auditar} from '../services/auditoria-financiera.service.js';
import {
  resolverMetodo,
  etiquetaMetodo,
} from '../services/metodos-pago.service.js';
import { usaAlquilerSillas } from '../config/modelo-negocio.js';
import { repartirServicios } from '../services/reparto.service.js';
import {leerTitulares,repartirGastoFijo,areaFinanciera} from '../services/propietarios.service.js';
import { pool } from '../config/db.js';
import { ApiError, asyncHandler } from '../utils/ApiError.js';
import {
  registrarOperacion,
  numero,
  redondear,
} from '../services/finanzas.service.js';

export const crear = asyncHandler(async (req, res) => {
  const c = await pool.getConnection();
  try {
    // A writer waiting on a product/template/user lock must see the previous
    // writer's committed payment, not an older repeatable-read snapshot.
    await c.query('SET TRANSACTION ISOLATION LEVEL READ COMMITTED');
    await c.beginTransaction();
    const id = await registrarOperacion(c, req.user, req.body);
    await c.commit();
    res.status(201).json({ ok: true, id });
  } catch (e) {
    await c.rollback();
    if (e.code === 'ER_DUP_ENTRY')
      throw new ApiError(
        409,
        'La operación ya fue registrada. Actualiza la lista.',
      );
    throw e;
  } finally {
    c.release();
  }
});

function rango(req) {
  const hoy = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Bogota',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
  const desde = req.query.desde || hoy.slice(0, 7) + '-01',
    hasta = req.query.hasta || hoy;
  const valida = (s) =>
    /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(s) &&
    new Date(s + 'T12:00:00Z').toISOString().slice(0, 10) === s;
  if (
    !valida(desde) ||
    !valida(hasta) ||
    desde > hasta ||
    (Date.parse(hasta) - Date.parse(desde)) / 86400000 > 3660
  )
    throw new ApiError(400, 'Selecciona un rango de fechas válido.');
  return [desde, hasta];
}

export const listar = asyncHandler(async (req, res) => {
  const [desde, hasta] = rango(req),
    admin = req.user.rol === 'ADMIN' && req.query.ambito !== 'personal';
  const alquiler = usaAlquilerSillas();
  const soloServicios = req.user.rol !== 'ADMIN';
  const conn = await pool.getConnection();
  try {
    await conn.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ');
    await conn.beginTransaction();
    const [operaciones] = await conn.query(
      `SELECT o.*,u.nombre AS usuario_nombre,
      COALESCE((SELECT SUM(p.valor) FROM negocio_pagos p WHERE p.id_operacion=o.id),0) AS pagado
      FROM negocio_operaciones o LEFT JOIN usuarios u ON u.id_usuario=o.id_usuario
      WHERE o.fecha>=? AND o.fecha<DATE_ADD(?,INTERVAL 1 DAY) ${soloServicios ? 'AND 1=0' : ''} ${admin ? '' : 'AND o.id_usuario=?'} ORDER BY o.id DESC`,
      admin ? [desde, hasta] : [desde, hasta, req.user.id],
    );
    const [servicios] = await conn.query(
      `SELECT s.*,u.nombre AS usuario_nombre,v.nombre AS servicio_nombre FROM servicios_realizados s
      LEFT JOIN usuarios u ON u.id_usuario=s.id_empleado LEFT JOIN servicios v ON v.id_servicio=s.id_servicio
      WHERE s.fecha_realizado>=? AND s.fecha_realizado<DATE_ADD(?,INTERVAL 1 DAY) ${admin && !alquiler ? '' : 'AND s.id_empleado=?'} ORDER BY s.fecha_realizado DESC`,
      admin && !alquiler ? [desde, hasta] : [desde, hasta, req.user.id],
    );
    const [pagos] = await conn.query(
      `SELECT p.*,o.tipo,o.concepto FROM negocio_pagos p JOIN negocio_operaciones o ON o.id=p.id_operacion
      WHERE o.anulada=0 AND p.fecha>=? AND p.fecha<DATE_ADD(?,INTERVAL 1 DAY) ${soloServicios ? 'AND 1=0' : ''} ${admin ? '' : 'AND o.id_usuario=?'} ORDER BY p.fecha DESC`,
      admin ? [desde, hasta] : [desde, hasta, req.user.id],
    );
    const activos = operaciones.filter((o) => !o.anulada);
    const sumar = (arr, campo) =>
      redondear(arr.reduce((s, o) => s + Number(o[campo] || 0), 0));
    const ventas = sumar(
        activos.filter((o) => o.tipo === 'VENTA'),
        'total',
      ),
      ingresosServicios = sumar(servicios, 'precio_cobrado');
    const costoProductos = sumar(
      activos.filter((o) => ['VENTA', 'CONSUMO', 'AJUSTE'].includes(o.tipo)),
      'costo',
    );
    const [[gastosRango]] = await conn.query(
      `SELECT COALESCE(SUM(total),0) AS valor,COALESCE(SUM(IF(recurrente_id IS NULL,total,0)),0) AS variables,COALESCE(SUM(IF(recurrente_id IS NOT NULL,total,0)),0) AS fijos FROM negocio_operaciones WHERE anulada=0 AND tipo='GASTO' AND clase_gasto<>'COMISION' AND ((recurrente_id IS NULL AND DATE(fecha) BETWEEN ? AND ?) OR (recurrente_id IS NOT NULL AND periodo BETWEEN ? AND ?)) ${admin ? '' : 'AND id_usuario=?'}`,
      admin
        ? [desde, hasta, desde.slice(0, 7), hasta.slice(0, 7)]
        : [desde, hasta, desde.slice(0, 7), hasta.slice(0, 7), req.user.id],
    );
    let gastos = Number(gastosRango.valor), gastosFijos = Number(gastosRango.fijos);
    const gastosVariables = soloServicios ? 0 : Number(gastosRango.variables), comisiones = alquiler ? 0 : sumar(servicios, 'comision');
    if (soloServicios) { gastos = 0; gastosFijos = 0; }
    const etiquetasMetodos = { EFECTIVO: 'Efectivo' };
    const [catalogoMetodos] = await conn.query(
      'SELECT codigo,entidad,titular,numero_cuenta FROM negocio_metodos_pago',
    );
    for (const m of catalogoMetodos)
      etiquetasMetodos[m.codigo] = etiquetaMetodo(m);
    const porMetodo = {};
    for (const s of servicios)
      porMetodo[s.metodo_pago] =
        (porMetodo[s.metodo_pago] || 0) + Number(s.precio_cobrado);
    for (const p of pagos)
      porMetodo[p.metodo] =
        (porMetodo[p.metodo] || 0) +
        Number(p.valor) * (p.tipo === 'VENTA' ? 1 : -1);
    let pendientes = [],
      fijos = [],
      equipo = [],
      cierres = [],
      inventario = 0;
    if (admin) {
      [pendientes] =
        await conn.query(`SELECT o.*,COALESCE(SUM(p.valor),0) AS pagado FROM negocio_operaciones o LEFT JOIN negocio_pagos p ON p.id_operacion=o.id
        WHERE o.anulada=0 AND o.tipo IN ('COMPRA','GASTO') GROUP BY o.id HAVING total>pagado ORDER BY o.fecha`);
      const [plantillas] = await conn.query(
        'SELECT * FROM negocio_gastos_fijos WHERE inicio<=? AND (fin IS NULL OR fin>=?) ORDER BY dia',
        [hasta.slice(0, 7), desde.slice(0, 7)],
      );
      const [registrados] = await conn.query(
        'SELECT o.*,u.nombre AS usuario_nombre,(SELECT COALESCE(SUM(valor),0) FROM negocio_pagos WHERE id_operacion=o.id) AS pagado FROM negocio_operaciones o LEFT JOIN usuarios u ON u.id_usuario=o.id_usuario WHERE recurrente_id IS NOT NULL AND anulada=0 AND periodo BETWEEN ? AND ?',
        [desde.slice(0, 7), hasta.slice(0, 7)],
      );
      for (let periodo = desde.slice(0, 7); periodo <= hasta.slice(0, 7); ) {
        for (const g of plantillas.filter(
          (g) => g.inicio <= periodo && (!g.fin || g.fin >= periodo),
        )) {
          const o = registrados.find(
            (o) => o.recurrente_id === g.id && o.periodo === periodo,
          );
          fijos.push({
            ...g,
            periodo,
            valor_periodo: req.financieroReporte ? prorratearMensual(o ? o.total : g.valor, periodo, desde, hasta) : Number(o ? o.total : g.valor),
            operacion_mes: o?.id,
            operacion: o || null,
            anulada: o?.anulada || 0,
          });
        }
        const [y, m] = periodo.split('-').map(Number);
        periodo =
          m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`;
      }
      if (!alquiler) [equipo] = await conn.query(`SELECT u.id_usuario,u.nombre,c.porcentaje,100-c.porcentaje AS porcentaje_dueno,
        (SELECT COALESCE(SUM(comision),0) FROM servicios_realizados WHERE id_empleado=u.id_usuario)-
        (SELECT COALESCE(SUM(total),0) FROM negocio_operaciones WHERE beneficiario=u.id_usuario AND clase_gasto='COMISION' AND anulada=0) AS pendiente
        FROM usuarios u LEFT JOIN negocio_comisiones c ON c.id_usuario=u.id_usuario WHERE u.rol='EMPLEADO' AND u.estado='ACTIVO' ORDER BY u.nombre`);
      [cierres] = await conn.query(
        'SELECT * FROM negocio_cierres WHERE fecha BETWEEN ? AND ? ORDER BY fecha DESC',
        [desde, hasta],
      );
      const [[valor]] = await conn.query(
        'SELECT SUM(COALESCE(valor_stock,stock_actual*costo_unitario)) AS valor FROM inventario_productos WHERE activo=1',
      );
      inventario = Number(valor.valor || 0);
    }
    const sinRegistrar = fijos.filter((g) => !g.operacion_mes || g.anulada),
      provision = sumar(sinRegistrar, req.financieroReporte ? 'valor_periodo' : 'valor');
    if (req.financieroReporte) {
      gastosFijos = sumar(fijos.filter(g => g.operacion_mes && !g.anulada), 'valor_periodo');
      gastos = redondear(gastosFijos + gastosVariables);
    }
    const reparto = repartirServicios(servicios);
    await conn.commit();
    res.json({
      ok: true,
      data: {
        operaciones,
        servicios,
        pagos,
        pendientes,
        fijos,
        equipo,
        cierres,
        porMetodo,
        etiquetasMetodos,
        resumen: {
          modeloNegocio: alquiler ? 'ALQUILER_SILLAS' : 'COMISIONES',
          ventas,
          ingresosServicios,
          parteDueno: alquiler ? ingresosServicios : reparto.paraDueno,
          sinRepartir: alquiler ? 0 : reparto.sinRepartir,
          costoProductos,
          gastos,
          gastosFijos,
          gastosVariables,
          comisiones,
          provision,
          utilidad: soloServicios ? (alquiler ? ingresosServicios : reparto.paraEmpleado) : redondear(
            ventas +
              ingresosServicios -
              costoProductos -
              gastos -
              comisiones -
              (alquiler ? 0 : reparto.sinRepartir) -
              provision,
          ),
          flujo: redondear(Object.values(porMetodo).reduce((s, n) => s + n, 0)),
          inventario,
          comisionesSinConfigurar: alquiler ? 0 : servicios.filter((s) => s.comision === null).length,
        },
        desde,
        hasta,
      },
    });
  } catch(e) { await conn.rollback(); throw e; }
  finally { conn.release(); }
});

export const reporte = (req,res,next) => { req.financieroReporte = true; return listar(req,res,next); };

export const obtenerOperacion = asyncHandler(async (req, res) => {
  if (!/^\d+$/.test(req.params.id) || !Number.isSafeInteger(Number(req.params.id)) || Number(req.params.id) < 1)
    throw new ApiError(400, 'Recibo inválido.');
  const conn = await pool.getConnection();
  try {
    await conn.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ');
    await conn.beginTransaction();
    const [[operacion]] = await conn.query(
      `SELECT o.*,u.nombre AS usuario_nombre,COALESCE((SELECT SUM(valor) FROM negocio_pagos WHERE id_operacion=o.id),0) AS pagado
       FROM negocio_operaciones o LEFT JOIN usuarios u ON u.id_usuario=o.id_usuario WHERE o.id=?`,
      [req.params.id],
    );
    if (!operacion) throw new ApiError(404, 'Recibo no encontrado.');
    const [pagos] = await conn.query(
      'SELECT p.*,o.tipo,o.concepto FROM negocio_pagos p JOIN negocio_operaciones o ON o.id=p.id_operacion WHERE p.id_operacion=? ORDER BY p.fecha,p.id',
      [req.params.id],
    );
    await conn.commit();
    res.json({ ok: true, data: { operacion, pagos } });
  } catch (e) { await conn.rollback(); throw e; }
  finally { conn.release(); }
});

export const pagar = asyncHandler(async (req, res) => {
  const c = await pool.getConnection();
  try {
    await c.beginTransaction();
    const [[o]] = await c.query(
      'SELECT * FROM negocio_operaciones WHERE id=? FOR UPDATE',
      [req.params.id],
    );
    if (!o || o.anulada || !['COMPRA', 'GASTO'].includes(o.tipo))
      throw new ApiError(400, 'La cuenta no está disponible.');
    const [[prev]] = await c.query(
      'SELECT id FROM negocio_pagos WHERE clave=?',
      [req.body.clave],
    );
    if (prev) throw new ApiError(409, 'Este pago ya fue registrado.');
    if (!/^[\w-]{8,100}$/.test(req.body.clave || ''))
      throw new ApiError(400, 'Referencia inválida.');
    const [[s]] = await c.query(
      'SELECT COALESCE(SUM(valor),0) AS pagado FROM negocio_pagos WHERE id_operacion=?',
      [o.id],
    );
    const valor = numero(req.body.valor, 'Abono', false);
    if (valor > redondear(Number(o.total) - Number(s.pagado)))
      throw new ApiError(400, 'El abono supera el saldo pendiente.');
    const pago = await resolverMetodo(c, req.body.metodo);
    await c.query(
      'INSERT INTO negocio_pagos (id_operacion,clave,valor,metodo,metodo_detalle) VALUES (?,?,?,?,?)',
      [o.id, req.body.clave, valor, pago.codigo, JSON.stringify(pago)],
    );
    await c.commit();
    res.json({ ok: true });
  } catch (e) {
    await c.rollback();
    throw e;
  } finally {
    c.release();
  }
});

export const anular = asyncHandler(async (req, res) => {
  const motivo = String(req.body.motivo || '').trim();
  if (motivo.length < 4 || motivo.length > 200)
    throw new ApiError(400, 'Explica la corrección (4 a 200 caracteres).');
  const c = await pool.getConnection();
  try {
    await c.beginTransaction();
    const [[o]] = await c.query(
      'SELECT * FROM negocio_operaciones WHERE id=? FOR UPDATE',
      [req.params.id],
    );
    if (!o || o.anulada)
      throw new ApiError(409, 'Registro inexistente o ya anulado.');
    if (o.id_cita)
      throw new ApiError(
        409,
        'Esta venta pertenece a una cita y debe conservar su comprobante.',
      );
    const detalle =
      typeof o.detalle === 'string' ? JSON.parse(o.detalle) : o.detalle;
    for (const d of detalle.sort((a, b) => a.id_producto - b.id_producto)) {
      const [[p]] = await c.query(
        'SELECT stock_actual FROM inventario_productos WHERE id_producto=? FOR UPDATE',
        [d.id_producto],
      );
      const [[ult]] = await c.query(
        'SELECT MAX(id_movimiento) AS id FROM inventario_movimientos WHERE id_producto=?',
        [d.id_producto],
      );
      if (
        ult.id !== d.movimiento ||
        Number(p.stock_actual) !== Number(d.despues)
      )
        throw new ApiError(
          409,
          `${d.nombre} ya tuvo otros movimientos. Registra un conteo o una devolución como compra; no se puede borrar su historia.`,
        );
      await c.query(
        'UPDATE inventario_productos SET stock_actual=?,costo_unitario=?,valor_stock=? WHERE id_producto=?',
        [d.antes, d.costo_unitario,d.valor_stock_antes ?? redondear(Number(d.antes)*Number(d.costo_unitario)), d.id_producto],
      );
      await c.query(
        "INSERT INTO inventario_movimientos (id_producto,id_usuario,tipo_movimiento,cantidad,motivo) VALUES (?,?,'AJUSTE',?,?)",
        [
          d.id_producto,
          req.user.id,
          d.antes,
          `Anulación #${o.id}: ${motivo}`.slice(0, 200),
        ],
      );
    }
    await c.query(
      'UPDATE negocio_operaciones SET anulada=1,motivo_anulacion=?,anulada_por=?,anulada_fecha=CURRENT_TIMESTAMP WHERE id=?',
      [motivo, req.user.id, o.id],
    );
    await c.commit();
    res.json({ ok: true });
  } catch (e) {
    await c.rollback();
    throw e;
  } finally {
    c.release();
  }
});

export const fijo = asyncHandler(async (req, res) => {
  const b = req.body,
    concepto = String(b.concepto || '').trim(),
    dia = Number(b.dia);
  if (
    !concepto ||
    concepto.length > 200 ||
    !Number.isInteger(dia) ||
    dia < 1 ||
    dia > 28 ||
    !/^\d{4}-(0[1-9]|1[0-2])$/.test(b.inicio || '')
  )
    throw new ApiError(
      400,
      'Completa concepto, mes de inicio y día de vencimiento (1 a 28).',
    );
  const area=areaFinanciera(b.area_financiera || 'COMPARTIDO'),valor=numero(b.valor,'Valor',false);
  const reparto=repartirGastoFijo(valor,area,await leerTitulares(pool));
  await pool.query(
    'INSERT INTO negocio_gastos_fijos (concepto,valor,dia,inicio,area_financiera,reparto_areas) VALUES (?,?,?,?,?,?)',
    [concepto,valor,dia,b.inicio,area,JSON.stringify(reparto)],
  );
  res.status(201).json({ ok: true });
});
export const desactivarFijo = asyncHandler(async (req, res) => {
  const mes = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Bogota',
    year: 'numeric',
    month: '2-digit',
  }).format(new Date());
  await pool.query(
    'UPDATE negocio_gastos_fijos SET activo=0,fin=? WHERE id=? AND activo=1',
    [mes, req.params.id],
  );
  res.json({ ok: true });
});
export const obtenerComision = asyncHandler(async (req, res) => {
  if (!/^[1-9]\d*$/.test(req.params.id) || !Number.isSafeInteger(Number(req.params.id)))
    throw new ApiError(400, 'Selecciona un profesional válido.');
  const [[u]] = await pool.query(`SELECT u.id_usuario,u.nombre,c.porcentaje,100-c.porcentaje AS porcentaje_dueno,
    (SELECT COALESCE(SUM(comision),0) FROM servicios_realizados WHERE id_empleado=u.id_usuario)-
    (SELECT COALESCE(SUM(valor),0) FROM negocio_entregas WHERE id_persona=u.id_usuario AND tipo<>'RETIRO' AND anulada=0)-
    (SELECT COALESCE(SUM(total),0) FROM negocio_operaciones WHERE beneficiario=u.id_usuario AND clase_gasto='COMISION' AND anulada=0) AS pendiente
    FROM usuarios u LEFT JOIN negocio_comisiones c ON c.id_usuario=u.id_usuario
    WHERE u.id_usuario=? AND u.rol='EMPLEADO'`, [req.params.id]);
  if (!u) throw new ApiError(404, 'Profesional no encontrado.');
  res.json({ok:true, data:{...u, porcentaje:u.porcentaje == null ? null : Number(u.porcentaje),
    porcentaje_dueno:u.porcentaje_dueno == null ? null : Number(u.porcentaje_dueno), pendiente:Number(u.pendiente)}});
});

export const comision = asyncHandler(async (req, res) => {
  if (usaAlquilerSillas()) throw new ApiError(400, 'En este negocio cada profesional conserva sus servicios; no se aplican comisiones.');
  if (req.body.porcentaje_dueno !== undefined && req.body.porcentaje !== undefined)
    throw new ApiError(400, 'Indica solo el porcentaje del dueño.');
  const valor = req.body.porcentaje_dueno !== undefined ? req.body.porcentaje_dueno : req.body.porcentaje;
  const solicitado = valor === null ? null : numero(valor, 'Porcentaje');
  const porcentaje = solicitado === null ? null : req.body.porcentaje_dueno !== undefined ? redondear(100 - solicitado) : solicitado;
  if (solicitado > 100)
    throw new ApiError(400, 'La comisión no puede superar el 100%.');
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [[u]] = await conn.query(
      "SELECT id_usuario FROM usuarios WHERE id_usuario=? AND rol='EMPLEADO' FOR UPDATE",
      [req.params.id],
    );
    if (!u) throw new ApiError(404, 'Usuario no encontrado.');
    const [[anterior]]=await conn.query('SELECT porcentaje FROM negocio_comisiones WHERE id_usuario=?',[u.id_usuario]);
    await conn.query(
      'INSERT INTO negocio_comisiones (id_usuario,porcentaje) VALUES (?,?) ON DUPLICATE KEY UPDATE porcentaje=VALUES(porcentaje)',
      [u.id_usuario, porcentaje],
    );
    await auditar(conn,req.user.id,'COMISION_GENERAL',u.id_usuario,anterior||null,{porcentaje_empleado:porcentaje});
    await conn.commit();
    res.json({ ok: true });
  } catch(e) { await conn.rollback(); throw e; }
  finally { conn.release(); }
});
export const cierre = asyncHandler(async (req, res) => {
  const b = req.body;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(b.fecha || ''))
    throw new ApiError(400, 'Fecha inválida.');
  const apertura = numero(b.apertura, 'Base inicial'),
    contado = numero(b.contado, 'Efectivo contado');
  const c = await pool.getConnection();
  try {
    await c.beginTransaction();
    const [[s]] = await c.query(
      "SELECT COALESCE(SUM(precio_cobrado),0) AS valor FROM servicios_realizados WHERE DATE(fecha_realizado)=? AND metodo_pago='EFECTIVO'",
      [b.fecha],
    );
    const [[p]] = await c.query(
      "SELECT COALESCE(SUM(p.valor*IF(o.tipo='VENTA',1,-1)),0) AS valor FROM negocio_pagos p JOIN negocio_operaciones o ON o.id=p.id_operacion WHERE o.anulada=0 AND DATE(p.fecha)=? AND p.metodo='EFECTIVO'",
      [b.fecha],
    );
    const esperado = redondear(apertura + Number(s.valor) + Number(p.valor));
    await c.query(
      'INSERT INTO negocio_cierres (fecha,apertura,esperado,contado,id_usuario,nota) VALUES (?,?,?,?,?,?) ON DUPLICATE KEY UPDATE apertura=VALUES(apertura),esperado=VALUES(esperado),contado=VALUES(contado),id_usuario=VALUES(id_usuario),nota=VALUES(nota)',
      [
        b.fecha,
        apertura,
        esperado,
        contado,
        req.user.id,
        String(b.nota || '').slice(0, 200),
      ],
    );
    await c.commit();
    res.json({
      ok: true,
      data: { esperado, contado, diferencia: redondear(contado - esperado) },
    });
  } catch (e) {
    await c.rollback();
    throw e;
  } finally {
    c.release();
  }
});

export const servicioDirecto = asyncHandler(async (req, res) => {
  const b = req.body,
    clave = b.clave;
  if (
    !/^[\w-]{8,100}$/.test(clave || '') ||
    !Array.isArray(b.servicios) ||
    !b.servicios.length ||
    b.servicios.length > 20 ||
    new Set(b.servicios).size !== b.servicios.length
  )
    throw new ApiError(400, 'Selecciona los servicios que atendiste.');
  const total = numero(b.total, 'Valor cobrado'),
    metodo = b.metodo || 'EFECTIVO',
    nombre = String(b.nombre_cliente || 'Cliente sin cita')
      .trim()
      .slice(0, 120);
  const c = await pool.getConnection();
  try {
    await c.beginTransaction();
    await c.query(
      'SELECT id_usuario FROM usuarios WHERE id_usuario=? FOR UPDATE',
      [req.user.id],
    );
    const [[prev]] = await c.query(
      'SELECT id_usuario FROM negocio_cobros_directos WHERE clave=?',
      [clave],
    );
    if (prev) {
      if (prev.id_usuario !== req.user.id)
        throw new ApiError(409, 'Referencia utilizada.');
      await c.rollback();
      return res.json({ ok: true });
    }
    const [servicios] = await c.query(
      `SELECT s.id_servicio,s.precio,s.categoria FROM servicios s JOIN empleado_servicios es ON es.id_servicio=s.id_servicio JOIN empleados_perfiles p ON p.id_usuario=es.id_usuario WHERE es.id_usuario=? AND s.categoria=CASE p.especialidad WHEN 'BARBERO' THEN 'BARBERIA' WHEN 'MANICURISTA' THEN 'MANICURISMO' ELSE 'OTRO' END AND s.id_servicio IN (?)`,
      [req.user.id, b.servicios],
    );
    if (servicios.length !== b.servicios.length)
      throw new ApiError(
        400,
        'Solo puedes cobrar servicios configurados en tu perfil.',
      );
    const [[com]] = await c.query(
      'SELECT porcentaje FROM negocio_comisiones WHERE id_usuario=?',
      [req.user.id],
    );
    if (!usaAlquilerSillas() && req.user.rol !== 'ADMIN' && com?.porcentaje == null)
      throw new ApiError(400, 'El administrador debe configurar primero el porcentaje de este profesional en Equipo → Ver perfil → Comisión.');
    const pago = await resolverMetodo(c, metodo);
    const base = servicios.reduce((n, s) => n + Number(s.precio), 0);
    const titulares=await leerTitulares(c);
    let acumulado = 0;
    for (let i = 0; i < servicios.length; i++) {
      const s = servicios[i],
        parte =
          i === servicios.length - 1
            ? redondear(total - acumulado)
            : redondear(
                base
                  ? (total * Number(s.precio)) / base
                  : total / servicios.length,
              );
      acumulado += parte;
      const porcentaje=com?.porcentaje;
      const area=areaFinanciera(s.categoria,false),dueno=req.user.rol==='ADMIN'?req.user.id:titulares[area]?.id_propietario;
      if(!dueno)throw new ApiError(400,'Configura el propietario del área en Equipo → Propietarios antes de cobrar.');
      await c.query(
        'INSERT INTO servicios_realizados (id_servicio,id_empleado,nombre_cliente,precio_cobrado,metodo_pago,comision,metodo_detalle,comision_porcentaje,area_financiera,id_propietario,es_servicio_propietario,titulares_cobro) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)',
        [
          s.id_servicio,
          req.user.id,
          nombre,
          parte,
          metodo,
          usaAlquilerSillas() || req.user.rol === 'ADMIN' ? 0 : porcentaje == null
            ? null
            : redondear((parte * Number(porcentaje)) / 100),
          JSON.stringify(pago),
          usaAlquilerSillas() || req.user.rol === 'ADMIN' ? 0 : porcentaje ?? null,
          area,dueno,req.user.rol==='ADMIN'?1:0,JSON.stringify(titulares),
        ],
      );
    }
    if (b.productos?.length)
      await registrarOperacion(c, req.user, {
        tipo: 'VENTA',
        clave: 'directo-' + clave,
        items: b.productos,
        metodo,
        concepto: 'Productos · ' + nombre,
      });
    await c.query(
      'INSERT INTO negocio_cobros_directos (clave,id_usuario) VALUES (?,?)',
      [clave, req.user.id],
    );
    await c.commit();
    res.status(201).json({ ok: true });
  } catch (e) {
    await c.rollback();
    throw e;
  } finally {
    c.release();
  }
});
