import type { MetodoPago } from './pagos';
import { api } from './api';
export type TipoOperacion = 'VENTA' | 'COMPRA' | 'CONSUMO' | 'AJUSTE' | 'GASTO';
export interface LineaProducto {
  presentacion?: string;
  id_producto: number;
  cantidad: number;
  precio: number;
}
export interface DetalleProducto extends LineaProducto {
  nombre: string;
  unidad: string;
  costo: number;
  antes: number;
  despues: number;
}
export interface Operacion {
  area_financiera?:'BARBERIA'|'MANICURISMO'|'COMPARTIDO'|null;
  id: number;
  tipo: TipoOperacion;
  concepto: string;
  total: number;
  costo: number;
  pagado: number;
  fecha: string;
  usuario_nombre: string;
  anulada: number;
  motivo_anulacion?: string;
  detalle: DetalleProducto[] | string;
  id_cita?: number;
  recurrente_id?: number | null;
  periodo?: string | null;
  clase_gasto?: string;
}
export interface GastoFijo {
  area_financiera?:'BARBERIA'|'MANICURISMO'|'COMPARTIDO';
  id: number;
  concepto: string;
  valor: number;
  dia: number;
  inicio: string;
  activo?: number;
  operacion_mes?: number;
  operacion?: Operacion | null;
  periodo?: string;
  valor_periodo?: number;
}
export interface DatosFinanzas {
  operaciones: Operacion[];
  servicios: {
    id_servicio_realizado: number;
    id_cita: number;
    precio_cobrado: number;
    nombre_cliente: string;
    servicio_nombre: string;
    usuario_nombre: string;
    fecha_realizado: string;
    metodo_pago: string;
    metodo_detalle?: MetodoPago | string | null;
    comision: number | null;
    comision_porcentaje?: number | null;
  }[];
  pagos: {
    id: number;
    id_operacion: number;
    valor: number;
    metodo: string;
    metodo_detalle?: MetodoPago | string | null;
    fecha: string;
    tipo: TipoOperacion;
    concepto: string;
  }[];
  pendientes: Operacion[];
  fijos: GastoFijo[];
  equipo: {
    id_usuario: number;
    nombre: string;
    porcentaje: number | null;
    porcentaje_dueno: number | null;
    pendiente: number;
  }[];
  cierres: {
    fecha: string;
    apertura: number;
    esperado: number;
    contado: number;
    nota: string;
  }[];
  porMetodo: Record<string, number>;
  etiquetasMetodos: Record<string, string>;
  resumen: {
    modeloNegocio: 'ALQUILER_SILLAS' | 'COMISIONES';
    ventas: number;
    ingresosServicios: number;
    parteDueno: number;
    sinRepartir: number;
    costoProductos: number;
    gastos: number;
    gastosFijos: number;
    gastosVariables: number;
    comisiones: number;
    provision: number;
    utilidad: number;
    flujo: number;
    inventario: number;
    comisionesSinConfigurar: number;
  };
}
export const tituloOperacion: Record<TipoOperacion, string> = {
  VENTA: 'Vender productos',
  COMPRA: 'Recibir compra',
  CONSUMO: 'Usar productos',
  AJUSTE: 'Contar existencias',
  GASTO: 'Registrar gasto',
};
export const finanzasApi = {
  obtenerOperacion: (id: number) => api.get(`/finanzas/operaciones/${id}`).then(r => r.data.data as { operacion: Operacion; pagos: DatosFinanzas['pagos'] }),
  listar: (desde: string, hasta: string, ambito?: string) =>
    api
      .get('/finanzas', { params: { desde, hasta, ambito } })
      .then((r) => r.data.data as DatosFinanzas),
  reporte: (desde: string, hasta: string) => api.get('/finanzas/reporte', { params: { desde, hasta } }).then(r => r.data.data as DatosFinanzas),
  crear: (body: unknown) =>
    api.post('/finanzas/operaciones', body).then((r) => r.data),
  pagar: (id: number, body: unknown) =>
    api.post(`/finanzas/operaciones/${id}/pagos`, body),
  anular: (id: number, motivo: string) =>
    api.post(`/finanzas/operaciones/${id}/anular`, { motivo }),
  fijo: (body: unknown) => api.post('/finanzas/fijos', body),
  quitarFijo: (id: number) => api.delete(`/finanzas/fijos/${id}`),
  obtenerComision: (id: number) => api.get(`/finanzas/comisiones/${id}`).then(r => r.data.data as DatosFinanzas['equipo'][number]),
  comision: (id: number, porcentaje: number | null) =>
    api.put(`/finanzas/comisiones/${id}`, { porcentaje_dueno: porcentaje }),

};
export const fechaLocal = () =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Bogota',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
