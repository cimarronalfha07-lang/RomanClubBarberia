import {pool} from '../config/db.js';
import {ApiError,asyncHandler} from '../utils/ApiError.js';
import {AREAS,leerTitulares} from '../services/propietarios.service.js';
import {auditar} from '../services/auditoria-financiera.service.js';
import {leerPanel,leerDetallePanel,pagosDocumento,entregasPeriodo} from '../services/panel-financiero.service.js';

export const titulares=asyncHandler(async(_req,res)=>{
  const [administradores]=await pool.query("SELECT id_usuario,nombre,email FROM usuarios WHERE rol='ADMIN' AND estado='ACTIVO' ORDER BY nombre");
  res.json({ok:true,data:{titulares:await leerTitulares(pool),administradores}});
});
export const guardarTitulares=asyncHandler(async(req,res)=>{
  const valores=AREAS.map(area=>req.body[area]);
  if(valores.some(v=>v!==null&&(!Number.isSafeInteger(v)||v<1)))throw new ApiError(400,'Selecciona un administrador activo para cada área o déjala pendiente.');
  const c=await pool.getConnection();
  try{
    await c.beginTransaction();
    const anterior=await leerTitulares(c);
    const ids=[...new Set(valores.filter(Boolean))].sort((a,b)=>a-b);
    if(ids.length){const [usuarios]=await c.query("SELECT id_usuario FROM usuarios WHERE id_usuario IN (?) AND rol='ADMIN' AND estado='ACTIVO' ORDER BY id_usuario FOR UPDATE",[ids]);if(usuarios.length!==ids.length)throw new ApiError(400,'Los propietarios deben ser administradores activos.');}
    for(let n=0;n<AREAS.length;n++){
      if(valores[n]===null)await c.query('DELETE FROM negocio_propietarios WHERE area=?',[AREAS[n]]);
      else await c.query('INSERT INTO negocio_propietarios(area,id_usuario) VALUES (?,?) ON DUPLICATE KEY UPDATE id_usuario=VALUES(id_usuario)',[AREAS[n],valores[n]]);
    }
    await auditar(c,req.user.id,'PROPIETARIOS','areas',anterior,req.body);
    await c.commit();res.json({ok:true});
  }catch(e){await c.rollback();throw e;}finally{c.release();}
});
const consulta=fn=>asyncHandler(async(req,res)=>{
  const c=await pool.getConnection();
  try{await c.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ');await c.beginTransaction();const data=await fn(c,req);await c.commit();res.json({ok:true,data});}
  catch(e){await c.rollback();throw e;}finally{c.release();}
});
export const panel=consulta((c,req)=>leerPanel(c,req.user,req.query));
export const detalle=consulta((c,req)=>leerDetallePanel(c,req.user,req.query));
export const documento=consulta(async(c,req)=>{
  const data=await leerPanel(c,req.user,req.query);
  const servicios=await leerDetallePanel(c,req.user,{...req.query,tipo:'SERVICIOS'},{completo:true});
  const operaciones=[];
  if(req.user.rol==='ADMIN'&&req.query.vista!=='PROFESIONAL')for(const tipo of ['PRODUCTOS','GASTOS']){
    const rows=await leerDetallePanel(c,req.user,{...req.query,tipo},{completo:true});operaciones.push(...rows.items);
  }
  return {...data,servicios:servicios.items,operaciones,entregas:await entregasPeriodo(c,req.user,req.query),pagos:await pagosDocumento(c,req.user,req.query)};
});
