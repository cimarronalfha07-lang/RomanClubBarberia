import { resolverMetodo } from './metodos-pago.service.js';
import { usaAlquilerSillas } from '../config/modelo-negocio.js';
import { ApiError } from '../utils/ApiError.js';
import {leerTitulares,repartirOperacion,repartirGastoFijo,jsonFinanzas,areaFinanciera} from './propietarios.service.js';

export const redondear = (n) =>
  Math.round((Number(n) + Number.EPSILON) * 100) / 100;
export function numero(v, nombre, cero = true) {
  const n = Number(v);
  if (
    v === '' ||
    v === null ||
    v === undefined ||
    !Number.isFinite(n) ||
    n < 0 ||
    (!cero && n === 0) ||
    n > 999999999
  )
    throw new ApiError(
      400,
      `${nombre}: ingresa un número válido ${cero ? 'mayor o igual a cero' : 'mayor a cero'}.`,
    );
  const valor = redondear(n);
  if (!cero && valor === 0)
    throw new ApiError(400, `${nombre}: la cantidad mínima es 0,01.`);
  return valor;
}
// Caller owns the transaction. Sorting product locks prevents multi-item deadlocks.
export async function registrarOperacion(conn, usuario, b, cita = null) {
  if (!/^[\w-]{8,100}$/.test(b.clave || ''))
    throw new ApiError(400, 'Falta la referencia de la operación.');
  const [[existente]] = await conn.query(
    'SELECT id,id_usuario FROM negocio_operaciones WHERE clave=?',
    [b.clave],
  );
  if (existente) {
    if (existente.id_usuario !== usuario.id)
      throw new ApiError(409, 'Referencia ya utilizada.');
    return existente.id;
  }
  const tipo = b.tipo;
  if (!['VENTA', 'COMPRA', 'CONSUMO', 'AJUSTE', 'GASTO'].includes(tipo))
    throw new ApiError(400, 'Operación inválida.');
  if (usuario.rol !== 'ADMIN' && tipo !== 'VENTA')
    throw new ApiError(403, 'Esta operación corresponde al administrador.');
  let concepto = String(b.concepto || '')
    .trim()
    .slice(0, 200);
  let total = 0,
    costo = 0;
  const detalle = [];
  let recurrente = null,
    periodo = null;
  let area=areaFinanciera(b.area_financiera || 'COMPARTIDO'),repartoFijo=null;
  const titulares=await leerTitulares(conn);
  if (tipo === 'GASTO') {
    if (b.recurrente_id) {
      const [[g]] = await conn.query(
        'SELECT * FROM negocio_gastos_fijos WHERE id=? FOR UPDATE',
        [b.recurrente_id],
      );
      if (
        !g ||
        !/^\d{4}-(0[1-9]|1[0-2])$/.test(b.periodo || '') ||
        b.periodo < g.inicio ||
        (g.fin && b.periodo > g.fin)
      )
        throw new ApiError(400, 'Gasto fijo o periodo inválido.');
      const [[prev]] = await conn.query(
        'SELECT id FROM negocio_operaciones WHERE recurrente_id=? AND periodo=? AND anulada=0',
        [g.id, b.periodo],
      );
      if (prev)
        throw new ApiError(
          409,
          'Este gasto del mes ya está registrado. Abona desde su registro.',
        );
      concepto = g.concepto;
      area=g.area_financiera;
      repartoFijo=jsonFinanzas(g.reparto_areas);
      total = Number(g.valor);
      if(!repartoFijo)repartoFijo=repartirGastoFijo(total,area,titulares);
      recurrente = g.id;
      periodo = b.periodo;
    } else total = numero(b.total, 'Valor del gasto', false);
    if (!concepto) throw new ApiError(400, 'Escribe el concepto del gasto.');
  } else {
    if (!Array.isArray(b.items) || !b.items.length || b.items.length > 50)
      throw new ApiError(400, 'Agrega entre 1 y 50 productos.');
    const ids = b.items.map((i) => Number(i.id_producto));
    if (
      ids.some((id) => !Number.isInteger(id) || id <= 0) ||
      new Set(ids).size !== ids.length
    )
      throw new ApiError(400, 'Hay productos inválidos o repetidos.');
    for (const item of [...b.items].sort(
      (a, b) => a.id_producto - b.id_producto,
    )) {
      const [[p]] = await conn.query(
        'SELECT * FROM inventario_productos WHERE id_producto=? AND activo=1 FOR UPDATE',
        [item.id_producto],
      );
      if (!p) throw new ApiError(400, 'Producto no disponible.');
      if (tipo === 'VENTA' && !['VENTA', 'AMBOS'].includes(p.destino))
        throw new ApiError(400, `${p.nombre} no está configurado para venta.`);
      if (tipo === 'CONSUMO' && !['CONSUMO', 'AMBOS', 'HERRAMIENTA'].includes(p.destino))
        throw new ApiError(400, `${p.nombre} no es un consumible.`);
      const cantidad = numero(item.cantidad, 'Cantidad', tipo === 'AJUSTE');
      if (!Number.isInteger(Number(item.cantidad)))
        throw new ApiError(400, 'Registra cantidades enteras de unidades.');
      if (item.presentacion && item.presentacion !== 'UNIDAD')
        throw new ApiError(400, 'Registra la cantidad total de unidades, sin cajas ni paquetes.');
      if (cantidad > 99999999)
        throw new ApiError(400, 'La cantidad supera el máximo permitido.');
      const antes = Number(p.stock_actual),
        costoAnterior = Number(p.costo_unitario);
      const valorAntes=Number(p.valor_stock ?? redondear(antes*costoAnterior));
      const precio = ['COMPRA', 'VENTA'].includes(tipo)
        ? numero(item.precio, 'Precio por unidad')
        : 0;
      const despues = redondear(
        tipo === 'AJUSTE'
          ? cantidad
          : antes + (tipo === 'COMPRA' ? cantidad : -cantidad),
      );
      if (despues < 0)
        throw new ApiError(
          409,
          `No alcanza ${p.nombre}: disponibles ${antes} ${p.unidad}.`,
        );
      const salida=tipo==='AJUSTE'?antes-despues:cantidad;
      const costoLinea=tipo==='COMPRA'?redondear(precio*cantidad)
        :salida>=0&&antes>0?salida===antes?valorAntes:redondear(valorAntes*salida/antes)
        :redondear(costoAnterior*salida);
      const valorDespues=redondear(tipo==='COMPRA'?valorAntes+costoLinea:valorAntes-costoLinea);
      const nuevoCosto=despues>0?redondear(valorDespues/despues):costoAnterior;
      if (tipo === 'VENTA' || tipo === 'COMPRA')
        total += redondear(cantidad * precio);
      costo += costoLinea;
      await conn.query(
        'UPDATE inventario_productos SET stock_actual=?,costo_unitario=?,valor_stock=? WHERE id_producto=?',
        [despues, nuevoCosto,valorDespues, p.id_producto],
      );
      const [mov] = await conn.query(
        'INSERT INTO inventario_movimientos (id_producto,id_usuario,tipo_movimiento,cantidad,motivo) VALUES (?,?,?,?,?)',
        [
          p.id_producto,
          usuario.id,
          {
            COMPRA: 'ENTRADA',
            VENTA: 'SALIDA',
            CONSUMO: 'USO_EN_SERVICIO',
            AJUSTE: 'AJUSTE',
          }[tipo],
          cantidad,
          concepto || tipo,
        ],
      );
      detalle.push({
        area_financiera:p.area_financiera || (p.categoria==='MANICURISMO'?'MANICURISMO':'BARBERIA'),
        titulares,
        id_producto: p.id_producto,
        nombre: p.nombre,
        unidad: p.unidad,
        cantidad,
        precio,
        factor: 1,
        costo_unitario: costoAnterior,
        costo: costoLinea,
        antes,
        despues,
        costo_nuevo: nuevoCosto,
        valor_stock_antes:valorAntes,valor_stock_despues:valorDespues,
        movimiento: mov.insertId,
      });
    }
  }
  total = redondear(total);
  costo = redondear(costo);
  if (tipo === 'AJUSTE' && !concepto)
    throw new ApiError(400, 'Explica el motivo del conteo o la pérdida.');
  const pagado = ['VENTA', 'COMPRA', 'GASTO'].includes(tipo)
    ? numero(b.pagado ?? total, 'Valor pagado')
    : 0;
  if (pagado > total || (tipo === 'VENTA' && pagado !== total))
    throw new ApiError(
      400,
      'Las ventas se cobran completas; el pago no puede superar el total.',
    );
  let clase = 'GENERAL',
    beneficiario = null;
  if (tipo === 'GASTO' && b.clase_gasto === 'COMISION')
    throw new ApiError(400, 'El reparto de servicios es automático; no se registra como un gasto de comisión.');
  const reparto=repartoFijo || repartirOperacion(tipo,detalle,total,area,titulares);
  const [r] = await conn.query(
    'INSERT INTO negocio_operaciones (clave,tipo,id_usuario,id_cita,concepto,total,costo,detalle,recurrente_id,periodo,clase_gasto,beneficiario,area_financiera,reparto_areas) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
    [
      b.clave,
      tipo,
      usuario.id,
      cita,
      concepto ||
        {
          VENTA: 'Venta de productos',
          COMPRA: 'Compra de productos',
          CONSUMO: 'Productos usados',
        }[tipo],
      total,
      costo,
      JSON.stringify(detalle),
      recurrente,
      periodo,
      clase,
      beneficiario,
      tipo==='GASTO'?area:null,JSON.stringify(reparto),
    ],
  );
  if (pagado > 0) {
    const pago = await resolverMetodo(conn, b.metodo);
    await conn.query(
      'INSERT INTO negocio_pagos (id_operacion,clave,valor,metodo,metodo_detalle) VALUES (?,?,?,?,?)',
      [r.insertId, b.clave, pagado, pago.codigo, JSON.stringify(pago)],
    );
  }
  return r.insertId;
}

export async function asegurarComisionConfigurada(conn, usuario) {
  if (usaAlquilerSillas()) return;
  const [[u]] = await conn.query(`SELECT u.rol,u.estado,c.porcentaje FROM usuarios u
    LEFT JOIN negocio_comisiones c ON c.id_usuario=u.id_usuario WHERE u.id_usuario=?`, [usuario]);
  if (!u || u.estado !== 'ACTIVO') throw new ApiError(400, 'Elige un profesional disponible.');
  if (u.rol === 'EMPLEADO' && u.porcentaje == null)
    throw new ApiError(400, 'El dueño debe configurar la comisión del empleado en Empleados → Ver perfil → Comisión antes de agendar o cobrar servicios.');
}

export async function guardarComision(conn, idCita, usuario) {
  const titulares=await leerTitulares(conn);
  const [[autor]]=await conn.query('SELECT rol FROM usuarios WHERE id_usuario=?',[usuario]);
  const [lineas]=await conn.query(`SELECT r.id_servicio_realizado,s.categoria,p.especialidad FROM servicios_realizados r
    LEFT JOIN servicios s ON s.id_servicio=r.id_servicio LEFT JOIN empleados_perfiles p ON p.id_usuario=r.id_empleado WHERE r.id_cita=?`,[idCita]);
  for(const linea of lineas){
    const area=['BARBERIA','MANICURISMO'].includes(linea.categoria)?linea.categoria:linea.especialidad==='BARBERO'?'BARBERIA':linea.especialidad==='MANICURISTA'?'MANICURISMO':null;
    if(!area)throw new ApiError(400,'El servicio debe pertenecer a barbería o manicurismo para registrar su reparto.');
    const dueno=autor?.rol==='ADMIN'?usuario:titulares[area]?.id_propietario;
    if(!dueno)throw new ApiError(400,'Configura el propietario del área en Empleados → Propietarios antes de cobrar.');
    await conn.query('UPDATE servicios_realizados SET area_financiera=?,id_propietario=?,es_servicio_propietario=?,titulares_cobro=? WHERE id_servicio_realizado=?',
      [area,dueno,autor?.rol==='ADMIN'?1:0,JSON.stringify(titulares),linea.id_servicio_realizado]);
  }
  if (usaAlquilerSillas()) {
    await conn.query('UPDATE servicios_realizados SET comision=0,comision_porcentaje=0 WHERE id_cita=?', [idCita]);
    return;
  }
  const [[profesional]] = await conn.query(
    'SELECT id_usuario,rol FROM usuarios WHERE id_usuario=? FOR UPDATE',
    [usuario],
  );
  if (profesional?.rol === 'ADMIN') {
    await conn.query('UPDATE servicios_realizados SET comision=0,comision_porcentaje=0 WHERE id_cita=?', [idCita]);
    return;
  }
  const [[config]] = await conn.query(
    'SELECT porcentaje FROM negocio_comisiones WHERE id_usuario=?',
    [usuario],
  );
  if (config?.porcentaje == null)
    throw new ApiError(400, 'El administrador debe configurar primero el porcentaje de este empleado en Empleados → Ver perfil → Comisión.');
  await conn.query(
    'UPDATE servicios_realizados SET comision=ROUND(precio_cobrado * ? / 100,2),comision_porcentaje=? WHERE id_cita=?',
    [config?.porcentaje ?? null, config?.porcentaje ?? null, idCita],
  );
}
