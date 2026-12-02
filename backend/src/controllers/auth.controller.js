import {
  crearSesionRecordada,
  renovarSesion,
  revocarSesiones,
  borrarCookiesSesion,
} from "../services/sesiones.service.js";
import { pool } from "../config/db.js";
import { ApiError, asyncHandler } from "../utils/ApiError.js";

import { crearAuthHandlers } from "../services/auth-seguridad.service.js";
const handlers = crearAuthHandlers();
export const login = asyncHandler(handlers.login);
export const recuperar = asyncHandler(handlers.recuperar);
export const verificarLogin = asyncHandler(handlers.verificarLogin);
export const verificarRecuperacion = asyncHandler(
  handlers.verificarRecuperacion,
);
export const cambiarRecuperada = asyncHandler(handlers.cambiarRecuperada);
export const refresh = asyncHandler(renovarSesion);
export const recordar = asyncHandler(async (req, res) => {
  if (!req.auth.sid) await crearSesionRecordada(res, req.user);
  res.json({ ok: true });
});
export const logout = asyncHandler(async (req, res) => {
  if(req.auth.sid){
    await pool.query('UPDATE auth_sesiones SET revocada=? WHERE id=? AND id_usuario=?',[Date.now(),req.auth.sid,req.user.id]);
  }else{
    await pool.query(
    "UPDATE usuarios SET auth_version=auth_version+1 WHERE id_usuario=?",
    [req.user.id],
  );
    await revocarSesiones(req.user.id);
  }
  borrarCookiesSesion(res);
  res.json({ ok: true });
});

// GET /api/auth/me
export const me = asyncHandler(async (req, res) => {
  const [rows] = await pool.query(
    "SELECT id_usuario AS id, id_usuario, nombre, email, telefono, rol, estado FROM usuarios WHERE id_usuario = ? LIMIT 1",
    [req.user.id],
  );
  if (!rows[0]) throw new ApiError(404, "Usuario no encontrado.");
  res.json({ ok: true, usuario: rows[0], sesion_recordada: !!req.auth.sid });
});
