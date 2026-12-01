import { randomUUID } from 'node:crypto';
import { pool } from '../config/db.js';
import { avisarCambios, escucharCambios } from './tiempo-real.service.js';
import { inicioCita, fechaUtcSql } from './recordatorios.service.js';

const pesos = n => Number(n || 0).toLocaleString('es-CO', {style:'currency',currency:'COP',maximumFractionDigits:0});
const sqlMs = value => Date.parse(String(value).replace(' ','T')+'Z');
const hora = value => {
  const [h,m] = String(value).split(':').map(Number);
  return `${h%12 || 12}:${String(m).padStart(2,'0')} ${h<12?'a. m.':'p. m.'}`;
};
const textoCita = c => `${c.nombre_cliente} · ${c.profesional} · ${String(c.fecha).slice(0,10)} a las ${hora(c.hora_inicio)}.`;
function enlaceCita(c) {
  return `/admin/citas?fecha=${String(c.fecha).slice(0,10)}&profesional=${c.id_empleado}&cita=${c.id_cita}`;
}
function receptores(usuarios, profesional) {
  return usuarios.filter(u => u.id_usuario === profesional || u.rol === 'ADMIN');
}
async function insertar(conn, usuario, a, ahora = Date.now()) {
  return conn.query(`INSERT INTO alertas_panel
    (id_usuario,clave,activa_clave,categoria,tipo,prioridad,titulo,mensaje,url,solo_admin,origen_tipo,origen_id,creada_utc,caduca_utc,resuelta_utc)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
    ON DUPLICATE KEY UPDATE
      leida_utc=IF(FIELD(VALUES(prioridad),'INFO','AVISO','CRITICA')>FIELD(prioridad,'INFO','AVISO','CRITICA'),NULL,leida_utc),
      prioridad=VALUES(prioridad),titulo=VALUES(titulo),mensaje=VALUES(mensaje),url=VALUES(url),caduca_utc=VALUES(caduca_utc),resuelta_utc=COALESCE(resuelta_utc,VALUES(resuelta_utc))`,
  [usuario.id_usuario,a.clave || randomUUID(),a.referencia || null,a.categoria,a.tipo,a.prioridad || 'INFO',a.titulo,a.mensaje,a.url,
    a.soloAdmin ? 1 : 0,a.origen || null,a.origenId || null,fechaUtcSql(ahora),a.caduca ? fechaUtcSql(a.caduca) : null,a.resuelta ? fechaUtcSql(a.resuelta) : null]);
}

// Called inside the appointment transaction: a rollback also rolls back its notices.
export async function notificarCita(conn, id, tipo, {destinatarios} = {}) {
  const [[c]] = await conn.query(`SELECT c.*,u.nombre AS profesional,u.email FROM citas c JOIN usuarios u ON u.id_usuario=c.id_empleado WHERE c.id_cita=?`,[id]);
  if (!c || (!destinatarios && /\.invalid$/i.test(c.email))) return;
  // Keep recipient FK locks local to the already locked professional. Administrator
  // copies are distributed after commit, avoiding cross-user booking deadlocks.
  const [usuarios] = await conn.query("SELECT id_usuario,rol FROM usuarios WHERE estado='ACTIVO' AND id_usuario=?",[c.id_empleado]);
  if(destinatarios && !destinatarios.includes(c.id_empleado))return;
  const titulo = {NUEVA:'Nueva cita',REAGENDADA:'Cita reagendada',ACTUALIZADA:'Cita actualizada',CANCELADA:'Cita cancelada',COBRADA:'Cita cobrada'}[tipo];
  if (!titulo) return;
  await conn.query(`UPDATE alertas_panel SET resuelta_utc=UTC_TIMESTAMP(3),activa_clave=NULL
    WHERE origen_tipo='CITA' AND origen_id=? AND resuelta_utc IS NULL`,[id]);
  const clave = tipo==='NUEVA' ? `cita:${id}:nueva` : `cita:${id}:${randomUUID()}`;
  for (const u of usuarios) await insertar(conn,u,{clave,categoria:'CITAS',tipo:'CITA_'+tipo,titulo,
    mensaje:textoCita(c),url:enlaceCita(c),soloAdmin:u.id_usuario!==c.id_empleado,origen:'CITA',origenId:id,
    caduca:Date.now()+30*86400000});
}

export async function distribuirAvisosCitas({conn=pool,destinatarios,ahora=Date.now()} = {}) {
  const [admins]=await conn.query(`SELECT id_usuario,rol FROM usuarios WHERE rol='ADMIN' AND estado='ACTIVO'
    ${destinatarios?'AND id_usuario IN (?)':"AND email NOT LIKE '%.invalid'"}`,destinatarios?[destinatarios]:[]);
  let cambios=false;
  for(const u of admins){
    const [originales]=await conn.query(`SELECT a.* FROM alertas_panel a JOIN usuarios p ON p.id_usuario=a.id_usuario
      LEFT JOIN alertas_panel copia ON copia.id_usuario=? AND copia.clave=CONCAT('copia:',a.id)
      WHERE a.solo_admin=0 AND a.origen_tipo='CITA' AND a.tipo IN ('CITA_NUEVA','CITA_REAGENDADA','CITA_ACTUALIZADA','CITA_CANCELADA','CITA_COBRADA')
      AND a.id_usuario<>? AND a.creada_utc>=? ${destinatarios?'AND a.id_usuario IN (?)':"AND p.email NOT LIKE '%.invalid'"}
      AND (copia.id IS NULL OR (copia.resuelta_utc IS NULL AND a.resuelta_utc IS NOT NULL))`,
    destinatarios?[u.id_usuario,u.id_usuario,fechaUtcSql(ahora-30*86400000),destinatarios]:[u.id_usuario,u.id_usuario,fechaUtcSql(ahora-30*86400000)]);
    for(const a of originales){
      await insertar(conn,u,{clave:`copia:${a.id}`,categoria:a.categoria,tipo:a.tipo,prioridad:a.prioridad,titulo:a.titulo,mensaje:a.mensaje,
        url:a.url,soloAdmin:true,origen:a.origen_tipo,origenId:a.origen_id,caduca:a.caduca_utc?sqlMs(a.caduca_utc):null,
        resuelta:a.resuelta_utc?sqlMs(a.resuelta_utc):null},sqlMs(a.creada_utc));cambios=true;
    }
  }
  return cambios;
}

// Persist only connection status, never phone numbers, QR codes or WhatsApp credentials.
export async function registrarConexionWhatsapp(id, conectado, vinculadoConocido = false) {
  const [[u]] = await pool.query('SELECT email FROM usuarios WHERE id_usuario=?',[id]);
  if (!u || /\.invalid$/i.test(u.email)) return;
  await pool.query(`INSERT INTO alertas_whatsapp_estado(id_usuario,vinculado,conectado,caida_utc) VALUES (?,?,?,?)
    ON DUPLICATE KEY UPDATE vinculado=IF(VALUES(vinculado)=1,1,vinculado),
    caida_utc=IF(VALUES(conectado)=1,NULL,COALESCE(caida_utc,VALUES(caida_utc))),conectado=VALUES(conectado)`,
  [id,conectado||vinculadoConocido?1:0,conectado?1:0,conectado?null:fechaUtcSql(Date.now())]);
  avisarCambios(['whatsapp']);
}

export function planAvisosCita(c, ahora) {
  const inicio = inicioCita(c);
  if(c.estado!=='PENDIENTE' || !Number.isFinite(inicio)) return [];
  const base={categoria:'CITAS',origen:'CITA',origenId:c.id_cita,url:enlaceCita(c),mensaje:textoCita(c)};
  if(inicio>ahora && inicio-ahora<=10*60000)
    return [{...base,referencia:`cita:${c.id_cita}:proxima:${inicio}`,tipo:'CITA_PROXIMA',prioridad:'AVISO',titulo:'Tu próxima cita está por empezar',caduca:inicio}];
  if(ahora>=inicio && ahora<inicio+10*60000)
    return [{...base,referencia:`cita:${c.id_cita}:ahora:${inicio}`,tipo:'CITA_AHORA',prioridad:'AVISO',titulo:'Ya es hora de la cita',caduca:inicio+10*60000}];
  const fin = c.hora_fin ? inicioCita({...c,hora_inicio:c.hora_fin}) : inicio+30*60000;
  if(ahora>=fin+15*60000)
    return [{...base,referencia:`cita:${c.id_cita}:sin-cerrar`,tipo:'CITA_SIN_CERRAR',prioridad:'AVISO',titulo:'Cita sin cerrar',mensaje:textoCita(c)+' Sigue pendiente: revisa si corresponde cobrarla o cancelarla.'}];
  return [];
}

export function planAvisoFijo(g, ahora) {
  const hoy = new Intl.DateTimeFormat('en-CA',{timeZone:'America/Bogota',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(ahora));
  const mes=g.periodo || hoy.slice(0,7);
  const vencimiento=mes+'-'+String(g.dia).padStart(2,'0');
  const falta=Math.round((Date.parse(vencimiento+'T12:00:00Z')-Date.parse(hoy+'T12:00:00Z'))/86400000);
  const saldo=Math.max(0,Number(g.total ?? g.valor)-Number(g.pagado || 0));
  if(!saldo || falta>3) return null;
  return {referencia:`gasto-fijo:${g.id}:${mes}`,categoria:'GASTOS',tipo:'GASTO_FIJO',origen:'GASTO_FIJO',origenId:g.id,
    prioridad:falta<0?'CRITICA':falta===0?'AVISO':'INFO',
    titulo:falta<0?'Gasto fijo vencido':falta===0?'Hoy vence un gasto fijo':'Próximo vencimiento de gasto fijo',
    mensaje:`${g.concepto} · Vence el ${mes}-${String(g.dia).padStart(2,'0')} · Por pagar: ${pesos(saldo)}.`,url:'/admin/gastos',soloAdmin:true};
}

export async function sincronizarAlertas({ahora=Date.now(),destinatarios,conn=pool} = {}) {
  const [usuarios] = await conn.query(`SELECT u.id_usuario,u.nombre,u.rol,c.porcentaje,w.vinculado,w.conectado,w.caida_utc,
    EXISTS(SELECT 1 FROM empleado_servicios es WHERE es.id_usuario=u.id_usuario) AS ofrece
    FROM usuarios u LEFT JOIN negocio_comisiones c ON c.id_usuario=u.id_usuario
    LEFT JOIN alertas_whatsapp_estado w ON w.id_usuario=u.id_usuario
    WHERE u.estado='ACTIVO' ${destinatarios ? 'AND u.id_usuario IN (?)' : "AND u.email NOT LIKE '%.invalid'"}`,
  destinatarios ? [destinatarios] : []);
  if(!usuarios.length) return;
  const ids=usuarios.map(u=>u.id_usuario);
  const hoy=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Bogota',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(ahora));
  const [citas] = await conn.query(`SELECT c.*,u.nombre AS profesional FROM citas c JOIN usuarios u ON u.id_usuario=c.id_empleado
    WHERE c.estado='PENDIENTE' AND c.fecha BETWEEN DATE_SUB(?,INTERVAL 7 DAY) AND DATE_ADD(?,INTERVAL 1 DAY)
    ${destinatarios ? 'AND c.id_empleado IN (?)' : "AND u.email NOT LIKE '%.invalid'"}`,
  destinatarios ? [hoy,hoy,ids] : [hoy,hoy]);
  const [productos] = await conn.query('SELECT id_producto,nombre,stock_actual,stock_minimo FROM inventario_productos WHERE activo=1 AND stock_actual<=stock_minimo');
  const mesActual=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Bogota',year:'numeric',month:'2-digit'}).format(new Date(ahora+3*86400000));
  const [plantillas] = await conn.query('SELECT * FROM negocio_gastos_fijos WHERE inicio<=?',[mesActual]);
  const [registrados] = await conn.query(`SELECT o.recurrente_id,o.periodo,o.total,
    COALESCE((SELECT SUM(p.valor) FROM negocio_pagos p WHERE p.id_operacion=o.id),0) AS pagado
    FROM negocio_operaciones o WHERE o.recurrente_id IS NOT NULL AND o.anulada=0 AND o.periodo<=?`,[mesActual]);
  const porPeriodo=new Map(registrados.map(o=>[`${o.recurrente_id}|${o.periodo}`,o]));
  const fijos=[];
  for(const g of plantillas) {
    const fin=g.fin && g.fin<mesActual?g.fin:mesActual;
    if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(g.inicio))continue;
    for(let periodo=g.inicio;periodo<=fin;){
      const o=porPeriodo.get(`${g.id}|${periodo}`);fijos.push({...g,periodo,total:o?.total,pagado:o?.pagado || 0});
      const [y,m]=periodo.split('-').map(Number);periodo=m===12?`${y+1}-01`:`${y}-${String(m+1).padStart(2,'0')}`;
    }
  }
  const [deudas] = await conn.query(`SELECT o.id,o.concepto,o.tipo,o.total-COALESCE(SUM(p.valor),0) AS saldo FROM negocio_operaciones o
    LEFT JOIN negocio_pagos p ON p.id_operacion=o.id WHERE o.anulada=0 AND o.tipo IN ('COMPRA','GASTO')
    AND o.recurrente_id IS NULL AND o.clase_gasto<>'COMISION' AND DATE(o.fecha)<? GROUP BY o.id HAVING saldo>0`,[hoy]);
  const [existentes] = await conn.query('SELECT * FROM alertas_panel WHERE id_usuario IN (?) AND activa_clave IS NOT NULL',[ids]);
  const previos = new Map(existentes.map(a=>[`${a.id_usuario}|${a.activa_clave}`,a]));
  const deseadas = new Map();
  const agregar = (u,a) => deseadas.set(`${u.id_usuario}|${a.referencia}`,{u,a});
  for(const c of citas) for(const a of planAvisosCita(c,ahora)) for(const u of receptores(usuarios,c.id_empleado))
    agregar(u,{...a,soloAdmin:u.id_usuario!==c.id_empleado,titulo:u.id_usuario===c.id_empleado?a.titulo:a.titulo.replace('Tu próxima cita','Próxima cita de '+c.profesional)});
  for(const u of usuarios.filter(u=>u.rol==='ADMIN')) {
    for(const p of productos) agregar(u,{referencia:`stock:${p.id_producto}`,categoria:'PRODUCTOS',tipo:'STOCK_BAJO',
      prioridad:Number(p.stock_actual)===0?'CRITICA':'AVISO',titulo:Number(p.stock_actual)===0?'Producto agotado':'Quedan pocas unidades',
      mensaje:`${p.nombre} · Disponibles: ${Number(p.stock_actual)} unidades · Aviso mínimo: ${Number(p.stock_minimo)}.`,url:'/admin/inventario',soloAdmin:true,origen:'PRODUCTO',origenId:p.id_producto});
    for(const g of fijos) {const a=planAvisoFijo(g,ahora);if(a)agregar(u,a);}
    for(const d of deudas) agregar(u,{referencia:`deuda:${d.id}`,categoria:'GASTOS',tipo:'SALDO_PENDIENTE',prioridad:'INFO',
      titulo:d.tipo==='COMPRA'?'Compra pendiente de pago':'Gasto pendiente de pago',mensaje:`${d.concepto} · Saldo: ${pesos(d.saldo)}.`,url:'/admin/gastos',soloAdmin:true,origen:'OPERACION',origenId:d.id});
  }
  for(const profesional of usuarios) {
    if(profesional.rol==='EMPLEADO' && profesional.porcentaje==null) for(const u of receptores(usuarios,profesional.id_usuario))
      agregar(u,{referencia:`comision:${profesional.id_usuario}`,categoria:'SISTEMA',tipo:'COMISION_PENDIENTE',prioridad:'AVISO',titulo:'Falta configurar una comisión',
        mensaje:`${profesional.nombre} no puede agendar ni cobrar hasta que el dueño configure su porcentaje.`,
        url:u.rol==='ADMIN'?`/admin/empleados?empleado=${profesional.id_usuario}`:'/admin/usuario',soloAdmin:u.id_usuario!==profesional.id_usuario,origen:'USUARIO',origenId:profesional.id_usuario});
    const desconectado=profesional.vinculado && !profesional.conectado && profesional.caida_utc && ahora-sqlMs(profesional.caida_utc)>=60000;
    const sinVincular=!profesional.vinculado && profesional.ofrece && (profesional.rol==='ADMIN' || profesional.porcentaje!=null);
    if(desconectado || sinVincular) for(const u of receptores(usuarios,profesional.id_usuario))
      agregar(u,{referencia:`whatsapp:${profesional.id_usuario}`,categoria:'WHATSAPP',tipo:'WHATSAPP_DESCONECTADO',prioridad:desconectado?'CRITICA':'AVISO',
        titulo:desconectado?'WhatsApp desconectado':'WhatsApp pendiente de vincular',
        mensaje:`${profesional.nombre}: los avisos automáticos a sus clientes necesitan su WhatsApp conectado. Debe revisarlo desde su propia cuenta.`,
        url:u.id_usuario===profesional.id_usuario?'/admin/whatsapp':`/admin/empleados?empleado=${profesional.id_usuario}`,
        soloAdmin:u.id_usuario!==profesional.id_usuario,origen:'USUARIO',origenId:profesional.id_usuario});
  }
  let cambios=await distribuirAvisosCitas({conn,destinatarios,ahora});
  for(const [key,{u,a}] of deseadas) {
    const anterior=previos.get(key);
    if(anterior && anterior.mensaje===a.mensaje && anterior.titulo===a.titulo && anterior.prioridad===(a.prioridad || 'INFO')) continue;
    await insertar(conn,u,a,ahora);cambios=true;
  }
  for(const [key,a] of previos) if(!deseadas.has(key)) {
    await conn.query('UPDATE alertas_panel SET resuelta_utc=?,activa_clave=NULL WHERE id=? AND activa_clave IS NOT NULL',[fechaUtcSql(ahora),a.id]);cambios=true;
  }
  const [vencidas] = await conn.query('UPDATE alertas_panel SET resuelta_utc=?,activa_clave=NULL WHERE id_usuario IN (?) AND resuelta_utc IS NULL AND caduca_utc<=?',[fechaUtcSql(ahora),ids,fechaUtcSql(ahora)]);
  if(vencidas.affectedRows)cambios=true;
  // Keep a bounded read/resolved history; never prune a still-actionable alert.
  await conn.query('DELETE FROM alertas_panel WHERE activa_clave IS NULL AND ((resuelta_utc IS NOT NULL AND resuelta_utc<?) OR (leida_utc IS NOT NULL AND leida_utc<?)) LIMIT 500',[fechaUtcSql(ahora-90*86400000),fechaUtcSql(ahora-90*86400000)]);
  if(cambios)avisarCambios(['alertas']);
}

export function iniciarAlertasPanel() {
  let ocupado=false, repetir=false, cerrado=false, espera;
  const ejecutar=async()=>{
    if(cerrado)return;if(ocupado){repetir=true;return;}ocupado=true;
    try{await sincronizarAlertas();}catch{console.error('No se pudieron actualizar las alertas del panel.');}
    finally{ocupado=false;if(repetir){repetir=false;void ejecutar();}}
  };
  const quitar=escucharCambios(temas=>{
    if(!temas.some(t=>['citas','usuarios','inventario','finanzas','whatsapp','servicios'].includes(t)))return;
    clearTimeout(espera);espera=setTimeout(()=>void ejecutar(),250);
  });
  const timer=setInterval(()=>void ejecutar(),15000);timer.unref?.();void ejecutar();
  return ()=>{cerrado=true;quitar();clearTimeout(espera);clearInterval(timer);};
}
