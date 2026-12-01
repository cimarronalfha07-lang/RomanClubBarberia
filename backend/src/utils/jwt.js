import "dotenv/config";
import jwt from "jsonwebtoken";
import { randomUUID } from "node:crypto";
function secret() {
  const value = process.env.JWT_SECRET;
  if (!value || value.length < 32 || /cambia_esto|secreto_dev/.test(value))
    throw new Error(
      "Configura JWT_SECRET con un secreto aleatorio de al menos 32 caracteres.",
    );
  return value;
}
export function generarToken(payload) {
  return jwt.sign({ ...payload, av: payload.av ?? 0 }, secret(), {
    algorithm: "HS256",
    expiresIn: "15m",
    issuer: "roman-club",
    audience: "roman-club-panel",
    jwtid: randomUUID(),
  });
}
export function verificarToken(token) {
  return jwt.verify(token, secret(), {
    algorithms: ["HS256"],
    issuer: "roman-club",
    audience: "roman-club-panel",
  });
}
export function opcionesCookie(refresco = false) {
  const secure = process.env.NODE_ENV === "production";
  return {
    httpOnly: true,
    secure,
    sameSite:
      process.env.COOKIE_SAME_SITE === "none" && secure ? "none" : "lax",
    path: refresco ? "/api/auth" : "/api",
    maxAge: refresco ? 30 * 24 * 60 * 60 * 1000 : 15 * 60 * 1000,
  };
}
export function leerCookie(req, nombre = "rcb_session") {
  const part = (req.headers.cookie || "")
    .split(";")
    .map((s) => s.trim())
    .find((s) => s.startsWith(nombre + "="));
  return part ? part.slice(nombre.length + 1) : "";
}

export function validarSecreto() {
  secret();
}
export function opcionesBorrarCookie(refresco = false) {
  const { maxAge, ...options } = opcionesCookie(refresco);
  return options;
}
