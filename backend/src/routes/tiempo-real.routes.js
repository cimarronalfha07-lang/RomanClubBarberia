import { Router } from 'express';
import { ipKeyGenerator } from 'express-rate-limit';
import { authRequired } from '../middlewares/auth.middleware.js';
import { ApiError } from '../utils/ApiError.js';
import { TEMAS, temasPermitidos, escucharCambios } from '../services/tiempo-real.service.js';

const router = Router();
const conexiones = new Map();
export function crearCanal({ privado, latidoMs = 25_000, duracionMs = 10 * 60_000 } = {}) {
  return (req, res, next) => {
    const clave = privado ? 'user:' + req.user.id : 'ip:' + ipKeyGenerator(req.ip);
    if ((conexiones.get(clave) || 0) >= 8 || [...conexiones.values()].reduce((a,b) => a+b,0) >= 200)
      return next(new ApiError(429, 'Demasiadas conexiones abiertas. Cierra las pestañas que no uses.'));
    conexiones.set(clave, (conexiones.get(clave) || 0) + 1);
    res.status(200).set({
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-store, no-transform',
      'Connection': 'keep-alive', 'X-Accel-Buffering': 'no',
    });
    res.flushHeaders();
    let cerrado = false, validando = false;
    const enviar = (event, data) => {
      if (cerrado || res.writableEnded) return;
      // A slow reader cannot grow an unbounded response buffer.
      if (res.writableLength > 64 * 1024) return res.end();
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    };
    const quitar = escucharCambios(temas => {
      const permitidos = temasPermitidos(temas, privado ? req.user.rol : 'PUBLICO');
      if (permitidos.length) enviar('cambio', { temas: permitidos });
    });
    const latido = setInterval(() => {
      if (cerrado || validando) return;
      if (!privado) { res.write(': latido\n\n'); return; }
      validando = true;
      // Recheck expiry, account state, role and session revocation while connected.
      void authRequired(req, res, err => {
        validando = false;
        if (cerrado) return;
        if (err) { enviar('renovar', {}); res.end(); }
        else res.write(': latido\n\n');
      });
    }, latidoMs);
    const limite = setTimeout(() => { enviar('renovar', {}); res.end(); }, duracionMs);
    latido.unref?.(); limite.unref?.();
    res.once('close', () => {
      cerrado = true; quitar(); clearInterval(latido); clearTimeout(limite);
      const cantidad = (conexiones.get(clave) || 1) - 1;
      if (cantidad) conexiones.set(clave, cantidad); else conexiones.delete(clave);
    });
    enviar('conectado', { temas: temasPermitidos(TEMAS, privado ? req.user.rol : 'PUBLICO') });
  };
}
router.get('/public', crearCanal({ privado: false }));
router.get('/', authRequired, crearCanal({ privado: true }));
export default router;
