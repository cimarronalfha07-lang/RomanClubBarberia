import {
  createHmac,
  randomBytes,
  randomUUID,
  timingSafeEqual,
} from "node:crypto";
import { pool } from "../config/db.js";
import { ApiError } from "../utils/ApiError.js";
import {
  generarToken,
  leerCookie,
  opcionesCookie,
  opcionesBorrarCookie,
} from "../utils/jwt.js";

export const DURACION_RECORDADA = 30 * 24 * 60 * 60_000;
export const INACTIVIDAD = 7 * 24 * 60 * 60_000;
const GRACIA_ROTACION = 10_000;
const hash = (value) =>
  createHmac("sha256", process.env.JWT_SECRET)
    .update("remember:" + value)
    .digest("hex");
const igual = (a, b) =>
  typeof a === "string" &&
  typeof b === "string" &&
  a.length === b.length &&
  timingSafeEqual(Buffer.from(a), Buffer.from(b));
const siguiente = (id, token) => hash("rotate:" + id + ":" + token);
const invalida = () =>
  new ApiError(401, "Tu sesión terminó. Inicia sesión de nuevo.");

export function borrarCookiesSesion(res) {
  res.clearCookie("rcb_session", opcionesBorrarCookie());
  res.clearCookie("rcb_refresh", opcionesBorrarCookie(true));
}
function cookiesSesion(res, user, sesion, token) {
  res.cookie(
    "rcb_session",
    generarToken({
      id: user.id_usuario,
      av: user.auth_version,
      sid: sesion.id,
    }),
    opcionesCookie(),
  );
  res.cookie("rcb_refresh", sesion.id + "." + token, {
    ...opcionesCookie(true),
    maxAge: Math.max(
      0,
      Math.min(Number(sesion.expira), Number(sesion.inactiva_hasta)) -
        Date.now(),
    ),
  });
}

// Only a verified email can establish a remembered session.
export async function crearSesionRecordada(res, usuario) {
  const id = randomUUID(),
    token = randomBytes(32).toString("hex"),
    now = Date.now();
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [[user]] = await conn.query(
      "SELECT id_usuario,auth_version,estado,email_verified_at,email,password_hash,rol FROM usuarios WHERE id_usuario=? FOR UPDATE",
      [usuario.id_usuario ?? usuario.id],
    );
    if (
      !user ||
      user.estado !== "ACTIVO" ||
      user.auth_version !== usuario.auth_version
    )
      throw invalida();
    if (!user.email_verified_at) throw invalida();
    const sesion = {
      id,
      expira: now + DURACION_RECORDADA,
      inactiva_hasta: now + INACTIVIDAD,
    };
    await conn.query(
      `INSERT INTO auth_sesiones (id,id_usuario,auth_version,token_hash,creada,rotada,ultima_actividad,expira,inactiva_hasta)
      VALUES (?,?,?,?,?,?,?,?,?)`,
      [
        id,
        user.id_usuario,
        user.auth_version,
        hash(token),
        now,
        now,
        now,
        sesion.expira,
        sesion.inactiva_hasta,
      ],
    );
    await conn.commit();
    cookiesSesion(res, user, sesion, token);
    return true;
  } catch (e) {
    await conn.rollback();
    throw e;
  } finally {
    conn.release();
  }
}

export async function renovarSesion(req, res) {
  const raw = leerCookie(req, "rcb_refresh");
  if (!/^[a-f0-9-]{36}\.[a-f0-9]{64}$/.test(raw)) {
    borrarCookiesSesion(res);
    throw invalida();
  }
  const [id, token] = raw.split("."),
    conn = await pool.getConnection();
  let rechazo = false;
  try {
    await conn.beginTransaction();
    const [[owner]] = await conn.query(
      "SELECT id_usuario FROM auth_sesiones WHERE id=?",
      [id],
    );
    if (!owner) throw invalida();
    // All session/password operations lock the user first, then the session.
    const [[user]] = await conn.query(
      "SELECT id_usuario,auth_version,estado,email_verified_at FROM usuarios WHERE id_usuario=? FOR UPDATE",
      [owner.id_usuario],
    );
    const [[s]] = await conn.query(
      "SELECT * FROM auth_sesiones WHERE id=? FOR UPDATE",
      [id],
    );
    const now = Date.now();
    if (
      !user ||
      !s ||
      s.revocada ||
      user.estado !== "ACTIVO" ||
      !user.email_verified_at ||
      user.auth_version !== s.auth_version ||
      Number(s.expira) <= now ||
      Number(s.inactiva_hasta) <= now
    )
      throw invalida();
    let actual = token;
    if (igual(s.token_hash, hash(token))) {
      // Coalesce parallel requests from different tabs within a narrow grace interval.
      if (now - Number(s.rotada) >= GRACIA_ROTACION) {
        actual = siguiente(id, token);
        await conn.query(
          "UPDATE auth_sesiones SET anterior_hash=token_hash,anterior_hasta=?,token_hash=?,rotada=? WHERE id=?",
          [now + GRACIA_ROTACION, hash(actual), now, id],
        );
      }
    } else if (
      igual(s.anterior_hash, hash(token)) &&
      Number(s.anterior_hasta) > now
    ) {
      actual = siguiente(id, token);
      if (!igual(s.token_hash, hash(actual))) rechazo = true;
    } else {
      // Reuse detection: a retired token invalidates this device, including issued access tokens.
      rechazo = true;
    }
    if (rechazo) {
      await conn.query("UPDATE auth_sesiones SET revocada=? WHERE id=?", [
        now,
        id,
      ]);
      await conn.commit();
      throw invalida();
    }
    s.inactiva_hasta = Math.min(Number(s.expira), now + INACTIVIDAD);
    await conn.query(
      "UPDATE auth_sesiones SET ultima_actividad=?,inactiva_hasta=? WHERE id=?",
      [now, s.inactiva_hasta, id],
    );
    await conn.commit();
    cookiesSesion(res, user, s, actual);
    return res.json({ ok: true });
  } catch (e) {
    await conn.rollback();
    if (e.statusCode === 401) borrarCookiesSesion(res);
    throw e;
  } finally {
    conn.release();
  }
}

export async function revocarSesiones(id) {
  await pool.query(
    "UPDATE auth_sesiones SET revocada=? WHERE id_usuario=? AND revocada IS NULL",
    [Date.now(), id],
  );
}
