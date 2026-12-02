import type {ConfigSitio} from '../types';
import type {DocumentoFinanciero,RegistroOperacion} from '../services/panel-financiero';
import type {DocumentoRecibo} from './recibos';
import {formatCOP,formatFecha} from './format';
import {nombreArea} from '../components/AreaFinanciera';
import {nombreMetodo} from '../services/pagos';

export const valorOperacion=(o:RegistroOperacion)=>{
  if(!o.repartoVisible)return Number(o.tipo==='GASTO'||o.tipo==='COMPRA'||o.tipo==='VENTA'?o.total:o.costo);
  const campo=({VENTA:'ingreso',COMPRA:'compra',CONSUMO:'costo_uso',AJUSTE:'ajuste',GASTO:'gasto_variable'} as const)[o.tipo as 'VENTA'];
  return Object.values(o.repartoVisible).reduce((n,r)=>n+Number(r?.[campo] || 0),0);
};
export function informeFinanciero(data:DocumentoFinanciero,config:ConfigSitio,titulo:string,empleado:boolean):DocumentoRecibo{
  const r=data.resultado,d:DocumentoRecibo={negocio:config.nombre_negocio || 'Roman Club Barbería',titulo:'Resumen financiero',
    datos:[titulo,`${formatFecha(data.filtros.desde)} — ${formatFecha(data.filtros.hasta)}`,...[config.direccion,config.telefono].filter((v):v is string=>!!v)],
    secciones:[],notas:['Valores en pesos colombianos. Fechas y cortes en horario de Colombia.','Solo los servicios cobrados generan ingreso. Las reservas pendientes no se suman.']};
  d.secciones.push({titulo:'Servicios y reparto',columnas:['Concepto','Valor'],filas:[['Servicios cobrados',formatCOP(r.servicios)],['Parte de profesionales',formatCOP(r.paraEmpleados)],['Parte de propietarios',formatCOP(r.paraPropietarios)]]});
  if(!empleado){
    d.secciones.push({titulo:'Resultado del periodo',columnas:['Concepto','Valor'],filas:[
      ['Servicios propios de propietarios',formatCOP(r.serviciosPropios)],['Comisiones de profesionales para propietarios',formatCOP(r.comisionesRecibidas)],
      ['Venta de productos',formatCOP(r.productos)],['Ingresos que corresponden a propietarios',formatCOP(r.ingresos)],
      ['Costo de productos vendidos',formatCOP(r.costoProductos)],['Productos usados en el local',formatCOP(r.costoUso)],['Ajustes de inventario',formatCOP(r.ajustes)],
      ['Gastos variables',formatCOP(r.gastosVariables)],['Gastos fijos del periodo',formatCOP(r.gastosFijos)],['Resultado',formatCOP(r.resultado)],
    ]});
    d.secciones.push({titulo:'Cobros y pagos registrados',columnas:['Concepto','Valor'],filas:[['Cobros de clientes',formatCOP(r.cobrosClientes)],['Parte que corresponde a profesionales',formatCOP(r.paraEmpleados)],['Cobros que corresponden a propietarios',formatCOP(r.ingresos)],['Compras pagadas',formatCOP(r.pagosCompras)],['Gastos pagados',formatCOP(r.pagosGastos)],['Neto registrado de propietarios',formatCOP(r.netoRegistrado)],['Pagos y anticipos entregados a profesionales',formatCOP(r.entregasEmpleados)],['Retiros personales',formatCOP(r.retiros)],['Entradas menos salidas registradas',formatCOP(r.flujoRegistrado)],['Por pagar hoy y vencido (saldo actual)',formatCOP(r.porPagar)]]});
    if(['NEGOCIO','BARBERIA','MANICURISMO'].includes(data.filtros.vista))d.secciones.push({titulo:'Por propietario',columnas:['Propietario','Ingresos','Costos y gastos','Resultado'],filas:data.propietarios.map(p=>[p.nombre,formatCOP(p.ingresos),formatCOP(p.costos+p.gastos),formatCOP(p.resultado)])});
  }
  d.secciones.push({titulo:'Servicios cobrados — detalle completo',columnas:['Fecha','Profesional / servicio / cliente','Área','Cobrado','Profesional','Propietario','Método'],filas:data.servicios.map(s=>[
    formatFecha(s.fecha_realizado.slice(0,10)),`${s.profesional || 'Profesional'} · ${s.servicio_nombre || 'Servicio'} · ${s.nombre_cliente || ''}`,
    nombreArea(s.area_financiera),formatCOP(s.precio_cobrado),s.comision==null?'Sin configurar':`${formatCOP(s.comision)} (${s.comision_porcentaje ?? '—'} %)`,
    s.comision==null?'Sin configurar':`${formatCOP(Number(s.precio_cobrado)-Number(s.comision))} · ${s.propietario || 'Sin atribuir'}`,
    nombreMetodo(s.metodo_pago,s.metodo_detalle),
  ])});
  if(!empleado){
    const productos=data.operaciones.filter(o=>o.tipo==='VENTA');
    if(productos.length)d.secciones.push({titulo:'Productos vendidos',columnas:['Fecha','Producto','Área','Unidades','Precio unidad','Venta'],filas:productos.flatMap(o=>o.detalle.map(p=>[formatFecha(o.fecha.slice(0,10)),p.nombre,nombreArea(p.area_financiera),String(p.cantidad),formatCOP(p.precio),formatCOP(Number(p.cantidad)*Number(p.precio))]))});
    const movimientos=data.operaciones.filter(o=>o.tipo!=='VENTA');
    if(movimientos.length)d.secciones.push({titulo:'Compras, consumo y gastos variables',columnas:['Fecha','Tipo / concepto','Productos / detalle','Importe de esta vista'],filas:movimientos.map(o=>[
      formatFecha(o.fecha.slice(0,10)),`${({COMPRA:'Compra',CONSUMO:'Consumo',AJUSTE:'Ajuste',GASTO:'Gasto'} as Record<string,string>)[o.tipo]} · ${o.concepto}`,
      o.detalle.length?o.detalle.map(p=>`${p.nombre} × ${p.cantidad}`).join('; '):nombreArea(o.area_financiera),formatCOP(valorOperacion(o)),
    ])});
    if(data.fijos.length)d.secciones.push({titulo:'Gastos fijos atribuidos al periodo',columnas:['Concepto','Mes','Área','Costo del periodo'],filas:data.fijos.map(g=>[g.concepto,g.periodo,nombreArea(g.area)+(g.compartido?' · mitad de gasto compartido':''),formatCOP(g.valorPeriodo)])});
    if(data.pagos.length)d.secciones.push({titulo:'Pagos registrados de productos, compras y gastos',columnas:['Fecha','Concepto','Método','Entrada / salida'],filas:data.pagos.map(p=>[formatFecha(p.fecha.slice(0,10)),p.concepto,nombreMetodo(p.metodo,p.metodo_detalle),(p.tipo==='VENTA'?'+ ':'− ')+formatCOP(p.valor)])});
    d.notas.push('Los gastos compartidos se atribuyen 50/50. Los fijos se distribuyen por los días del periodo, independientemente del día de pago.','Las compras son salidas de dinero, no un segundo gasto: el costo de inventario se reconoce al vender, consumir o registrar una pérdida.','El neto de cobros y pagos no representa un saldo bancario ni confirma una entrega de dinero entre personas.');
  }
  if(data.entregas.length)d.secciones.push({titulo:'Entregas de dinero (no son nuevos gastos)',columnas:['Fecha','Persona / concepto','Área','Tipo','Valor'],filas:data.entregas.map(e=>[formatFecha(e.fecha.slice(0,10)),e.persona+' · '+e.concepto,nombreArea(e.area),e.tipo,formatCOP(e.valor)])});
  if(r.sinAsignar)d.notas.push('Hay movimientos antiguos sin atribución completa. Consúltalos en la vista general; no se asignaron a un propietario por suposición.');
  return d;
}
