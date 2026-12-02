import { Router } from 'express';
import { asyncHandler } from '../utils/ApiError.js';
import { authRequired } from '../middlewares/auth.middleware.js';
import {rateLimit} from 'express-rate-limit';
import {
  getEstado,
  cerrarSesionWhatsapp,
  iniciarWhatsapp,
  solicitarCodigoVinculacion,
} from '../services/whatsapp.service.js';

const router = Router();
router.use(authRequired);
router.post('/codigo',rateLimit({windowMs:15*60000,limit:6,keyGenerator:req=>String(req.user.id),standardHeaders:'draft-8',legacyHeaders:false,message:{ok:false,message:'Demasiados intentos. Espera 15 minutos.'}}),asyncHandler(async(req,res)=>{
  const codigo=await solicitarCodigoVinculacion(req.user.id,req.body.telefono);
  res.set('Cache-Control','no-store');res.json({ok:true,codigo});
}));
// Estado de conexión + QR (si falta vincular)
router.get('/estado', (req, res) => {
  res.set('Cache-Control','no-store');
  const estado = getEstado(req.user.id);
  if (!estado.error) iniciarWhatsapp(req.user.id);
  res.json({ ok: true, ...getEstado(req.user.id) });
});

// Cerrar sesión y generar nuevo QR (para vincular otro número)
router.post(
  '/reconectar',
  asyncHandler(async (req, res) => {
    await cerrarSesionWhatsapp(req.user.id);
    res.json({ ok: true, message: 'Sesión reiniciada. Escanea el nuevo QR.' });
  }),
);

export default router;
