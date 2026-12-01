import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import bcrypt from 'bcrypt';
import { randomUUID } from 'node:crypto';
import { pool } from '../src/config/db.js';
import { prepararSeguridad } from '../src/config/seguridad.js';
import { crearAuthHandlers, digest } from '../src/services/auth-seguridad.service.js';
import { crearSesionRecordada } from '../src/services/sesiones.service.js';
import { asyncHandler } from '../src/utils/ApiError.js';
import { errorHandler } from '../src/middlewares/error.middleware.js';

test('Administradores y empleados requieren código incluso ante permisos antiguos o parámetros de omisión', async () => {
  await prepararSeguridad();
  const email = `qa-mfa-${randomUUID()}@example.invalid`;
  const password = 'QA-Segura7@';
  const passwordHash = await bcrypt.hash(password, 12);
  const ip = 'qa-mfa-' + email;
  let id;
  let enviados = 0;
  const handlers = crearAuthHandlers({ configured: () => true, send: async () => { enviados++; } });
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => { Object.defineProperty(req, 'ip', { value: ip }); next(); });
  app.post('/login', asyncHandler(handlers.login));
  app.use(errorHandler);
  const server = app.listen(0, '127.0.0.1');
  await new Promise(r => server.once('listening', r));
  const login = async (clave = password) => {
    const r = await fetch(`http://127.0.0.1:${server.address().port}/login`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password: clave, sin_codigo: true, permisoInicial: true }),
    });
    return { status: r.status, body: await r.json(), cookies: r.headers.getSetCookie() };
  };
  try {
    const [u] = await pool.query("INSERT INTO usuarios(nombre,email,password_hash,rol) VALUES ('QA',?,?,'ADMIN')", [email, passwordHash]);
    id = u.insertId;
    // Simulate a leftover grant from an older installation: it cannot create a session.
    await pool.query("INSERT INTO auth_codigos (id_usuario,proposito,challenge_id,expira,enviado,email,grant_hash) VALUES (?,'ACCESO_INICIAL',?,?,?,?,?)", [id, randomUUID(), Date.now()+60_000, Date.now(), email, digest(passwordHash+':0')]);
    assert.equal((await login('Incorrecta7@')).status, 401);
    for (const rol of ['ADMIN', 'EMPLEADO']) {
      await pool.query('UPDATE usuarios SET rol=? WHERE id_usuario=?', [rol, id]);
      const result = await login();
      assert.equal(result.status, 200);
      assert.equal(result.body.requiere_codigo, true);
      assert.equal(result.body.usuario, undefined);
      assert.equal(result.cookies.length, 0);
    }
    assert.equal(enviados, 1);
    const [[uActual]] = await pool.query('SELECT * FROM usuarios WHERE id_usuario=?', [id]);
    await assert.rejects(crearSesionRecordada({}, uActual), e => e.statusCode === 401);
    const [[s]] = await pool.query('SELECT COUNT(*) total FROM auth_sesiones WHERE id_usuario=?', [id]);
    assert.equal(s.total, 0);
    await prepararSeguridad();
    const [[legacy]] = await pool.query("SELECT COUNT(*) total FROM auth_codigos WHERE proposito NOT IN ('LOGIN','RESET')");
    assert.equal(legacy.total, 0);
    const [columns] = await pool.query('SHOW COLUMNS FROM auth_sesiones');
    assert.equal(columns.some(c => c.Field === 'acceso_inicial'), false);
  } finally {
    if (id) {
      for (const tabla of ['auth_codigos', 'auth_sesiones']) await pool.query('DELETE FROM '+tabla+' WHERE id_usuario=?', [id]);
      await pool.query('DELETE FROM usuarios WHERE id_usuario=?', [id]);
    }
    await pool.query('DELETE FROM auth_limites WHERE clave IN (?,?)', [digest('login-ip:'+ip), digest('login-email:'+email)]);
    await new Promise(r => server.close(r));
    await pool.end();
  }
});
