import test from 'node:test';
import assert from 'node:assert/strict';
import { crearLimpiadorMensajes } from '../src/services/whatsapp-limpieza.service.js';
import { fechaUtcSql } from '../src/services/recordatorios.service.js';

test('La limpieza solo elimina originales vencidos, por lotes y una vez por hora', async () => {
  const llamadas = [];
  const ahora = Date.now();
  const limpiar = crearLimpiadorMensajes({
    query: async (sql, params) => {
      llamadas.push({ sql, params });
      return [{ affectedRows: 3 }];
    },
  });
  await limpiar(ahora);
  for (let i = 1; i < 360; i++) await limpiar(ahora + i * 10_000);
  assert.equal(llamadas.length, 1);
  assert.match(llamadas[0].sql, /^DELETE FROM whatsapp_mensajes WHERE vence_utc<=\? ORDER BY vence_utc LIMIT 1000$/);
  assert.deepEqual(llamadas[0].params, [fechaUtcSql(ahora)]);
  await limpiar(ahora + 3_600_000);
  assert.equal(llamadas.length, 2);
});

test('Los lotes llenos continúan en el próximo ciclo sin bloquear los recordatorios', async () => {
  let llamadas = 0;
  const limpiar = crearLimpiadorMensajes({
    query: async () => [{ affectedRows: ++llamadas === 1 ? 1000 : 0 }],
  });
  await limpiar(0);
  await limpiar(9999);
  assert.equal(llamadas, 1);
  await limpiar(10_000);
  await limpiar(20_000);
  assert.equal(llamadas, 2);
});

test('Un fallo de BD permite reintentar sin esperar una hora', async () => {
  let llamadas = 0;
  const limpiar = crearLimpiadorMensajes({
    query: async () => {
      if (++llamadas === 1) throw new Error('BD temporalmente no disponible');
      return [{ affectedRows: 0 }];
    },
  });
  await assert.rejects(limpiar(0), /temporalmente/);
  await limpiar(10_000);
  assert.equal(llamadas, 2);
});

test('Dos ciclos simultáneos no duplican la limpieza', async () => {
  let liberar;
  let llamadas = 0;
  const limpiar = crearLimpiadorMensajes({
    query: async () => {
      llamadas++;
      await new Promise((resolve) => { liberar = resolve; });
      return [{ affectedRows: 0 }];
    },
  });
  const primera = limpiar(0);
  await limpiar(0);
  assert.equal(llamadas, 1);
  liberar();
  await primera;
});
