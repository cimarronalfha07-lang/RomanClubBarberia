import test from 'node:test';
import assert from 'node:assert/strict';
import {
  transmitirTexto,
  RETENCION_REINTENTOS_MS,
} from '../src/services/whatsapp-envio.service.js';

test('El envío al mismo número conserva el original para un reintento posterior al minuto de la alerta', async () => {
  const ahora = 100000,
    almacen = new Map();
  let enviados = 0;
  const sock = {
    user: { id: '570000000000:1@s.whatsapp.net' },
    onWhatsApp: async () => [
      { exists: true, jid: '570000000000@s.whatsapp.net' },
    ],
    relayMessage: async (jid, msg, opciones) => {
      assert.equal(jid, '570000000000@s.whatsapp.net');
      assert.equal(opciones.useUserDevicesCache, false);
      assert.equal(
        almacen.get(opciones.messageId).mensaje.extendedTextMessage.text,
        msg.extendedTextMessage.text,
      );
      enviados++;
      return opciones.messageId;
    },
  };
  const guardar = async (u, id, mensaje, vence) =>
    almacen.set(id, { u, mensaje, vence });
  assert.equal(
    await transmitirTexto({
      sock,
      usuario: 1,
      numero: '570000000000',
      texto: 'Recordatorio de prueba',
      vigente: async () => true,
      guardar,
      ahora: () => ahora,
    }),
    true,
  );
  assert.equal(enviados, 1);
  const [original] = almacen.values();
  assert.equal(
    original.mensaje.extendedTextMessage.text,
    'Recordatorio de prueba',
  );
  assert(original.vence > ahora + 60 * 60 * 1000);
  assert.equal(original.vence, ahora + RETENCION_REINTENTOS_MS);
});

test('Una alerta vencida durante la preparación no se transmite, aunque su copia sea recuperable', async () => {
  let consultas = 0,
    enviados = 0,
    guardados = 0;
  const sock = {
    user: { id: '570000000000:1@s.whatsapp.net' },
    onWhatsApp: async () => [
      { exists: true, jid: '570000000000@s.whatsapp.net' },
    ],
    relayMessage: async () => {
      enviados++;
    },
  };
  const ok = await transmitirTexto({
    sock,
    usuario: 1,
    numero: '570000000000',
    texto: 'QA',
    vigente: async () => ++consultas === 1,
    guardar: async () => {
      guardados++;
    },
  });
  assert.equal(ok, false);
  assert.equal(enviados, 0);
  assert.equal(guardados, 1);
});

test('El autoenvío usa el LID propio cuando existe y conserva el contexto generado por WhatsApp', async () => {
  let consultado = false,
    enviado = false;
  const sock = {
    user: { id: '570000000000:1@s.whatsapp.net', lid: '100000000000:1@lid' },
    onWhatsApp: async () => {
      consultado = true;
    },
    relayMessage: async (jid, mensaje) => {
      assert.equal(jid, '100000000000@lid');
      assert.equal(mensaje.extendedTextMessage.text, 'QA');
      assert(mensaje.messageContextInfo.messageSecret);
      enviado = true;
    },
  };
  assert.equal(
    await transmitirTexto({
      sock,
      usuario: 1,
      numero: '570000000000',
      texto: 'QA',
      vigente: async () => true,
      guardar: async () => {},
    }),
    true,
  );
  assert.equal(consultado, false);
  assert.equal(enviado, true);
});
