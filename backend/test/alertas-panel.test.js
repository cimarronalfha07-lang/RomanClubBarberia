import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {pool} from '../src/config/db.js';
import {prepararAlertas} from '../src/config/alertas.js';
import {notificarCita,distribuirAvisosCitas,planAvisosCita,planAvisoFijo,sincronizarAlertas} from '../src/services/alertas-panel.service.js';
import {generarToken} from '../src/utils/jwt.js';
import {fechaUtcSql,inicioCita} from '../src/services/recordatorios.service.js';
import app from '../src/app.js';

test('Alertas de agenda y gastos respetan la hora de Colombia, saldos y ventanas vigentes',()=>{
  const cita={id_cita:1,id_empleado:2,fecha:'2026-12-01',hora_inicio:'09:00:00',hora_fin:'09:30:00',estado:'PENDIENTE',nombre_cliente:'Cliente',profesional:'Profesional'};
  const inicio=inicioCita(cita);
  assert.equal(planAvisosCita(cita,inicio-11*60000).length,0);
  assert.equal(planAvisosCita(cita,inicio-5*60000)[0].tipo,'CITA_PROXIMA');
  assert.equal(planAvisosCita(cita,inicio)[0].tipo,'CITA_AHORA');
  assert.equal(planAvisosCita(cita,inicio+11*60000).length,0);
  assert.equal(planAvisosCita(cita,inicio+46*60000)[0].tipo,'CITA_SIN_CERRAR');
  for(const estado of ['CANCELADA','COMPLETADA'])assert.deepEqual(planAvisosCita({...cita,estado},inicio),[]);
  const gasto={id:1,concepto:'Arriendo',dia:28,valor:5000,pagado:2000};
  assert.equal(planAvisoFijo(gasto,Date.parse('2026-11-24T15:00:00Z')),null);
  assert.equal(planAvisoFijo(gasto,Date.parse('2026-11-25T15:00:00Z')).prioridad,'INFO');
  assert.equal(planAvisoFijo(gasto,Date.parse('2026-11-28T15:00:00Z')).titulo,'Hoy vence un gasto fijo');
  assert.equal(planAvisoFijo(gasto,Date.parse('2026-12-01T02:00:00Z')).prioridad,'CRITICA','UTC December 1 is still November 30 in Colombia');
  assert.match(planAvisoFijo(gasto,Date.parse('2026-11-28T15:00:00Z')).mensaje,/3\.000/);
  const anterior=planAvisoFijo({...gasto,periodo:'2026-11'},Date.parse('2026-12-02T15:00:00Z'));
  assert.equal(anterior.prioridad,'CRITICA');assert.match(anterior.mensaje,/2026-11-28/);
  assert.equal(planAvisoFijo({...gasto,dia:1,periodo:'2026-12'},Date.parse('2026-11-29T15:00:00Z')).prioridad,'INFO');
  assert.equal(planAvisoFijo({...gasto,pagado:5000},Date.parse('2026-11-28T15:00:00Z')),null);
});

test('Bandeja privada: transacciones, aislamiento, lectura, resolución y avisos sin duplicados',{timeout:30000},async()=>{
  await prepararAlertas();
  const pref='qa-alertas-'+randomUUID().slice(0,18), users=[], citas=[];
  const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));
  const base=`http://127.0.0.1:${server.address().port}/api/alertas`;
  const call=async(path='',u=users[0],method='GET')=>{
    const r=await fetch(base+path,{method,headers:u?{Authorization:'Bearer '+generarToken({id:u})}:{}});
    return {status:r.status,...await r.json()};
  };
  const conn=await pool.getConnection();
  try{
    for(const rol of ['ADMIN','EMPLEADO','EMPLEADO']){
      const [u]=await pool.query('INSERT INTO usuarios(nombre,email,password_hash,rol) VALUES (?,?,?,?)',[pref,pref+users.length+'@example.invalid','test-only',rol]);users.push(u.insertId);
    }
    const manana=new Date(Date.now()+86400000).toISOString().slice(0,10);
    const crear=async()=>{
      const [c]=await conn.query("INSERT INTO citas(nombre_cliente,telefono_cliente,id_empleado,fecha,hora_inicio,hora_fin) VALUES (?,'0000000000',?,?,'09:00','09:30')",[pref,users[1],manana]);
      await notificarCita(conn,c.insertId,'NUEVA',{destinatarios:users});return c.insertId;
    };
    await conn.beginTransaction();await crear();await conn.rollback();
    assert.equal((await call('/contador')).data.sin_leer,0,'rolled-back appointments leave no notification');
    await conn.beginTransaction();const cita=await crear();citas.push(cita);await conn.commit();
    await distribuirAvisosCitas({destinatarios:users});
    assert.equal((await call('',null)).status,401);
    const admin=await call(), empleado=await call('',users[1]);
    assert.equal(admin.data.sin_leer,1);assert.equal(empleado.data.sin_leer,1);
    assert.equal((await call('/contador',users[2])).data.sin_leer,0);
    assert.equal(admin.data.items[0].titulo,'Nueva cita');
    assert(admin.data.items[0].url.includes('profesional='+users[1]));
    assert.equal((await call('/'+empleado.data.items[0].id+'/leida',users[2],'PUT')).status,404);
    assert.equal((await call('/'+empleado.data.items[0].id+'/leida',users[1],'PUT')).status,200);
    assert.equal((await call('/contador',users[1])).data.sin_leer,0);
    assert.equal((await call('/contador')).data.sin_leer,1);
    for(const q of ['?pagina=0','?pagina[]=1','?categoria=OTRA','?estado=OTRO'])assert.equal((await call(q)).status,400);
    await conn.beginTransaction();await conn.query("UPDATE citas SET hora_inicio='10:00',hora_fin='10:30' WHERE id_cita=?",[cita]);
    await notificarCita(conn,cita,'REAGENDADA',{destinatarios:users});await conn.commit();
    await distribuirAvisosCitas({destinatarios:users});
    assert.equal((await call()).data.sin_leer,1);
    const historial=(await call('?estado=TODAS')).data;
    assert.equal(historial.total,2);assert.equal(historial.items.filter(a=>a.resuelta).length,1);
    assert.equal((await call('/leidas',users[0],'PUT')).status,200);
    assert.equal((await call('/contador')).data.sin_leer,0);
    assert.equal((await call('/contador',users[1])).data.sin_leer,1);
    await pool.query("UPDATE usuarios SET rol='EMPLEADO' WHERE id_usuario=?",[users[0]]);
    assert.equal((await call('?estado=TODAS')).data.total,0,'a former administrator cannot read business-only history');
    await pool.query("UPDATE usuarios SET rol='ADMIN' WHERE id_usuario=?",[users[0]]);

    // Source records below stay inside this transaction and cannot appear in the live application.
    await conn.beginTransaction();
    const ahora=Date.now(), hoy=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Bogota',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(ahora));
    const [p]=await conn.query("INSERT INTO inventario_productos(nombre,categoria,stock_actual,stock_minimo) VALUES (?,'BARBERIA',2,3)",[pref]);
    await conn.query('INSERT INTO alertas_whatsapp_estado(id_usuario,vinculado,conectado,caida_utc) VALUES (?,1,0,?)',[users[1],fechaUtcSql(ahora-30000)]);
    const [g]=await conn.query('INSERT INTO negocio_gastos_fijos(concepto,valor,dia,inicio) VALUES (?,5000,?,?)',[pref,Math.min(28,Number(hoy.slice(8))),hoy.slice(0,7)]);
    const sync=()=>sincronizarAlertas({ahora,destinatarios:users.slice(0,2),conn});
    await sync();
    const [[breve]]=await conn.query("SELECT COUNT(*) total FROM alertas_panel WHERE id_usuario=? AND tipo='WHATSAPP_DESCONECTADO' AND activa_clave IS NOT NULL",[users[0]]);
    assert.equal(breve.total,0,'brief WhatsApp disconnects do not create alerts');
    await conn.query('UPDATE alertas_whatsapp_estado SET caida_utc=? WHERE id_usuario=?',[fechaUtcSql(ahora-120000),users[1]]);
    await sync();await sync();
    const rows=async(tipo)=> (await conn.query('SELECT * FROM alertas_panel WHERE id_usuario=? AND tipo=? AND activa_clave IS NOT NULL',[users[0],tipo]))[0];
    assert.equal((await rows('STOCK_BAJO')).length,1);
    assert.equal((await rows('WHATSAPP_DESCONECTADO')).length,1);
    assert.equal((await rows('GASTO_FIJO')).length,1);
    const [[privado]]=await conn.query("SELECT COUNT(*) total FROM alertas_panel WHERE id_usuario=? AND categoria IN ('GASTOS','PRODUCTOS')",[users[1]]);
    assert.equal(privado.total,0);
    const stock=(await rows('STOCK_BAJO'))[0];
    await conn.query('UPDATE alertas_panel SET leida_utc=UTC_TIMESTAMP(3) WHERE id=?',[stock.id]);
    await conn.query('UPDATE inventario_productos SET stock_actual=0 WHERE id_producto=?',[p.insertId]);await sync();
    const critico=(await rows('STOCK_BAJO'))[0];assert.equal(critico.prioridad,'CRITICA');assert.equal(critico.leida_utc,null);
    const [o]=await conn.query("INSERT INTO negocio_operaciones(clave,tipo,id_usuario,concepto,total,costo,detalle,recurrente_id,periodo) VALUES (?,'GASTO',?,?,5000,0,'[]',?,?)",[randomUUID(),users[0],pref,g.insertId,hoy.slice(0,7)]);
    await conn.query("INSERT INTO negocio_pagos(id_operacion,clave,valor,metodo) VALUES (?,?,2000,'EFECTIVO')",[o.insertId,randomUUID()]);await sync();
    assert.match((await rows('GASTO_FIJO'))[0].mensaje,/3\.000/);
    await conn.query("INSERT INTO negocio_pagos(id_operacion,clave,valor,metodo) VALUES (?,?,3000,'EFECTIVO')",[o.insertId,randomUUID()]);
    await conn.query('UPDATE inventario_productos SET stock_actual=20 WHERE id_producto=?',[p.insertId]);
    await conn.query('UPDATE alertas_whatsapp_estado SET conectado=1,caida_utc=NULL WHERE id_usuario=?',[users[1]]);
    await conn.query('INSERT INTO negocio_comisiones(id_usuario,porcentaje) VALUES (?,70)',[users[1]]);await sync();
    for(const tipo of ['GASTO_FIJO','STOCK_BAJO','WHATSAPP_DESCONECTADO','COMISION_PENDIENTE'])assert.equal((await rows(tipo)).length,0,tipo+' resolves automatically');
    await conn.rollback();
  }finally{
    await conn.rollback();conn.release();
    if(citas.length)await pool.query('DELETE FROM citas WHERE id_cita IN (?)',[citas]);
    if(users.length)await pool.query('DELETE FROM usuarios WHERE id_usuario IN (?)',[users]);
    await new Promise(r=>server.close(r));await pool.end();
  }
});
