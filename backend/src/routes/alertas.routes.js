import { Router } from 'express';
import { pool } from '../config/db.js';
import { authRequired } from '../middlewares/auth.middleware.js';
import { ApiError, asyncHandler } from '../utils/ApiError.js';

const router=Router();
router.use(authRequired);
const permiso = "id_usuario=? AND (solo_admin=0 OR ?='ADMIN')";
const pendiente = 'leida_utc IS NULL AND resuelta_utc IS NULL AND (caduca_utc IS NULL OR caduca_utc>UTC_TIMESTAMP(3))';
const contar = async (conn,user) => {
  const [[r]]=await conn.query(`SELECT COUNT(*) total FROM alertas_panel WHERE ${permiso} AND ${pendiente}`,[user.id,user.rol]);
  return Number(r.total);
};
router.get('/contador',asyncHandler(async(req,res)=>res.json({ok:true,data:{sin_leer:await contar(pool,req.user)}})));
router.get('/',asyncHandler(async(req,res)=>{
  const categoria=req.query.categoria ?? 'TODAS', estado=req.query.estado ?? 'NO_LEIDAS', pagina=req.query.pagina ?? '1';
  if(!['TODAS','CITAS','PRODUCTOS','WHATSAPP','GASTOS','SISTEMA'].includes(categoria) ||
    !['TODAS','NO_LEIDAS'].includes(estado) || typeof pagina!=='string' || !/^[1-9]\d{0,5}$/.test(pagina))
    throw new ApiError(400,'Selecciona filtros válidos para las notificaciones.');
  const w=[permiso], p=[req.user.id,req.user.rol];
  if(categoria!=='TODAS'){w.push('categoria=?');p.push(categoria);}
  if(estado==='NO_LEIDAS')w.push(pendiente);
  const conn=await pool.getConnection();
  try{
    await conn.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ');await conn.beginTransaction();
    const [[n]]=await conn.query(`SELECT COUNT(*) total FROM alertas_panel WHERE ${w.join(' AND ')}`,p);
    const paginas=Math.max(1,Math.ceil(Number(n.total)/20)), actual=Math.min(Number(pagina),paginas);
    const orden=estado==='NO_LEIDAS' ? "FIELD(prioridad,'CRITICA','AVISO','INFO'),creada_utc DESC,id DESC" : 'creada_utc DESC,id DESC';
    const [items]=await conn.query(`SELECT id,categoria,tipo,prioridad,titulo,mensaje,url,creada_utc,leida_utc,
      IF(resuelta_utc IS NOT NULL OR (caduca_utc IS NOT NULL AND caduca_utc<=UTC_TIMESTAMP(3)),1,0) AS resuelta
      FROM alertas_panel WHERE ${w.join(' AND ')} ORDER BY ${orden} LIMIT 20 OFFSET ?`,[...p,(actual-1)*20]);
    const sin_leer=await contar(conn,req.user);await conn.commit();
    res.json({ok:true,data:{items,total:Number(n.total),pagina:actual,paginas,sin_leer}});
  }catch(e){await conn.rollback();throw e;}finally{conn.release();}
}));
router.put('/leidas',asyncHandler(async(req,res)=>{
  await pool.query(`UPDATE alertas_panel SET leida_utc=UTC_TIMESTAMP(3) WHERE ${permiso} AND leida_utc IS NULL`,[req.user.id,req.user.rol]);
  res.json({ok:true});
}));
router.put('/:id/leida',asyncHandler(async(req,res)=>{
  if(!/^[1-9]\d*$/.test(req.params.id) || !Number.isSafeInteger(Number(req.params.id)))throw new ApiError(400,'Notificación inválida.');
  const [[a]]=await pool.query(`SELECT id FROM alertas_panel WHERE id=? AND ${permiso}`,[req.params.id,req.user.id,req.user.rol]);
  if(!a)throw new ApiError(404,'Notificación no encontrada.');
  await pool.query(`UPDATE alertas_panel SET leida_utc=COALESCE(leida_utc,UTC_TIMESTAMP(3)) WHERE id=? AND ${permiso}`,[a.id,req.user.id,req.user.rol]);
  res.json({ok:true});
}));
export default router;
