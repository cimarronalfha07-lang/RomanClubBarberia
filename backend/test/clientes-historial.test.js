import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { pool } from '../src/config/db.js';
import { generarToken } from '../src/utils/jwt.js';
import app from '../src/app.js';
import sharp from 'sharp';
import path from 'node:path';
import {unlink} from 'node:fs/promises';
import {uploadsPath} from '../src/config/almacenamiento.js';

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
    const request=async(path,usuario,method,body)=>{
      const r=await fetch(`http://127.0.0.1:${server.address().port}/api${path}`,{method,headers:{Authorization:'Bearer '+generarToken({id:usuario}),'Content-Type':'application/json'},body:JSON.stringify(body)});
      return {status:r.status,body:await r.json()};
    };
    await pool.query("UPDATE usuarios SET telefono='3001234567' WHERE id_usuario=?",[users[1]]);
    await pool.query("INSERT INTO empleados_perfiles(id_usuario,especialidad,hora_apertura,hora_cierre,dias_atencion) VALUES (?,'BARBERO','09:30','15:45','[2,4]')",[users[1]]);
    const equipo=await fetch(`http://127.0.0.1:${server.address().port}/api/usuarios/public/equipo`).then(r=>r.json());
    const profesional=equipo.data.find(p=>p.id_usuario===users[1]);
    assert.equal(profesional.telefono,'3001234567');assert.equal(profesional.hora_apertura,'09:30:00');assert.equal(profesional.hora_cierre,'15:45:00');assert.deepEqual(profesional.dias_atencion,[2,4]);
    assert(!Object.hasOwn(profesional,'email'));assert(!Object.hasOwn(profesional,'password_hash'));
    const creado=await request('/clientes',users[1],'POST',{documento:randomUUID().slice(0,20),nombre:'Cliente creado por empleado',telefono:'3001234567'});
    assert.equal(creado.status,201);
    assert.equal((await request('/clientes/'+creado.body.id,users[1],'PUT',{nombre:'Cliente editado por empleado',telefono:'3007654321'})).status,200);
    assert.equal((await request('/clientes/'+creado.body.id,users[1],'DELETE')).status,200);
    assert.equal((await request('/whatsapp/codigo',users[1],'POST',{telefono:'incorrecto'})).status,400,'invalid pairing requests never contact WhatsApp');
    assert.equal((await request('/configuracion/logo',users[1],'PUT',{})).status,403,'only administrators can upload a logo');
    assert.equal((await request('/configuracion/logo',users[0],'PUT',{})).status,400,'an administrator must supply a validated image');
    const [[previo]]=await pool.query("SELECT valor FROM configuracion_sitio WHERE clave='logo_url'");
    let archivoLogo;
    try{
      const faviconPrevio=await fetch(`http://127.0.0.1:${server.address().port}/favicon.png`).then(r=>r.arrayBuffer());
      const imagen=await sharp({create:{width:8,height:8,channels:4,background:'#c9a24b'}}).png().toBuffer();
      const form=new FormData();form.append('logo_file',new Blob([imagen],{type:'image/png'}),'logo.png');
      const r=await fetch(`http://127.0.0.1:${server.address().port}/api/configuracion/logo`,{method:'PUT',headers:{Authorization:'Bearer '+generarToken({id:users[0]})},body:form});
      const b=await r.json();assert.equal(r.status,200);
      assert.match(b.logo_url,/^\/uploads\/site\/[a-f0-9-]+\.webp$/);archivoLogo=path.join(uploadsPath,'site',path.basename(b.logo_url));
      const publico=await fetch(`http://127.0.0.1:${server.address().port}/api/configuracion/public`).then(r=>r.json());
      assert.equal(publico.data.logo_url,b.logo_url,'uploaded branding is persisted and publicly available');
      for(const [ruta,size] of [['/favicon.png',96],['/apple-touch-icon.png',180],['/logo-publico.png',512]]){
        const icon=await fetch(`http://127.0.0.1:${server.address().port}${ruta}`);assert.equal(icon.status,200);assert.match(icon.headers.get('content-type'),/image\/png/);assert.match(icon.headers.get('cache-control'),/public/);
        const bytes=Buffer.from(await icon.arrayBuffer()),meta=await sharp(bytes).metadata();assert.equal(meta.width,size);assert.equal(meta.height,size);
        if(size===96)assert.notDeepEqual(bytes,Buffer.from(faviconPrevio),'changing business logo also updates stable favicon URL');
      }
    }finally{
      if(previo)await pool.query("UPDATE configuracion_sitio SET valor=? WHERE clave='logo_url'",[previo.valor]);
      else await pool.query("DELETE FROM configuracion_sitio WHERE clave='logo_url'");
      if(archivoLogo)await unlink(archivoLogo);
    }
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
