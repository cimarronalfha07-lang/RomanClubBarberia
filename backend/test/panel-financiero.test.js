import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {pool} from '../src/config/db.js';
import {prepararFinanzas} from '../src/config/finanzas.js';
import {generarToken} from '../src/utils/jwt.js';
import {fechaColombia} from '../src/utils/periodos-financieros.js';
import app from '../src/app.js';

test('Dos propietarios: ingresos propios, comisiones, productos, costos, abonos, fijos, histórico y privacidad',{timeout:90000},async()=>{
  await prepararFinanzas();
  const pref='qa-panel-'+randomUUID().slice(0,14),usuarios=[],servicios=[],productos=[],fijos=[];
  const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));
  const base=`http://127.0.0.1:${server.address().port}/api`;
  const call=async(path,u=usuarios[0],method='GET',body)=>{
    const r=await fetch(base+path,{method,headers:{'Content-Type':'application/json',Authorization:'Bearer '+generarToken({id:u})},body:body?JSON.stringify(body):undefined});
    return {status:r.status,...await r.json()};
  };
  const post=async(path,u,body)=>{const r=await call(path,u,'POST',body);assert([200,201].includes(r.status),path+' '+JSON.stringify(r));return r;};
  const clave=()=>randomUUID(),fecha=fechaColombia(),mes=fecha.slice(0,7),dias=new Date(Date.UTC(Number(mes.slice(0,4)),Number(mes.slice(5)),0)).getUTCDate();
  try{
    for(const [rol,especialidad,precio] of [['ADMIN','BARBERO',100000],['ADMIN','MANICURISTA',80000],['EMPLEADO','BARBERO',50000],['EMPLEADO','MANICURISTA',100000]]){
      const [u]=await pool.query('INSERT INTO usuarios(nombre,email,password_hash,rol) VALUES (?,?,?,?)',[pref+' '+usuarios.length,pref+usuarios.length+'@example.invalid','test-only',rol]);usuarios.push(u.insertId);
      await pool.query('INSERT INTO empleados_perfiles(id_usuario,especialidad) VALUES (?,?)',[u.insertId,especialidad]);
      const [s]=await pool.query('INSERT INTO servicios(nombre,categoria,precio,duracion_minutos) VALUES (?,?,?,30)',[pref+' '+usuarios.length,especialidad==='BARBERO'?'BARBERIA':'MANICURISMO',precio]);servicios.push(s.insertId);
      await pool.query('INSERT INTO empleado_servicios(id_usuario,id_servicio) VALUES (?,?)',[u.insertId,s.insertId]);
    }
    const [b,m,eb,em]=usuarios;
    assert.equal((await call('/finanzas/titulares',eb)).status,403);
    assert.equal((await call('/finanzas/titulares',eb,'PUT',{BARBERIA:b,MANICURISMO:m})).status,403);
    assert.equal((await call('/finanzas/titulares',b,'PUT',{BARBERIA:eb,MANICURISMO:m})).status,400);
    assert.equal((await call('/finanzas/titulares',b,'PUT',{BARBERIA:b,MANICURISMO:m})).status,200);
    for(const [id,porcentaje] of [[eb,40],[em,30]])assert.equal((await call('/finanzas/comisiones/'+id,b,'PUT',{porcentaje_dueno:porcentaje})).status,200);
    for(let i=0;i<usuarios.length;i++)await post('/finanzas/servicios',usuarios[i],{clave:clave(),servicios:[servicios[i]],total:[100000,80000,50000,100000][i],nombre_cliente:pref});
    for(const [area,destino,costo,precio] of [['BARBERIA','VENTA',3000,10000],['MANICURISMO','VENTA',5000,15000],['COMPARTIDO','CONSUMO',1000,0]]){
      const r=await post('/inventario/productos',b,{nombre:pref+' '+area,categoria:area==='COMPARTIDO'?'LIMPIEZA':area,area_financiera:area,destino,unidad:'unidad',stock_actual:10,stock_minimo:0,costo_unitario:costo,precio_venta:precio});productos.push(r.id);
    }
    await post('/finanzas/operaciones',eb,{clave:clave(),tipo:'VENTA',items:[{id_producto:productos[0],cantidad:2,precio:10000},{id_producto:productos[1],cantidad:1,precio:15000}],metodo:'EFECTIVO'});
    await post('/finanzas/operaciones',m,{clave:clave(),tipo:'CONSUMO',items:[{id_producto:productos[2],cantidad:2}],concepto:pref+' consumo'});
    for(const [area,total,pagado] of [['BARBERIA',10000,6000],['MANICURISMO',20000,0],['COMPARTIDO',6000,6000]])await post('/finanzas/operaciones',m,{clave:clave(),tipo:'GASTO',concepto:pref+' '+area,area_financiera:area,total,pagado,metodo:'EFECTIVO'});
    const compra=await post('/finanzas/operaciones',m,{clave:clave(),tipo:'COMPRA',items:[{id_producto:productos[0],cantidad:2,precio:3000}],pagado:1000,metodo:'EFECTIVO'});
    await post('/finanzas/operaciones/'+compra.id+'/pagos',b,{clave:clave(),valor:2000,metodo:'EFECTIVO'});
    await post('/finanzas/fijos',m,{concepto:pref+' arriendo',valor:dias*1000,dia:1,inicio:mes,area_financiera:'COMPARTIDO'});
    const [[g]]=await pool.query('SELECT id FROM negocio_gastos_fijos WHERE concepto=?',[pref+' arriendo']);fijos.push(g.id);
    const panel=async(u,vista='PERSONAL',periodo='MES')=>{
      const r=await call(`/finanzas/panel?periodo=${periodo}&fecha=${fecha}&vista=${vista}`,u);assert.equal(r.status,200,JSON.stringify(r));return r.data;
    };
    const ownB=await panel(b),ownM=await panel(m),global=await panel(b,'NEGOCIO');
    assert.equal(ownB.resultado.ingresos,140000);assert.equal(ownM.resultado.ingresos,125000);
    assert.equal(ownB.resultado.serviciosPropios,100000);assert.equal(ownB.resultado.comisionesRecibidas,20000);
    assert.equal(ownM.resultado.serviciosPropios,80000);assert.equal(ownM.resultado.comisionesRecibidas,30000);
    assert.equal(ownB.resultado.productos,20000);assert.equal(ownM.resultado.productos,15000);
    assert.equal(ownB.resultado.resultado,120000-dias*500);assert.equal(ownM.resultado.resultado,96000-dias*500);
    assert.equal(global.resultado.servicios,330000);assert.equal(global.resultado.paraEmpleados,100000);
    assert.equal(global.resultado.paraPropietarios,230000);assert.equal(global.resultado.cobrosClientes,365000);
    assert.equal(global.resultado.ingresos,265000);assert.equal(global.resultado.resultado,216000-dias*1000);
    assert.equal(global.resultado.resultado,ownB.resultado.resultado+ownM.resultado.resultado);
    assert.equal(global.resultado.costos,13000);assert.equal(global.resultado.pagosCompras,3000);assert.equal(global.resultado.pagosGastos,12000);
    assert.equal(global.resultado.netoRegistrado,250000);assert.equal(ownB.resultado.netoRegistrado,128000);assert.equal(ownM.resultado.netoRegistrado,122000);
    assert.equal(global.resultado.porPagar,27000+dias*1000);assert.equal(global.resultado.porPagar,ownB.resultado.porPagar+ownM.resultado.porPagar);
    assert.equal((await panel(b,'NEGOCIO','DIA')).resultado.resultado,215000);
    assert.equal((await panel(b,'BARBERIA')).resultado.ingresos,ownB.resultado.ingresos);
    assert.equal((await panel(m,'NEGOCIO')).resultado.resultado,global.resultado.resultado);
    const emp=await panel(eb);
    assert.equal(emp.resultado.servicios,50000);assert.equal(emp.resultado.ingresos,30000);assert.equal(emp.resultado.paraPropietarios,20000);
    assert.equal(emp.resultado.productos,0);assert.equal(emp.resultado.gastos,0);assert.deepEqual(emp.equipo,[]);assert.deepEqual(emp.propietarios,[]);assert.deepEqual(emp.personas,[]);
    const entrega={clave:clave(),persona:eb,area:'BARBERIA',tipo:'PAGO_EMPLEADO',valor:20000,concepto:pref+' liquidacion',metodo:'EFECTIVO'};
    assert.equal((await call('/finanzas/entregas',eb,'POST',entrega)).status,403);
    assert.equal((await call('/finanzas/entregas',m,'POST',entrega)).status,403);
    await post('/finanzas/entregas',b,entrega);
    assert.equal((await call('/finanzas/entregas',b,'POST',entrega)).status,409);
    assert.equal((await call('/finanzas/entregas',b,'POST',{...entrega,clave:clave(),valor:10001})).status,400);
    const anticipo=await post('/finanzas/entregas',b,{...entrega,clave:clave(),tipo:'ANTICIPO',valor:15000});
    let saldoEmpleado=await call('/finanzas/entregas',eb);
    assert.equal(saldoEmpleado.data.saldos[0].anticipoDisponible,5000);
    assert.equal(saldoEmpleado.data.persona,eb,'professional only receives their own payment balances');
    assert(saldoEmpleado.data.historial.every(h=>h.id_persona===eb),'payment history belongs only to the signed-in professional');
    const consultaAdmin=await call('/finanzas/entregas?persona='+eb,b);
    assert.equal(consultaAdmin.status,200);assert.deepEqual(consultaAdmin.data.saldos,saldoEmpleado.data.saldos,'administrator can inspect the same professional balances');
    assert.equal((await call('/finanzas/entregas?persona='+em,eb)).status,403);
    assert.equal((await call('/finanzas/entregas/'+anticipo.id+'/anular',m,'POST',{motivo:'Error de prueba'})).status,404);
    await post('/finanzas/entregas/'+anticipo.id+'/anular',b,{motivo:'Anticipo registrado por error'});
    saldoEmpleado=await call('/finanzas/entregas',eb);assert.equal(saldoEmpleado.data.saldos[0].pendiente,10000);
    await post('/finanzas/entregas',b,{...entrega,clave:clave(),persona:b,tipo:'RETIRO',valor:1000});
    const trasEntregas=await panel(b,'NEGOCIO');
    assert.equal(trasEntregas.resultado.resultado,global.resultado.resultado,'deliveries never duplicate employee expense or owner costs');
    assert.equal(trasEntregas.resultado.entregasEmpleados,20000);assert.equal(trasEntregas.resultado.retiros,1000);
    assert.equal(trasEntregas.resultado.flujoRegistrado,329000);
    assert.equal((await call('/finanzas/panel/documento?fecha='+fecha+'&vista=NEGOCIO',b)).data.entregas.length,2);
    assert.equal((await call('/finanzas/auditoria',eb)).status,403);
    const audit=await call('/finanzas/auditoria',b);assert.equal(audit.status,200);assert(audit.data.historial.some(r=>r.accion==='ANULAR_ENTREGA'));
    const anual=await panel(b,'NEGOCIO','ANIO');assert.equal(anual.resultado.servicios,global.resultado.servicios);assert.equal(anual.filtros.desde,fecha.slice(0,4)+'-01-01');
    for(const vista of ['NEGOCIO','BARBERIA','MANICURISMO','PROPIETARIO','PROFESIONAL'])assert.equal((await call('/finanzas/panel?vista='+vista+'&id='+b,eb)).status,403);
    assert.equal((await call('/finanzas/panel/detalle?tipo=PRODUCTOS',eb)).status,403);
    assert.equal((await call('/finanzas/panel?fecha=2026-02-30',b)).status,400);
    const productoB=await call('/finanzas/panel/detalle?tipo=PRODUCTOS&fecha='+fecha,b);
    assert.equal(productoB.status,200);const venta=productoB.data.items.find(o=>o.tipo==='VENTA');
    assert.equal(venta.detalle.length,1);assert.equal(venta.detalle[0].id_producto,productos[0]);
    await post('/finanzas/operaciones',b,{clave:clave(),tipo:'GASTO',recurrente_id:g.id,periodo:mes,pagado:5000,metodo:'EFECTIVO'});
    const conAbono=await panel(b,'NEGOCIO');
    assert.equal(conAbono.resultado.resultado,global.resultado.resultado,'registering/paying a fixed expense never duplicates its monthly cost');
    assert.equal(conAbono.resultado.pagosGastos,17000);assert.equal(conAbono.resultado.porPagar,global.resultado.porPagar-5000);
    assert.equal(conAbono.resultado.netoRegistrado,245000);
    assert.equal((await call('/finanzas/comisiones/'+eb,b,'PUT',{porcentaje_dueno:50})).status,200);
    assert.equal((await call('/finanzas/titulares',b,'PUT',{BARBERIA:m,MANICURISMO:b})).status,200);
    const anterior=await panel(b);assert.equal(anterior.resultado.ingresos,140000,'changing owners does not rewrite past allocations');
    await post('/finanzas/servicios',eb,{clave:clave(),servicios:[servicios[2]],total:20000,nombre_cliente:pref});
    assert.equal((await panel(b)).resultado.ingresos,140000);assert.equal((await panel(m)).resultado.ingresos,135000);
    const [[row]]=await pool.query('SELECT * FROM servicios_realizados WHERE id_empleado=? ORDER BY id_servicio_realizado DESC LIMIT 1',[eb]);
    for(let i=0;i<24;i++)await pool.query('INSERT INTO servicios_realizados(id_servicio,id_empleado,nombre_cliente,precio_cobrado,comision,comision_porcentaje,area_financiera,id_propietario,es_servicio_propietario,titulares_cobro) VALUES (?,?,?,0,0,?,?,?,?,?)',[row.id_servicio,eb,pref,row.comision_porcentaje,row.area_financiera,row.id_propietario,0,JSON.stringify(typeof row.titulares_cobro==='string'?JSON.parse(row.titulares_cobro):row.titulares_cobro)]);
    const page1=await call('/finanzas/panel/detalle?tipo=SERVICIOS&fecha='+fecha,eb),page2=await call('/finanzas/panel/detalle?tipo=SERVICIOS&fecha='+fecha+'&pagina=2',eb);
    assert.equal(page1.data.total,26);assert.equal(page1.data.items.length,20);assert.equal(page2.data.items.length,6);
    assert.equal(new Set([...page1.data.items,...page2.data.items].map(s=>s.id_servicio_realizado)).size,26);
    const document=await call('/finanzas/panel/documento?fecha='+fecha,eb);
    assert.equal(document.data.servicios.length,26);assert.deepEqual(document.data.operaciones,[]);assert(!JSON.stringify(document.data).includes('costo_unitario'));
    const businessDocument=await call('/finanzas/panel/documento?fecha='+fecha+'&vista=NEGOCIO',b);
    assert.equal(businessDocument.status,200);assert.equal(businessDocument.data.resultado.ingresos,275000);
    const preciso=await post('/inventario/productos',b,{nombre:pref+' preciso',categoria:'BARBERIA',area_financiera:'BARBERIA',destino:'VENTA',unidad:'unidad',stock_actual:0,stock_minimo:0,costo_unitario:0,precio_venta:200});productos.push(preciso.id);
    for(const [cantidad,precio] of [[1,100],[2,100.5]])await post('/finanzas/operaciones',b,{clave:clave(),tipo:'COMPRA',items:[{id_producto:preciso.id,cantidad,precio}],metodo:'EFECTIVO'});
    const ventasPrecisas=[];for(const cantidad of [1,2]){const r=await post('/finanzas/operaciones',b,{clave:clave(),tipo:'VENTA',items:[{id_producto:preciso.id,cantidad,precio:200}],metodo:'EFECTIVO'});ventasPrecisas.push(r.id);}
    const [[costos]]=await pool.query('SELECT SUM(costo) total FROM negocio_operaciones WHERE id IN (?)',[ventasPrecisas]);
    const [[stock]]=await pool.query('SELECT stock_actual,valor_stock FROM inventario_productos WHERE id_producto=?',[preciso.id]);
    assert.equal(Number(costos.total),301,'selling all units preserves the complete purchase cost, without losing average-cost cents');
    assert.equal(Number(stock.stock_actual),0);assert.equal(Number(stock.valor_stock),0);
    const antesCentavos=await panel(b,'NEGOCIO'),antesB=await panel(b),antesM=await panel(m);
    const centimo=await post('/finanzas/operaciones',b,{clave:clave(),tipo:'GASTO',concepto:pref+' centavos',area_financiera:'COMPARTIDO',total:0.03,pagado:0,metodo:'EFECTIVO'});
    for(let i=1;i<=3;i++){
      await post('/finanzas/operaciones/'+centimo.id+'/pagos',b,{clave:clave(),valor:0.01,metodo:'EFECTIVO'});
      for(const [u,antes,parte] of [[b,antesB,1],[m,antesM,2]]){
        const actual=(await panel(u)).resultado;
        assert.equal(Math.round((actual.pagosGastos-antes.resultado.pagosGastos+actual.porPagar-antes.resultado.porPagar)*100),parte,'partial payments and remaining debt conserve each owner share');
      }
    }
    const despuesCentavos=await panel(b,'NEGOCIO');
    assert.equal(Math.round((despuesCentavos.resultado.pagosGastos-antesCentavos.resultado.pagosGastos)*100),3);
    for(const u of [b,m]){
      const doc=await call('/finanzas/panel/documento?fecha='+fecha,u);
      const suma=doc.data.pagos.filter(p=>p.tipo==='GASTO').reduce((s,p)=>s+Math.round(Number(p.valor)*100),0);
      assert.equal(suma,Math.round(doc.data.resultado.pagosGastos*100),'document and dashboard allocate payments identically');
    }
    const anteriorMes=new Date(Date.UTC(Number(mes.slice(0,4)),Number(mes.slice(5))-1,0)).toISOString().slice(0,10);
    const [abonos]=await pool.query('SELECT id FROM negocio_pagos WHERE id_operacion=? ORDER BY id',[centimo.id]);
    await pool.query('UPDATE negocio_operaciones SET fecha=? WHERE id=?',[anteriorMes+' 12:00:00',centimo.id]);
    for(let i=0;i<abonos.length;i++)await pool.query('UPDATE negocio_pagos SET fecha=? WHERE id=?',[(i===0?anteriorMes:fecha)+' 12:0'+i+':00',abonos[i].id]);
    assert.equal(Math.round(((await panel(b)).resultado.pagosGastos-antesB.resultado.pagosGastos)*100),1);
    assert.equal(Math.round(((await panel(m)).resultado.pagosGastos-antesM.resultado.pagosGastos)*100),1,'a previous-month payment participates in cumulative allocation without being counted as cash this month');
    for(let lote=0;lote<10;lote++){
      const filas=Array.from({length:1000},()=>[row.id_servicio,eb,pref,100,50,50,row.area_financiera,row.id_propietario,0,'2020-01-15 12:00:00']);
      await pool.query('INSERT INTO servicios_realizados(id_servicio,id_empleado,nombre_cliente,precio_cobrado,comision,comision_porcentaje,area_financiera,id_propietario,es_servicio_propietario,fecha_realizado) VALUES ?',[filas]);
    }
    const inicio=performance.now(),conHistorico=await panel(b,'NEGOCIO');
    assert.equal(conHistorico.resultado.servicios,350000,'10,000 old services never inflate this period');
    assert(Buffer.byteLength(JSON.stringify(conHistorico))<50000,'summary remains bounded instead of downloading historical receipt lines');
    const [plan]=await pool.query('EXPLAIN SELECT SUM(precio_cobrado) FROM servicios_realizados WHERE fecha_realizado>=? AND fecha_realizado<?',[mes+'-01','2027-01-01']);
    assert(plan[0].key?.includes('fecha'),'the date range uses a financial index');
    console.log(`Financial summary with 10,000 older receipts: ${Math.round(performance.now()-inicio)} ms; ${Buffer.byteLength(JSON.stringify(conHistorico))} bytes.`);
    await post('/finanzas/servicios',eb,{clave:clave(),servicios:[servicios[2]],total:10000,nombre_cliente:pref});
    const [[especial]]=await pool.query('SELECT comision,comision_porcentaje FROM servicios_realizados WHERE id_empleado=? ORDER BY id_servicio_realizado DESC LIMIT 1',[eb]);
    assert.equal(Number(especial.comision),5000);assert.equal(Number(especial.comision_porcentaje),50);
    await pool.query("UPDATE usuarios SET rol='ADMIN' WHERE id_usuario=?",[eb]);
    const promovido=await call('/finanzas/panel?vista=PROFESIONAL&id='+eb+'&fecha='+fecha,b);
    assert.equal(promovido.data.resultado.ingresos,45000,'promotion preserves the professional share earned under old commissions');
    assert.equal((await call('/usuarios/'+eb,b,'DELETE')).status,400,'accounts with financial history must be inactivated, not deleted');
    await pool.query("UPDATE usuarios SET rol='EMPLEADO' WHERE id_usuario=?",[m]);
    assert.equal((await panel(m)).resultado.ingresos,80000,'a role change preserves income from their own services');
    console.log('Verified conservation: gross = employees + owners; purchases are cash flow, not duplicate cost; fixed payments preserve profit.');
  }finally{
    if(usuarios.length){
      await pool.query('DELETE FROM negocio_entregas WHERE id_registro IN (?)',[usuarios]);
      await pool.query('DELETE p FROM negocio_pagos p JOIN negocio_operaciones o ON o.id=p.id_operacion WHERE o.id_usuario IN (?)',[usuarios]);
      await pool.query('DELETE FROM negocio_operaciones WHERE id_usuario IN (?)',[usuarios]);
      await pool.query('DELETE FROM negocio_cobros_directos WHERE id_usuario IN (?)',[usuarios]);
      await pool.query('DELETE FROM servicios_realizados WHERE id_empleado IN (?)',[usuarios]);
      await pool.query('DELETE FROM inventario_movimientos WHERE id_usuario IN (?)',[usuarios]);
      await pool.query('DELETE FROM negocio_comisiones WHERE id_usuario IN (?)',[usuarios]);
      if(productos.length)await pool.query('DELETE FROM inventario_productos WHERE id_producto IN (?)',[productos]);
      if(servicios.length)await pool.query('DELETE FROM servicios WHERE id_servicio IN (?)',[servicios]);
      if(fijos.length)await pool.query('DELETE FROM negocio_gastos_fijos WHERE id IN (?)',[fijos]);
      await pool.query('DELETE FROM usuarios WHERE id_usuario IN (?)',[usuarios]);
    }
    await new Promise(r=>server.close(r));await pool.end();
  }
});
