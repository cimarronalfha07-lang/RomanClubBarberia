import test from 'node:test';
import assert from 'node:assert/strict';
import {rangoPeriodo,fechaColombia,prorratearMensual} from '../src/utils/periodos-financieros.js';
import {repartirOperacion,repartirGastoFijo,centavos} from '../src/services/propietarios.service.js';

test('Periodos de Colombia: semana lunes–domingo, cambio de año, bisiesto y fechas inválidas',()=>{
  assert.equal(fechaColombia(Date.parse('2027-01-01T02:00:00Z')),'2026-12-31');
  assert.deepEqual(rangoPeriodo('SEMANA','2027-01-01'),{desde:'2026-12-28',hasta:'2027-01-03',finExclusivo:'2027-01-04'});
  assert.equal(rangoPeriodo('MES','2028-02-12').hasta,'2028-02-29');
  assert.equal(rangoPeriodo('MES','2027-02-12').hasta,'2027-02-28');
  for(const fecha of ['2026-02-30','2026-13-01','bad',[],null])assert.throws(()=>rangoPeriodo('DIA',fecha));
});
test('Gasto mensual: la suma de días y semanas conserva exactamente el mes, incluidos centavos y meses parciales',()=>{
  const meses=[['2026-11',30],['2026-12',31],['2028-02',29],['2027-02',28]];
  for(const [mes,dias] of meses)for(const valor of [0.01,1000,1000.03,2000000]){
    let suma=0;for(let d=1;d<=dias;d++){const dia=mes+'-'+String(d).padStart(2,'0');suma+=centavos(prorratearMensual(valor,mes,dia,dia));}
    assert.equal(suma,centavos(valor));
    assert.equal(centavos(prorratearMensual(valor,mes,mes+'-01',mes+'-14'))+centavos(prorratearMensual(valor,mes,mes+'-15',mes+'-'+dias)),centavos(valor));
  }
});
test('Productos y gastos: propietario por área, gastos compartidos 50/50 y compras sin duplicar costo',()=>{
  const t={BARBERIA:{id_propietario:1,nombre:'B'},MANICURISMO:{id_propietario:2,nombre:'M'}};
  const venta=repartirOperacion('VENTA',[{area_financiera:'BARBERIA',cantidad:2,precio:10000,costo:6000},{area_financiera:'MANICURISMO',cantidad:1,precio:15000,costo:5000}],35000,null,t);
  assert.equal(venta.BARBERIA.ingreso,20000);assert.equal(venta.MANICURISMO.ingreso,15000);assert.equal(venta.BARBERIA.costo_venta,6000);
  const compra=repartirOperacion('COMPRA',[{area_financiera:'BARBERIA',costo:6000}],6000,null,t);
  assert.equal(compra.BARBERIA.compra,6000);assert.equal(compra.BARBERIA.costo_venta,0);
  const compartido=repartirOperacion('GASTO',[],0.01,'COMPARTIDO',t);
  assert.equal(centavos(compartido.BARBERIA.gasto_variable)+centavos(compartido.MANICURISMO.gasto_variable),1);
  assert.equal(repartirGastoFijo(1000000,'COMPARTIDO',t).BARBERIA.gasto_fijo,500000);
  assert.throws(()=>repartirGastoFijo(1000,'COMPARTIDO',{BARBERIA:t.BARBERIA}));
});
