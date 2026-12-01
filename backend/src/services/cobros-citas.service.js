import { createHash } from 'node:crypto';
import { ApiError } from '../utils/ApiError.js';
import { numero, redondear } from './finanzas.service.js';
import { resolverMetodo, EFECTIVO } from './metodos-pago.service.js';
import {leerTitulares,repartirOperacion} from './propietarios.service.js';

const json = v => typeof v === 'string' ? JSON.parse(v) : v;
const metodoAnterior = (codigo, detalle) => json(detalle) || { ...EFECTIVO, codigo, entidad: codigo === 'EFECTIVO' ? 'Efectivo' : codigo };
export async function leerCobro(conn, id, usuario, bloquear = false) {
  const [[cita]] = await conn.query(`SELECT id_cita,nombre_cliente,fecha,hora_inicio,estado FROM citas WHERE id_cita=? AND id_empleado=?${bloquear ? ' FOR UPDATE' : ''}`, [id, usuario]);
  if (!cita) throw new ApiError(404, 'Cita no encontrada.');
  if (cita.estado !== 'COMPLETADA') throw new ApiError(409, 'Esta cita todavía no tiene un cobro.');
  const [servicios] = await conn.query(`SELECT s.*,v.nombre AS servicio_nombre FROM servicios_realizados s LEFT JOIN servicios v ON v.id_servicio=s.id_servicio WHERE s.id_cita=? AND s.id_empleado=? ORDER BY s.id_servicio_realizado`, [id, usuario]);
  const [ventas] = await conn.query("SELECT id,total,costo,detalle,fecha FROM negocio_operaciones WHERE id_cita=? AND id_usuario=? AND tipo='VENTA' AND anulada=0 ORDER BY id", [id, usuario]);
  const [pagos] = await conn.query("SELECT p.* FROM negocio_pagos p JOIN negocio_operaciones o ON o.id=p.id_operacion WHERE o.id_cita=? AND o.id_usuario=? AND o.tipo='VENTA' AND o.anulada=0 ORDER BY p.id", [id, usuario]);
  const [[revision]] = await conn.query('SELECT COUNT(*) AS n FROM negocio_cobro_correcciones WHERE id_cita=?', [id]);
  const data = { cita, servicios, ventas, pagos, revisiones: Number(revision.n) };
  return { ...data, version: createHash('sha256').update(JSON.stringify(data)).digest('hex') };
}

// Caller owns the transaction; a correction updates the original charge date and
// records before/after snapshots. Stock changes use deltas, never overwrite later movements.
export async function corregirCobro(conn, id, usuario, b) {
  const anterior = await leerCobro(conn, id, usuario.id, true);
  if (!/^[\w-]{8,80}$/.test(b.clave || '')) throw new ApiError(400, 'Falta la referencia de la corrección.');
  const [[repetida]] = await conn.query('SELECT id_cita,id_usuario FROM negocio_cobro_correcciones WHERE clave=?', [b.clave]);
  if (repetida) {
    if (repetida.id_cita !== Number(id) || repetida.id_usuario !== usuario.id) throw new ApiError(409, 'Referencia ya utilizada.');
    return;
  }
  if (b.version !== anterior.version) throw new ApiError(409, 'El cobro cambió. Cierra y vuelve a abrirlo antes de editar.');
  const motivo = String(b.motivo || '').trim();
  if (!motivo || motivo.length > 200) throw new ApiError(400, 'Escribe un motivo de hasta 200 caracteres.');
  if (!anterior.servicios.length) throw new ApiError(409, 'Esta cita no tiene un comprobante de servicios para corregir.');
  if (!Array.isArray(b.servicios) || b.servicios.length !== anterior.servicios.length || new Set(b.servicios.map(s => s.id_servicio_realizado)).size !== b.servicios.length)
    throw new ApiError(400, 'Indica el valor de cada servicio cobrado.');
  if (!Array.isArray(b.productos) || b.productos.length > 50 || new Set(b.productos.map(p => Number(p.id_producto))).size !== b.productos.length)
    throw new ApiError(400, 'Hay productos inválidos o repetidos.');
  await conn.query('SELECT id_usuario FROM usuarios WHERE id_usuario=? FOR UPDATE', [usuario.id]);
  const nuevoMetodo = b.metodo_pago === undefined ? null : await resolverMetodo(conn, b.metodo_pago);
  let totalServicios = 0, reduccionComision = 0;
  for (const s of anterior.servicios) {
    const fila = b.servicios.find(x => x.id_servicio_realizado === s.id_servicio_realizado);
    if (!fila) throw new ApiError(400, 'Servicio inválido.');
    const precio = numero(fila.precio_cobrado, 'Valor del servicio');
    const porcentaje = s.comision_porcentaje ?? (s.comision == null ? null : Number(s.precio_cobrado) > 0 ? Number(s.comision) * 100 / Number(s.precio_cobrado) : 0);
    const comision = precio === Number(s.precio_cobrado) ? s.comision : porcentaje == null ? null : redondear(precio * Number(porcentaje) / 100);
    reduccionComision += Number(s.comision || 0) - Number(comision || 0);
    await conn.query('UPDATE servicios_realizados SET precio_cobrado=?,comision=?,comision_porcentaje=?,metodo_pago=?,metodo_detalle=? WHERE id_servicio_realizado=?', [precio, comision, porcentaje, nuevoMetodo?.codigo || s.metodo_pago, nuevoMetodo ? JSON.stringify(nuevoMetodo) : s.metodo_detalle == null ? null : JSON.stringify(json(s.metodo_detalle)), s.id_servicio_realizado]);
    totalServicios += precio;
  }
  if (reduccionComision > 0) {
    const [[s]] = await conn.query('SELECT COALESCE(SUM(comision),0) AS valor FROM servicios_realizados WHERE id_empleado=?', [usuario.id]);
    const [[g]] = await conn.query("SELECT COALESCE(SUM(total),0) AS valor FROM negocio_operaciones WHERE beneficiario=? AND clase_gasto='COMISION' AND anulada=0", [usuario.id]);
    if (redondear(s.valor) < redondear(g.valor)) throw new ApiError(409, 'Esta corrección reduciría comisiones ya liquidadas. Corrige primero su registro de pago en Gastos.');
  }
  const viejos = new Map();
  for (const o of anterior.ventas) for (const d of json(o.detalle)) {
    const viejo = viejos.get(Number(d.id_producto));
    viejos.set(Number(d.id_producto), { ...d, cantidad: Number(d.cantidad) + (viejo?.cantidad || 0), costo: Number(d.costo ?? Number(d.costo_unitario || 0) * Number(d.cantidad)) + (viejo?.costo || 0) });
  }
  const nuevos = new Map();
  for (const i of b.productos) {
    const idProducto = Number(i.id_producto);
    if (!Number.isInteger(idProducto) || idProducto <= 0 || !Number.isInteger(Number(i.cantidad))) throw new ApiError(400, 'Los productos deben indicar unidades enteras.');
    nuevos.set(idProducto, { cantidad: numero(i.cantidad, 'Cantidad', false), precio: numero(i.precio, 'Precio por unidad') });
  }
  const detalle = [];
  const titulares=json(anterior.servicios[0].titulares_cobro) || await leerTitulares(conn);
  let totalProductos = 0, costo = 0;
  for (const idProducto of [...new Set([...viejos.keys(), ...nuevos.keys()])].sort((a,b) => a-b)) {
    const viejo = viejos.get(idProducto), nuevo = nuevos.get(idProducto);
    const [[p]] = await conn.query('SELECT * FROM inventario_productos WHERE id_producto=? FOR UPDATE', [idProducto]);
    const delta = (nuevo?.cantidad || 0) - (viejo?.cantidad || 0);
    if (!p) throw new ApiError(409, 'Un producto del cobro ya no está disponible.');
    if ((delta > 0 || !viejo) && (!p.activo || !['VENTA','AMBOS'].includes(p.destino))) throw new ApiError(400, `${p.nombre} no está disponible para venta.`);
    const antes = Number(p.stock_actual), despues = redondear(antes - delta);
    if (despues < 0 || despues > 99999999) throw new ApiError(409, `No alcanza ${p.nombre}: disponibles ${antes} unidades.`);
    const valorAntes=Number(p.valor_stock ?? redondear(antes*Number(p.costo_unitario)));
    const variacion=delta<0?-redondear(Number(viejo.costo)*(-delta)/Number(viejo.cantidad))
      :delta===antes?valorAntes:antes>0?redondear(valorAntes*delta/antes):redondear(delta*Number(p.costo_unitario));
    const costoLinea = redondear((viejo?.costo || 0)+variacion);
    const valorDespues=redondear(valorAntes-variacion),promedio=despues>0?redondear(valorDespues/despues):Number(p.costo_unitario);
    let movimiento = viejo?.movimiento ?? null;
    if (delta !== 0) {
      await conn.query('UPDATE inventario_productos SET stock_actual=?,costo_unitario=?,valor_stock=? WHERE id_producto=?', [despues, promedio,valorDespues, idProducto]);
      const [m] = await conn.query('INSERT INTO inventario_movimientos (id_producto,id_usuario,tipo_movimiento,cantidad,motivo) VALUES (?,?,?,?,?)', [idProducto, usuario.id, delta > 0 ? 'SALIDA' : 'ENTRADA', Math.abs(delta), `Corrección cita #${id}: ${motivo}`.slice(0,200)]);
      movimiento = m.insertId;
    }
    if (nuevo) {
      detalle.push({ id_producto: idProducto, nombre: viejo?.nombre || p.nombre, unidad: 'unidad', cantidad: nuevo.cantidad, precio: nuevo.precio, costo: costoLinea, costo_unitario: nuevo.cantidad ? costoLinea / nuevo.cantidad : 0, antes, despues, movimiento, factor: 1,
        area_financiera:viejo?.area_financiera || p.area_financiera || (p.categoria==='MANICURISMO'?'MANICURISMO':'BARBERIA'),titulares:viejo?.titulares || titulares });
      totalProductos += redondear(nuevo.cantidad * nuevo.precio); costo += costoLinea;
    }
  }
  totalProductos = redondear(totalProductos);
  const reparto=repartirOperacion('VENTA',detalle,totalProductos,null,titulares);
  let operacion = anterior.ventas[0]?.id;
  const fecha = anterior.servicios[0].fecha_realizado;
  if (operacion) {
    await conn.query('UPDATE negocio_operaciones SET total=?,costo=?,detalle=?,reparto_areas=? WHERE id=?', [totalProductos, redondear(costo), JSON.stringify(detalle),JSON.stringify(reparto), operacion]);
    for (const o of anterior.ventas.slice(1)) await conn.query("UPDATE negocio_operaciones SET anulada=1,motivo_anulacion=?,anulada_por=?,anulada_fecha=CURRENT_TIMESTAMP WHERE id=?", ['Unificada por corrección: ' + motivo, usuario.id, o.id]);
  } else if (detalle.length) {
    const [o] = await conn.query("INSERT INTO negocio_operaciones (clave,tipo,id_usuario,id_cita,concepto,total,costo,detalle,fecha,reparto_areas) VALUES (?,'VENTA',?,?,?,?,?,?,?,?)", ['correccion-' + b.clave, usuario.id, id, 'Productos · ' + anterior.cita.nombre_cliente, totalProductos, redondear(costo), JSON.stringify(detalle), fecha,JSON.stringify(reparto)]);
    operacion = o.insertId;
  }
  if (operacion) {
    const pagos = anterior.pagos.filter(p => p.id_operacion === operacion);
    const base = anterior.servicios[0];
    const m = nuevoMetodo || (pagos[0] ? metodoAnterior(pagos[0].metodo, pagos[0].metodo_detalle) : metodoAnterior(base.metodo_pago, base.metodo_detalle));
    if (pagos.length) {
      await conn.query('UPDATE negocio_pagos SET valor=?,metodo=?,metodo_detalle=? WHERE id=?', [totalProductos, m.codigo, JSON.stringify(m), pagos[0].id]);
      for (const p of pagos.slice(1)) await conn.query('UPDATE negocio_pagos SET valor=0 WHERE id=?', [p.id]);
    } else if (totalProductos > 0) await conn.query('INSERT INTO negocio_pagos (id_operacion,clave,valor,metodo,metodo_detalle,fecha) VALUES (?,?,?,?,?,?)', [operacion, 'correccion-' + b.clave, totalProductos, m.codigo, JSON.stringify(m), fecha]);
  }
  await conn.query('UPDATE citas SET precio_final=? WHERE id_cita=?', [redondear(totalServicios), id]);
  const despues = await leerCobro(conn, id, usuario.id);
  await conn.query('INSERT INTO negocio_cobro_correcciones (clave,id_cita,id_usuario,motivo,anterior,posterior) VALUES (?,?,?,?,?,?)', [b.clave, id, usuario.id, motivo, JSON.stringify(anterior), JSON.stringify(despues)]);
}
