import { verificarToken, leerCookie } from "../utils/jwt.js";
import { ApiError } from "../utils/ApiError.js";
import { pool } from "../config/db.js";

// Read the current role from the database so a role change applies immediately.
export async function authRequired(req, _res, next) {
  if(!_res.headersSent)_res.set('Cache-Control','private, no-store');
  const token =
    (req.headers.authorization || "").replace(/^Bearer /, "") ||
    leerCookie(req);
  if (!token) return next(new ApiError(401, "No autenticado."));
  try {
    const payload = verificarToken(token);
    const [rows] = await pool.query(
      "SELECT id_usuario AS id, nombre, email, rol, estado, auth_version FROM usuarios WHERE id_usuario = ?",
      [payload.id],
    );
    if (
      !rows[0] ||
      rows[0].estado !== "ACTIVO" ||
      payload.av !== rows[0].auth_version
    )
      return next(new ApiError(401, "Cuenta no disponible."));
    if (payload.sid) {
      const [[s]] = await pool.query(
        "SELECT revocada,expira,inactiva_hasta,auth_version,id_usuario FROM auth_sesiones WHERE id=?",
        [payload.sid],
      );
      if (
        !s ||
        s.revocada ||
        Number(s.expira) <= Date.now() ||
        Number(s.inactiva_hasta) <= Date.now() ||
        s.auth_version !== rows[0].auth_version ||
        s.id_usuario !== rows[0].id
      )
        return next(
          new ApiError(401, "Tu sesión terminó. Inicia sesión de nuevo."),
        );
    }
    req.auth = payload;
    req.user = rows[0];
    next();
  } catch (err) {
    next(err.code ? err : new ApiError(401, "Token inválido o expirado."));
  }
}
