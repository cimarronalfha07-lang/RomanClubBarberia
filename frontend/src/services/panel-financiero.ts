import {api} from './api';
import type {MetodoPago} from './pagos';
export type AreaFinanciera='BARBERIA'|'MANICURISMO'|'COMPARTIDO';
export type PeriodoFinanciero='DIA'|'SEMANA'|'MES'|'ANIO';
export type VistaFinanciera='PERSONAL'|'NEGOCIO'|'BARBERIA'|'MANICURISMO'|'PROPIETARIO'|'PROFESIONAL';
export interface FiltroFinanciero {periodo:PeriodoFinanciero;fecha:string;vista:VistaFinanciera;id?:string;}
export interface TotalesFinancieros {
  entregasEmpleados:number;retiros:number;flujoRegistrado:number;
  servicios:number;numeroServicios:number;serviciosPropios:number;comisionesRecibidas:number;paraEmpleados:number;paraPropietarios:number;
  productos:number;costoProductos:number;costoUso:number;ajustes:number;gastosVariables:number;gastosFijos:number;pagosCompras:number;pagosGastos:number;
  ingresos:number;costos:number;gastos:number;resultado:number;cobrosClientes:number;netoRegistrado:number;sinAsignar:number;porPagar?:number;
}
export interface ParteArea {id_propietario:number|null;nombre:string|null;ingreso:number;costo_venta:number;costo_uso:number;ajuste:number;gasto_variable:number;gasto_fijo:number;compra:number;pago_base:number;}
export interface RegistroServicio {
  metodo_pago:string;metodo_detalle?:MetodoPago|string|null;
  id_servicio_realizado:number;id_cita:number|null;fecha_realizado:string;nombre_cliente:string;servicio_nombre:string|null;profesional:string|null;propietario:string|null;
  precio_cobrado:number|string;comision:number|string|null;comision_porcentaje:number|string|null;area_financiera:string|null;id_empleado:number|null;id_propietario:number|null;
}
export interface RegistroOperacion {
  id:number;tipo:string;concepto:string;fecha:string;total:number|string;costo:number|string;area_financiera:string|null;
  detalle:{nombre:string;cantidad:number;precio:number;costo:number;area_financiera:string}[];
  repartoVisible:Partial<Record<'BARBERIA'|'MANICURISMO',ParteArea>>|null;
}
export interface DetalleFinanciero {items:(RegistroServicio|RegistroOperacion)[];total:number;pagina:number;paginas:number;}
export interface ConfigPropietarios {
  titulares:Partial<Record<'BARBERIA'|'MANICURISMO',{id_propietario:number;nombre:string}>>;
  administradores:{id_usuario:number;nombre:string;email:string}[];
}
export interface PanelFinanciero {
  evolucion:(TotalesFinancieros&{fecha:string})[];
  filtros:FiltroFinanciero&{desde:string;hasta:string;empleado:boolean};resultado:TotalesFinancieros;
  comparativos:(TotalesFinancieros&{periodo:PeriodoFinanciero;desde:string;hasta:string})[];
  equipo:(TotalesFinancieros&{id_usuario:number;nombre:string})[];propietarios:(TotalesFinancieros&{id_usuario:number;nombre:string})[];
  personas:{id_usuario:number;nombre:string;rol:string;estado:string}[];titulares:ConfigPropietarios['titulares'];configuracionPendiente:string[];
  fijos:{id:number;concepto:string;periodo:string;valor:number;valorPeriodo:number;area:string;compartido:boolean;id_propietario:number|null}[];
}
export interface DocumentoFinanciero extends PanelFinanciero {entregas:{fecha:string;persona:string;area:string;tipo:string;concepto:string;valor:number;metodo:string;metodo_detalle?:MetodoPago|string|null}[];servicios:RegistroServicio[];operaciones:RegistroOperacion[];pagos:{id:number;fecha:string;tipo:string;concepto:string;metodo:string;metodo_detalle?:MetodoPago|string|null;valor:number}[];}
export const panelFinancieroApi={
  obtener:(params:FiltroFinanciero)=>api.get('/finanzas/panel',{params}).then(r=>r.data.data as PanelFinanciero),
  detalle:(params:FiltroFinanciero,tipo:string,pagina:number)=>api.get('/finanzas/panel/detalle',{params:{...params,tipo,pagina}}).then(r=>r.data.data as DetalleFinanciero),
  documento:(params:FiltroFinanciero)=>api.get('/finanzas/panel/documento',{params}).then(r=>r.data.data as DocumentoFinanciero),
  titulares:()=>api.get('/finanzas/titulares').then(r=>r.data.data as ConfigPropietarios),
  guardarTitulares:(body:{BARBERIA:number|null;MANICURISMO:number|null})=>api.put('/finanzas/titulares',body),
};
