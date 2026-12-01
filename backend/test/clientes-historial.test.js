import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { pool } from '../src/config/db.js';
import { generarToken } from '../src/utils/jwt.js';
import app from '../src/app.js';

test('Historial de clientes: cinco citas iniciales, páginas limitadas y aislamiento por profesional', async () => {
  const pref = 'qa-historial-' + randomUUID();
  const users = [];
  let cliente;
  const server = app.listen(0, '127.0.0.1');
  await new Promise(r => server.once('listening', r));
  const get = async (query = '', usuario = users[0]) => {
    const r = await fetch(`http://127.0.0.1:${server.address().port}/api/clientes/${cliente}${query}`, {headers: {Authorization: 'Bearer ' + generarToken({id: usuario})}});
    return {status: r.status, body: await r.json()};
  };
  try {
    for (const rol of ['ADMIN', 'EMPLEADO']) {
      const [u] = await pool.query('INSERT INTO usuarios(nombre,email,password_hash,rol) VALUES (?,?,?,?)', [pref, pref+rol+'@example.invalid', 'test-only', rol]);
      users.push(u.insertId);
    }
    const [c] = await pool.query('INSERT INTO clientes(documento,nombre,telefono) VALUES (?,?,?)', [pref.slice(-20), pref, '0000000000']);
    cliente = c.insertId;
    for (let i = 0; i < 13; i++) await pool.query("INSERT INTO citas(id_cliente,nombre_cliente,telefono_cliente,id_empleado,fecha,hora_inicio,estado) VALUES (?,?,?,?,'2026-11-01','10:00','CANCELADA')", [cliente, pref, '0000000000', i === 12 ? users[1] : users[0]]);
    const initial = await get();
    assert.equal(initial.status, 200);
    assert.equal(initial.body.data.total_citas, 12);
    assert.equal(initial.body.data.historial.length, 5);
    const first = (await get('?pagina=1&limite=10')).body.data;
    const second = (await get('?pagina=2&limite=10')).body.data;
    assert.equal(first.historial.length, 10);
    assert.equal(second.historial.length, 2);
    assert.equal(second.historial_paginas, 2);
    assert.equal(new Set([...first.historial, ...second.historial].map(c => c.id_cita)).size, 12);
    assert(first.historial[0].id_cita > second.historial[0].id_cita);
    assert.equal((await get('?pagina=999')).body.data.historial_pagina, 3);
    const own = (await get('', users[1])).body.data;
    assert.equal(own.total_citas, 1);
    assert.equal(own.historial.length, 1);
    for (const q of ['?pagina=0', '?pagina[]=1', '?limite=100', '?limite=-1', '?pagina=1&pagina=2']) assert.equal((await get(q)).status, 400);
  } finally {
    if (cliente) {
      await pool.query('DELETE FROM citas WHERE id_cliente=?', [cliente]);
      await pool.query('DELETE FROM clientes WHERE id_cliente=?', [cliente]);
    }
    if (users.length) await pool.query('DELETE FROM usuarios WHERE id_usuario IN (?)', [users]);
    await new Promise(r => server.close(r));
    await pool.end();
  }
});
