import { digest } from '../src/services/auth-seguridad.service.js';
import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import sharp from "sharp";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readFile, unlink, readdir, rmdir } from "node:fs/promises";
import { pool } from "../src/config/db.js";
import { prepararSeguridad } from "../src/config/seguridad.js";
import { prepararNotificaciones } from "../src/config/notificaciones.js";
import { prepararFinanzas } from "../src/config/finanzas.js";
import { validarEntornoSeguro } from "../src/config/entorno-seguro.js";
import { generarToken } from "../src/utils/jwt.js";
import { uploadImage } from "../src/middlewares/upload.middleware.js";
import { authRequired } from "../src/middlewares/auth.middleware.js";
import { adminOnly } from "../src/middlewares/role.middleware.js";
import { errorHandler } from "../src/middlewares/error.middleware.js";
import app from "../src/app.js";

test("Producción exige HTTPS, almacenamiento y cuenta MySQL propia; el correo pendiente no bloquea la web pública", () => {
  const valid = {
    NODE_ENV: "production",
    FRONTEND_URL: "https://roman.example",
    DB_USER: "roman_app",
    DB_PASSWORD: "test-secret",
    SMTP_HOST: "smtp.example",
    SMTP_USER: "test@example.invalid",
    SMTP_PASSWORD: "test-secret",
    SMTP_FROM: "test@example.invalid",
    UPLOADS_PATH:path.resolve('qa-data/uploads'),
    WHATSAPP_AUTH_PATH:path.resolve('qa-data/whatsapp'),
  };
  assert.doesNotThrow(() => validarEntornoSeguro(valid));
  for (const patch of [
    { FRONTEND_URL: "http://roman.example" },
    { FRONTEND_URL: "https://*.example" },
    { FRONTEND_URL: "https://roman.example/private" },
    { FRONTEND_URL: "" },
    { DB_USER: "root" },
    { DB_PASSWORD: "" },
    { TRUST_PROXY_HOPS: "true" },
    { TRUST_PROXY_HOPS: "-1" },
    { UPLOADS_PATH: '' },
    { WHATSAPP_AUTH_PATH: valid.UPLOADS_PATH },
    { BACKUP_KEY_FILE: path.join(valid.UPLOADS_PATH,'private.key') },
    { RAILWAY_PROJECT_ID: 'qa', RAILWAY_VOLUME_MOUNT_PATH: '' },
    { RAILWAY_PROJECT_ID: 'qa', RAILWAY_VOLUME_MOUNT_PATH: path.resolve('another-volume') },
    { COOKIE_SAME_SITE:'invalid' },
  ])
    assert.throws(() => validarEntornoSeguro({ ...valid, ...patch }));
  assert.doesNotThrow(() =>
    validarEntornoSeguro({ NODE_ENV: "development", DB_USER: "root" }),
  );
  assert.doesNotThrow(()=>validarEntornoSeguro({...valid,EMAIL_PROVIDER:'resend',RESEND_API_KEY:'test-only',EMAIL_FROM:'access@example.invalid',SMTP_PASSWORD:''}));
  assert.doesNotThrow(()=>validarEntornoSeguro({...valid,SMTP_PASSWORD:''}));
  assert.doesNotThrow(()=>validarEntornoSeguro({...valid,EMAIL_PROVIDER:'resend',RESEND_API_KEY:'',EMAIL_FROM:'access@example.invalid'}));
});

test(
  "Privacidad pública, reservas sin alterar clientes, imágenes reales, límites y permisos",
  { timeout: 90_000 },
  async () => {
    await prepararSeguridad();
    await prepararNotificaciones();
    await prepararFinanzas();
    const pref = "qa-safe-" + Date.now(),
      sub = "qa-safe-" + Date.now();
    const root = path.resolve(
      path.dirname(fileURLToPath(import.meta.url)),
      "../src/uploads",
    );
    const directory = path.resolve(root, sub);
    assert.ok(directory.startsWith(root + path.sep));
    const fixture = express();
    const upload = uploadImage(sub);
    fixture.post(
      "/fixture-upload",
      authRequired,
      adminOnly,
      upload.single("imagen"),
      (req, res) => res.json({ ok: true, filename: req.file?.filename }),
    );
    fixture.post(
      "/fixture-reject",
      authRequired,
      adminOnly,
      upload.single("imagen"),
      (_req, res) => res.status(400).json({ ok: false }),
    );
    fixture.use((req, _res, next) => {
      Object.defineProperty(req, "ip", { value: "198.19.20.30" });
      next();
    });
    fixture.use(app);
    fixture.use(errorHandler);
    const server = fixture.listen(0, "127.0.0.1");
    await new Promise((r) => server.once("listening", r));
    const base = `http://127.0.0.1:${server.address().port}`;
    const users = [],
      citas = [];
    let cliente, servicio;
    const request = async (
      url,
      { token, method = "GET", body, headers = {} } = {},
    ) => {
      const res = await fetch(base + url, {
        method,
        headers: {
          ...(token ? { Authorization: "Bearer " + token } : {}),
          ...(body && !(body instanceof FormData)
            ? { "Content-Type": "application/json" }
            : {}),
          ...headers,
        },
        body:
          body instanceof FormData
            ? body
            : body
              ? JSON.stringify(body)
              : undefined,
      });
      return {
        status: res.status,
        body: await res.json(),
        headers: res.headers,
      };
    };
    const fileForm = (buffer, type = "image/png", name = "file.png") => {
      const form = new FormData();
      form.append("imagen", new Blob([buffer], { type }), name);
      return form;
    };
    try {
      for (const rol of ["ADMIN", "EMPLEADO"]) {
        const [u] = await pool.query(
          "INSERT INTO usuarios(nombre,email,password_hash,rol) VALUES (?,?,?,?)",
          [pref, pref + rol + "@example.invalid", "test-only", rol],
        );
        users.push(u.insertId);
      }
      await pool.query('INSERT INTO negocio_comisiones(id_usuario,porcentaje) VALUES (?,50)',[users[1]]);
      const [admin, employee] = users.map((id) => generarToken({ id }));
      for (const endpoint of [
        "/api/usuarios",
        "/api/clientes",
        "/api/citas",
        "/api/finanzas",
        "/api/inventario",
        "/api/whatsapp/estado",
      ])
        assert.equal((await request(endpoint)).status, 401, endpoint);
      assert.equal(
        (await request("/api/usuarios", { token: employee })).status,
        403,
      );
      const [c] = await pool.query(
        "INSERT INTO clientes(documento,nombre,telefono) VALUES (?,?,?)",
        [pref, "Nombre privado", "0000000000"],
      );
      cliente = c.insertId;
      assert.equal(
        (await request("/api/citas/disponibilidad?id_empleado[x]=1")).status,
        400,
      );
      assert.equal(
        (
          await request(
            "/api/citas/disponibilidad?id_empleado=1&desde=2026-02-30",
          )
        ).status,
        400,
      );
      assert.equal(
        (
          await request(
            "/api/citas/disponibilidad?id_empleado=1&desde=2026-01-01&hasta=2027-01-01",
          )
        ).status,
        400,
      );
      const privacy = await request("/api/clientes/public/" + pref);
      assert.equal(privacy.status, 404);
      assert.ok(!JSON.stringify(privacy.body).includes("Nombre privado"));
      assert.ok(!JSON.stringify(privacy.body).includes("0000000000"));
      const lookup = body => request('/api/clientes/public/autocompletar',{method:'POST',body});
      const found=await lookup({documento:pref});
      assert.deepEqual(found.body,{ok:true,coincide:true,nombre:'Nombre privado',telefono:'0000000000'});
      assert.equal(found.status,200);
      const trimmed=await lookup({documento:' '+pref+' '});
      assert.deepEqual(trimmed.body,found.body);
      const independent=await lookup({documento:pref,telefono:'1111111111'});
      assert.deepEqual(independent.body,found.body,'document alone determines autocomplete');
      const missing=await lookup({documento:pref+'-missing'});
      assert.deepEqual(missing.body,{ok:true,coincide:false});
      assert.equal((await lookup({})).status,400);
      assert.equal((await lookup({documento:''})).status,400);
      assert.equal((await lookup({documento:{invalid:pref}})).status,400);
      for(let i=0;i<7;i++)assert.equal((await lookup({documento:pref})).status,200);
      assert.equal((await lookup({documento:pref})).status,429,'persistent document limit constrains automated lookup');
      await pool.query(
        "INSERT INTO empleados_perfiles(id_usuario,especialidad,hora_apertura,hora_cierre) VALUES (?,'BARBERO','09:00','18:00')",
        [users[1]],
      );
      const [s] = await pool.query(
        "INSERT INTO servicios(nombre,categoria,precio,duracion_minutos) VALUES (?,'BARBERIA',10000,30)",
        [pref],
      );
      servicio = s.insertId;
      await pool.query(
        "INSERT INTO empleado_servicios(id_usuario,id_servicio) VALUES (?,?)",
        [users[1], servicio],
      );
      const date = new Date(Date.now()+5*86400000);
      // The default professional works Monday–Saturday; this test is about privacy.
      if(date.getUTCDay()===0)date.setUTCDate(date.getUTCDate()+1);
      const fecha = date.toISOString().slice(0,10);
      const booking = {
        nombre_cliente: "Nombre no autorizado",
        telefono_cliente: "0001112222",
        documento_cliente: pref,
        fecha,
        hora_inicio: "10:00",
        servicios: [servicio],
        id_empleado: users[1],
      };
      const booked = await request("/api/citas/public", {
        method: "POST",
        body: booking,
      });
      assert.equal(booked.status, 201,JSON.stringify(booked.body));
      citas.push(booked.body.id);
      const [[untouched]] = await pool.query(
        "SELECT nombre,telefono FROM clientes WHERE id_cliente=?",
        [cliente],
      );
      assert.deepEqual(untouched, {
        nombre: "Nombre privado",
        telefono: "0000000000",
      });
      assert.equal(
        (
          await request("/api/citas/public", {
            method: "POST",
            body: { ...booking, nombre_cliente: { invalido: true } },
          })
        ).status,
        400,
      );
      for (let i = 0; i < 18; i++)
        assert.equal(
          (await request("/api/citas/public", { method: "POST", body: {} }))
            .status,
          400,
        );
      assert.equal(
        (await request("/api/citas/public", { method: "POST", body: {} }))
          .status,
        429,
      );
      const png = await sharp({
        create: { width: 64, height: 48, channels: 3, background: "#d8b66c" },
      })
        .withMetadata({ orientation: 6 })
        .png()
        .toBuffer();
      assert.equal(
        (
          await request("/fixture-upload", {
            method: "POST",
            body: fileForm(png),
          })
        ).status,
        401,
      );
      assert.equal(
        (
          await request("/fixture-upload", {
            token: employee,
            method: "POST",
            body: fileForm(png),
          })
        ).status,
        403,
      );
      const before = await readdir(directory).catch(() => []);
      for (const [buffer, type] of [
        [Buffer.from("<html><script>alert(1)</script></html>"), "image/png"],
        [
          Buffer.from(
            '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>',
          ),
          "image/png",
        ],
        [png, "image/jpeg"],
        [Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), "image/png"],
      ])
        assert.equal(
          (
            await request("/fixture-upload", {
              token: admin,
              method: "POST",
              body: fileForm(buffer, type),
            })
          ).status,
          400,
        );
      assert.deepEqual(
        await readdir(directory).catch(() => []),
        before,
        "rejected content is never published",
      );
      const uploaded = await request("/fixture-upload", {
        token: admin,
        method: "POST",
        body: fileForm(png, "image/png", "../../evil.html"),
      });
      assert.equal(uploaded.status, 200);
      assert.match(uploaded.body.filename, /^[a-f0-9-]{36}\.webp$/);
      const bytes = await readFile(
        path.join(directory, uploaded.body.filename),
      );
      const meta = await sharp(bytes).metadata();
      assert.equal(meta.format, "webp");
      assert.equal(meta.exif, undefined);
      assert.equal(meta.width, 48);
      assert.equal(meta.height, 64);
      const served = await fetch(
        base + "/uploads/" + sub + "/" + uploaded.body.filename,
      );
      assert.equal(served.status, 200);
      assert.match(served.headers.get("content-type"), /image\/webp/);
      assert.equal(served.headers.get("x-content-type-options"), "nosniff");
      assert.equal(
        (
          await request("/fixture-upload", {
            token: admin,
            method: "POST",
            body: fileForm(Buffer.alloc(5 * 1024 * 1024 + 1)),
          })
        ).status,
        400,
      );
      const rejected = await request("/fixture-reject", {
        token: admin,
        method: "POST",
        body: fileForm(png),
      });
      assert.equal(rejected.status, 400);
      await new Promise((r) => setTimeout(r, 30));
      assert.equal(
        (await readdir(directory)).length,
        1,
        "rejected forms clean up rewritten uploads",
      );
      const malformed = await fetch(base + "/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: '{"email":',
      });
      assert.equal(malformed.status, 400);
      assert.ok((await malformed.json()).message);
      const oversized = await fetch(base + "/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ value: "x".repeat(110000) }),
      });
      assert.equal(oversized.status, 413);
      assert.ok(
        uploaded.headers.get("x-request-id") ||
          served.headers.get("x-request-id"),
      );
    } finally {
      const lookupKeys=[digest('cliente-autocompletar-ip:198.19.20.30'),digest('cliente-autocompletar-documento:'+pref),digest('cliente-autocompletar-documento:'+pref+'-missing')];
      await pool.query('DELETE FROM auth_limites WHERE clave IN (?)',[lookupKeys]);
      for (const id of citas)
        await pool.query("DELETE FROM citas WHERE id_cita=?", [id]);
      if (cliente)
        await pool.query("DELETE FROM clientes WHERE id_cliente=?", [cliente]);
      if (servicio) {
        await pool.query("DELETE FROM empleado_servicios WHERE id_servicio=?", [
          servicio,
        ]);
        await pool.query("DELETE FROM servicios WHERE id_servicio=?", [
          servicio,
        ]);
      }
      if(users.length) await pool.query('DELETE FROM negocio_comisiones WHERE id_usuario IN (?)',[users]);
      for (const id of users)
        await pool.query("DELETE FROM usuarios WHERE id_usuario=?", [id]);
      for (const filename of await readdir(directory).catch(() => [])) {
        assert.match(filename, /^[a-f0-9-]{36}\.webp$/);
        await unlink(path.join(directory, filename));
      }
      await rmdir(directory).catch(() => {});
      await new Promise((r) => server.close(r));
      await pool.end();
    }
  },
);
