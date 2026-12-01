import { useLiveQuery } from '../services/tiempo-real';
import { useEffect, useState } from 'react';
import { finanzasApi, type DatosFinanzas, type Operacion } from '../services/finanzas';
import { getApiError } from '../services/api';
import { nombreMetodo } from '../services/pagos';
import { claseOperacion, detalleProductos, reciboOperacion } from '../utils/recibos';
import { formatCOP, formatFecha } from '../utils/format';
import DocumentoActions from './DocumentoActions';
import { Button, LoadingSpinner } from './ui';

export default function ReciboOperacion({ id, onCorregir }: { id: number; onCorregir?: (o: Operacion) => void }) {
  const [data, setData] = useState<{ operacion: Operacion; pagos: DatosFinanzas['pagos'] } | null>(null);
  const [error, setError] = useState('');
  const [intento, setIntento] = useState(0);
  useEffect(() => {
    let vigente = true; setData(null); setError('');
    finanzasApi.obtenerOperacion(id).then(d => { if (vigente) setData(d); }).catch(e => { if (vigente) setError(getApiError(e)); });
    return () => { vigente = false; };
  }, [id, intento]);
  useLiveQuery(['finanzas'], () => finanzasApi.obtenerOperacion(id), d => {setData(d);setError('');}, {key:String(id), enabled:!!data});
  if (error) return <div className="space-y-3"><p role="alert" className="text-sm text-red-300">{error}</p><Button variant="outline" onClick={() => setIntento(n => n + 1)}>Reintentar</Button></div>;
  if (!data) return <LoadingSpinner />;
  const o = data.operacion;
  const lineas = detalleProductos(o);
  const saldo = Math.max(0, Number(o.total) - Number(o.pagado));
  const inventario = ['CONSUMO', 'AJUSTE'].includes(o.tipo);
  return <div className="space-y-4">
    <div><p className="text-xs text-gold">{claseOperacion(o)}</p><h3 className="mt-1 font-display text-lg font-semibold text-white">{o.concepto}</h3><p className="mt-1 text-xs text-gray-400">{formatFecha(o.fecha.slice(0, 10))}{o.periodo ? ` · Mes ${o.periodo}` : ''} · {o.usuario_nombre}</p></div>
    {!!lineas.length && <section className="space-y-2 rounded-xl border border-white/10 p-3">
      <h4 className="text-xs uppercase tracking-wide text-gray-500">{o.tipo === 'COMPRA' ? 'Productos comprados' : o.tipo === 'VENTA' ? 'Productos vendidos' : 'Detalle de productos'}</h4>
      {lineas.map(l => <div key={l.id_producto} className="flex flex-wrap justify-between gap-2 border-b border-white/5 py-2 last:border-0"><div className="min-w-0"><p className="break-words text-sm font-medium text-white">{l.nombre}</p><p className="mt-1 text-xs text-gray-400">{inventario ? `Existencias: ${l.antes} a ${l.despues} unidades` : `${l.cantidad} unidades × ${formatCOP(l.precio)} por unidad`}</p></div><p className="text-sm text-gray-200">{formatCOP(inventario ? l.costo : Number(l.cantidad) * Number(l.precio))}</p></div>)}
    </section>}
    <dl className="rounded-xl bg-gold/10 p-4">
      {saldo > 0 && !inventario && <div className="mb-2 flex flex-wrap justify-between gap-2 text-sm text-gray-400"><dt>Total</dt><dd>{formatCOP(o.total)}</dd></div>}
      <div className="flex flex-wrap justify-between gap-2"><dt className="text-gray-300">{inventario ? 'Costo' : saldo > 0 ? 'Por pagar' : 'Pagado'}</dt><dd className="text-xl font-semibold text-gold">{formatCOP(inventario ? o.costo : saldo > 0 ? saldo : o.pagado)}</dd></div>
    </dl>
    {!!data.pagos.length && <details className="rounded-xl border border-white/10 p-3 text-sm"><summary className="cursor-pointer text-gray-300">Pagos y abonos ({data.pagos.length})</summary><div className="mt-3 space-y-3">{data.pagos.map(p => <div key={p.id}><p className="text-white">{formatCOP(p.valor)} · {formatFecha(p.fecha.slice(0, 10))}</p><p className="break-words text-xs text-gray-400">{nombreMetodo(p.metodo, p.metodo_detalle)}</p></div>)}</div></details>}
    {o.anulada && <p className="text-sm text-red-300">Anulado: {o.motivo_anulacion}</p>}
    <DocumentoActions crear={config => reciboOperacion(o, data.pagos, config)} archivo={`recibo-${o.id}`} />
    {!o.anulada && !o.id_cita && onCorregir && <details className="border-t border-white/10 pt-3"><summary className="cursor-pointer text-sm text-gray-400">Corregir este registro</summary><Button className="mt-3" variant="danger" onClick={() => onCorregir(o)}>Corregir / anular registro</Button></details>}
  </div>;
}
