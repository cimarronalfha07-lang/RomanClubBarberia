import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { normalizarDiasAtencion, atiendeEnFecha } from '../src/utils/dias-atencion.js';
import { prepararDisponibilidad } from '../src/config/disponibilidad.js';
import { generarToken } from '../src/utils/jwt.js';
import { pool } from '../src/config/db.js';
import app from '../src/app.js';

test('Días de atención: lunes a sábado, domingos opcionales y valores inválidos', () => {
  assert.deepEqual(normalizarDiasAtencion(), [1,2,3,4,5,6]);
  assert.equal(atiendeEnFecha('2026-12-06'), false);
  assert.equal(atiendeEnFecha('2026-12-06', '[0]'), true);
  assert.equal(atiendeEnFecha('2026-12-07', []), false);
  for (const dias of [null, {}, 'lunes', [7], [-1], ['1'], [1,1], [1.5]]) assert.throws(() => normalizarDiasAtencion(dias));
});

test('Reservas públicas y del panel respetan días propios, jornada y cambios de perfil', async () => {
  await prepararDisponibilidad();
  const pref='qa-dias-'+randomUUID();
  let usuario, servicio;
  const citas=[];
  const server=app.listen(0,'127.0.0.1');
  await new Promise(r=>server.once('listening',r));
  const base=`http://127.0.0.1:${server.address().port}/api`;
  const call=async(path,method='GET',body,token)=>{
    const r=await fetch(base+path,{method,headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:body?JSON.stringify(body):undefined});
    return {status:r.status,...await r.json()};
  };
  const proximoDia=dia=>{
    const d=new Date();d.setDate(d.getDate()+1);
    while(d.getDay()!==dia)d.setDate(d.getDate()+1);
    return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
  };
  try {
    const [u]=await pool.query("INSERT INTO usuarios(nombre,email,password_hash,rol) VALUES (?,?,?,'EMPLEADO')",[pref,pref+'@example.invalid','test-only']);usuario=u.insertId;
    await pool.query("INSERT INTO empleados_perfiles(id_usuario,especialidad,hora_apertura,hora_cierre) VALUES (?,'BARBERO','09:00','12:00')",[usuario]);
    await pool.query('INSERT INTO negocio_comisiones(id_usuario,porcentaje) VALUES (?,50)',[usuario]);
    const [s]=await pool.query("INSERT INTO servicios(nombre,categoria,precio,duracion_minutos) VALUES (?,'BARBERIA',20000,30)",[pref]);servicio=s.insertId;
    await pool.query('INSERT INTO empleado_servicios(id_usuario,id_servicio) VALUES (?,?)',[usuario,servicio]);
    const token=generarToken({id:usuario});
    assert.deepEqual((await call('/usuarios/me','GET',undefined,token)).data.dias_atencion,[1,2,3,4,5,6]);
    const body={id_empleado:usuario,servicios:[servicio],nombre_cliente:pref,documento_cliente:'dias-'+Date.now(),telefono_cliente:'0000000000',fecha:proximoDia(0),hora_inicio:'09:00'};
    const cerrado=await call('/citas/public','POST',body);
    assert.equal(cerrado.status,400);
    assert.match(cerrado.message,/no atiende ese día/);
    assert.equal((await call('/citas','POST',body,token)).status,400);
    assert.equal((await call('/usuarios/me','PUT',{dias_atencion:'[0]'},token)).status,200);
    const publicos=await call('/servicios/public');
    assert.deepEqual(publicos.data.find(s=>s.id_servicio===servicio).profesionales.find(u=>u.id_usuario===usuario).dias_atencion,[0]);
    assert.equal((await call('/citas/public','POST',{...body,hora_inicio:'12:00'})).status,400);
    const reserva=await call('/citas/public','POST',body);
    assert.equal(reserva.status,201,reserva.message);citas.push(reserva.id);
    assert.equal((await call('/citas','POST',{...body,hora_inicio:'10:00',fecha:proximoDia(1)},token)).status,400);
    assert.equal((await call(`/citas/${reserva.id}`,'PUT',{fecha:proximoDia(1),hora_inicio:'09:00'},token)).status,400);
    for(const dias of [null,[1,1],[7],['0'],'domingo']) assert.equal((await call('/usuarios/me','PUT',{dias_atencion:dias},token)).status,400);
    assert.deepEqual((await call('/usuarios/me','GET',undefined,token)).data.dias_atencion,[0]);
    assert.equal((await call('/usuarios/me','PUT',{dias_atencion:[1]},token)).status,200);
    assert.equal((await call(`/citas/${reserva.id}`,'GET',undefined,token)).data.fecha,body.fecha);
    const lunes=await call('/citas','POST',{...body,fecha:proximoDia(1)},token);
    assert.equal(lunes.status,201);citas.push(lunes.id);
    assert.equal((await call('/usuarios/me','PUT',{dias_atencion:[]},token)).status,200);
    assert.equal((await call('/citas','POST',{...body,fecha:proximoDia(1),hora_inicio:'10:00'},token)).status,400);
    assert(!(await call('/servicios/public')).data.some(s=>s.id_servicio===servicio));
  } finally {
    for(const id of citas) await pool.query('DELETE FROM citas WHERE id_cita=?',[id]);
    if(usuario) await pool.query('DELETE FROM negocio_comisiones WHERE id_usuario=?',[usuario]);
    if(usuario) await pool.query('DELETE FROM usuarios WHERE id_usuario=?',[usuario]);
    if(servicio) await pool.query('DELETE FROM servicios WHERE id_servicio=?',[servicio]);
    await pool.query('DELETE FROM clientes WHERE nombre=?',[pref]);
    await new Promise(r=>server.close(r));await pool.end();
  }
});
