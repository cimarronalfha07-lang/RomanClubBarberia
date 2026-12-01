import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import {randomUUID} from 'node:crypto';
import {pool} from '../src/config/db.js';
import {generarToken} from '../src/utils/jwt.js';
import {authRequired} from '../src/middlewares/auth.middleware.js';
import {errorHandler} from '../src/middlewares/error.middleware.js';
import {crearCanal} from '../src/routes/tiempo-real.routes.js';
import {avisarTrasMutacion, temasDeMutacion, temasPermitidos} from '../src/services/tiempo-real.service.js';
import app from '../src/app.js';

test('Avisos solo incluyen temas permitidos, sin datos personales ni privilegios de inventario para empleados', () => {
  assert.deepEqual(temasPermitidos(['citas','finanzas','inventario','agenda','desconocido'],'EMPLEADO'),['citas','finanzas','agenda']);
  assert.deepEqual(temasPermitidos(['citas','finanzas','agenda','servicios'],'PUBLICO'),['agenda','servicios']);
  assert(temasDeMutacion('/finanzas/comisiones/1').includes('usuarios'));
  assert(temasDeMutacion('/inventario/1').includes('finanzas'));
  assert.deepEqual(temasDeMutacion('/auth/login'),[]);
});

test('SSE entrega cambios tras éxito, reconecta con sincronización y corta sesiones revocadas', {timeout:15000}, async () => {
  const pref='qa-live-'+randomUUID();
  const users=[], streams=[];
  const fixture=express();fixture.use(express.json());
  fixture.get('/canal',authRequired,crearCanal({privado:true,latidoMs:50,duracionMs:10000}));
  fixture.get('/publico',crearCanal({privado:false,latidoMs:10000,duracionMs:10000}));
  fixture.use('/api',avisarTrasMutacion);
  fixture.post('/api/citas',(_req,res)=>res.status(201).json({ok:true}));
  fixture.put('/api/inventario/1',(_req,res)=>res.json({ok:true}));
  fixture.post('/api/clientes',(_req,res)=>res.status(400).json({ok:false}));
  fixture.use('/api/real',app);
  fixture.use(errorHandler);
  const server=fixture.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));
  const base=`http://127.0.0.1:${server.address().port}`;
  const abrir=async(token,path='/canal')=>{
    const abort=new AbortController();
    const response=await fetch(base+path,{headers:token?{Authorization:'Bearer '+token}:{},signal:abort.signal});
    assert.equal(response.status,200);assert.match(response.headers.get('content-type'),/text\/event-stream/);
    const reader=response.body.getReader();let buffer='';
    const stream={abort,next:async()=>{
      const deadline=setTimeout(()=>abort.abort(),2500);
      try {while(true){const i=buffer.indexOf('\n\n');if(i>=0){const frame=buffer.slice(0,i);buffer=buffer.slice(i+2);if(frame.startsWith(':'))continue;return frame;}
        const r=await reader.read();if(r.done)return null;buffer+=new TextDecoder().decode(r.value);}}
      finally{clearTimeout(deadline);}
    }};streams.push(stream);return stream;
  };
  try {
    for(const rol of ['ADMIN','EMPLEADO']){const [u]=await pool.query('INSERT INTO usuarios(nombre,email,password_hash,rol) VALUES (?,?,?,?)',[pref,pref+rol+'@example.invalid','test-only',rol]);users.push(u.insertId);}
    const tokens=users.map(id=>generarToken({id}));
    assert.equal((await fetch(base+'/canal')).status,401);
    const admin=await abrir(tokens[0]), empleado=await abrir(tokens[1]), publico=await abrir(null,'/publico');
    assert.match(await admin.next(),/event: conectado/);assert.match(await empleado.next(),/event: conectado/);
    const inicioPublico=await publico.next();assert(!inicioPublico.includes('finanzas'));assert(!inicioPublico.includes('clientes'));
    await fetch(base+'/api/clientes',{method:'POST'}); // Failure must not publish.
    await fetch(base+'/api/citas',{method:'POST'});
    const aviso=await admin.next(), avisoEmpleado=await empleado.next(), avisoPublico=await publico.next();
    assert.match(aviso,/event: cambio/);assert(aviso.includes('finanzas'));assert(aviso.includes('inventario'));
    assert(!avisoEmpleado.includes('inventario'));assert(avisoEmpleado.includes('citas'));
    assert.match(avisoPublico,/"agenda"/);assert(!avisoPublico.includes('clientes'));assert(!avisoPublico.includes('finanzas'));
    for(const frame of [aviso,avisoEmpleado,avisoPublico]) {assert(!frame.includes(pref));assert(!frame.includes('nombre'));assert(!frame.includes('token'));}
    admin.abort.abort();
    const reconectado=await abrir(tokens[0]);assert.match(await reconectado.next(),/event: conectado/);
    await fetch(base+'/api/inventario/1',{method:'PUT'});assert.match(await reconectado.next(),/inventario/);
    await pool.query('UPDATE usuarios SET auth_version=auth_version+1 WHERE id_usuario=?',[users[1]]);
    // Inventory's allowed catalog/finance notice can precede the revocation heartbeat.
    let cierre;for(let i=0;i<3;i++){cierre=await empleado.next();if(cierre?.includes('event: renovar'))break;}
    assert.match(cierre,/event: renovar/);
    assert.equal(await empleado.next(),null);
  } finally {
    streams.forEach(s=>s.abort.abort());server.closeAllConnections();await new Promise(r=>server.close(r));
    if(users.length)await pool.query('DELETE FROM usuarios WHERE id_usuario IN (?)',[users]);
    await pool.end();
  }
});
