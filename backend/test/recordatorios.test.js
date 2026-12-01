import test from 'node:test';
import assert from 'node:assert/strict';
import {
  planRecordatorios,
  inicioCita,
  crearProcesadorRecordatorios,
  VENTANA_MS,
} from '../src/services/recordatorios.service.js';
import { itemVigente } from '../src/services/whatsapp.service.js';
import { msgRecordatorio } from '../src/services/mensajes.js';

const cita = { fecha: '2030-03-10', hora_inicio: '15:00:00' };
const inicio = inicioCita(cita);
test('La hora de Colombia no depende de la zona del servidor', () => {
  assert.equal(new Date(inicio).toISOString(), '2030-03-10T20:00:00.000Z');
  assert.equal(inicioCita({ ...cita, hora_inicio: '15:00' }), inicio);
});
for (const [faltan, estados] of [
  [120, ['PENDIENTE', 'PENDIENTE']],
  [65, ['PENDIENTE', 'PENDIENTE']],
  [60, ['OMITIDO', 'PENDIENTE']],
  [40, ['OMITIDO', 'PENDIENTE']],
  [25, ['OMITIDO', 'OMITIDO']],
  [20, ['OMITIDO', 'OMITIDO']],
]) {
  test(`Reservar faltando ${faltan} minutos respeta los umbrales`, () => {
    const plan = planRecordatorios(cita, inicio - faltan * 60_000);
    assert.deepEqual(
      plan.map((r) => r.minutos),
      [60, 25]
    );
    assert.deepEqual(
      plan.map((r) => r.estado),
      estados
    );
  });
}
function escenario({ faltan = 120, send } = {}) {
  let now = inicio - faltan * 60_000;
  const enviados = [];
  let actual = true;
  const rows = planRecordatorios(cita, now).map((r, i) => ({
    ...r,
    id_recordatorio: i + 1,
    id_cita: 1,
    id_empleado: 7,
    telefono_cliente: '0000000000',
  }));
  const repo = {
    async omitirVencidos(t) {
      for (const r of rows)
        if (
          ['PENDIENTE', 'ENVIANDO'].includes(r.estado) &&
          t >= r.programado + VENTANA_MS
        )
          r.estado = 'OMITIDO';
    },
    async pendientes(t) {
      return rows.filter((r) => r.estado === 'PENDIENTE' && r.programado <= t);
    },
    async reservar(r) {
      if (r.estado !== 'PENDIENTE') return false;
      r.estado = 'ENVIANDO';
      return true;
    },
    async valido() {
      return actual;
    },
    async terminar(r, estado) {
      r.estado = estado;
    },
  };
  const procesar = crearProcesadorRecordatorios({
    repo,
    ahora: () => now,
    crearTexto: (r) => String(r.minutos),
    enviar:
      send ||
      (async (id, _tel, text, o) => {
        if (!(await itemVigente(o, now))) return false;
        enviados.push({ id, text });
        return true;
      }),
  });
  return {
    rows,
    enviados,
    procesar,
    setNow: (t) => {
      now = t;
    },
    cancelar: () => {
      actual = false;
    },
  };
}
test('1h y 25m salen una vez, sin anticiparse y sin repetir al revisar', async () => {
  const e = escenario();
  await e.procesar();
  assert.equal(e.enviados.length, 0);
  e.setNow(inicio - 60 * 60_000 - 1);
  await e.procesar();
  assert.equal(e.enviados.length, 0);
  e.setNow(inicio - 60 * 60_000 + 10_000);
  await Promise.all([e.procesar(), e.procesar()]);
  await e.procesar();
  assert.deepEqual(e.enviados, [{ id: 7, text: '60' }]);
  e.setNow(inicio - 25 * 60_000 + 10_000);
  await e.procesar();
  await e.procesar();
  assert.deepEqual(e.enviados, [
    { id: 7, text: '60' },
    { id: 7, text: '25' },
  ]);
});
test('Reservada 40min antes: únicamente el aviso de 25min', async () => {
  const e = escenario({ faltan: 40 });
  await e.procesar();
  assert.equal(e.enviados.length, 0);
  e.setNow(inicio - 25 * 60_000 + 10_000);
  await e.procesar();
  assert.deepEqual(e.enviados, [{ id: 7, text: '25' }]);
});
test('Una desconexión o reinicio no recupera avisos ya vencidos', async () => {
  const e = escenario();
  e.setNow(inicio - 59 * 60_000);
  await e.procesar();
  assert.equal(e.rows[0].estado, 'OMITIDO');
  assert.equal(e.enviados.length, 0);
  e.setNow(inicio - 24 * 60_000);
  await e.procesar();
  assert.equal(e.rows[1].estado, 'OMITIDO');
  assert.equal(e.enviados.length, 0);
});
test('Cancelar o reagendar mientras espera impide el envío', async () => {
  const e = escenario();
  e.setNow(inicio - 60 * 60_000 + 10_000);
  e.cancelar();
  await e.procesar();
  assert.equal(e.enviados.length, 0);
  assert.equal(e.rows[0].estado, 'OMITIDO');
});
test('Un envío fallido puede reintentarse solo dentro de su minuto', async () => {
  let intentos = 0;
  const e = escenario({ send: async () => ++intentos > 1 });
  e.setNow(inicio - 60 * 60_000 + 10_000);
  await e.procesar();
  assert.equal(e.rows[0].estado, 'PENDIENTE');
  await e.procesar();
  assert.equal(e.rows[0].estado, 'ENVIADO');
  assert.equal(intentos, 2);
});
test('La cola descarta mensajes que vencen antes de transmitir', async () => {
  assert.equal(
    await itemVigente({ vence: 1000, vigente: async () => true }, 999),
    true
  );
  assert.equal(
    await itemVigente({ vence: 1000, vigente: async () => true }, 1000),
    false
  );
  assert.equal(
    await itemVigente({ vence: 1000, vigente: async () => false }, 999),
    false
  );
});
test('Las plantillas indican únicamente 1 hora o 25 minutos', () => {
  assert.match(
    msgRecordatorio({ nombre: 'QA', hora: '15:00', minutos: 60 }),
    /1 hora/
  );
  assert.match(
    msgRecordatorio({ nombre: 'QA', hora: '15:00', minutos: 25 }),
    /25 minutos/
  );
});
