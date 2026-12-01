import { opcionesCookie } from "../src/utils/jwt.js";
import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import bcrypt from "bcrypt";
import { pool } from "../src/config/db.js";
import { prepararSeguridad } from "../src/config/seguridad.js";
import {
  crearAuthHandlers,
  digest,
} from "../src/services/auth-seguridad.service.js";
import { passwordSegura } from "../src/utils/credenciales.js";
import { asyncHandler } from "../src/utils/ApiError.js";
import { errorHandler } from "../src/middlewares/error.middleware.js";
import app from "../src/app.js";

test("Política de contraseña: complejidad, Unicode y límite de bcrypt", () => {
  for (const p of [
    "abc",
    "abcdefgh",
    "Abcdefgh",
    "Abcdefg1",
    "Abcd123!",
    "Clave 12!",
    "Aa1!" + "ñ".repeat(35),
  ])
    assert.equal(passwordSegura(p), p === "Abcd123!", p);
  assert.equal(passwordSegura("MiClave9!"), true);
  assert.equal(passwordSegura("ÁrbolSeguro8#"), true);
  const previous = process.env.NODE_ENV,
    site = process.env.COOKIE_SAME_SITE;
  try {
    process.env.NODE_ENV = "production";
    process.env.COOKIE_SAME_SITE = "none";
    assert.equal(opcionesCookie().secure, true);
    assert.equal(opcionesCookie().httpOnly, true);
    assert.equal(opcionesCookie().sameSite, "none");
  } finally {
    if (previous === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previous;
    if (site === undefined) delete process.env.COOKIE_SAME_SITE;
    else process.env.COOKIE_SAME_SITE = site;
  }
});

test(
  "Acceso y recuperación: correo, código único, bloqueo, expiración, sesión y revocación",
  { timeout: 120_000 },
  async () => {
    await prepararSeguridad();
    const pref = "qa-auth-" + Date.now(),
      email = pref + "@example.invalid",
      sent = [];
    const handlers = crearAuthHandlers({
      configured: () => true,
      send: async (m) => sent.push(m),
    });
    const testIp =
      "198.18." +
      Math.floor(Math.random() * 255) +
      "." +
      Math.floor(Math.random() * 254 + 1);
    const fixture = express();
    fixture.use(express.json());
    // Give this isolated test a unique limiter identity; do not touch the live browser's counters.
    fixture.use((req, _res, next) => {
      Object.defineProperty(req, "ip", { value: testIp });
      next();
    });
    for (const [route, fn] of [
      ["login", "login"],
      ["login/verificar", "verificarLogin"],
      ["recuperar", "recuperar"],
      ["recuperar/verificar", "verificarRecuperacion"],
      ["recuperar/cambiar", "cambiarRecuperada"],
    ])
      fixture.post("/api/auth/" + route, asyncHandler(handlers[fn]));
    fixture.use(app);
    fixture.use(errorHandler);
    const server = fixture.listen(0, "127.0.0.1");
    await new Promise((r) => server.once("listening", r));
    const base = `http://127.0.0.1:${server.address().port}/api`;
    const request = async (
      path,
      body,
      cookie,
      origin = "http://localhost:5173",
    ) => {
      const r = await fetch(base + path, {
        method: body ? "POST" : "GET",
        headers: {
          "Content-Type": "application/json",
          Origin: origin,
          ...(cookie ? { Cookie: cookie } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
      });
      return {
        status: r.status,
        body: await r.json(),
        cookie: r.headers.get("set-cookie"),
        headers: r.headers,
      };
    };
    let id;
    try {
      const [created] = await pool.query(
        "INSERT INTO usuarios(nombre,email,password_hash,rol) VALUES (?,?,?,?)",
        [pref, email, await bcrypt.hash("antigua123", 10), "ADMIN"],
      );
      id = created.insertId;
      assert.equal(
        (await request("/auth/login", { email, password: "incorrecta" }))
          .status,
        401,
      );
      const challenge = await request("/auth/login", {
        email: email.toUpperCase(),
        password: "antigua123",
      });
      assert.equal(challenge.status, 200);
      assert.equal(challenge.body.cambiar_password, true);
      assert.equal(challenge.body.token, undefined);
      assert.equal(challenge.cookie, null);
      assert.equal(sent.length, 1);
      assert.equal(sent[0].proposito, "LOGIN");
      await request("/auth/login", { email, password: "antigua123" });
      assert.equal(sent.length, 1, "cooldown prevents duplicate mail");
      const loginBody = {
        email,
        codigo: sent[0].codigo,
        password_actual: "antigua123",
      };
      assert.equal(
        (await request("/auth/login/verificar", loginBody)).status,
        400,
        "cannot skip legacy password upgrade",
      );
      const signed = await request("/auth/login/verificar", {
        ...loginBody,
        password: "NuevaClave8!",
      });
      assert.equal(signed.status, 200);
      assert.match(signed.cookie, /HttpOnly/);
      assert.match(signed.cookie, /SameSite=Lax/);
      assert.match(signed.cookie, /Max-Age=900/);
      const cookie = signed.cookie.split(";")[0];
      assert.equal((await request("/auth/me", undefined, cookie)).status, 200);
      assert.equal(
        (
          await request("/auth/login/verificar", {
            ...loginBody,
            password: "NuevaClave8!",
          })
        ).status,
        400,
        "code is consumed",
      );
      const [[u]] = await pool.query(
        "SELECT email_verified_at,password_hash FROM usuarios WHERE id_usuario=?",
        [id],
      );
      assert.ok(u.email_verified_at);
      assert.ok(await bcrypt.compare("NuevaClave8!", u.password_hash));
      const recovery = await request("/auth/recuperar", { email });
      const missing = await request("/auth/recuperar", {
        email: pref + "-missing@example.invalid",
      });
      assert.deepEqual(recovery.body, missing.body);
      assert.equal(recovery.status, 200);
      const code = sent.at(-1).codigo;
      assert.equal(
        (
          await request("/auth/recuperar/verificar", {
            email,
            codigo: "000000",
          })
        ).status,
        400,
      );
      const verified = await request("/auth/recuperar/verificar", {
        email,
        codigo: code,
      });
      assert.equal(verified.status, 200);
      assert.match(verified.body.reset_token, /^[a-f0-9]{64}$/);
      assert.equal(
        (await request("/auth/recuperar/verificar", { email, codigo: code }))
          .status,
        400,
      );
      const reset = {
        email,
        reset_token: verified.body.reset_token,
        password: "OtraClave9#",
      };
      assert.equal(
        (
          await request("/auth/recuperar/cambiar", {
            ...reset,
            password: "debil",
          })
        ).status,
        400,
      );
      assert.equal(
        (await request("/auth/recuperar/cambiar", reset)).status,
        200,
      );
      assert.equal(
        (await request("/auth/recuperar/cambiar", reset)).status,
        400,
      );
      assert.equal(
        (await request("/auth/me", undefined, cookie)).status,
        401,
        "previous session revoked",
      );
      // A grant from a different email cannot reset this account.
      await request("/auth/recuperar", { email });
      const secondCode = sent.at(-1).codigo;
      const grant2 = await request("/auth/recuperar/verificar", {
        email,
        codigo: secondCode,
      });
      await pool.query(
        "UPDATE auth_codigos SET grant_expira=? WHERE id_usuario=?",
        [Date.now() - 1, id],
      );
      assert.equal(
        (
          await request("/auth/recuperar/cambiar", {
            email,
            password: "NuevaOtra8!",
            reset_token: grant2.body.reset_token,
          })
        ).status,
        400,
        "expired grant",
      );
      await pool.query("DELETE FROM auth_codigos WHERE id_usuario=?", [id]);
      await request("/auth/recuperar", { email });
      const [[stored]] = await pool.query(
        "SELECT codigo_hash FROM auth_codigos WHERE id_usuario=? AND proposito='RESET'",
        [id],
      );
      assert.notEqual(stored.codigo_hash, sent.at(-1).codigo);
      assert.equal(stored.codigo_hash.length, 64);
      for (let i = 0; i < 5; i++)
        assert.equal(
          (
            await request("/auth/recuperar/verificar", {
              email,
              codigo: "000000",
            })
          ).status,
          400,
        );
      assert.equal(
        (
          await request("/auth/recuperar/verificar", {
            email,
            codigo: sent.at(-1).codigo,
          })
        ).status,
        400,
        "five failed guesses lock even correct code",
      );
      await pool.query(
        "UPDATE auth_codigos SET expira=?,intentos=0 WHERE id_usuario=?",
        [Date.now() - 1, id],
      );
      assert.equal(
        (
          await request("/auth/recuperar/verificar", {
            email,
            codigo: sent.at(-1).codigo,
          })
        ).status,
        400,
        "expired code",
      );
      // Fresh verified login; logout revokes captured session cookies.
      await pool.query("DELETE FROM auth_codigos WHERE id_usuario=?", [id]);
      await request("/auth/login", { email, password: "OtraClave9#" });
      const fresh = await request("/auth/login/verificar", {
        email,
        codigo: sent.at(-1).codigo,
        password_actual: "OtraClave9#",
      });
      assert.equal(fresh.status, 200);
      const freshCookie = fresh.cookie.split(";")[0];
      assert.equal(
        (await request("/auth/logout", {}, freshCookie, "https://evil.invalid"))
          .status,
        403,
        "CSRF origin rejected",
      );
      assert.equal(
        (await request("/auth/logout", {}, freshCookie)).status,
        200,
      );
      assert.equal(
        (await request("/auth/me", undefined, freshCookie)).status,
        401,
        "logout invalidates copied cookie",
      );
      assert.equal(
        (
          await request(
            "/auth/me",
            undefined,
            undefined,
            "https://evil.vercel.app",
          )
        ).status,
        403,
        "no wildcard Vercel trust",
      );
      // Two simultaneous requests cannot exchange the same code twice.
      await pool.query("DELETE FROM auth_limites WHERE clave=?", [
        digest("code-email:" + email),
      ]);
      await pool.query("DELETE FROM auth_codigos WHERE id_usuario=?", [id]);
      await request("/auth/login", { email, password: "OtraClave9#" });
      const concurrentBody = {
        email,
        codigo: sent.at(-1).codigo,
        password_actual: "OtraClave9#",
      };
      const concurrent = await Promise.all([
        request("/auth/login/verificar", concurrentBody),
        request("/auth/login/verificar", concurrentBody),
      ]);
      assert.deepEqual(concurrent.map((r) => r.status).sort(), [200, 400]);
      // Persistent account throttling protects requests from different IPs as well.
      await pool.query("DELETE FROM auth_limites WHERE clave=?", [
        digest("login-email:" + email),
      ]);
      for (let i = 0; i < 10; i++)
        assert.equal(
          (await request("/auth/login", { email, password: "wrong" })).status,
          401,
        );
      assert.equal(
        (await request("/auth/login", { email, password: "OtraClave9#" }))
          .status,
        429,
      );
    } finally {
      if (id) {
        await pool.query("DELETE FROM auth_sesiones WHERE id_usuario=?", [id]);
        await pool.query("DELETE FROM auth_codigos WHERE id_usuario=?", [id]);
        await pool.query("DELETE FROM usuarios WHERE id_usuario=?", [id]);
      }
      const keys = [];
      for (const scope of [
        "login-ip",
        "reset-ip",
        "code-ip",
        "reset-finish-ip",
      ])
        keys.push(digest(scope + ":" + testIp));
      for (const e of [email, pref + "-missing@example.invalid"])
        for (const scope of ["login-email", "reset-email", "code-email"])
          keys.push(digest(scope + ":" + e));
      await pool.query("DELETE FROM auth_limites WHERE clave IN (?)", [keys]);
      await new Promise((r) => server.close(r));
      await pool.end();
    }
  },
);
