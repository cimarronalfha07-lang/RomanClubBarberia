import {
  crearSesionRecordada,
  borrarCookiesSesion,
} from "./sesiones.service.js";
import {
  createHmac,
  randomInt,
  randomUUID,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";
import bcrypt from "bcrypt";
import { pool } from "../config/db.js";
import { ApiError } from "../utils/ApiError.js";
import {
  normalizarEmail,
  validarPassword,
  passwordSegura,
} from "../utils/credenciales.js";
import { enviarCodigo, correoConfigurado } from "./correo.service.js";

const GENERIC =
  "Si el correo corresponde a una cuenta activa, recibirás un código. Revisa también la carpeta de spam.";
const BAD_CODE =
  "El código no es válido, venció o agotó sus intentos. Solicita uno nuevo.";
export const digest = (value) =>
  createHmac("sha256", process.env.JWT_SECRET).update(value).digest("hex");
function igual(a, b) {
  return (
    typeof a === "string" &&
    typeof b === "string" &&
    a.length === b.length &&
    timingSafeEqual(Buffer.from(a), Buffer.from(b))
  );
}
const dummyHash = bcrypt.hash("Dummy-password-Only!39", 12);

export async function limitar(scope, key, max, windowMs = 15 * 60_000) {
  const hash = digest(scope + ":" + key),
    now = Date.now();
  await pool.query(
    `INSERT INTO auth_limites (clave,intentos,expira) VALUES (?,1,?)
    ON DUPLICATE KEY UPDATE intentos=IF(expira<=?,1,intentos+1), expira=IF(expira<=?,VALUES(expira),expira)`,
    [hash, now + windowMs, now, now],
  );
  const [[row]] = await pool.query(
    "SELECT intentos FROM auth_limites WHERE clave=?",
    [hash],
  );
  if (row.intentos > max)
    throw new ApiError(
      429,
      "Demasiados intentos. Espera 15 minutos antes de volver a intentar.",
    );
  // Bounded retention without storing addresses/IPs in clear text.
  await pool.query("DELETE FROM auth_limites WHERE expira < ? LIMIT 100", [
    now - 60_000,
  ]);
}
async function iniciarSesion(res, user) {
  const usuario = {
    id: user.id_usuario,
    nombre: user.nombre,
    email: user.email,
    rol: user.rol,
  };
  await crearSesionRecordada(res, user);
  return res.json({ ok: true, usuario });
}
export function crearAuthHandlers({
  send = enviarCodigo,
  configured = correoConfigurado,
} = {}) {
  async function solicitar(user, proposito, esperarEntrega = true) {
    const now = Date.now(),
      id = randomUUID(),
      codigo = String(randomInt(100000, 1000000));
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      // Serialize requests even before the first challenge exists.
      const [[actual]] = await conn.query(
        "SELECT email,estado FROM usuarios WHERE id_usuario=? FOR UPDATE",
        [user.id_usuario],
      );
      if (
        !actual ||
        actual.estado !== "ACTIVO" ||
        actual.email.toLowerCase() !== user.email.toLowerCase()
      )
        throw new ApiError(401, "Cuenta no disponible.");
      const [[old]] = await conn.query(
        "SELECT enviado FROM auth_codigos WHERE id_usuario=? AND proposito=?",
        [user.id_usuario, proposito],
      );
      if (old && Number(old.enviado) > now - 60_000) {
        await conn.commit();
        return;
      }
      await conn.query(
        `INSERT INTO auth_codigos (id_usuario,proposito,challenge_id,codigo_hash,expira,intentos,enviado,email)
        VALUES (?,?,?,?,?,0,?,?) ON DUPLICATE KEY UPDATE challenge_id=VALUES(challenge_id),codigo_hash=VALUES(codigo_hash),
        expira=VALUES(expira),intentos=0,enviado=VALUES(enviado),email=VALUES(email),grant_hash=NULL,grant_expira=NULL`,
        [
          user.id_usuario,
          proposito,
          id,
          digest(id + ":" + codigo),
          now + 10 * 60_000,
          now,
          user.email,
        ],
      );
      await conn.commit();
    } catch (e) {
      await conn.rollback();
      throw e;
    } finally {
      conn.release();
    }
    const entregar = async () => {
      try {
        await send({ email: user.email, codigo, proposito });
      } catch (err) {
        await pool.query("DELETE FROM auth_codigos WHERE challenge_id=?", [id]);
        throw err;
      }
    };
    if (esperarEntrega) await entregar();
    else
      void entregar().catch(() =>
        console.error("No se pudo entregar un código de recuperación."),
      );
  }
  const login = async (req, res) => {
    const started = Date.now();
    const email = normalizarEmail(req.body.email),
      password = req.body.password;
    await limitar("login-ip", req.ip, 30);
    await limitar("login-email", email, 10);
    if (typeof password !== "string" || Buffer.byteLength(password) > 72)
      throw new ApiError(401, "Credenciales incorrectas.");
    const [[user]] = await pool.query(
      "SELECT * FROM usuarios WHERE email=? LIMIT 1",
      [email],
    );
    const valido = await bcrypt.compare(
      password,
      user?.password_hash || (await dummyHash),
    );
    await new Promise((r) =>
      setTimeout(r, Math.max(0, 400 - (Date.now() - started))),
    );
    if (!valido || !user || user.estado !== "ACTIVO")
      throw new ApiError(401, "Credenciales incorrectas.");
    if (!configured())
      throw new ApiError(
        503,
        "El envío de códigos por correo aún no está configurado. Contacta al administrador.",
      );
    await solicitar(user, "LOGIN");
    res.json({
      ok: true,
      requiere_codigo: true,
      cambiar_password: !passwordSegura(password),
      message: "Enviamos un código a tu correo. Vence en 10 minutos.",
    });
  };
  const recuperar = async (req, res) => {
    const start = Date.now(),
      email = normalizarEmail(req.body.email);
    await limitar("reset-ip", req.ip, 15);
    await limitar("reset-email", email, 5);
    if (!configured())
      throw new ApiError(
        503,
        "El envío de códigos por correo aún no está configurado. Contacta al administrador.",
      );
    const [[user]] = await pool.query(
      "SELECT * FROM usuarios WHERE email=? AND estado='ACTIVO' LIMIT 1",
      [email],
    );
    // Delivery failures stay generic to prevent account enumeration.
    if (user) {
      try {
        await solicitar(user, "RESET", false);
      } catch {
        console.error("No se pudo entregar un código de recuperación.");
      }
    }
    await new Promise((r) =>
      setTimeout(r, Math.max(0, 1500 - (Date.now() - start))),
    );
    res.json({ ok: true, message: GENERIC });
  };
  async function consumir(req, proposito, action) {
    const email = normalizarEmail(req.body.email);
    await limitar("code-ip", req.ip, 30);
    await limitar("code-email", email, 15);
    const codigo = req.body.codigo;
    if (typeof codigo !== "string" || !/^\d{6}$/.test(codigo))
      throw new ApiError(400, BAD_CODE);
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      const [[user]] = await conn.query(
        "SELECT * FROM usuarios WHERE email=? AND estado='ACTIVO' LIMIT 1 FOR UPDATE",
        [email],
      );
      const [[c]] = user
        ? await conn.query(
            "SELECT * FROM auth_codigos WHERE id_usuario=? AND proposito=? FOR UPDATE",
            [user.id_usuario, proposito],
          )
        : [[]];
      if (
        !c ||
        !c.codigo_hash ||
        Number(c.expira) <= Date.now() ||
        c.intentos >= 5 ||
        c.email.toLowerCase() !== email
      )
        throw new ApiError(400, BAD_CODE);
      if (!igual(c.codigo_hash, digest(c.challenge_id + ":" + codigo))) {
        await conn.query(
          "UPDATE auth_codigos SET intentos=intentos+1 WHERE id_usuario=? AND proposito=?",
          [user.id_usuario, proposito],
        );
        await conn.commit();
        throw new ApiError(400, BAD_CODE);
      }
      const result = await action(conn, user, c);
      await conn.commit();
      return result;
    } catch (e) {
      await conn.rollback();
      throw e;
    } finally {
      conn.release();
    }
  }
  const verificarLogin = async (req, res) => {
    const user = await consumir(req, "LOGIN", async (conn, user) => {
      const nueva = req.body.password;
      // Legacy passwords must be replaced before the first protected session.
      // Check the actual password again; never trust a client-side upgrade flag.
      if (
        typeof req.body.password_actual !== "string" ||
        !(await bcrypt.compare(req.body.password_actual, user.password_hash))
      )
        throw new ApiError(401, "Credenciales incorrectas.");
      if (!passwordSegura(req.body.password_actual) || nueva) {
        validarPassword(nueva);
        if (nueva === req.body.password_actual)
          throw new ApiError(400, "Elige una contraseña distinta a la actual.");
        user.password_hash = await bcrypt.hash(nueva, 12);
        user.auth_version++;
        await conn.query(
          "UPDATE usuarios SET password_hash=?,auth_version=? WHERE id_usuario=?",
          [user.password_hash, user.auth_version, user.id_usuario],
        );
      }
      await conn.query(
        "UPDATE usuarios SET email_verified_at=NOW() WHERE id_usuario=?",
        [user.id_usuario],
      );
      await conn.query("DELETE FROM auth_codigos WHERE id_usuario=?", [
        user.id_usuario,
      ]);
      return user;
    });
    await iniciarSesion(res, user);
  };
  const verificarRecuperacion = async (req, res) => {
    const token = randomBytes(32).toString("hex");
    await consumir(req, "RESET", async (conn, user) => {
      await conn.query(
        "UPDATE auth_codigos SET codigo_hash=NULL,grant_hash=?,grant_expira=? WHERE id_usuario=? AND proposito=?",
        [digest(token), Date.now() + 5 * 60_000, user.id_usuario, "RESET"],
      );
    });
    res.json({ ok: true, reset_token: token });
  };
  const cambiarRecuperada = async (req, res) => {
    const email = normalizarEmail(req.body.email);
    await limitar("reset-finish-ip", req.ip, 20);
    validarPassword(req.body.password);
    if (
      typeof req.body.reset_token !== "string" ||
      !/^[a-f0-9]{64}$/.test(req.body.reset_token)
    )
      throw new ApiError(400, BAD_CODE);
    const hash = await bcrypt.hash(req.body.password, 12),
      conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      const [[user]] = await conn.query(
        "SELECT * FROM usuarios WHERE email=? AND estado='ACTIVO' FOR UPDATE",
        [email],
      );
      const [[c]] = user
        ? await conn.query(
            "SELECT * FROM auth_codigos WHERE id_usuario=? AND proposito='RESET' FOR UPDATE",
            [user.id_usuario],
          )
        : [[]];
      if (
        !c ||
        Number(c.grant_expira) <= Date.now() ||
        !igual(c.grant_hash, digest(req.body.reset_token)) ||
        c.email.toLowerCase() !== email
      )
        throw new ApiError(400, BAD_CODE);
      if (await bcrypt.compare(req.body.password, user.password_hash))
        throw new ApiError(400, "Elige una contraseña distinta a la anterior.");
      await conn.query(
        "UPDATE usuarios SET password_hash=?,auth_version=auth_version+1,email_verified_at=NOW() WHERE id_usuario=?",
        [hash, user.id_usuario],
      );
      await conn.query("DELETE FROM auth_codigos WHERE id_usuario=?", [
        user.id_usuario,
      ]);
      await conn.commit();
      borrarCookiesSesion(res);
      res.json({
        ok: true,
        message: "Contraseña actualizada. Inicia sesión de nuevo.",
      });
    } catch (e) {
      await conn.rollback();
      throw e;
    } finally {
      conn.release();
    }
  };
  return {
    login,
    recuperar,
    verificarLogin,
    verificarRecuperacion,
    cambiarRecuperada,
  };
}
