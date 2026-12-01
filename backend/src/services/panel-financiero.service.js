import {ApiError} from '../utils/ApiError.js';
import {fechaColombia,fechaFinancieraValida,rangoPeriodo,prorratearMensual} from '../utils/periodos-financieros.js';
import {AREAS,centavos,pesos,jsonFinanzas,leerTitulares,proporcionCentavos} from './propietarios.service.js';

const CAMPOS=['ingreso','costo_venta','costo_uso','ajuste','gasto_variable','compra','pago_base'];
const extraer=(alias,area,campo)=>`COALESCE(CAST(JSON_UNQUOTE(JSON_EXTRACT(${alias}.reparto_areas,'$.${area}.${campo}')) AS DECIMAL(18,2)),0)`;
const dueno=(alias,area)=>`CAST(JSON_UNQUOTE(JSON_EXTRACT(${alias}.reparto_areas,'$.${area}.id_propietario')) AS UNSIGNED)`;
const contieneArea=area=>`(${CAMPOS.filter(c=>c!=='pago_base').map(c=>`${extraer('o',area,c)}<>0`).join(' OR ')} OR JSON_SEARCH(o.detalle,'one','${area}',NULL,'$[*].area_financiera') IS NOT NULL OR JSON_SEARCH(o.detalle,'one','COMPARTIDO',NULL,'$[*].area_financiera') IS NOT NULL)`;
const acumuladoPago=`(SELECT COALESCE(SUM(anterior.valor),0) FROM negocio_pagos anterior WHERE anterior.id_operacion=p.id_operacion AND (anterior.fecha<p.fecha OR (anterior.fecha=p.fecha AND anterior.id<=p.id)))`;
export function filtrosPanel(user,q){
  const periodo=q.periodo ?? 'MES',fecha=q.fecha ?? fechaColombia(),vista=q.vista ?? 'PERSONAL';
  if(typeof periodo!=='string'||!['DIA','SEMANA','MES','ANIO'].includes(periodo)||!fechaFinancieraValida(fecha)||!['PERSONAL','NEGOCIO','BARBERIA','MANICURISMO','PROPIETARIO','PROFESIONAL'].includes(vista))throw new ApiError(400,'Selecciona un periodo y una vista válidos.');
  if(user.rol!=='ADMIN'&&vista!=='PERSONAL')throw new ApiError(403,'Solo puedes consultar tus servicios y tu comisión.');
  let id=Number(user.id);
  if(['PROPIETARIO','PROFESIONAL'].includes(vista)){
    if(typeof q.id!=='string'||!/^\d+$/.test(q.id)||!Number.isSafeInteger(Number(q.id))||Number(q.id)<1)throw new ApiError(400,'Selecciona una persona válida.');
    id=Number(q.id);
  }
  return {periodo,fecha,vista,id,empleado:user.rol!=='ADMIN',...rangoPeriodo(periodo,fecha)};
}
function pertenece(f,row){
  if(f.empleado||f.vista==='PROFESIONAL')return Number(row.id_empleado)===f.id;
  if(f.vista==='PERSONAL'||f.vista==='PROPIETARIO')return Number(row.id_propietario)===f.id;
  if(AREAS.includes(f.vista))return row.area===f.vista;
  return true;
}
const dentro=(d,r)=>d>=r.desde&&d<=r.hasta;
const inicial=()=>({servicios:0,numeroServicios:0,serviciosPropios:0,comisionesRecibidas:0,paraEmpleados:0,paraPropietarios:0,productos:0,costoProductos:0,costoUso:0,ajustes:0,gastosVariables:0,gastosFijos:0,pagosCompras:0,pagosGastos:0,sinAsignar:0});
function calcular(f,r,datos){
  const t=inicial(),personalServicio=f.empleado||f.vista==='PROFESIONAL';
  for(const s of datos.servicios.filter(s=>dentro(s.dia,r)&&pertenece(f,s))){
    const total=centavos(s.total),empleado=centavos(s.empleado),desconocido=centavos(s.sin_comision),propietario=total-empleado-desconocido;
    t.servicios+=total;t.paraEmpleados+=empleado;t.paraPropietarios+=propietario;t.numeroServicios+=Number(s.cantidad);
    if(Number(s.es_servicio_propietario)===1)t.serviciosPropios+=propietario;
    else if(s.es_servicio_propietario!=null)t.comisionesRecibidas+=propietario;
    if(!s.id_propietario)t.sinAsignar+=propietario;
    t.sinAsignar+=desconocido;
  }
  if(!personalServicio){
    for(const o of datos.operaciones.filter(o=>dentro(o.dia,r)&&pertenece(f,o))){
      t.productos+=centavos(o.ingreso);t.costoProductos+=centavos(o.costo_venta);t.costoUso+=centavos(o.costo_uso);t.ajustes+=centavos(o.ajuste);t.gastosVariables+=centavos(o.gasto_variable);
      if(!o.id_propietario)t.sinAsignar+=Math.abs(centavos(o.ingreso))+Math.abs(centavos(o.costo_venta))+Math.abs(centavos(o.costo_uso))+Math.abs(centavos(o.gasto_variable));
    }
    for(const g of datos.fijos.filter(g=>pertenece(f,g)))t.gastosFijos+=centavos(prorratearMensual(g.valor,g.periodo,r.desde,r.hasta));
    for(const p of datos.pagos.filter(p=>dentro(p.dia,r)&&pertenece(f,p))){t.pagosCompras+=centavos(p.compras);t.pagosGastos+=centavos(p.gastos);}
  }
  // A later role change must not rewrite what this professional earned then.
  const ingresos=(personalServicio?t.paraEmpleados+t.serviciosPropios:t.paraPropietarios)+t.productos;
  const costos=t.costoProductos+t.costoUso+t.ajustes,gastos=t.gastosVariables+t.gastosFijos;
  return {...Object.fromEntries(Object.entries(t).map(([k,v])=>[k,k==='numeroServicios'?v:pesos(v)])),
    ingresos:pesos(ingresos),costos:pesos(costos),gastos:pesos(gastos),resultado:pesos(ingresos-costos-gastos),
    cobrosClientes:pesos(t.servicios+t.productos),netoRegistrado:pesos(ingresos-t.pagosCompras-t.pagosGastos)};
}

// All three periods use a single consistent snapshot; only daily aggregates travel
// to the application. Receipt lines are fetched separately, twenty at a time.
export async function leerPanel(conn,user,q){
  const f=filtrosPanel(user,q),periodos=[...['DIA','SEMANA','MES'],...(f.periodo==='ANIO'?['ANIO']:[])].map(periodo=>({periodo,...rangoPeriodo(periodo,f.fecha)}));
  const desde=periodos.map(r=>r.desde).sort()[0],fin=periodos.map(r=>r.finExclusivo).sort().at(-1);
  const [personas]=await conn.query("SELECT id_usuario,nombre,rol,estado FROM usuarios ORDER BY nombre");
  if(['PROPIETARIO','PROFESIONAL'].includes(f.vista)&&!personas.some(p=>p.id_usuario===f.id&&(f.vista!=='PROPIETARIO'||p.rol==='ADMIN')))throw new ApiError(404,'Persona no disponible.');
  const [servicios]=await conn.query(`SELECT DATE(fecha_realizado) dia,id_empleado,id_propietario,area_financiera area,es_servicio_propietario,
    SUM(precio_cobrado) total,SUM(COALESCE(comision,0)) empleado,SUM(IF(comision IS NULL,precio_cobrado,0)) sin_comision,COUNT(*) cantidad
    FROM servicios_realizados WHERE fecha_realizado>=? AND fecha_realizado<? ${f.empleado?'AND id_empleado=?':''}
    GROUP BY DATE(fecha_realizado),id_empleado,id_propietario,area_financiera,es_servicio_propietario`,f.empleado?[desde,fin,user.id]:[desde,fin]);
  const datos={servicios,operaciones:[],pagos:[],fijos:[],personas};
  let pendientes=[];
  const titulares=user.rol==='ADMIN'?await leerTitulares(conn):{};
  if(user.rol==='ADMIN'){
    const consultas=AREAS.map(area=>`SELECT DATE(o.fecha) dia,'${area}' area,${dueno('o',area)} id_propietario,
      ${CAMPOS.map(c=>`SUM(${extraer('o',area,c)}) ${c}`).join(',')}
      FROM negocio_operaciones o WHERE o.anulada=0 AND o.fecha>=? AND o.fecha<? AND o.reparto_areas IS NOT NULL AND o.recurrente_id IS NULL
      GROUP BY DATE(o.fecha),${dueno('o',area)}`);
    consultas.push(`SELECT DATE(o.fecha) dia,'SIN_ASIGNAR' area,NULL id_propietario,
      SUM(IF(tipo='VENTA',total,0)) ingreso,SUM(IF(tipo='VENTA',costo,0)) costo_venta,SUM(IF(tipo='CONSUMO',costo,0)) costo_uso,
      SUM(IF(tipo='AJUSTE',costo,0)) ajuste,SUM(IF(tipo='GASTO' AND clase_gasto<>'COMISION',total,0)) gasto_variable,
      SUM(IF(tipo='COMPRA',total,0)) compra,SUM(total) pago_base
      FROM negocio_operaciones o WHERE o.anulada=0 AND o.fecha>=? AND o.fecha<? AND o.reparto_areas IS NULL AND o.recurrente_id IS NULL GROUP BY DATE(o.fecha)`);
    [datos.operaciones]=await conn.query(consultas.join(' UNION ALL '),[desde,fin,desde,fin,desde,fin]);
    const pagoB=`IF(o.total>0,ROUND(p.acumulado*${extraer('o','BARBERIA','pago_base')}/o.total,2)-ROUND((p.acumulado-p.valor)*${extraer('o','BARBERIA','pago_base')}/o.total,2),0)`;
    const pagos=AREAS.map(area=>{
      const valor=area==='BARBERIA'?pagoB:`p.valor-(${pagoB})`;
      return `SELECT DATE(p.fecha) dia,'${area}' area,${dueno('o',area)} id_propietario,
        SUM(IF(o.tipo='COMPRA',${valor},0)) compras,SUM(IF(o.tipo='GASTO' AND o.clase_gasto<>'COMISION',${valor},0)) gastos
        FROM pagos_periodo p JOIN negocio_operaciones o ON o.id=p.id_operacion WHERE o.anulada=0 AND o.reparto_areas IS NOT NULL GROUP BY DATE(p.fecha),${dueno('o',area)}`;
    });
    pagos.push(`SELECT DATE(p.fecha) dia,'SIN_ASIGNAR' area,NULL id_propietario,SUM(IF(o.tipo='COMPRA',p.valor,0)) compras,
      SUM(IF(o.tipo='GASTO' AND o.clase_gasto<>'COMISION',p.valor,0)) gastos FROM pagos_periodo p JOIN negocio_operaciones o ON o.id=p.id_operacion
      WHERE o.anulada=0 AND o.reparto_areas IS NULL GROUP BY DATE(p.fecha)`);
    [datos.pagos]=await conn.query(`WITH pagos_periodo AS (SELECT p.*,${acumuladoPago} acumulado FROM negocio_pagos p WHERE p.fecha>=? AND p.fecha<?) `+pagos.join(' UNION ALL '),[desde,fin]);
    const hoy=fechaColombia(),mesFin=[fin.slice(0,7),hoy.slice(0,7)].sort().at(-1);
    const [plantillas]=await conn.query('SELECT * FROM negocio_gastos_fijos WHERE inicio<=?',[mesFin]);
    const [registros]=await conn.query(`SELECT o.*,(SELECT COALESCE(SUM(valor),0) FROM negocio_pagos p WHERE p.id_operacion=o.id) pagado
      FROM negocio_operaciones o WHERE o.anulada=0 AND o.recurrente_id IS NOT NULL AND o.periodo<=?`,[mesFin]);
    const registrados=new Map(registros.map(o=>[o.recurrente_id+'|'+o.periodo,o]));
    for(const g of plantillas){
      for(let mes=g.inicio;mes<=mesFin&&(!g.fin||mes<=g.fin);){
        const op=registrados.get(g.id+'|'+mes),reparto=jsonFinanzas(op?.reparto_areas || g.reparto_areas);
        const partes=reparto?AREAS.map(area=>({area,id_propietario:reparto[area]?.id_propietario,valor:Number(reparto[area]?.gasto_fijo || 0)})):[{area:'SIN_ASIGNAR',id_propietario:null,valor:Number(op?.total ?? g.valor)}];
        for(const parte of partes){
          if(mes>=desde.slice(0,7)&&mes<=fin.slice(0,7))datos.fijos.push({...parte,id:g.id,concepto:g.concepto,periodo:mes,compartido:g.area_financiera==='COMPARTIDO'});
          const total=Number(op?.total ?? g.valor),saldo=Math.max(0,centavos(total)-centavos(op?.pagado));
          if(mes+'-'+String(g.dia).padStart(2,'0')<=hoy&&saldo>0){
            const baseB=centavos(reparto?.BARBERIA?.gasto_fijo);
            const saldoB=baseB-proporcionCentavos(centavos(op?.pagado),baseB,centavos(total));
            pendientes.push({...parte,valor:parte.area==='BARBERIA'?pesos(saldoB):parte.area==='MANICURISMO'?pesos(saldo-saldoB):pesos(saldo)});
          }
        }
        const [y,m]=mes.split('-').map(Number);mes=m===12?`${y+1}-01`:`${y}-${String(m+1).padStart(2,'0')}`;
      }
    }
    const [deudas]=await conn.query(`SELECT o.total,o.reparto_areas,o.area_financiera,o.total-COALESCE(SUM(p.valor),0) saldo
      FROM negocio_operaciones o LEFT JOIN negocio_pagos p ON p.id_operacion=o.id WHERE o.anulada=0 AND o.tipo IN ('COMPRA','GASTO') AND o.clase_gasto<>'COMISION'
      AND o.recurrente_id IS NULL AND o.fecha<? GROUP BY o.id HAVING saldo>0`,[rangoPeriodo('DIA',hoy).finExclusivo]);
    for(const d of deudas){
      const reparto=jsonFinanzas(d.reparto_areas),saldo=centavos(d.saldo);
      if(!reparto){pendientes.push({area:'SIN_ASIGNAR',id_propietario:null,valor:pesos(saldo)});continue;}
      const baseB=centavos(reparto.BARBERIA.pago_base),b=baseB-proporcionCentavos(centavos(d.total)-saldo,baseB,centavos(d.total));
      for(const area of AREAS)pendientes.push({area,id_propietario:reparto[area].id_propietario,valor:pesos(area==='BARBERIA'?b:saldo-b)});
    }
  }
  const seleccion=periodos.find(p=>p.periodo===f.periodo),resultado=calcular(f,seleccion,datos);
  resultado.porPagar=f.empleado||f.vista==='PROFESIONAL'?0:pesos(pendientes.filter(p=>pertenece(f,p)).reduce((s,p)=>s+centavos(p.valor),0));
  const entregas=await entregasPeriodo(conn,user,q,{resumen:true});
  resultado.entregasEmpleados=pesos(entregas.filter(e=>e.tipo!=='RETIRO').reduce((s,e)=>s+centavos(e.valor),0));
  resultado.retiros=pesos(entregas.filter(e=>e.tipo==='RETIRO').reduce((s,e)=>s+centavos(e.valor),0));
  resultado.flujoRegistrado=pesos(centavos(resultado.cobrosClientes)-centavos(resultado.pagosCompras)-centavos(resultado.pagosGastos)-centavos(resultado.entregasEmpleados)-centavos(resultado.retiros));
  const equipos=f.empleado?[]:personas.filter(p=>p.rol==='EMPLEADO').map(p=>({id_usuario:p.id_usuario,nombre:p.nombre,
    ...calcular({...f,vista:'PROFESIONAL',id:p.id_usuario},seleccion,{...datos,servicios:datos.servicios.filter(s=>pertenece(f,s))})})).filter(p=>p.numeroServicios);
  const scope={...datos,servicios:datos.servicios.filter(s=>pertenece(f,s)),operaciones:datos.operaciones.filter(o=>pertenece(f,o)),pagos:datos.pagos.filter(p=>pertenece(f,p)),fijos:datos.fijos.filter(g=>pertenece(f,g))};
  const propietarios=f.empleado?[]:personas.filter(p=>p.rol==='ADMIN').map(p=>({id_usuario:p.id_usuario,nombre:p.nombre,
    ...calcular({...f,vista:'PROPIETARIO',id:p.id_usuario},seleccion,scope)}));
  const fijos=datos.fijos.filter(g=>pertenece(f,g)).map(g=>({...g,valorPeriodo:prorratearMensual(g.valor,g.periodo,seleccion.desde,seleccion.hasta)})).filter(g=>g.valorPeriodo);
  const evolucion=[];
  for(let dia=seleccion.desde;dia<=seleccion.hasta;){
    const r=f.periodo==='ANIO'?rangoPeriodo('MES',dia):rangoPeriodo('DIA',dia);
    evolucion.push({fecha:dia,...calcular(f,r,datos)});
    dia=r.finExclusivo;
  }
  return {filtros:f,resultado,comparativos:periodos.map(r=>({...r,...calcular(f,r,datos)})),equipo:equipos,propietarios,
    evolucion,
    personas:f.empleado?[]:personas,titulares,fijos,
    configuracionPendiente:user.rol==='ADMIN'?AREAS.filter(a=>!titulares[a]):[],
    reglas:{zonaHoraria:'America/Bogota',semana:'Lunes a domingo',productos:'Exclusivos del propietario de su área',gastosCompartidos:'50 % barbería y 50 % manicurismo',fecha:'Fecha del cobro; las reservas pendientes no generan ingresos'}};
}

export async function leerDetallePanel(conn,user,q,{completo=false}={}){
  const f=filtrosPanel(user,q),tipo=q.tipo ?? 'SERVICIOS';
  if(!['SERVICIOS','PRODUCTOS','GASTOS'].includes(tipo)|| (f.empleado&&tipo!=='SERVICIOS'))throw new ApiError(403,'No puedes consultar ese detalle.');
  const pagina=q.pagina ?? '1';if(typeof pagina!=='string'||!/^\d{1,6}$/.test(pagina)||Number(pagina)<1)throw new ApiError(400,'Página inválida.');
  const params=[f.desde,f.finExclusivo],w=[];
  let from,fields,order;
  if(tipo==='SERVICIOS'){
    from='servicios_realizados s LEFT JOIN servicios v ON v.id_servicio=s.id_servicio LEFT JOIN usuarios u ON u.id_usuario=s.id_empleado LEFT JOIN usuarios d ON d.id_usuario=s.id_propietario';
    w.push('s.fecha_realizado>=? AND s.fecha_realizado<?');
    fields='s.*,v.nombre servicio_nombre,u.nombre profesional,d.nombre propietario';order='s.fecha_realizado DESC,s.id_servicio_realizado DESC';
    if(f.empleado||f.vista==='PROFESIONAL'){w.push('s.id_empleado=?');params.push(f.id);}
    else if(['PERSONAL','PROPIETARIO'].includes(f.vista)){w.push('s.id_propietario=?');params.push(f.id);}
    else if(AREAS.includes(f.vista)){w.push('s.area_financiera=?');params.push(f.vista);}
  }else{
    if(f.vista==='PROFESIONAL')return {items:[],total:0,pagina:1,paginas:1};
    from='negocio_operaciones o';w.push('o.fecha>=? AND o.fecha<? AND o.anulada=0');
    w.push(tipo==='PRODUCTOS'?"o.tipo IN ('VENTA','COMPRA','CONSUMO','AJUSTE')":"o.tipo='GASTO' AND o.recurrente_id IS NULL AND o.clase_gasto<>'COMISION'");
    fields='o.*';order='o.fecha DESC,o.id DESC';
    if(['PERSONAL','PROPIETARIO'].includes(f.vista)){w.push(`((${dueno('o','BARBERIA')}=? AND ${contieneArea('BARBERIA')}) OR (${dueno('o','MANICURISMO')}=? AND ${contieneArea('MANICURISMO')}))`);params.push(f.id,f.id);}
    else if(AREAS.includes(f.vista))w.push(contieneArea(f.vista));
  }
  const [[count]]=await conn.query(`SELECT COUNT(*) total FROM ${from} WHERE ${w.join(' AND ')}`,params),total=Number(count.total);
  if(completo&&total>5000)throw new ApiError(413,'Hay más de 5.000 registros. Elige un periodo más corto para el documento.');
  const paginas=Math.max(1,Math.ceil(total/20)),actual=Math.min(Number(pagina),paginas),limite=completo?5000:20;
  const [items]=await conn.query(`SELECT ${fields} FROM ${from} WHERE ${w.join(' AND ')} ORDER BY ${order} LIMIT ? OFFSET ?`,[...params,limite,completo?0:(actual-1)*20]);
  if(tipo==='SERVICIOS')for(const item of items)delete item.titulares_cobro;
  if(tipo!=='SERVICIOS')for(const o of items){
    const reparto=jsonFinanzas(o.reparto_areas);o.repartoVisible=reparto?Object.fromEntries(AREAS.filter(area=>pertenece(f,{area,id_propietario:reparto[area].id_propietario})).map(area=>[area,reparto[area]])):null;
    o.detalle=(jsonFinanzas(o.detalle)||[]).filter(d=>!o.repartoVisible||d.area_financiera==='COMPARTIDO'||Object.hasOwn(o.repartoVisible,d.area_financiera));
  }
  return {items,total,pagina:actual,paginas};
}

export async function pagosDocumento(conn,user,q){
  const f=filtrosPanel(user,q);if(f.empleado||f.vista==='PROFESIONAL')return [];
  const w=['p.fecha>=? AND p.fecha<? AND o.anulada=0',"o.tipo IN ('VENTA','COMPRA','GASTO') AND o.clase_gasto<>'COMISION'"],params=[f.desde,f.finExclusivo];
  if(['PERSONAL','PROPIETARIO'].includes(f.vista)){w.push(`((${dueno('o','BARBERIA')}=? AND ${extraer('o','BARBERIA','pago_base')}>0) OR (${dueno('o','MANICURISMO')}=? AND ${extraer('o','MANICURISMO','pago_base')}>0))`);params.push(f.id,f.id);}
  else if(AREAS.includes(f.vista))w.push(`${extraer('o',f.vista,'pago_base')}>0`);
  const [rows]=await conn.query(`SELECT p.*,${acumuladoPago} acumulado,o.tipo,o.concepto,o.total,o.reparto_areas FROM negocio_pagos p JOIN negocio_operaciones o ON o.id=p.id_operacion WHERE ${w.join(' AND ')} ORDER BY p.fecha,p.id LIMIT 5001`,params);
  if(rows.length>5000)throw new ApiError(413,'Hay más de 5.000 pagos. Elige un periodo más corto para el documento.');
  return rows.map(p=>{
    const reparto=jsonFinanzas(p.reparto_areas),total=centavos(p.valor);let valorVista=total;
    if(reparto){
      const acumulado=centavos(p.acumulado),base=centavos(reparto.BARBERIA.pago_base),baseTotal=centavos(p.total);
      const b=proporcionCentavos(acumulado,base,baseTotal)-proporcionCentavos(acumulado-total,base,baseTotal);
      valorVista=AREAS.reduce((s,area)=>s+(pertenece(f,{area,id_propietario:reparto[area].id_propietario})?(area==='BARBERIA'?b:total-b):0),0);
    }
    return {id:p.id,fecha:p.fecha,tipo:p.tipo,concepto:p.concepto,metodo:p.metodo,metodo_detalle:p.metodo_detalle,valor:pesos(valorVista)};
  }).filter(p=>p.valor);
}

export async function entregasPeriodo(conn,user,q,{resumen=false}={}){
  const f=filtrosPanel(user,q),params=[f.desde,f.finExclusivo],w=['e.fecha>=? AND e.fecha<? AND e.anulada=0'];
  if(f.empleado||f.vista==='PROFESIONAL'){w.push('e.id_persona=?');params.push(f.id);}
  else if(['PERSONAL','PROPIETARIO'].includes(f.vista)){w.push('e.id_propietario=?');params.push(f.id);}
  else if(AREAS.includes(f.vista)){w.push('e.area=?');params.push(f.vista);}
  const [rows]=await conn.query(resumen?`SELECT e.tipo,SUM(e.valor) valor FROM negocio_entregas e WHERE ${w.join(' AND ')} GROUP BY e.tipo`:`SELECT e.*,u.nombre persona FROM negocio_entregas e LEFT JOIN usuarios u ON u.id_usuario=e.id_persona WHERE ${w.join(' AND ')} ORDER BY e.fecha,e.id LIMIT 5001`,params);
  if(rows.length>5000)throw new ApiError(413,'Hay más de 5.000 entregas. Elige un periodo menor.');
  return rows;
}
