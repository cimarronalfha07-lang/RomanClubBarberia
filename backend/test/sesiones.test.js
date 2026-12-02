import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import { pool } from "../src/config/db.js";
import { prepararSeguridad } from "../src/config/seguridad.js";
import {
  crearSesionRecordada,
  DURACION_RECORDADA,
  INACTIVIDAD,
} from "../src/services/sesiones.service.js";
import { generarToken, verificarToken } from "../src/utils/jwt.js";
import { asyncHandler } from "../src/utils/ApiError.js";
import { errorHandler } from "../src/middlewares/error.middleware.js";
import app from "../src/app.js";

const cookieValue = (cookies, name) =>
  cookies.find((c) => c.startsWith(name + "="))?.split(";")[0];
test(
  "Sesiones recordadas: restauración, rotación concurrente, robo, caducidad, CSRF y cierre",
  { timeout: 60_000 },
  async () => {
    await prepararSeguridad();
    const pref = "qa-session-" + Date.now();
    let id;
    const fixture = express();
    fixture.use(express.json());
    // Test-only issuance stands in for successful MFA. Never mounted on the live server.
    fixture.post(
      "/fixture-session",
      asyncHandler(async (_req, res) => {
        const [[u]] = await pool.query(
          "SELECT id_usuario,auth_version FROM usuarios WHERE id_usuario=?",
          [id],
        );
        await crearSesionRecordada(res, u);
        res.json({ ok: true });
      }),
    );
    fixture.use(app);
    fixture.use(errorHandler);
    const server = fixture.listen(0, "127.0.0.1");
    await new Promise((r) => server.once("listening", r));
    const base = `http://127.0.0.1:${server.address().port}`;
    const call = async (
      path,
      cookie,
      method = "GET",
      origin = "http://localhost:5173",
      token,
    ) => {
      const r = await fetch(base + path, {
        method,
        headers: {
          ...(cookie ? { Cookie: cookie } : {}),
          ...(origin ? { Origin: origin } : {}),
          ...(token ? { Authorization: "Bearer " + token } : {}),
        },
      });
      return {
        status: r.status,
        body: await r.json(),
        cookies: r.headers.getSetCookie(),
      };
    };
    const issue = () => call("/fixture-session", undefined, "POST");
    const refresh = (c) => call("/api/auth/refresh", c, "POST");
    try {
      const [made] = await pool.query(
        "INSERT INTO usuarios(nombre,email,password_hash,rol,email_verified_at) VALUES (?,?,?,?,NOW())",
        [pref, pref + "@example.invalid", "test-only", "ADMIN"],
      );
      id = made.insertId;
      const initial = await issue();
      assert.equal(initial.status, 200);
      const access = cookieValue(initial.cookies, "rcb_session"),
        remember = cookieValue(initial.cookies, "rcb_refresh");
      assert.ok(access);
      assert.ok(remember);
      assert.match(
        initial.cookies.find((c) => c.startsWith("rcb_session=")),
        /Max-Age=900/,
      );
      const rememberedHeader = initial.cookies.find((c) =>
        c.startsWith("rcb_refresh="),
      );
      assert.match(rememberedHeader, /HttpOnly/);
      assert.match(rememberedHeader, /Path=\/api\/auth/);
      assert.match(rememberedHeader, /SameSite=Lax/);
      assert.equal((await call("/api/auth/me", access)).status, 200);
      const payload = verificarToken(access.slice("rcb_session=".length));
      assert.equal(payload.exp - payload.iat, 900);
      const family = remember.slice("rcb_refresh=".length).split(".")[0];
      const [[stored]] = await pool.query(
        "SELECT * FROM auth_sesiones WHERE id=?",
        [family],
      );
      assert.equal(
        Number(stored.expira) - Number(stored.creada),
        DURACION_RECORDADA,
      );
      assert.equal(
        Number(stored.inactiva_hasta) - Number(stored.creada),
        INACTIVIDAD,
      );
      assert.equal(stored.token_hash.length, 64);
      assert.notEqual(stored.token_hash, remember.split(".")[1]);
      // An expired short access token can be replaced using only the persisted cookie.
      await pool.query("UPDATE auth_sesiones SET rotada=? WHERE id=?", [
        Date.now() - 20_000,
        family,
      ]);
      const renewed = await refresh(remember);
      assert.equal(renewed.status, 200);
      const freshRemember = cookieValue(renewed.cookies, "rcb_refresh"),
        freshAccess = cookieValue(renewed.cookies, "rcb_session");
      assert.notEqual(remember, freshRemember);
      assert.equal((await call("/api/auth/me", freshAccess)).status, 200);
      const concurrent = await Promise.all([
        refresh(remember),
        refresh(freshRemember),
        refresh(remember),
      ]);
      assert.deepEqual(
        concurrent.map((r) => r.status),
        [200, 200, 200],
      );
      assert.ok(
        concurrent.every(
          (r) => cookieValue(r.cookies, "rcb_refresh") === freshRemember,
        ),
        "parallel tabs get the same successor",
      );
      assert.equal(
        (
          await call(
            "/api/auth/refresh",
            freshRemember,
            "POST",
            "https://evil.invalid",
          )
        ).status,
        403,
      );
      assert.equal(
        (await call("/api/auth/refresh", freshRemember, "POST", "")).status,
        403,
        "refresh cookie alone requires trusted Origin",
      );
      const bypass = await fetch(base + "/api/auth/refresh", {
        method: "POST",
        headers: { Cookie: freshRemember, Authorization: "invalid" },
      });
      assert.equal(
        bypass.status,
        403,
        "an arbitrary Authorization header cannot bypass cookie CSRF protection",
      );
      // A separate device must survive revocation of a stolen token family.
      const other = await issue(),
        otherAccess = cookieValue(other.cookies, "rcb_session"),
        otherRemember = cookieValue(other.cookies, "rcb_refresh");
      await pool.query("UPDATE auth_sesiones SET anterior_hasta=? WHERE id=?", [
        Date.now() - 1,
        family,
      ]);
      const replay = await refresh(remember);
      assert.equal(replay.status, 401);
      assert.equal(
        (await call("/api/auth/me", freshAccess)).status,
        401,
        "revoked device access tokens stop immediately",
      );
      assert.equal(
        (await refresh(freshRemember)).status,
        401,
        "the stolen family cannot continue",
      );
      assert.ok(replay.cookies.some((c) => c.startsWith("rcb_refresh=;")));
      assert.ok(replay.cookies.some((c) => c.startsWith("rcb_session=;")));
      assert.equal(
        (await call("/api/auth/me", otherAccess)).status,
        200,
        "another device remains valid",
      );
      assert.equal((await refresh(otherRemember)).status, 200);
      // Upgrade the user's already verified pre-change login, with no extra password/code.
      const legacy = generarToken({ id, av: 0 });
      const upgrade = await call(
        "/api/auth/recordar",
        undefined,
        "POST",
        "http://localhost:5173",
        legacy,
      );
      assert.equal(upgrade.status, 200);
      assert.ok(cookieValue(upgrade.cookies, "rcb_refresh"));
      const upgradeAccess = cookieValue(upgrade.cookies, "rcb_session");
      const idempotent = await call(
        "/api/auth/recordar",
        upgradeAccess,
        "POST",
      );
      assert.equal(idempotent.status, 200);
      assert.equal(idempotent.cookies.length, 0);
      const loggedOut = await call("/api/auth/logout", otherAccess, "POST");
      assert.equal(loggedOut.status, 200);
      assert.equal((await refresh(otherRemember)).status,401,'logout revokes this device');
      assert.equal((await call('/api/auth/me',otherAccess)).status,401);
      assert.equal(
        (await refresh(cookieValue(upgrade.cookies, "rcb_refresh"))).status,
        200,
        "logout on one device preserves another verified device",
      );
      assert.equal((await call("/api/auth/me", upgradeAccess)).status, 200);
      const inactive = await issue(),
        inactiveRemember = cookieValue(inactive.cookies, "rcb_refresh"),
        inactiveAccess = cookieValue(inactive.cookies, "rcb_session");
      const inactiveId = inactiveRemember
        .slice("rcb_refresh=".length)
        .split(".")[0];
      await pool.query("UPDATE auth_sesiones SET inactiva_hasta=? WHERE id=?", [
        Date.now() - 1,
        inactiveId,
      ]);
      assert.equal(
        (await refresh(inactiveRemember)).status,
        401,
        "seven-day inactivity enforced by server",
      );
      assert.equal((await call("/api/auth/me", inactiveAccess)).status, 401);
      const absolute = await issue(),
        absoluteRemember = cookieValue(absolute.cookies, "rcb_refresh");
      const absoluteId = absoluteRemember
        .slice("rcb_refresh=".length)
        .split(".")[0];
      await pool.query("UPDATE auth_sesiones SET expira=? WHERE id=?", [
        Date.now() - 1,
        absoluteId,
      ]);
      assert.equal(
        (await refresh(absoluteRemember)).status,
        401,
        "absolute lifetime cannot be extended",
      );
      const changed = await issue(),
        changedRemember = cookieValue(changed.cookies, "rcb_refresh");
      await pool.query(
        "UPDATE usuarios SET auth_version=auth_version+1 WHERE id_usuario=?",
        [id],
      );
      assert.equal(
        (await refresh(changedRemember)).status,
        401,
        "password/email changes invalidate remembered logins",
      );
      const disabled = await issue(),
        disabledRemember = cookieValue(disabled.cookies, "rcb_refresh");
      await pool.query(
        "UPDATE usuarios SET estado='INACTIVO',auth_version=auth_version+1 WHERE id_usuario=?",
        [id],
      );
      assert.equal(
        (await refresh(disabledRemember)).status,
        401,
        "inactive account cannot renew",
      );
      assert.equal((await refresh(undefined)).status, 401);
    } finally {
      if (id) {
        await pool.query("DELETE FROM auth_sesiones WHERE id_usuario=?", [id]);
        await pool.query("DELETE FROM usuarios WHERE id_usuario=?", [id]);
      }
      await new Promise((r) => server.close(r));
      await pool.end();
    }
  },
);
