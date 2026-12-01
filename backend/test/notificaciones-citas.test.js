import test from 'node:test';
import assert from 'node:assert/strict';
import { crearProcesadorNotificaciones } from '../src/services/notificaciones-citas.service.js';
import { msgCambioCita } from '../src/services/mensajes.js';
const datos = {
  nombre: 'Cliente QA',
  fecha: '2030-03-12',
  hora: '11:00',
  fechaAnterior: '2030-03-10',
  horaAnterior: '09:00',
  servicios: 'Corte',
  profesional: 'Profesional QA',
};
test('Reagendamiento muestra fecha y hora nuevas y anteriores', () => {
  const m = msgCambioCita({ ...datos, tipo: 'REAGENDADA' });
  assert.match(m, /reagendada/);
  assert.match(m, /10 de marzo/);
  assert.match(m, /12 de marzo/);
  assert.match(m, /9:00 a.m./);
  assert.match(m, /11:00 a.m./);
});
test('Cancelación comunica el estado cancelado sin confirmar otra reserva', () => {
  const m = msgCambioCita({ ...datos, tipo: 'CANCELADA' });
  assert.match(m, /cancelada/);
  assert(!m.includes('quedó agendada'));
  assert.match(m, /Profesional QA/);
});
function escenario() {
  let valid = true,
    disponible = false,
    now = 1000,
    calls = 0;
  const n = {
    id_notificacion: 1,
    id_empleado: 8,
    telefono: '0000000000',
    mensaje: 'Cambio de cita',
    estado: 'PENDIENTE',
    vence: 5000,
  };
  const repo = {
    pendientes: async () => (n.estado === 'PENDIENTE' ? [n] : []),
    reservar: async () => {
      if (n.estado !== 'PENDIENTE') return false;
      n.estado = 'ENVIANDO';
      return true;
    },
    valido: async () => valid,
    terminar: async (_, estado) => {
      n.estado = estado;
    },
  };
  const run = crearProcesadorNotificaciones({
    repo,
    ahora: () => now,
    enviar: async (id, _tel, _msg, o) => {
      assert.equal(id, 8);
      assert.equal(await o.vigente(), true);
      calls++;
      return disponible;
    },
  });
  return {
    n,
    run,
    calls: () => calls,
    conectar: () => {
      disponible = true;
    },
    invalidar: () => {
      valid = false;
    },
    vencer: () => {
      now = 5001;
    },
  };
}
test('Un cambio queda pendiente sin conexión y sale una vez al reconectar', async () => {
  const e = escenario();
  await e.run();
  assert.equal(e.n.estado, 'PENDIENTE');
  e.conectar();
  await Promise.all([e.run(), e.run()]);
  await e.run();
  assert.equal(e.n.estado, 'ENVIADO');
  assert.equal(e.calls(), 2);
});
test('Un aviso reemplazado o vencido se descarta antes de enviarlo', async () => {
  for (const accion of ['invalidar', 'vencer']) {
    const e = escenario();
    e[accion]();
    await e.run();
    assert.equal(e.n.estado, 'OMITIDO');
    assert.equal(e.calls(), 0);
  }
});
