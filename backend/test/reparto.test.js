import test from 'node:test';
import assert from 'node:assert/strict';
import { repartirServicios } from '../src/services/reparto.service.js';

test('Reparto: porcentajes guardados, redondeo, extremos y pendientes sin atribuir', () => {
  const r = repartirServicios([
    { precio_cobrado: 100000, comision: 70000, comision_porcentaje: 70 },
    { precio_cobrado: 10000, comision: 0, comision_porcentaje: 0 },
    { precio_cobrado: 10000, comision: 10000, comision_porcentaje: 100 },
    { precio_cobrado: 123.45, comision: 86.42, comision_porcentaje: 70 },
    { precio_cobrado: 5000, comision: null, comision_porcentaje: null },
  ]);
  assert.equal(r.total, 125123.45);
  assert.equal(r.paraDueno, 40037.03);
  assert.equal(r.paraEmpleado, 80086.42);
  assert.equal(r.sinConfigurar, 1);
  assert.equal(r.sinRepartir, 5000);
  assert.equal(r.detalle[0].porcentajeDueno, 30);
  assert.equal(r.detalle[4].paraDueno, null);
  assert.equal(r.detalle[4].paraEmpleado, null);
});
