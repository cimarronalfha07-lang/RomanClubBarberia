import { Router } from 'express';
import { asyncHandler } from '../utils/ApiError.js';
import { authRequired } from '../middlewares/auth.middleware.js';
import {
  getEstado,
  cerrarSesionWhatsapp,
  iniciarWhatsapp,
} from '../services/whatsapp.service.js';

const router = Router();
router.use(authRequired);
// Estado de conexión + QR (si falta vincular)
router.get('/estado', (req, res) => {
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
