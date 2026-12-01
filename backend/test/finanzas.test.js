import {titularesPrueba} from './helpers/propietarios.js';
import { prorratearMensual } from '../src/utils/periodos-financieros.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { generarToken } from '../src/utils/jwt.js';
import app from '../src/app.js';
import { pool } from '../src/config/db.js';
import { prepararFinanzas } from '../src/config/finanzas.js';

process.env.MODELO_NEGOCIO = 'COMISIONES';

test('Inventario y caja: compras, costos históricos, permisos, cobros, comisiones y gastos sin duplicados', async () => {
  await prepararFinanzas();
  const fixture = 'finance-qa-' + Date.now(),
    usuarios = [],
    productos = [],
    citas = [],
    fijos = [];
  let servicio;
  const server = app.listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  const base = `http://127.0.0.1:${server.address().port}/api`;
  const call = async (path, token, method = 'GET', body) => {
    const r = await fetch(base + path, {
      method,
      headers: {
        Authorization: 'Bearer ' + token,
        'Content-Type': 'application/json',
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    return { status: r.status, ...(await r.json()) };
  };
  const clave = () => crypto.randomUUID();
  try {
    for (const rol of ['ADMIN', 'EMPLEADO']) {
      const [u] = await pool.query(
        'INSERT INTO usuarios (nombre,email,password_hash,rol) VALUES (?,?,?,?)',
        [fixture, fixture + rol + '@example.invalid', 'test-only', rol],
      );
      usuarios.push(u.insertId);
      await pool.query(
        "INSERT INTO empleados_perfiles (id_usuario,especialidad) VALUES (?,'BARBERO')",
        [u.insertId],
      );
    }
    await titularesPrueba(pool,usuarios[0]);
    const [a, b] = usuarios.map((id) => generarToken({ id }));
    const nuevo = await call('/inventario/productos', a, 'POST', {
      nombre: fixture,
      categoria: 'BARBERIA',
      unidad: 'unidad',
      destino: 'AMBOS',
      costo_unitario: 100,
      stock_actual: 10,
      stock_minimo: 2,
      precio_venta: 300,
    });
    assert.equal(nuevo.status, 201);
    const id = nuevo.id;
    productos.push(id);
    for (const ruta of ['/inventario/productos', '/inventario/movimientos', '/inventario/alertas']) {
      assert.equal((await call(ruta, b)).status, 403);
      assert.equal((await call(ruta, a)).status, 200);
    }
    const catalogo = await call('/citas/productos-venta', b);
    assert.equal(catalogo.status, 200);
    assert(catalogo.data.some(p => p.id_producto === id));
    assert(catalogo.data.every(p => ['VENTA','AMBOS'].includes(p.destino) && !('costo_unitario' in p) && !('proveedor' in p)));
    assert.equal((await call('/inventario/productos', b, 'POST', {
      nombre: fixture + ' sin permiso', categoria: 'BARBERIA', destino: 'AMBOS',
    })).status, 403);
    assert.equal((await call('/inventario/productos/' + id, b, 'PUT', {
      nombre: 'Cambio no permitido', precio_venta: 1,
    })).status, 403);
    assert.equal((await call('/inventario/productos/' + id, b, 'DELETE')).status, 403);
    const stock = async () => {
      const [[p]] = await pool.query(
        'SELECT * FROM inventario_productos WHERE id_producto=?',
        [id],
      );
      return p;
    };
    const op = (tipo, cantidad, precio = 0, extra = {}) => ({
      clave: clave(),
      tipo,
      items: [{ id_producto: id, cantidad, precio }],
      metodo: 'EFECTIVO',
      ...extra,
    });
    assert.equal(
      (await call('/finanzas/operaciones', b, 'POST', op('COMPRA', 10, 200)))
        .status,
      403,
    );
    const compra = await call(
      '/finanzas/operaciones',
      a,
      'POST',
      op('COMPRA', 10, 200, { pagado: 500 }),
    );
    assert.equal(compra.status, 201);
    assert.equal(Number((await stock()).stock_actual), 20);
    assert.equal(Number((await stock()).costo_unitario), 150);
    assert.equal(
      (await call('/finanzas/operaciones', b, 'POST', op('VENTA', 21, 300)))
        .status,
      409,
    );
    assert.equal(Number((await stock()).stock_actual), 20);
    assert.equal(
      (await call('/finanzas/operaciones', b, 'POST', op('CONSUMO', 0.001)))
        .status,
      403,
    );
    const ventaBody = op('VENTA', 2, 300);
    const venta = await call('/finanzas/operaciones', b, 'POST', ventaBody);
    assert.equal(venta.status, 201);
    assert.equal(
      (await call('/finanzas/operaciones', b, 'POST', ventaBody)).id,
      venta.id,
    );
    assert.equal(Number((await stock()).stock_actual), 18);
    assert.equal(
      (await call('/finanzas/operaciones', b, 'POST', op('CONSUMO', 1))).status,
      403,
    );
    assert.equal(
      (await call('/finanzas/operaciones', a, 'POST', op('CONSUMO', 1))).status,
      201,
    );
    await call('/finanzas/operaciones', a, 'POST', op('COMPRA', 3, 250));
    assert.equal(Number((await stock()).costo_unitario), 165);
    const [[v]] = await pool.query(
      'SELECT costo FROM negocio_operaciones WHERE id=?',
      [venta.id],
    );
    assert.equal(Number(v.costo), 300);
    assert.equal(
      (
        await call(`/finanzas/operaciones/${venta.id}/anular`, a, 'POST', {
          motivo: 'registro incorrecto',
        })
      ).status,
      409,
    );
    const pago = { clave: clave(), valor: 1500, metodo: 'EFECTIVO' };
    assert.equal(
      (await call(`/finanzas/operaciones/${compra.id}/pagos`, b, 'POST', pago))
        .status,
      403,
    );
    assert.equal(
      (await call(`/finanzas/operaciones/${compra.id}/pagos`, a, 'POST', pago))
        .status,
      200,
    );
    assert.equal(
      (await call(`/finanzas/operaciones/${compra.id}/pagos`, a, 'POST', pago))
        .status,
      409,
    );
    assert.equal(
      (
        await call(`/finanzas/operaciones/${compra.id}/pagos`, a, 'POST', {
          ...pago,
          clave: clave(),
          valor: 1,
        })
      ).status,
      400,
    );
    const [[sumpago]] = await pool.query(
      'SELECT SUM(valor) AS n FROM negocio_pagos WHERE id_operacion=?',
      [compra.id],
    );
    assert.equal(Number(sumpago.n), 2000);
    const reciboCompra = await call(`/finanzas/operaciones/${compra.id}`, a);
    assert.equal(reciboCompra.status, 200);
    assert.equal(Number(reciboCompra.data.operacion.pagado), 2000);
    assert.equal(reciboCompra.data.pagos.length, 2);
    assert.equal(reciboCompra.data.operacion.concepto, 'Compra de productos');
    assert.equal((await call(`/finanzas/operaciones/${compra.id}`, b)).status, 403);
    assert.equal((await call('/finanzas/operaciones/incorrecto', a)).status, 400);
    const ajuste = await call(
      '/finanzas/operaciones',
      a,
      'POST',
      op('AJUSTE', 0, 0, { concepto: 'Conteo físico real' }),
    );
    assert.equal(ajuste.status, 201);
    assert.equal(Number((await stock()).stock_actual), 0);
    assert.equal(
      (
        await call(`/finanzas/operaciones/${ajuste.id}/anular`, a, 'POST', {
          motivo: 'Conteo ingresado por error',
        })
      ).status,
      200,
    );
    assert.equal(Number((await stock()).stock_actual), 20);
    assert.equal(
      (
        await call('/inventario/movimientos', b, 'POST', {
          id_producto: id,
          tipo_movimiento: 'SALIDA',
          cantidad: 1,
        })
      ).status,
      403,
    );
    assert.equal(
      (await call('/inventario/productos/' + id, a, 'DELETE')).status,
      409,
    );
    const [serv] = await pool.query(
      "INSERT INTO servicios (nombre,categoria,precio,duracion_minutos) VALUES (?,'BARBERIA',10000,30)",
      [fixture],
    );
    servicio = serv.insertId;
    await pool.query(
      'INSERT INTO empleado_servicios (id_usuario,id_servicio) VALUES (?,?)',
      [usuarios[1], servicio],
    );
    assert.equal(
      (
        await call('/finanzas/comisiones/' + usuarios[1], a, 'PUT', {
          porcentaje: 50,
        })
      ).status,
      200,
    );
    const configEmpleado = await call('/finanzas/comisiones/' + usuarios[1], a);
    assert.equal(configEmpleado.status, 200);
    assert.equal(configEmpleado.data.porcentaje_dueno, 50);
    assert.equal(configEmpleado.data.porcentaje, 50);
    assert.equal(configEmpleado.data.pendiente, 0);
    assert.equal((await call('/finanzas/comisiones/' + usuarios[1], b)).status, 403);
    assert.equal((await call('/finanzas/comisiones/' + usuarios[0], a)).status, 404);
    assert.equal((await call('/finanzas/comisiones/no-valido', a)).status, 400);
    const [cita] = await pool.query(
      "INSERT INTO citas (nombre_cliente,telefono_cliente,id_empleado,id_servicio,fecha,hora_inicio,hora_fin,precio_estimado) VALUES (?,'0000000000',?,?,CURDATE(),'10:00','10:30',10000)",
      [fixture, usuarios[1], servicio],
    );
    citas.push(cita.insertId);
    const cobro = {
      precio_final: 10000,
      metodo_pago: 'EFECTIVO',
      productos: [{ id_producto: id, cantidad: 99, precio: 300 }],
    };
    assert.equal(
      (await call(`/citas/${cita.insertId}/completar`, b, 'PUT', cobro)).status,
      409,
    );
    const [[pendiente]] = await pool.query(
      'SELECT estado FROM citas WHERE id_cita=?',
      [cita.insertId],
    );
    assert.equal(pendiente.estado, 'PENDIENTE');
    cobro.productos[0].cantidad = 1;
    assert.equal(
      (await call(`/citas/${cita.insertId}/completar`, b, 'PUT', cobro)).status,
      200,
    );
    assert.equal(
      (await call(`/citas/${cita.insertId}/completar`, b, 'PUT', cobro)).status,
      409,
    );
    const [[sr]] = await pool.query(
      'SELECT precio_cobrado,comision FROM servicios_realizados WHERE id_cita=?',
      [cita.insertId],
    );
    assert.equal(Number(sr.precio_cobrado), 10000);
    assert.equal(Number(sr.comision), 5000);
    assert.equal((await call('/finanzas/comisiones/' + usuarios[1], a)).data.pendiente, 5000);
    assert.equal(
      Number((await call(`/citas/${cita.insertId}`, b)).data.productos_total),
      300,
    );
    const gastoCom = await call('/finanzas/operaciones', a, 'POST', {
      clave: clave(),
      tipo: 'GASTO',
      concepto: fixture + ' comisiones',
      total: 5000,
      metodo: 'EFECTIVO',
      clase_gasto: 'COMISION',
      beneficiario: usuarios[1],
    });
    assert.equal(gastoCom.status, 400);
    assert.equal(
      (
        await call('/finanzas/operaciones', a, 'POST', {
          clave: clave(),
          tipo: 'GASTO',
          concepto: fixture,
          total: 1,
          metodo: 'EFECTIVO',
          clase_gasto: 'COMISION',
          beneficiario: usuarios[1],
        })
      ).status,
      400,
    );
    const directo = {
      clave: clave(),
      servicios: [servicio],
      nombre_cliente: fixture,
      total: 8000,
      metodo: 'EFECTIVO',
      productos: [{ id_producto: id, cantidad: 1, precio: 300 }],
    };
    assert.equal(
      (await call('/finanzas/servicios', b, 'POST', directo)).status,
      201,
    );
    assert.equal(
      (await call('/finanzas/servicios', b, 'POST', directo)).status,
      200,
    );
    const [[count]] = await pool.query(
      'SELECT COUNT(*) AS n,SUM(comision) AS comision FROM servicios_realizados WHERE id_empleado=?',
      [usuarios[1]],
    );
    assert.equal(count.n, 2);
    assert.equal(Number(count.comision), 9000);
    const [[today]] = await pool.query(
      "SELECT DATE_FORMAT(CURDATE(),'%Y-%m') AS mes",
    );
    const fijo = await call('/finanzas/fijos', a, 'POST', {
      concepto: fixture,
      valor: 1000,
      dia: 1,
      inicio: today.mes,
    });
    assert.equal(fijo.status, 201);
    const [[f]] = await pool.query(
      'SELECT id FROM negocio_gastos_fijos WHERE concepto=?',
      [fixture],
    );
    fijos.push(f.id);
    const gf = {
      clave: clave(),
      tipo: 'GASTO',
      recurrente_id: f.id,
      periodo: today.mes,
      metodo: 'EFECTIVO',
      pagado: 0,
    };
    const simultaneosFijo = await Promise.all(
      [1, 2].map(() =>
        call('/finanzas/operaciones', a, 'POST', { ...gf, clave: clave() }),
      ),
    );
    assert.deepEqual(simultaneosFijo.map((r) => r.status).sort(), [201, 409]);
    const registrado = simultaneosFijo.find((r) => r.status === 201);
    assert.equal(
      (
        await call('/finanzas/operaciones', a, 'POST', {
          ...gf,
          clave: clave(),
        })
      ).status,
      409,
    );
    const finMes = today.mes + '-' + new Date(Number(today.mes.slice(0,4)),Number(today.mes.slice(5)),0).getDate();
    const reporte = await call(
      `/finanzas?desde=${today.mes}-01&hasta=${finMes}`,
      a,
    );
    assert.equal(reporte.status, 200);
    const diaResumen = today.mes + '-02';
    assert.equal((await call(`/finanzas/reporte?desde=${diaResumen}&hasta=${diaResumen}`, b)).status, 403);
    const resumenDia = await call(`/finanzas/reporte?desde=${diaResumen}&hasta=${diaResumen}`, a);
    assert.equal(resumenDia.status, 200);
    const fijoDia = resumenDia.data.fijos.find(g => g.id === f.id);
    assert.equal(Number(fijoDia.valor_periodo), prorratearMensual(1000, today.mes, diaResumen, diaResumen));
    assert.equal(Number(fijoDia.operacion.total), 1000);
    assert.equal(resumenDia.data.resumen.gastos, Math.round((resumenDia.data.resumen.gastosFijos + resumenDia.data.resumen.gastosVariables) * 100) / 100);
    const resumenMes = await call(`/finanzas/reporte?desde=${today.mes}-01&hasta=${finMes}`, a);
    assert.equal(Number(resumenMes.data.fijos.find(g => g.id === f.id).valor_periodo), 1000);
    assert.equal((await call('/finanzas/reporte?desde=2026-02-30&hasta=2026-03-01', a)).status, 400);
    const personalAdmin = await call(
      `/finanzas?desde=${today.mes}-01&hasta=${finMes}&ambito=personal`,
      a,
    );
    assert.equal(personalAdmin.status, 200);
    assert(
      personalAdmin.data.operaciones.every((o) => o.id_usuario === usuarios[0]),
    );
    assert.equal(personalAdmin.data.servicios.length, 0);
    assert.equal(personalAdmin.data.equipo.length, 0);
    assert.equal(
      reporte.data.fijos.find((g) => g.id === f.id).operacion.id,
      registrado.id,
    );
    assert.equal(
      Number(reporte.data.fijos.find((g) => g.id === f.id).operacion.pagado),
      0,
    );
    const propio = await call(
      `/finanzas?desde=${today.mes}-01&hasta=${finMes}`,
      b,
    );
    assert.equal(propio.data.resumen.utilidad, 9000);
    assert.equal(propio.data.resumen.costoProductos, 0);
    assert.equal(propio.data.resumen.ventas, 0);
    assert.deepEqual(propio.data.operaciones, []);
    assert.equal(propio.data.resumen.comisiones, 9000);
    // In the chair-rental model, staff service revenue is not shop revenue.
    process.env.MODELO_NEGOCIO = 'ALQUILER_SILLAS';
    const negocioAlquiler = await call(`/finanzas?desde=${today.mes}-01&hasta=${finMes}`, a);
    assert.equal(negocioAlquiler.status, 200);
    assert.equal(negocioAlquiler.data.resumen.ingresosServicios, 0);
    assert.equal(negocioAlquiler.data.servicios.length, 0);
    assert.equal(negocioAlquiler.data.resumen.ventas, reporte.data.resumen.ventas);
    assert.equal(negocioAlquiler.data.resumen.comisiones, 0);
    assert.equal(negocioAlquiler.data.resumen.comisionesSinConfigurar, 0);
    const empleadoAlquiler = await call(`/finanzas?desde=${today.mes}-01&hasta=${finMes}`, b);
    assert.equal(empleadoAlquiler.data.resumen.ingresosServicios, propio.data.resumen.ingresosServicios);
    assert(empleadoAlquiler.data.resumen.ingresosServicios > 0);
    assert.equal(empleadoAlquiler.data.resumen.ventas, 0);
    assert.equal(empleadoAlquiler.data.resumen.costoProductos, 0);
    assert.equal(empleadoAlquiler.data.resumen.gastos, 0);
    assert.equal(empleadoAlquiler.data.resumen.comisiones, 0);
    assert.equal(empleadoAlquiler.data.resumen.utilidad, empleadoAlquiler.data.resumen.ingresosServicios);
    assert.deepEqual(empleadoAlquiler.data.operaciones, []);
    assert.deepEqual(empleadoAlquiler.data.pagos, []);
    assert.equal((await call('/finanzas/comisiones/' + usuarios[1], a, 'PUT', {porcentaje:50})).status, 400);
    process.env.MODELO_NEGOCIO = 'COMISIONES';
    assert(propio.data.operaciones.every((o) => o.id_usuario === usuarios[1]));
    assert.equal(propio.data.equipo.length, 0);
    assert.equal(propio.data.pendientes.length, 0);
    assert.equal(
      Number(
        reporte.data.equipo.find((u) => u.id_usuario === usuarios[1]).pendiente,
      ),
      9000,
    );
    assert.equal(
      (
        await call(`/finanzas/operaciones/${registrado.id}/anular`, a, 'POST', {
          motivo: 'Corregir el registro',
        })
      ).status,
      200,
    );
    assert.equal(
      (
        await call('/finanzas/operaciones', a, 'POST', {
          ...gf,
          clave: clave(),
        })
      ).status,
      201,
    );
    // Creating a product with its purchase must save stock, cost, payment and debt atomically.
    const inicialBody = {
      nombre: fixture + ' compra inicial', categoria: 'BARBERIA', destino: 'CONSUMO',
      stock_minimo: 10, costo_unitario: 100, precio_venta: 999,
      compra: { clave: clave(), cantidad: 100, metodo: 'EFECTIVO', pagado: 5000 },
    };
    const inicial = await call('/inventario/productos', a, 'POST', inicialBody);
    assert.equal(inicial.status, 201);
    productos.push(inicial.id);
    const repetido = await call('/inventario/productos', a, 'POST', inicialBody);
    assert.equal(repetido.id, inicial.id);
    const [[inicialP]] = await pool.query('SELECT * FROM inventario_productos WHERE id_producto=?', [inicial.id]);
    assert.equal(Number(inicialP.stock_actual), 100);
    assert.equal(Number(inicialP.costo_unitario), 100);
    assert.equal(inicialP.unidad, 'unidad');
    assert.equal(Number(inicialP.unidades_paquete), 1);
    assert.equal(inicialP.precio_venta, null);
    const [[inicialOp]] = await pool.query('SELECT id,total,detalle FROM negocio_operaciones WHERE clave=?', [inicialBody.compra.clave]);
    assert.equal(Number(inicialOp.total), 10000);
    const [[inicialPago]] = await pool.query('SELECT SUM(valor) AS valor FROM negocio_pagos WHERE id_operacion=?', [inicialOp.id]);
    assert.equal(Number(inicialPago.valor), 5000);
    for (const cambio of [
      { cantidad: 1.5 },
      { cantidad: 100, metodo: 'NO_EXISTE' },
      { cantidad: 100, pagado: 10001 },
    ]) {
      const respuesta = await call('/inventario/productos', a, 'POST', {
        ...inicialBody, nombre: fixture + ' rollback',
        compra: { ...inicialBody.compra, clave: clave(), pagado: 10000, ...cambio },
      });
      assert.equal(respuesta.status, 400);
    }
    const [[sinRestos]] = await pool.query('SELECT COUNT(*) AS cantidad FROM inventario_productos WHERE nombre=?', [fixture + ' rollback']);
    assert.equal(Number(sinRestos.cantidad), 0);
    assert.equal((await call('/finanzas/operaciones', a, 'POST', {
      clave: clave(), tipo: 'COMPRA', metodo: 'EFECTIVO', items: [{ id_producto: inicial.id, cantidad: 2, precio: 10000, presentacion: 'PAQUETE' }],
    })).status, 400);
    assert.equal((await call('/finanzas/operaciones', a, 'POST', {
      clave: clave(), tipo: 'CONSUMO', items: [{ id_producto: inicial.id, cantidad: 0.5 }],
    })).status, 400);
    const cajaProducto = await call('/inventario/productos', a, 'POST', {
      nombre: fixture + ' cuchillas por unidades',
      categoria: 'BARBERIA',
      unidad: 'unidad',
      destino: 'CONSUMO',
    });
    assert.equal(cajaProducto.status, 201);
    productos.push(cajaProducto.id);
    const porCajas = await call('/finanzas/operaciones', a, 'POST', {
      clave: clave(),
      tipo: 'COMPRA',
      items: [
        {
          id_producto: cajaProducto.id,
          cantidad: 200,
          precio: 100,
          presentacion: 'UNIDAD',
        },
      ],
      metodo: 'EFECTIVO',
    });
    assert.equal(porCajas.status, 201);
    const [[pc]] = await pool.query(
      'SELECT stock_actual,costo_unitario FROM inventario_productos WHERE id_producto=?',
      [cajaProducto.id],
    );
    assert.equal(Number(pc.stock_actual), 200);
    assert.equal(Number(pc.costo_unitario), 100);
    const [[pd]] = await pool.query(
      'SELECT total FROM negocio_operaciones WHERE id=?',
      [porCajas.id],
    );
    assert.equal(Number(pd.total), 20000);
    const simultaneas = await Promise.all(
      [1, 2].map(() =>
        call('/finanzas/operaciones', a, 'POST', {
          clave: clave(),
          tipo: 'CONSUMO',
          items: [{ id_producto: cajaProducto.id, cantidad: 150 }],
        }),
      ),
    );
    assert.deepEqual(simultaneas.map((r) => r.status).sort(), [201, 409]);
    assert.equal(
      (
        await call('/finanzas/operaciones', b, 'POST', {
          clave: clave(),
          tipo: 'VENTA',
          items: [{ id_producto: cajaProducto.id, cantidad: 1, precio: 100 }],
          metodo: 'EFECTIVO',
        })
      ).status,
      400,
    );
  } finally {
    if (usuarios.length) {
      const [ops] = await pool.query(
        'SELECT id FROM negocio_operaciones WHERE id_usuario IN (?)',
        [usuarios],
      );
      if (ops.length) {
        const ids = ops.map((o) => o.id);
        await pool.query(
          'DELETE FROM negocio_pagos WHERE id_operacion IN (?)',
          [ids],
        );
        await pool.query('DELETE FROM negocio_operaciones WHERE id IN (?)', [
          ids,
        ]);
      }
      await pool.query(
        'DELETE FROM negocio_cobros_directos WHERE id_usuario IN (?)',
        [usuarios],
      );
      await pool.query(
        'DELETE FROM servicios_realizados WHERE id_empleado IN (?)',
        [usuarios],
      );
      await pool.query(
        'DELETE FROM negocio_comisiones WHERE id_usuario IN (?)',
        [usuarios],
      );
    }
    if (citas.length)
      await pool.query('DELETE FROM citas WHERE id_cita IN (?)', [citas]);
    if (fijos.length)
      await pool.query('DELETE FROM negocio_gastos_fijos WHERE id IN (?)', [
        fijos,
      ]);
    if (productos.length)
      await pool.query(
        'DELETE FROM inventario_productos WHERE id_producto IN (?)',
        [productos],
      );
    if (servicio)
      await pool.query('DELETE FROM servicios WHERE id_servicio=?', [servicio]);
    if (usuarios.length)
      await pool.query('DELETE FROM usuarios WHERE id_usuario IN (?)', [
        usuarios,
      ]);
    await new Promise((r) => server.close(r));
    await pool.end();
  }
});

test('Resumen financiero: distribución mensual en día, semana, cambio de mes y año bisiesto', () => {
  assert.equal(prorratearMensual(300,'2026-11','2026-11-01','2026-11-30'),300);
  assert.equal(prorratearMensual(300,'2026-11','2026-11-26','2026-11-26'),10);
  assert.equal(prorratearMensual(310,'2026-10','2026-10-26','2026-11-01') + prorratearMensual(300,'2026-11','2026-10-26','2026-11-01'),70);
  assert.equal(prorratearMensual(2900,'2028-02','2028-02-29','2028-02-29'),100);
  assert.equal(prorratearMensual(2800,'2027-02','2027-02-28','2027-02-28'),100);
  assert.equal(prorratearMensual(300,'2026-11','2026-12-01','2026-12-04'),0);
});
