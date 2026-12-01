import type { ConfigSitio } from '../types';
import type { DatosFinanzas, DetalleProducto, Operacion } from '../services/finanzas';
import { nombreMetodo } from '../services/pagos';
import { formatCOP, formatFecha, formatHora } from './format';

export interface DocumentoRecibo {
  negocio: string;
  titulo: string;
  datos: string[];
  secciones: { titulo: string; columnas: string[]; filas: string[][] }[];
  notas: string[];
}
type Pago = Pick<DatosFinanzas['pagos'][number], 'fecha' | 'valor' | 'metodo' | 'metodo_detalle'>;
export type CobroRecibo = {
  cita: { id_cita: number; nombre_cliente: string; fecha: string; hora_inicio: string };
  servicios: DatosFinanzas['servicios'];
  ventas: { id: number; total: number; detalle: DetalleProducto[] | string }[];
  pagos: Pago[];
  revisiones: number;
};
export const detalleProductos = (o: { detalle: DetalleProducto[] | string }): DetalleProducto[] => {
  const value: unknown = typeof o.detalle === 'string' ? JSON.parse(o.detalle) : o.detalle;
  return Array.isArray(value) ? value : [];
};
const pendiente = (o: Operacion) => Math.max(0, Number(o.total) - Number(o.pagado));
export const claseOperacion = (o: Operacion) => ({ VENTA: 'Venta de productos', COMPRA: 'Compra de productos', CONSUMO: 'Uso de productos en el local', AJUSTE: 'Ajuste de inventario', GASTO: o.recurrente_id ? 'Gasto fijo' : 'Gasto variable' })[o.tipo];
const base = (config: ConfigSitio, titulo: string, datos: string[]): DocumentoRecibo => ({
  negocio: config.nombre_negocio || 'Roman Club Barbería', titulo,
  datos: [...datos, ...[config.direccion, config.telefono].filter((v): v is string => !!v)],
  secciones: [], notas: ['Importes en pesos colombianos.'],
});
const productosVenta = (o: { total: number; detalle: DetalleProducto[] | string }) => detalleProductos(o).map(d => [d.nombre, String(d.cantidad), formatCOP(d.precio), formatCOP(Number(d.cantidad) * Number(d.precio))]);

export function reciboCita(cobro: CobroRecibo, config: ConfigSitio): DocumentoRecibo {
  const d = base(config, `Recibo de la cita #${cobro.cita.id_cita}`, [
    `Cliente: ${cobro.cita.nombre_cliente}`,
    `Cita: ${formatFecha(cobro.cita.fecha.slice(0, 10))} · ${formatHora(cobro.cita.hora_inicio)}`,
  ]);
  d.secciones.push({ titulo: 'Servicios realizados', columnas: ['Servicio', 'Valor cobrado', 'Método de pago'], filas: cobro.servicios.map(s => [s.servicio_nombre || 'Servicio sin nombre registrado', formatCOP(s.precio_cobrado), nombreMetodo(s.metodo_pago, s.metodo_detalle)]) });
  if (cobro.ventas.length) d.secciones.push({ titulo: 'Productos vendidos', columnas: ['Producto', 'Unidades', 'Precio por unidad', 'Subtotal'], filas: cobro.ventas.flatMap(productosVenta) });
  const servicios = cobro.servicios.reduce((n, s) => n + Number(s.precio_cobrado), 0);
  const productos = cobro.ventas.reduce((n, v) => n + Number(v.total), 0);
  d.secciones.push({ titulo: 'Total cobrado', columnas: ['Concepto', 'Valor'], filas: [['Servicios', formatCOP(servicios)], ...(cobro.ventas.length ? [['Productos', formatCOP(productos)]] : []), ['Total cobrado', formatCOP(servicios + productos)]] });
  if (cobro.pagos.length) d.secciones.push({ titulo: 'Pagos de productos', columnas: ['Fecha', 'Método', 'Pagado'], filas: cobro.pagos.map(p => [formatFecha(p.fecha.slice(0, 10)), nombreMetodo(p.metodo, p.metodo_detalle), formatCOP(p.valor)]) });
  if (cobro.revisiones) d.notas.push(`Cobro corregido: ${cobro.revisiones} correcciones registradas. El recibo refleja los valores actuales.`);
  return d;
}

export function reciboOperacion(o: Operacion, pagos: Pago[], config: ConfigSitio): DocumentoRecibo {
  const d = base(config, `Recibo #${o.id} · ${claseOperacion(o)}`, [
    `Concepto: ${o.concepto}`, `Fecha: ${formatFecha(o.fecha.slice(0, 10))}`,
    `Registrado por: ${o.usuario_nombre || 'Usuario'}`, ...(o.periodo ? [`Periodo: ${o.periodo}`] : []),
  ]);
  const inventario = ['CONSUMO', 'AJUSTE'].includes(o.tipo);
  const lineas = detalleProductos(o);
  if (lineas.length) d.secciones.push({
    titulo: o.tipo === 'VENTA' ? 'Productos vendidos' : o.tipo === 'COMPRA' ? 'Productos comprados' : 'Productos utilizados o ajustados',
    columnas: inventario ? ['Producto', 'Antes', 'Después', 'Costo registrado'] : ['Producto', 'Unidades', o.tipo === 'COMPRA' ? 'Costo por unidad' : 'Precio por unidad', 'Subtotal'],
    filas: inventario ? lineas.map(l => [l.nombre, String(l.antes), String(l.despues), formatCOP(l.costo)]) : productosVenta(o),
  });
  d.secciones.push({ titulo: inventario ? 'Costo del movimiento' : pendiente(o) > 0 ? 'Saldo pendiente' : 'Pago registrado', columnas: ['Concepto', 'Valor'], filas: inventario ? [['Costo', formatCOP(o.costo)]] : pendiente(o) > 0 ? [['Total', formatCOP(o.total)], ['Por pagar', formatCOP(pendiente(o))]] : [['Pagado', formatCOP(o.pagado)]] });
  if (pagos.length) d.secciones.push({ titulo: 'Pagos y abonos', columnas: ['Fecha', 'Método de pago', 'Pagado'], filas: pagos.map(p => [formatFecha(p.fecha.slice(0, 10)), nombreMetodo(p.metodo, p.metodo_detalle), formatCOP(p.valor)]) });
  if (o.anulada) d.notas.push(`REGISTRO ANULADO: ${o.motivo_anulacion || 'Sin motivo registrado'}.`);
  return d;
}

const escapar = (v: unknown) => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
export function documentoHtml(d: DocumentoRecibo) {
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>${escapar(d.titulo)}</title><style>@page{size:A4;margin:15mm}*{box-sizing:border-box}body{font:12px/1.5 Arial,sans-serif;color:#171717;background:#fff;margin:0}header{border-bottom:3px solid #c9a24b;padding-bottom:12px}h1{font-size:22px;margin:0}h2{font-size:15px;border-bottom:1px solid #c9a24b;padding-bottom:5px;break-after:avoid;margin-top:22px}p{margin:5px 0}table{width:100%;border-collapse:collapse;table-layout:fixed;overflow-wrap:anywhere}th,td{text-align:left;padding:7px;border-bottom:1px solid #ddd;vertical-align:top}th{background:#faf4e4;color:#72551c;font-size:10px}thead{display:table-header-group}tr{break-inside:avoid}td:last-child{text-align:right}.notas{margin-top:20px;border-top:1px solid #ddd;color:#666;font-size:10px}</style></head><body><header><h1>${escapar(d.negocio)}</h1><p><strong>${escapar(d.titulo)}</strong></p>${d.datos.map(t => `<p>${escapar(t)}</p>`).join('')}</header>${d.secciones.filter(s => s.filas.length).map(s => `<h2>${escapar(s.titulo)}</h2><table><thead><tr>${s.columnas.map(h => `<th>${escapar(h)}</th>`).join('')}</tr></thead><tbody>${s.filas.map(f => `<tr>${f.map(c => `<td>${escapar(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>`).join('')}<div class="notas">${d.notas.map(n => `<p>${escapar(n)}</p>`).join('')}</div></body></html>`;
}
