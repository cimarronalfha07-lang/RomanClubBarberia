import {titularesPrueba} from './helpers/propietarios.js';
import { generarToken } from "../src/utils/jwt.js";
import { prepararSeguridad } from "../src/config/seguridad.js";
import { prepararFinanzas } from "../src/config/finanzas.js";
import {
  repoNotificaciones,
  crearProcesadorNotificaciones,
} from "../src/services/notificaciones-citas.service.js";
import { repoRecordatorios } from "../src/services/scheduler.js";
import {
  crearProcesadorRecordatorios,
  fechaUtcSql,
} from "../src/services/recordatorios.service.js";
import test from "node:test";
import assert from "node:assert/strict";
import bcrypt from "bcrypt";
import app from "../src/app.js";
import { pool } from "../src/config/db.js";
import { prepararNotificaciones } from "../src/config/notificaciones.js";
import {
  guardarMensaje,
  recuperarMensaje,
} from "../src/services/whatsapp.service.js";
import { getEstado, enviarWhatsapp } from "../src/services/whatsapp.service.js";

// Uses disposable fixtures in the configured local database; never sends messages.
test("Perfiles propios, roles, agenda privada y reservas", async () => {
  await prepararSeguridad();
  await prepararNotificaciones();
  await prepararFinanzas();
  const fixture = `qa-${Date.now()}`;
  const ids = [];
  const extraServices = [];
  app.locals.procesarNotificaciones = async () => {};
  let servicio;
  const citas = [];
  const server = app.listen(0, "127.0.0.1");
  await new Promise((r) => server.once("listening", r));
  const base = `http://127.0.0.1:${server.address().port}/api`;
  const call = async (path, token, method = "GET", body) => {
    const r = await fetch(base + path, {
      method,
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        "Content-Type": "application/json",
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    return { status: r.status, ...(await r.json()) };
  };
  try {
    const hash = await bcrypt.hash("QA-test-987", 10);
    for (const rol of ["ADMIN", "EMPLEADO"]) {
      const [r] = await pool.query(
        "INSERT INTO usuarios (nombre,email,password_hash,rol) VALUES (?,?,?,?)",
        [fixture, `${fixture}-${rol}@example.invalid`, hash, rol],
      );
      ids.push(r.insertId);
      await pool.query(
        "INSERT INTO empleados_perfiles (id_usuario,especialidad,hora_apertura,hora_cierre,dias_atencion) VALUES (?,'BARBERO','09:00','18:00','[0,1,2,3,4,5,6]')",
        [r.insertId],
      );
    }
    await titularesPrueba(pool,ids[0]);
    await pool.query('INSERT INTO negocio_comisiones(id_usuario,porcentaje) VALUES (?,50)', [ids[1]]);
    const [s] = await pool.query(
      "INSERT INTO servicios (nombre,categoria,precio,duracion_minutos) VALUES (?,'BARBERIA',10000,30)",
      [fixture],
    );
    servicio = s.insertId;
    // Authentication and MFA are covered separately with an injected mail transport.
    // Business fixtures must never invoke a real email provider.
    const [a, b] = ids.map((id) => generarToken({ id }));
    assert.equal((await call("/usuarios/me", b)).data.id_usuario, ids[1]);
    for (const token of [a, b])
      assert.equal(
        (
          await call("/usuarios/me", token, "PUT", {
            servicios: [servicio],
            bio: "Perfil QA",
          })
        ).status,
        200,
      );
    const standalone = await call("/servicios", a, "POST", {
      nombre: fixture + " sin profesional",
      categoria: "BARBERIA",
      precio: 10000,
      duracion_minutos: 30,
      activo: 0,
    });
    assert.equal(standalone.status, 201);
    extraServices.push(standalone.id);
    const [[active]] = await pool.query(
      "SELECT activo FROM servicios WHERE id_servicio=?",
      [standalone.id],
    );
    assert.equal(active.activo, 1);
    assert(
      !(await call("/servicios/public")).data.some(
        (s) => s.id_servicio === standalone.id,
      ),
    );
    assert.equal(
      (await call("/servicios/" + standalone.id, a, "PUT", { categoria: "" }))
        .status,
      400,
    );
    const catalogo = await call("/servicios", a);
    assert(catalogo.data.some((s) => s.id_servicio === standalone.id));
    assert(catalogo.data.every((s) => s.activo === undefined));
    assert.equal(
      (
        await call("/usuarios/me", b, "PUT", {
          servicios: [servicio, standalone.id],
        })
      ).status,
      200,
    );
    assert(
      (await call("/servicios/public")).data.some(
        (s) => s.id_servicio === standalone.id,
      ),
    );
    assert.equal(
      (await call("/servicios/" + standalone.id, a, "PUT", { activo: 0 }))
        .status,
      200,
    );
    const [[stillActive]] = await pool.query(
      "SELECT activo FROM servicios WHERE id_servicio=?",
      [standalone.id],
    );
    assert.equal(stillActive.activo, 1);
    assert.equal(
      (await call("/usuarios/me", b, "PUT", { servicios: [servicio] })).status,
      200,
    );
    assert(
      !(await call("/servicios/public")).data.some(
        (s) => s.id_servicio === standalone.id,
      ),
    );
    const perfil = await call("/usuarios/me", b);
    assert.deepEqual(perfil.data.servicios, [servicio]);
    assert.equal(perfil.data.hora_cierre, "18:00:00");
    assert.equal(
      (await call("/usuarios/me", b, "PUT", { rol: "ADMIN" })).status,
      403,
    );
    assert.equal(
      (
        await call("/usuarios/me", b, "PUT", {
          hora_apertura: "19:00",
          hora_cierre: "18:00",
        })
      ).status,
      400,
    );
    assert.equal(
      (
        await call("/usuarios/me", b, "PUT", {
          password: "different-password",
          current_password: "wrong",
        })
      ).status,
      400,
    );
    assert.equal((await call("/usuarios", b)).status, 403);
    const empleados = await call("/usuarios", a);
    assert(empleados.data.every((u) => u.rol === "EMPLEADO"));
    assert.equal((await call(`/usuarios/${ids[1]}`, a)).status, 200);
    assert.equal(
      (
        await call(`/usuarios/${ids[1]}`, a, "PUT", {
          nombre: "Changed by admin",
        })
      ).status,
      404,
    );
    assert.equal(
      (await call(`/usuarios/${ids[0]}/rol`, b, "PUT", { rol: "ADMIN" }))
        .status,
      403,
    );
    assert.equal(
      (await call(`/usuarios/${ids[1]}/rol`, a, "PUT", { rol: "ADMIN" }))
        .status,
      200,
    );
    assert.equal((await call("/usuarios", b)).status, 200); // Existing JWT reads the current role.
    assert.equal(
      (await call(`/usuarios/${ids[1]}/rol`, a, "PUT", { rol: "EMPLEADO" }))
        .status,
      200,
    );
    assert.equal((await call("/usuarios", b)).status, 403);
    const date = new Date();
    date.setDate(date.getDate() + 3);
    const fecha = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
    const payload = {
      nombre_cliente: fixture,
      telefono_cliente: "0000000000",
      documento_cliente: fixture,
      fecha,
      hora_inicio: "10:00",
      servicios: [servicio],
      id_empleado: ids[0],
    };
    const created = await call("/citas", b, "POST", payload);
    assert.equal(created.status, 201);
    citas.push(created.id);
    const [avisos] = await pool.query(
      "SELECT minutos,estado FROM cita_recordatorios WHERE id_cita=? ORDER BY minutos",
      [created.id],
    );
    assert.deepEqual(
      avisos.map((r) => r.minutos),
      [25, 60],
    );
    assert(avisos.every((r) => r.estado === "PENDIENTE"));
    await guardarMensaje(
      ids[0],
      "QA-RETRY",
      { conversation: "Prueba de recuperación" },
      Date.now() + 60_000,
    );
    assert.equal(
      (await recuperarMensaje(ids[0], { id: "QA-RETRY" })).conversation,
      "Prueba de recuperación",
    );
    assert.equal(await recuperarMensaje(ids[1], { id: "QA-RETRY" }), undefined);
    // Exercise the SQL scheduler with a fake transport; no WhatsApp account is contacted.
    const ahoraAviso = Date.now();
    await pool.query(
      "UPDATE cita_recordatorios SET programado_utc=? WHERE id_cita=? AND minutos=60",
      [fechaUtcSql(ahoraAviso - 100), created.id],
    );
    let recibidos = 0;
    const probar = crearProcesadorRecordatorios({
      repo: repoRecordatorios,
      ahora: () => ahoraAviso,
      crearTexto: () => "QA",
      enviar: async (id, _tel, _text, o) => {
        assert.equal(id, ids[1]);
        assert.equal(await o.vigente(), true);
        recibidos++;
        return true;
      },
    });
    await probar();
    await probar();
    assert.equal(recibidos, 1);
    const [[real]] = await pool.query(
      "SELECT estado,enviado_utc FROM cita_recordatorios WHERE id_cita=? AND minutos=60",
      [created.id],
    );
    assert.equal(real.estado, "ENVIADO");
    assert(real.enviado_utc);
    await pool.query(
      "UPDATE cita_recordatorios SET programado_utc=? WHERE id_cita=? AND minutos=25",
      [fechaUtcSql(ahoraAviso - 60_001), created.id],
    );
    await probar();
    assert.equal(recibidos, 1);
    const [[omitido]] = await pool.query(
      "SELECT estado FROM cita_recordatorios WHERE id_cita=? AND minutos=25",
      [created.id],
    );
    assert.equal(omitido.estado, "OMITIDO");
    // A profile/service edit must not reset reminders; a time change creates a new schedule.
    const saved = await call(`/citas/${created.id}`, b, "PUT", {
      ...payload,
      hora_inicio: "10:00",
    });
    assert.equal(saved.status, 200);
    const [[sinCambio]] = await pool.query(
      "SELECT COUNT(*) AS n FROM cita_notificaciones WHERE id_cita=?",
      [created.id],
    );
    assert.equal(sinCambio.n, 0);

    const [[antes]] = await pool.query(
      "SELECT estado FROM cita_recordatorios WHERE id_cita=? AND minutos=60",
      [created.id],
    );
    assert.equal(antes.estado, "ENVIADO");
    assert.equal(
      (
        await call(`/citas/${created.id}`, b, "PUT", {
          ...payload,
          hora_inicio: "10:30",
        })
      ).status,
      200,
    );
    const [nuevos] = await pool.query(
      "SELECT estado FROM cita_recordatorios WHERE id_cita=?",
      [created.id],
    );
    assert(nuevos.every((r) => r.estado === "PENDIENTE"));
    const [[reagendada]] = await pool.query(
      "SELECT * FROM cita_notificaciones WHERE id_cita=? ORDER BY id_notificacion DESC LIMIT 1",
      [created.id],
    );
    assert.equal(reagendada.tipo, "REAGENDADA");
    assert.equal(reagendada.id_empleado, ids[1]);
    assert.match(reagendada.mensaje, /10:30 a.m./);
    assert.match(reagendada.mensaje, /10:00 a.m./);
    const [horarios] = await pool.query(
      "SELECT minutos,programado_utc FROM cita_recordatorios WHERE id_cita=?",
      [created.id],
    );
    for (const r of horarios)
      assert.equal(
        Date.parse(r.programado_utc.replace(" ", "T") + "Z"),
        Date.parse(fecha + "T10:30:00-05:00") - r.minutos * 60000,
      );

    assert.equal(
      (
        await call(`/citas/${created.id}`, b, "PUT", {
          ...payload,
          hora_inicio: "10:00",
        })
      ).status,
      200,
    );
    const [historico] = await pool.query(
      "SELECT estado FROM cita_notificaciones WHERE id_cita=? ORDER BY id_notificacion",
      [created.id],
    );
    assert.deepEqual(
      historico.map((n) => n.estado),
      ["OMITIDO", "PENDIENTE"],
    );
    const enviosCambio = [];
    const probarCambios = crearProcesadorNotificaciones({
      repo: {
        ...repoNotificaciones,
        pendientes: async (t) =>
          (await repoNotificaciones.pendientes(t)).filter(
            (n) => n.id_cita === created.id,
          ),
      },
      enviar: async (id, _tel, text, options) => {
        assert.equal(await options.vigente(), true);
        enviosCambio.push({ id, text });
        return true;
      },
    });
    await probarCambios();
    await probarCambios();
    assert.equal(enviosCambio.length, 1);
    assert.equal(enviosCambio[0].id, ids[1]);
    const fechaNueva = new Date(fecha + "T12:00:00");
    fechaNueva.setDate(fechaNueva.getDate() + 1);
    const nueva = `${fechaNueva.getFullYear()}-${String(fechaNueva.getMonth() + 1).padStart(2, "0")}-${String(fechaNueva.getDate()).padStart(2, "0")}`;
    assert.equal(
      (
        await call(`/citas/${created.id}`, b, "PUT", {
          ...payload,
          fecha: nueva,
        })
      ).status,
      200,
    );
    const [[fechaReagendada]] = await pool.query(
      "SELECT fecha FROM citas WHERE id_cita=?",
      [created.id],
    );
    assert.equal(fechaReagendada.fecha, nueva);
    assert.equal(
      (await call(`/citas/${created.id}`, b, "PUT", payload)).status,
      200,
    );
    const fetched = await call(`/citas/${created.id}`, b);
    assert.equal(fetched.data.id_empleado, ids[1]);
    assert.equal((await call(`/citas/${created.id}`, a)).status, 404);
    assert.equal(
      (await call(`/citas/${created.id}`, a, "PUT", payload)).status,
      404,
    );
    assert.equal(
      (await call(`/citas/${created.id}/cancelar`, a, "PUT", {})).status,
      404,
    );
    assert.equal((await call(`/citas/${created.id}`, a, "DELETE")).status, 404);
    assert.equal(
      (await call(`/citas/${created.id}/completar`, a, "PUT", {})).status,
      404,
    );
    const listed = await call("/citas?id_empleado=" + ids[1], a);
    assert.equal(listed.status, 200);
    assert(listed.data.some((c) => c.id_cita === created.id));
    assert(listed.data.every((c) => c.id_empleado === ids[1]));
    const propias = await call("/citas", a);
    assert.equal(propias.status, 200);
    assert(propias.data.every((c) => c.id_empleado === ids[0]));
    assert(!propias.data.some((c) => c.id_cita === created.id));
    assert.equal((await call("/citas?id_empleado=" + ids[0], b)).status, 403);
    assert.equal((await call("/citas?id_empleado=" + ids[1], b)).status, 200);
    assert.equal((await call("/citas?id_empleado=" + ids[0], a)).status, 200);
    for (const invalido of ["0", "-1", "abc", "1.5", "1&id_empleado=2"])
      assert.equal((await call("/citas?id_empleado=" + invalido, a)).status, 400);
    assert.equal((await call("/citas?id_empleado=2147483647", a)).status, 404);
    const filtradas = await call(`/citas?id_empleado=${ids[1]}&estado=PENDIENTE&desde=${fecha}&hasta=${fecha}`, a);
    assert(filtradas.data.some((c) => c.id_cita === created.id));
    assert(filtradas.data.every((c) => c.id_empleado === ids[1] && c.estado === "PENDIENTE"));
    assert.equal((await call("/citas", b, "POST", payload)).status, 409);
    assert.equal(
      (await call("/citas", b, "POST", { ...payload, hora_inicio: "18:00" }))
        .status,
      400,
    );
    assert.equal(
      (
        await call("/citas", b, "POST", {
          ...payload,
          hora_inicio: "11:00",
          servicios: [],
        })
      ).status,
      400,
    );
    const parallel = await Promise.all(
      [1, 2].map(() =>
        call("/citas", b, "POST", { ...payload, hora_inicio: "11:00" }),
      ),
    );
    assert.deepEqual(parallel.map((r) => r.status).sort(), [201, 409]);
    for (const r of parallel) if (r.id) citas.push(r.id);
    const pub = await call("/citas/public", null, "POST", {
      ...payload,
      hora_inicio: "12:00",
      id_empleado: ids[1],
    });
    assert.equal(pub.status, 201);
    citas.push(pub.id);
    assert.equal(
      (await call(`/citas/${pub.id}/cancelar`, b, "PUT", {})).status,
      200,
    );
    assert.equal(
      (await call(`/citas/${pub.id}/cancelar`, b, "PUT", {})).status,
      404,
    );
    const [cancelados] = await pool.query(
      "SELECT estado FROM cita_recordatorios WHERE id_cita=?",
      [pub.id],
    );
    assert(cancelados.every((r) => r.estado === "OMITIDO"));
    const [[cancelada]] = await pool.query(
      "SELECT * FROM cita_notificaciones WHERE id_cita=?",
      [pub.id],
    );
    assert.equal(cancelada.tipo, "CANCELADA");
    assert.match(cancelada.mensaje, /cancelada/);
    let avisosCancelacion = 0;
    const probarCancelacion = crearProcesadorNotificaciones({
      repo: {
        ...repoNotificaciones,
        pendientes: async (t) =>
          (await repoNotificaciones.pendientes(t)).filter(
            (n) => n.id_cita === pub.id,
          ),
      },
      enviar: async (id, _tel, _text, o) => {
        assert.equal(id, ids[1]);
        assert.equal(await o.vigente(), true);
        avisosCancelacion++;
        return true;
      },
    });
    await probarCancelacion();
    await probarCancelacion();
    assert.equal(avisosCancelacion, 1);

    await pool.query('DELETE FROM negocio_comisiones WHERE id_usuario=?', [ids[1]]);
    // A missing percentage must not leave a partially completed appointment.
    assert.equal((await call(`/citas/${created.id}/completar`, b, 'PUT', {precio_final:12000})).status, 400);
    assert.equal((await call(`/citas/${created.id}`, b)).data.estado, 'PENDIENTE');
    assert.equal((await call(`/finanzas/comisiones/${ids[1]}`, b, 'PUT', {porcentaje_dueno:37.5})).status, 403);
    for (const porcentaje of [-1, 101])
      assert.equal((await call(`/finanzas/comisiones/${ids[1]}`, a, 'PUT', {porcentaje_dueno:porcentaje})).status, 400);
    assert.equal((await call(`/finanzas/comisiones/${ids[0]}`, a, 'PUT', {porcentaje_dueno:50})).status, 404);
    assert.equal((await call(`/finanzas/comisiones/${ids[1]}`, a, 'PUT', {porcentaje_dueno:37.5})).status, 200);

    assert.equal(
      (
        await call(`/citas/${created.id}/completar`, b, "PUT", {
          precio_final: 12000,
        })
      ).status,
      200,
    );
    assert.equal(
      (
        await call(`/citas/${created.id}/completar`, b, "PUT", {
          precio_final: 12000,
        })
      ).status,
      409,
    );
    const [[count]] = await pool.query(
      "SELECT COUNT(*) AS n FROM servicios_realizados WHERE id_cita=?",
      [created.id],
    );
    assert.equal(count.n, 1);
    const [[snapshot]] = await pool.query('SELECT comision,comision_porcentaje FROM servicios_realizados WHERE id_cita=?',[created.id]);
    assert.equal(Number(snapshot.comision), 7500);
    assert.equal(Number(snapshot.comision_porcentaje), 62.5);
    assert.equal((await call(`/finanzas/comisiones/${ids[1]}`, a, 'PUT', {porcentaje_dueno:40})).status, 200);
    const ownReports = await call(
      "/dashboard/reportes?id_empleado=" + ids[1],
      a,
    );
    assert(ownReports.historialPagos === undefined);
    assert.equal(ownReports.status, 200);
    assert.equal(ownReports.data.historialPagos.length, 0);
    const ownDashboard = await call("/dashboard/resumen", a);
    assert.equal(ownDashboard.status, 200);
    assert.equal(ownDashboard.data.ingresoMes, 0);
    assert(ownDashboard.data.proximas.every((c) => !citas.includes(c.id_cita)));
    assert.equal((await call('/dashboard/resumen?id_empleado=' + ids[0], b)).status, 403);
    const personal = await call('/dashboard/resumen', b);
    const supervisado = await call('/dashboard/resumen?id_empleado=' + ids[1], a);
    assert.equal(supervisado.data.ingresoMes, 12000);
    assert.equal(supervisado.data.repartoMes.paraDueno, 4500);
    assert.equal(supervisado.data.repartoMes.paraEmpleado, 7500);
    assert.equal(supervisado.data.repartoMes.detalle[0].porcentajeDueno, 37.5);
    assert.equal(supervisado.data.repartoMes.detalle[0].porcentajeEmpleado, 62.5);
    assert.deepEqual(personal.data.repartoMes, supervisado.data.repartoMes);
    assert.equal(personal.status, 200);
    assert.equal(personal.data.ingresoMes, 12000);
    assert.equal(personal.data.masVendidos.find(s => s.nombre === fixture).cantidad, 1);
    assert.deepEqual(personal.data.alertasInventario, []);
    assert.deepEqual(personal.data.resumenEmpleados, []);
    const anterior = await call('/dashboard/resumen?mes=2020-01', b);
    assert.equal(anterior.status, 200);
    assert.equal(anterior.data.ingresoMes, 0);
    assert.deepEqual(anterior.data.citasMes, { PENDIENTE: 0, COMPLETADA: 0, CANCELADA: 0 });
    assert.deepEqual(anterior.data.masVendidos, []);
    for (const mes of ['2026-13', 'ayer', '2026-01&mes=2026-02'])
      assert.equal((await call('/dashboard/resumen?mes=' + mes, b)).status, 400);
    await pool.query(
      "UPDATE empleados_perfiles SET especialidad='MANICURISTA' WHERE id_usuario=?",
      [ids[1]],
    );
    const publicAfter = await call("/servicios/public");
    assert(
      !publicAfter.data
        .find((s) => s.id_servicio === servicio)
        .profesionales.some((p) => p.id_usuario === ids[1]),
    );
    assert.equal(
      (await call("/citas", b, "POST", { ...payload, hora_inicio: "14:00" }))
        .status,
      400,
    );
    assert.equal((await call("/configuracion/public")).status, 200);
    const publicServices = await call("/servicios/public");
    assert(publicServices.data.every((s) => s.categoria !== "UÑAS"));
    assert.equal(
      (await call("/whatsapp/prueba", b, "POST", { telefono: "0000000000" }))
        .status,
      404,
    );
    assert.equal(getEstado(ids[0]).conectado, false);
    assert.equal(getEstado(ids[1]).conectado, false);
    assert.equal(
      await enviarWhatsapp(ids[0], "0000000000", "NO SEND QA"),
      false,
    );
    assert.equal(
      await enviarWhatsapp(ids[1], "0000000000", "NO SEND QA"),
      false,
    );
    console.log(
      "Verificados: perfiles, roles vigentes, aislamiento de citas, horarios, servicios, concurrencia y cobro único.",
    );
  } finally {
    for (const id of citas) {
      await pool.query("DELETE FROM servicios_realizados WHERE id_cita=?", [
        id,
      ]);
      await pool.query("DELETE FROM citas WHERE id_cita=?", [id]);
    }
    await pool.query("DELETE FROM clientes WHERE documento=?", [fixture]);
    for (const id of extraServices)
      await pool.query("DELETE FROM servicios WHERE id_servicio=?", [id]);
    if (servicio)
      await pool.query("DELETE FROM servicios WHERE id_servicio=?", [servicio]);
    if (ids.length) await pool.query('DELETE FROM negocio_comisiones WHERE id_usuario IN (?)', [ids]);
    for (const id of ids)
      await pool.query("DELETE FROM usuarios WHERE id_usuario=?", [id]);
    await new Promise((r) => server.close(r));
    await pool.end();
  }
});
