import {titularesPrueba} from './helpers/propietarios.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import app from '../src/app.js';
import { pool } from '../src/config/db.js';
import { prepararFinanzas } from '../src/config/finanzas.js';
import { generarToken } from '../src/utils/jwt.js';

test('Cuentas de pago: permisos, efectivo permanente, cobros, abonos y datos históricos', async () => {
  await prepararFinanzas();
  const pref = 'qa-metodo-' + Date.now(),
    usuarios = [],
    citas = [];
  let codigo, producto, servicio;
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
  const decode = (v) => (typeof v === 'string' ? JSON.parse(v) : v);
  try {
    for (const rol of ['ADMIN', 'EMPLEADO']) {
      const [r] = await pool.query(
        'INSERT INTO usuarios (nombre,email,password_hash,rol) VALUES (?,?,?,?)',
        [pref, pref + rol + '@example.invalid', 'test-only', rol],
      );
      usuarios.push(r.insertId);
    }
    await titularesPrueba(pool,usuarios[0]);
    const [a, b] = usuarios.map((id) => generarToken({ id }));
    await pool.query('INSERT INTO negocio_comisiones(id_usuario,porcentaje) VALUES (?,0)', [usuarios[1]]);
    const cuenta = {
      entidad: pref,
      titular: 'Titular de prueba',
      numero_cuenta: '000123456789',
    };
    const catalogo = await call('/finanzas/metodos-pago', b);
    assert.equal(catalogo.status, 200);
    assert.equal(catalogo.data[0].codigo, 'EFECTIVO');
    assert(
      !catalogo.data.some((m) =>
        ['NEQUI', 'TRANSFERENCIA', 'TARJETA', 'OTRO'].includes(m.codigo),
      ),
    );
    assert.equal(
      (await call('/finanzas/metodos-pago', b, 'POST', cuenta)).status,
      403,
    );
    assert.equal(
      (
        await call('/finanzas/metodos-pago', a, 'POST', {
          ...cuenta,
          titular: ' ',
        })
      ).status,
      400,
    );
    assert.equal(
      (await call('/finanzas/metodos-pago/EFECTIVO', a, 'PUT', cuenta)).status,
      400,
    );
    assert.equal(
      (
        await call('/finanzas/metodos-pago/EFECTIVO/estado', a, 'PUT', {
          activo: false,
        })
      ).status,
      400,
    );
    const creado = await call('/finanzas/metodos-pago', a, 'POST', cuenta);
    assert.equal(creado.status, 201);
    codigo = creado.codigo;
    assert.equal(
      (await call('/finanzas/metodos-pago', a, 'POST', cuenta)).status,
      409,
    );
    assert.equal(
      (await call('/finanzas/metodos-pago/' + codigo, b, 'PUT', cuenta)).status,
      403,
    );
    assert.equal(
      (
        await call('/finanzas/metodos-pago/' + codigo + '/estado', b, 'PUT', {
          activo: false,
        })
      ).status,
      403,
    );
    assert.equal(
      (await call('/finanzas/metodos-pago', b)).data.find(
        (m) => m.codigo === codigo,
      ).numero_cuenta,
      '000123456789',
    );
    const [p] = await pool.query(
      "INSERT INTO inventario_productos (nombre,categoria,destino,unidad,stock_actual,costo_unitario,precio_venta) VALUES (?,'BARBERIA','AMBOS','unidad',10,100,250)",
      [pref],
    );
    producto = p.insertId;
    const venta = {
      clave: clave(),
      tipo: 'VENTA',
      items: [{ id_producto: producto, cantidad: 1, precio: 250 }],
      metodo: 'NEQUI',
    };
    assert.equal(
      (await call('/finanzas/operaciones', b, 'POST', venta)).status,
      400,
    );
    const v = await call('/finanzas/operaciones', b, 'POST', {
      ...venta,
      metodo: codigo,
    });
    assert.equal(v.status, 201);
    const compra = await call('/finanzas/operaciones', a, 'POST', {
      clave: clave(),
      tipo: 'COMPRA',
      items: [{ id_producto: producto, cantidad: 1, precio: 100 }],
      pagado: 0,
    });
    assert.equal(compra.status, 201);
    assert.equal(
      (
        await call(`/finanzas/operaciones/${compra.id}/pagos`, a, 'POST', {
          clave: clave(),
          valor: 100,
          metodo: codigo,
        })
      ).status,
      200,
    );
    const [s] = await pool.query(
      "INSERT INTO servicios (nombre,categoria,precio,duracion_minutos) VALUES (?,'BARBERIA',1000,30)",
      [pref],
    );
    servicio = s.insertId;
    await pool.query(
      "INSERT INTO empleados_perfiles (id_usuario,especialidad) VALUES (?,'BARBERO')",
      [usuarios[1]],
    );
    await pool.query(
      'INSERT INTO empleado_servicios (id_usuario,id_servicio) VALUES (?,?)',
      [usuarios[1], servicio],
    );
    for (let i = 0; i < 2; i++) {
      const [c] = await pool.query(
        "INSERT INTO citas (nombre_cliente,telefono_cliente,id_empleado,id_servicio,fecha,hora_inicio,hora_fin,precio_estimado,confirmacion_enviada) VALUES (?,'0000000000',?,?,CURDATE(),'09:00','09:30',1000,1)",
        [pref, usuarios[1], servicio],
      );
      citas.push(c.insertId);
    }
    assert.equal(
      (
        await call(`/citas/${citas[0]}/completar`, b, 'PUT', {
          metodo_pago: codigo,
          productos: [{ id_producto: producto, cantidad: 1, precio: 250 }],
        })
      ).status,
      200,
    );
    assert.equal(
      (
        await call('/finanzas/servicios', b, 'POST', {
          clave: clave(),
          servicios: [servicio],
          total: 1000,
          metodo: codigo,
        })
      ).status,
      201,
    );
    const [[antes]] = await pool.query(
      'SELECT metodo_pago,metodo_detalle FROM servicios_realizados WHERE id_cita=?',
      [citas[0]],
    );
    assert.equal(antes.metodo_pago, codigo);
    assert.equal(
      decode(antes.metodo_detalle).numero_cuenta,
      cuenta.numero_cuenta,
    );
    assert.equal(
      (
        await call('/finanzas/metodos-pago/' + codigo, a, 'PUT', {
          ...cuenta,
          entidad: pref + ' nueva',
          titular: 'Otro titular',
          numero_cuenta: '009999',
        })
      ).status,
      200,
    );
    const [[historico]] = await pool.query(
      'SELECT metodo_detalle FROM servicios_realizados WHERE id_cita=?',
      [citas[0]],
    );
    assert.equal(
      decode(historico.metodo_detalle).numero_cuenta,
      cuenta.numero_cuenta,
    );
    const recibo = await call(`/citas/${citas[0]}/cobro`, b);
    assert.equal(recibo.status, 200);
    assert.equal(recibo.data.cita.id_cita, citas[0]);
    assert.equal(recibo.data.servicios.length, 1);
    assert.equal(recibo.data.ventas.length, 1);
    assert.equal(recibo.data.pagos.length, 1);
    assert.equal(Number(recibo.data.servicios[0].precio_cobrado) + Number(recibo.data.ventas[0].total), 1250);
    assert.equal(decode(recibo.data.servicios[0].metodo_detalle).numero_cuenta, cuenta.numero_cuenta);
    assert.equal(decode(recibo.data.pagos[0].metodo_detalle).numero_cuenta, cuenta.numero_cuenta);
    assert.equal((await call(`/citas/${citas[0]}/cobro`, a)).status, 404);
    assert.equal((await call(`/citas/${citas[1]}/cobro`, b)).status, 409);
    const [[pago]] = await pool.query(
      'SELECT metodo_detalle FROM negocio_pagos WHERE id_operacion=?',
      [v.id],
    );
    assert.equal(decode(pago.metodo_detalle).titular, cuenta.titular);
    const reportes = await call('/dashboard/reportes', b);
    assert.equal(reportes.status, 200);
    assert(
      reportes.data.historialPagos
        .find((p) => p.id === citas[0])
        .metodo.includes(cuenta.numero_cuenta),
    );
    assert.equal(
      (
        await call('/finanzas/metodos-pago/' + codigo + '/estado', a, 'PUT', {
          activo: false,
        })
      ).status,
      200,
    );
    assert(
      !(await call('/finanzas/metodos-pago?todos=1', b)).data.some(
        (m) => m.codigo === codigo,
      ),
    );
    assert(
      (await call('/finanzas/metodos-pago?todos=1', a)).data.some(
        (m) => m.codigo === codigo && !m.activo,
      ),
    );
    assert.equal(
      (
        await call('/finanzas/operaciones', b, 'POST', {
          ...venta,
          clave: clave(),
          metodo: codigo,
        })
      ).status,
      400,
    );
    assert.equal(
      (
        await call(`/citas/${citas[1]}/completar`, b, 'PUT', {
          metodo_pago: codigo,
        })
      ).status,
      400,
    );
    const [[estado]] = await pool.query(
      'SELECT estado FROM citas WHERE id_cita=?',
      [citas[1]],
    );
    assert.equal(estado.estado, 'PENDIENTE');
    assert.equal(
      (
        await call(`/citas/${citas[1]}/completar`, b, 'PUT', {
          metodo_pago: 'EFECTIVO',
        })
      ).status,
      200,
    );
    assert.equal(
      (
        await call('/finanzas/metodos-pago/' + codigo + '/estado', a, 'PUT', {
          activo: true,
        })
      ).status,
      200,
    );
    // Correct only this professional's receipt; retain original dates and audit every revision.
    await pool.query('UPDATE servicios_realizados SET comision=200,comision_porcentaje=20 WHERE id_cita=?', [citas[0]]);
    let actual = (await call(`/citas/${citas[0]}/cobro`, b)).data;
    const body = {
      clave: clave(), version: actual.version, motivo: 'Corregir precio y cantidad',
      servicios: actual.servicios.map(s => ({ id_servicio_realizado: s.id_servicio_realizado, precio_cobrado: 1500 })),
      productos: [{ id_producto: producto, cantidad: 2, precio: 300 }],
      metodo_pago: 'EFECTIVO',
    };
    const [[stockAntes]] = await pool.query('SELECT stock_actual FROM inventario_productos WHERE id_producto=?', [producto]);
    assert.equal((await call(`/citas/${citas[0]}/cobro`, a, 'PUT', body)).status, 404);
    assert.equal((await call(`/citas/${citas[1]}/cobro`, b, 'PUT', body)).status, 409);
    assert.equal((await call(`/citas/${citas[0]}/cobro`, b, 'PUT', {...body, motivo:''})).status, 400);
    const repetidas = await Promise.all([1,2].map(() => call(`/citas/${citas[0]}/cobro`, b, 'PUT', body)));
    assert.deepEqual(repetidas.map(r => r.status), [200,200]);
    actual = (await call(`/citas/${citas[0]}/cobro`, b)).data;
    assert.equal(actual.revisiones, 1);
    assert.equal(Number(actual.servicios[0].precio_cobrado), 1500);
    assert.equal(Number(actual.servicios[0].comision), 300);
    assert.equal(actual.servicios[0].fecha_realizado, recibo.data.servicios[0].fecha_realizado);
    assert.equal(actual.servicios[0].metodo_pago, 'EFECTIVO');
    assert.equal(Number(actual.ventas[0].total), 600);
    assert.equal(Number(actual.pagos[0].valor), 600);
    const [[stockDespues]] = await pool.query('SELECT stock_actual FROM inventario_productos WHERE id_producto=?', [producto]);
    assert.equal(Number(stockDespues.stock_actual), Number(stockAntes.stock_actual) - 1);
    assert.equal((await call(`/citas/${citas[0]}/cobro`, b, 'PUT', {...body, clave:clave()})).status, 409);
    const imposible = {...body, clave:clave(), version:actual.version, servicios:body.servicios.map(s => ({...s,precio_cobrado:100})), productos:[{id_producto:producto,cantidad:999,precio:1}]};
    assert.equal((await call(`/citas/${citas[0]}/cobro`, b, 'PUT', imposible)).status, 409);
    assert.equal((await call(`/citas/${citas[0]}/cobro`, b)).data.version, actual.version);
    // A later purchase must survive returning the original sold units.
    assert.equal((await call('/finanzas/operaciones', a, 'POST', {clave:clave(),tipo:'COMPRA',items:[{id_producto:producto,cantidad:10,precio:200}],metodo:'EFECTIVO'})).status, 201);
    const [[despuesCompra]] = await pool.query('SELECT stock_actual FROM inventario_productos WHERE id_producto=?', [producto]);
    const devolver = {...body, clave:clave(), version:actual.version, productos:[]};
    delete devolver.metodo_pago;
    assert.equal((await call(`/citas/${citas[0]}/cobro`, b, 'PUT', devolver)).status, 200);
    const devuelto = (await call(`/citas/${citas[0]}/cobro`, b)).data;
    assert.equal(devuelto.revisiones, 2);
    assert.equal(Number(devuelto.ventas[0].total), 0);
    assert.equal(Number(devuelto.pagos[0].valor), 0);
    const [[stockDevuelto]] = await pool.query('SELECT stock_actual FROM inventario_productos WHERE id_producto=?', [producto]);
    assert.equal(Number(stockDevuelto.stock_actual), Number(despuesCompra.stock_actual) + 2);
    const [[auditoria]] = await pool.query('SELECT anterior,posterior FROM negocio_cobro_correcciones WHERE clave=?', [body.clave]);
    assert.equal(Number(decode(auditoria.anterior).servicios[0].precio_cobrado), 1000);
    assert.equal(Number(decode(auditoria.posterior).servicios[0].precio_cobrado), 1500);
    const sinProductos = (await call(`/citas/${citas[1]}/cobro`, b)).data;
    const agregar = {clave:clave(),version:sinProductos.version,motivo:'Producto omitido',servicios:sinProductos.servicios.map(s => ({id_servicio_realizado:s.id_servicio_realizado,precio_cobrado:s.precio_cobrado})),productos:[{id_producto:producto,cantidad:1,precio:250}]};
    assert.equal((await call(`/citas/${citas[1]}/cobro`, b, 'PUT', agregar)).status, 200);
    const agregado = (await call(`/citas/${citas[1]}/cobro`, b)).data;
    assert.equal(Number(agregado.ventas[0].total), 250);
    assert.equal(Number(agregado.pagos[0].valor), 250);
    assert.equal(agregado.pagos[0].metodo, 'EFECTIVO');
    assert.equal(agregado.servicios[0].fecha_realizado, sinProductos.servicios[0].fecha_realizado);
    // Settled commissions cannot become an unrecorded overpayment after correction.
    await pool.query("INSERT INTO negocio_operaciones (clave,tipo,id_usuario,concepto,total,costo,detalle,clase_gasto,beneficiario) VALUES (?,'GASTO',?,'QA comisión liquidada',250,0,'[]','COMISION',?)", [clave(),usuarios[0],usuarios[1]]);
    assert.equal((await call(`/citas/${citas[0]}/cobro`, b, 'PUT', {...devolver,clave:clave(),version:devuelto.version,servicios:body.servicios.map(s => ({...s,precio_cobrado:100}))})).status, 409);
    assert.equal((await call(`/citas/${citas[0]}/cobro`, b)).data.version, devuelto.version);
  } finally {
    if (usuarios.length) {
      await pool.query('DELETE FROM negocio_cobro_correcciones WHERE id_usuario IN (?)', [usuarios]);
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
      await pool.query('DELETE FROM negocio_comisiones WHERE id_usuario IN (?)', [usuarios]);
    }
    if (citas.length)
      await pool.query('DELETE FROM citas WHERE id_cita IN (?)', [citas]);
    if (producto)
      await pool.query('DELETE FROM inventario_productos WHERE id_producto=?', [
        producto,
      ]);
    if (servicio)
      await pool.query('DELETE FROM servicios WHERE id_servicio=?', [servicio]);
    if (codigo)
      await pool.query('DELETE FROM negocio_metodos_pago WHERE codigo=?', [
        codigo,
      ]);
    if (usuarios.length)
      await pool.query('DELETE FROM usuarios WHERE id_usuario IN (?)', [
        usuarios,
      ]);
    await new Promise((r) => server.close(r));
    await pool.end();
  }
});
