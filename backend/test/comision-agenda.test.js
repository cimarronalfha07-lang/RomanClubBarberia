import {titularesPrueba} from './helpers/propietarios.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {pool} from '../src/config/db.js';
import {generarToken} from '../src/utils/jwt.js';
import app from '../src/app.js';

test('Agenda exige comisión configurada y calcula automáticamente el reparto al cobrar', async () => {
  const pref = 'qa-comision-' + randomUUID().slice(0,20);
  const users = [], citas = [];
  let servicio;
  const server = app.listen(0, '127.0.0.1');
  await new Promise(r => server.once('listening', r));
  const call = async (path, usuario, method = 'GET', body) => {
    const r = await fetch(`http://127.0.0.1:${server.address().port}/api${path}`, {method, headers:{'Content-Type':'application/json', ...(usuario ? {Authorization:'Bearer '+generarToken({id:usuario})} : {})}, body:body ? JSON.stringify(body) : undefined});
    return {status:r.status, ...await r.json()};
  };
  try {
    for (const rol of ['ADMIN','EMPLEADO']) {
      const [u] = await pool.query('INSERT INTO usuarios(nombre,email,password_hash,rol) VALUES (?,?,?,?)',[pref,pref+rol+'@example.invalid','test-only',rol]);
      users.push(u.insertId);
      await pool.query("INSERT INTO empleados_perfiles(id_usuario,especialidad,hora_apertura,hora_cierre,dias_atencion) VALUES (?,'BARBERO','08:00','18:00','[0,1,2,3,4,5,6]')",[u.insertId]);
    }
    await titularesPrueba(pool,users[0]);
    const [s] = await pool.query("INSERT INTO servicios(nombre,categoria,precio,duracion_minutos) VALUES (?,'BARBERIA',30000,30)",[pref]);
    servicio=s.insertId;
    await pool.query('INSERT INTO empleado_servicios(id_usuario,id_servicio) VALUES (?,?)',[users[1],servicio]);
    const futuro = new Date(Date.now()+5*86400000).toISOString().slice(0,10);
    const reserva={id_empleado:users[1],servicios:[servicio],nombre_cliente:pref,documento_cliente:pref,telefono_cliente:'0000000000',fecha:futuro,hora_inicio:'09:00'};
    const catalogo = async () => (await call('/servicios/public')).data.find(s=>s.id_servicio===servicio);
    assert.equal((await call('/usuarios/me',users[1])).data.comision_configurada,false);
    assert.equal(await catalogo(),undefined);
    for (const config of [undefined,null]) {
      if(config===null) assert.equal((await call('/finanzas/comisiones/'+users[1],users[0],'PUT',{porcentaje_dueno:null})).status,200);
      const bloqueada=await call('/citas',users[1],'POST',reserva);
      assert.equal(bloqueada.status,400);
      assert.match(bloqueada.message,/comisi/);
      assert.equal((await call('/citas/public',null,'POST',{...reserva,comision_configurada:true})).status,400);
      assert.equal((await call('/citas/disponibilidad?id_empleado='+users[1])).status,400);
      assert.equal((await call('/finanzas/servicios',users[1],'POST',{clave:randomUUID(),servicios:[servicio],total:30000})).status,400);
    }
    for (const porcentaje of [0,100,30]) {
      assert.equal((await call('/finanzas/comisiones/'+users[1],users[0],'PUT',{porcentaje_dueno:porcentaje})).status,200);
      assert.equal((await call('/usuarios/me',users[1])).data.comision_configurada,true);
      assert((await catalogo()).profesionales.some(p=>p.id_usuario===users[1]));
    }
    const creada=await call('/citas/public',null,'POST',reserva);
    assert.equal(creada.status,201);citas.push(creada.id);
    assert.equal((await call('/citas/'+creada.id+'/completar',users[1],'PUT',{precio_final:30000,metodo_pago:'EFECTIVO'})).status,200);
    const [[cobro]]=await pool.query('SELECT precio_cobrado,comision FROM servicios_realizados WHERE id_cita=?',[creada.id]);
    assert.equal(Number(cobro.comision),21000);
    assert.equal(Number(cobro.precio_cobrado)-Number(cobro.comision),9000);
    assert.equal((await call('/finanzas/operaciones',users[0],'POST',{clave:randomUUID(),tipo:'GASTO',clase_gasto:'COMISION',beneficiario:users[1],concepto:pref,total:21000})).status,400);
    // The owner can book their own services without configuring a self commission.
    await pool.query('INSERT INTO empleado_servicios(id_usuario,id_servicio) VALUES (?,?)',[users[0],servicio]);
    assert.equal((await call('/usuarios/me',users[0])).data.comision_configurada,true);
    const propia=await call('/citas',users[0],'POST',{...reserva,hora_inicio:'11:00'});
    assert.equal(propia.status,201);citas.push(propia.id);
    assert.equal((await call('/finanzas/comisiones/'+users[1],users[0],'PUT',{porcentaje_dueno:null})).status,200);
    assert.equal((await call('/citas',users[1],'POST',{...reserva,hora_inicio:'12:00'})).status,400);
    assert.equal(Number((await pool.query('SELECT comision FROM servicios_realizados WHERE id_cita=?',[creada.id]))[0][0].comision),21000);
  } finally {
    if(citas.length) {
      for(const tabla of ['cita_notificaciones','cita_recordatorios','cita_servicios','servicios_realizados']) await pool.query('DELETE FROM '+tabla+' WHERE id_cita IN (?)',[citas]);
      await pool.query('DELETE FROM citas WHERE id_cita IN (?)',[citas]);
    }
    await pool.query('DELETE FROM clientes WHERE documento=?',[pref]);
    if(servicio) {await pool.query('DELETE FROM empleado_servicios WHERE id_servicio=?',[servicio]);await pool.query('DELETE FROM servicios WHERE id_servicio=?',[servicio]);}
    if(users.length) {await pool.query('DELETE FROM negocio_comisiones WHERE id_usuario IN (?)',[users]);await pool.query('DELETE FROM empleados_perfiles WHERE id_usuario IN (?)',[users]);await pool.query('DELETE FROM usuarios WHERE id_usuario IN (?)',[users]);}
    await new Promise(r=>server.close(r));await pool.end();
  }
});
