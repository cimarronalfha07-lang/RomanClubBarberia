import {pool} from '../config/db.js';
import {ApiError,asyncHandler} from '../utils/ApiError.js';
import {areaFinanciera,leerTitulares,centavos,pesos} from '../services/propietarios.service.js';
import {numero} from '../services/finanzas.service.js';
import {resolverMetodo} from '../services/metodos-pago.service.js';
import {auditar} from '../services/auditoria-financiera.service.js';

export const consultar=asyncHandler(async(req,res)=>{
  const admin=req.user.rol==='ADMIN',id=admin?Number(req.query.persona||req.user.id):req.user.id;
  if(!Number.isSafeInteger(id)||id<1)throw new ApiError(400,'Selecciona una persona válida.');
  if(!admin&&req.query.persona&&Number(req.query.persona)!==id)throw new ApiError(403,'Solo puedes ver tus pagos.');
  const pagina=Number(req.query.pagina||1);if(!Number.isSafeInteger(pagina)||pagina<1||pagina>100000)throw new ApiError(400,'Página inválida.');
  const c=await pool.getConnection();
  try{
    await c.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ');await c.beginTransaction();
    const [ganado]=await c.query('SELECT area_financiera area,COALESCE(SUM(comision),0) ganado FROM servicios_realizados WHERE id_empleado=? GROUP BY area_financiera',[id]);
    const [entregado]=await c.query("SELECT area,SUM(IF(tipo<>'RETIRO',valor,0)) pagado,SUM(IF(tipo='RETIRO',valor,0)) retirado FROM negocio_entregas WHERE id_persona=? AND anulada=0 GROUP BY area",[id]);
    const [[count]]=await c.query('SELECT COUNT(*) total FROM negocio_entregas WHERE id_persona=?',[id]);
    const [historial]=await c.query('SELECT e.*,u.nombre registrado_por FROM negocio_entregas e LEFT JOIN usuarios u ON u.id_usuario=e.id_registro WHERE e.id_persona=? ORDER BY e.fecha DESC,e.id DESC LIMIT 20 OFFSET ?',[id,(pagina-1)*20]);
    await c.commit();
    const saldos=['BARBERIA','MANICURISMO'].map(area=>{
      const g=centavos(ganado.find(g=>g.area===area)?.ganado),p=entregado.find(p=>p.area===area),pagado=centavos(p?.pagado);
      return {area,ganado:pesos(g),pagado:pesos(pagado),pendiente:pesos(Math.max(0,g-pagado)),anticipoDisponible:pesos(Math.max(0,pagado-g)),retirado:Number(p?.retirado||0)};
    });
    res.json({ok:true,data:{persona:id,saldos,historial,total:Number(count.total),pagina,paginas:Math.max(1,Math.ceil(count.total/20))}});
  }catch(e){await c.rollback();throw e;}finally{c.release();}
});
export const registrar=asyncHandler(async(req,res)=>{
  const b=req.body,area=areaFinanciera(b.area,false),id=Number(b.persona),tipo=b.tipo;
  if(!['PAGO_EMPLEADO','ANTICIPO','RETIRO'].includes(tipo)||!Number.isSafeInteger(id)||id<1||! /^[\w-]{8,100}$/.test(b.clave||''))throw new ApiError(400,'Movimiento inválido.');
  const valor=numero(b.valor,'Importe',false),concepto=String(b.concepto||'').trim();
  if(!concepto||concepto.length>200)throw new ApiError(400,'Escribe un concepto de hasta 200 caracteres.');
  const c=await pool.getConnection();
  try{
    await c.query('SET TRANSACTION ISOLATION LEVEL READ COMMITTED');await c.beginTransaction();
    const [[persona]]=await c.query('SELECT rol,estado FROM usuarios WHERE id_usuario=? FOR UPDATE',[id]);
    if(!persona||(tipo!=='PAGO_EMPLEADO'&&persona.estado!=='ACTIVO'))throw new ApiError(400,'Persona inactiva o inexistente.');
    const titulares=await leerTitulares(c),titular=titulares[area]?.id_propietario;
    if(!titular)throw new ApiError(400,'Configura primero el propietario del área.');
    // Both owners may read everything; each authorizes deliveries of their own area.
    if(titular!==req.user.id)throw new ApiError(403,'Solo el propietario del área puede registrar sus pagos y retiros.');
    if(tipo==='RETIRO'?(id!==titular||persona.rol!=='ADMIN'):persona.rol!=='EMPLEADO')throw new ApiError(400,'Selecciona el destinatario correspondiente al movimiento.');
    const [[prev]]=await c.query('SELECT id FROM negocio_entregas WHERE clave=?',[b.clave]);
    if(prev)throw new ApiError(409,'Esta entrega ya fue registrada.');
    if(tipo!=='RETIRO'){
      if(tipo==='ANTICIPO'){
        const [[perfil]]=await c.query('SELECT especialidad FROM empleados_perfiles WHERE id_usuario=?',[id]);
        if((area==='BARBERIA'?'BARBERO':'MANICURISTA')!==perfil?.especialidad)throw new ApiError(400,'El anticipo debe pertenecer al área donde trabaja el profesional.');
      }
      const [[g]]=await c.query('SELECT COALESCE(SUM(comision),0) valor FROM servicios_realizados WHERE id_empleado=? AND area_financiera=?',[id,area]);
      const [[p]]=await c.query("SELECT COALESCE(SUM(valor),0) valor FROM negocio_entregas WHERE id_persona=? AND area=? AND tipo<>'RETIRO' AND anulada=0",[id,area]);
      if(tipo==='PAGO_EMPLEADO'&&centavos(valor)>centavos(g.valor)-centavos(p.valor))throw new ApiError(400,'El pago supera lo pendiente. Usa Anticipo si entregarás dinero por servicios futuros.');
    }
    const metodo=await resolverMetodo(c,b.metodo);
    const [r]=await c.query('INSERT INTO negocio_entregas(clave,tipo,area,id_persona,id_propietario,id_registro,valor,concepto,metodo,metodo_detalle) VALUES (?,?,?,?,?,?,?,?,?,?)',[b.clave,tipo,area,id,titular,req.user.id,valor,concepto,metodo.codigo,JSON.stringify(metodo)]);
    await auditar(c,req.user.id,'ENTREGA',r.insertId,null,{tipo,area,persona:id,valor,concepto});
    await c.commit();res.status(201).json({ok:true,id:r.insertId});
  }catch(e){await c.rollback();if(e.code==='ER_DUP_ENTRY')throw new ApiError(409,'Entrega ya registrada.');throw e;}finally{c.release();}
});
export const anular=asyncHandler(async(req,res)=>{
  const motivo=String(req.body.motivo||'').trim();if(motivo.length<5||motivo.length>200)throw new ApiError(400,'Explica el motivo de anulación (5 a 200 caracteres).');
  const c=await pool.getConnection();try{
    await c.beginTransaction();
    const [[e]]=await c.query('SELECT * FROM negocio_entregas WHERE id=? AND id_propietario=? AND anulada=0 FOR UPDATE',[req.params.id,req.user.id]);
    if(!e)throw new ApiError(404,'Entrega inexistente, anulada o de otro propietario.');
    await c.query('UPDATE negocio_entregas SET anulada=1,motivo_anulacion=?,anulada_por=?,anulada_fecha=CURRENT_TIMESTAMP WHERE id=?',[motivo,req.user.id,e.id]);
    await auditar(c,req.user.id,'ANULAR_ENTREGA',e.id,{tipo:e.tipo,area:e.area,persona:e.id_persona,valor:e.valor},{motivo});
    await c.commit();res.json({ok:true});
  }catch(e){await c.rollback();throw e;}finally{c.release();}
});
export const auditoria=asyncHandler(async(req,res)=>{
 const pagina=Number(req.query.pagina||1);if(!Number.isSafeInteger(pagina)||pagina<1||pagina>100000)throw new ApiError(400,'Página inválida.');
 const [rows]=await pool.query('SELECT a.*,u.nombre responsable FROM negocio_auditoria a LEFT JOIN usuarios u ON u.id_usuario=a.id_usuario ORDER BY a.id DESC LIMIT 21 OFFSET ?',[(pagina-1)*20]);
 res.json({ok:true,data:{historial:rows.slice(0,20),siguiente:rows.length>20,pagina}});
});
