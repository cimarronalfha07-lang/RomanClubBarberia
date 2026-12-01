import { useLiveQuery } from '../services/tiempo-real';
import PesosInput from './PesosInput';
import { useEffect, useState } from 'react';
import { citasApi } from '../services';
import type { Producto } from '../types';
import { ProductosCobro } from './OperacionModal';
import { SelectorMetodoPago } from './MetodosPago';
import { useToast } from './Toast';
import { api, getApiError } from '../services/api';
import type { DatosFinanzas, DetalleProducto, LineaProducto } from '../services/finanzas';
import { nombreMetodo } from '../services/pagos';
import { formatCOP, formatFecha, formatHora } from '../utils/format';
import { Modal } from './Modal';
import DocumentoActions from './DocumentoActions';
import { reciboCita } from '../utils/recibos';
import { Button, Input, LoadingSpinner } from './ui';

type Cobro = {
  version: string;
  revisiones: number;
  cita: { id_cita: number; nombre_cliente: string; fecha: string; hora_inicio: string };
  servicios: DatosFinanzas['servicios'];
  ventas: { id: number; total: number; detalle: DetalleProducto[] | string }[];
  pagos: DatosFinanzas['pagos'];
};

export default function VerCobroModal({ idCita, onClose, onUpdated }: { idCita: number; onClose: () => void; onUpdated: () => void }) {
  const [editando, setEditando] = useState(false);
  const [data, setData] = useState<Cobro | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [intento, setIntento] = useState(0);
  useEffect(() => {
    let vigente = true;
    setLoading(true); setError(''); setData(null);
    api.get(`/citas/${idCita}/cobro`)
      .then(r => { if (vigente) setData(r.data.data); })
      .catch(e => { if (vigente) setError(getApiError(e)); })
      .finally(() => { if (vigente) setLoading(false); });
    return () => { vigente = false; };
  }, [idCita, intento]);
  useLiveQuery(['citas','finanzas'], () => api.get(`/citas/${idCita}/cobro`).then(r => r.data.data as Cobro), d => {setData(d);setError('');}, {key:String(idCita), enabled:!loading && !editando});
  const total = data ? data.servicios.reduce((n, s) => n + Number(s.precio_cobrado), 0) + data.ventas.reduce((n, v) => n + Number(v.total), 0) : 0;
  const metodos = data ? [...new Set([
    ...data.servicios.map(s => nombreMetodo(s.metodo_pago, s.metodo_detalle)),
    ...data.pagos.map(p => nombreMetodo(p.metodo, p.metodo_detalle)),
  ])] : [];
  return (
    <Modal open title={`${editando ? 'Editar cobro' : 'Cobro'} de la cita #${idCita}`} onClose={onClose} size={editando ? 'lg' : 'md'}>
      {editando && data ? <EditarCobro data={data} onCancel={() => setEditando(false)} onSaved={() => { setEditando(false); setIntento(n => n + 1); onUpdated(); }} /> : loading ? <LoadingSpinner /> : error ? <div className="space-y-3"><p className="text-sm text-red-300">{error}</p><Button variant="outline" onClick={() => setIntento(n => n + 1)}>Volver a intentar</Button></div> : data && <div className="space-y-4">
        <div><h3 className="font-display text-lg font-semibold text-white">{data.cita.nombre_cliente}</h3><p className="mt-1 text-xs text-gray-400">{formatFecha(data.cita.fecha.slice(0, 10))} · {formatHora(data.cita.hora_inicio)}</p></div>
        <div className="space-y-3 rounded-xl border border-white/10 p-3 sm:p-4">
          {!!data.servicios.length && <h4 className="text-xs uppercase tracking-wide text-gray-500">Servicios realizados</h4>}
          {data.servicios.map(s => <div key={s.id_servicio_realizado} className="flex flex-wrap justify-between gap-2 text-sm"><span className="min-w-0 text-gray-300">{s.servicio_nombre || 'Servicio'}</span><span className="text-white">{formatCOP(s.precio_cobrado)}</span></div>)}
          {!!data.ventas.length && <h4 className="border-t border-white/10 pt-3 text-xs uppercase tracking-wide text-gray-500">Productos vendidos</h4>}
          {data.ventas.flatMap(o => {
            const lineas: DetalleProducto[] = typeof o.detalle === 'string' ? JSON.parse(o.detalle) : o.detalle;
            return lineas.map(d => <div key={`${o.id}-${d.id_producto}`} className="flex flex-wrap justify-between gap-2 text-sm"><span className="min-w-0 text-gray-300">{d.nombre}<span className="mt-1 block text-xs text-gray-500">{d.cantidad} unidades × {formatCOP(d.precio)} por unidad</span></span><span className="text-white">{formatCOP(d.cantidad * d.precio)}</span></div>);
          })}
          {!data.servicios.length && !data.ventas.length && <p className="text-sm text-gray-400">No hay un comprobante registrado para esta cita.</p>}
        </div>
        {(data.servicios.length > 0 || data.ventas.length > 0) && <div className="flex flex-wrap justify-between gap-2 rounded-xl bg-gold/10 p-4 font-display text-xl font-bold text-gold"><span>Total cobrado</span><span>{formatCOP(total)}</span></div>}
        {(data.servicios.length > 0 || data.ventas.length > 0) && <DocumentoActions crear={config => reciboCita(data, config)} archivo={`recibo-cita-${idCita}`} />}
        {data.revisiones > 0 && <p className="text-xs text-gray-500">Cobro corregido · {data.revisiones} {data.revisiones === 1 ? 'corrección registrada' : 'correcciones registradas'}</p>}
        {data.servicios.length > 0 && <div className="flex justify-end"><Button variant="outline" onClick={() => setEditando(true)}>Editar cobro</Button></div>}
        {!!metodos.length && <div className="space-y-1 text-sm"><p className="text-xs uppercase tracking-wide text-gray-500">Método de pago</p>{metodos.map(m => <p key={m} className="break-words text-gray-300">{m}</p>)}</div>}
      </div>}
    </Modal>
  );
}

function EditarCobro({ data, onCancel, onSaved }: { data: Cobro; onCancel: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [clave] = useState(() => crypto.randomUUID());
  const [precios, setPrecios] = useState(data.servicios.map(s => String(Math.round(Number(s.precio_cobrado)))));
  const [items, setItems] = useState<LineaProducto[]>(() => {
    const m = new Map<number, LineaProducto>();
    data.ventas.forEach(o => {
      const lineas: DetalleProducto[] = typeof o.detalle === 'string' ? JSON.parse(o.detalle) : o.detalle;
      lineas.forEach(d => {
        const viejo = m.get(d.id_producto), cantidad = Number(d.cantidad) + (viejo?.cantidad || 0);
        m.set(d.id_producto, { id_producto: d.id_producto, cantidad, precio: (Number(d.cantidad) * Number(d.precio) + (viejo ? viejo.cantidad * viejo.precio : 0)) / cantidad });
      });
    });
    return [...m.values()];
  });
  const [productos, setProductos] = useState<Producto[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState('');
  const [cambiarMetodo, setCambiarMetodo] = useState(false);
  const [metodo, setMetodo] = useState('EFECTIVO');
  const [motivo, setMotivo] = useState('');
  const [guardando, setGuardando] = useState(false);
  const cargar = () => {
    setCargando(true); setError('');
    citasApi.productosVenta().then(p => {
      const lista = [...p];
      data.ventas.forEach(o => {
        const lineas: DetalleProducto[] = typeof o.detalle === 'string' ? JSON.parse(o.detalle) : o.detalle;
        lineas.forEach(d => { if (!lista.some(p => p.id_producto === d.id_producto)) lista.push({ id_producto: d.id_producto, nombre: d.nombre, stock_actual: 0, stock_minimo: 0, costo_unitario: 0, unidad: 'unidad', categoria: 'OTRO', destino: 'CONSUMO', activo: 0 }); });
      });
      setProductos(lista);
    }).catch(e => setError(getApiError(e))).finally(() => setCargando(false));
  };
  useEffect(cargar, []);
  useLiveQuery(['catalogo'], citasApi.productosVenta, nuevos => setProductos(prev => [...nuevos, ...prev.filter(p => !nuevos.some(n => n.id_producto === p.id_producto))]), {enabled:!cargando});
  const total = precios.reduce((n, p) => n + Number(p || 0), 0) + items.reduce((n, i) => n + i.cantidad * i.precio, 0);
  const guardar = async () => {
    if (!motivo.trim()) return toast.error('Escribe el motivo de la corrección.');
    if (precios.some(p => p === '' || !Number.isFinite(Number(p)) || Number(p) < 0)) return toast.error('Revisa los valores de los servicios.');
    setGuardando(true);
    try {
      await api.put(`/citas/${data.cita.id_cita}/cobro`, {
        clave, version: data.version, motivo: motivo.trim(),
        servicios: data.servicios.map((s, i) => ({ id_servicio_realizado: s.id_servicio_realizado, precio_cobrado: Number(precios[i]) })),
        productos: items, ...(cambiarMetodo ? { metodo_pago: metodo } : {}),
      });
      toast.success('Cobro corregido. Ingresos e inventario actualizados.'); onSaved();
    } catch(e) { toast.error(getApiError(e)); } finally { setGuardando(false); }
  };
  return <div className="space-y-4">
    <p className="text-sm text-gray-400">Corrige los valores y productos de este cobro. Los productos retirados vuelven al inventario; las unidades adicionales se descuentan. Se guardará el historial de la corrección.</p>
    {data.servicios.map((s, i) => <PesosInput key={s.id_servicio_realizado} label={`${s.servicio_nombre || 'Servicio'} (COP)`} value={precios[i]} onValueChange={valor => setPrecios(p => p.map((v, n) => n === i ? valor : v))} />)}
    <div className="space-y-3 border-t border-white/10 pt-4"><h3 className="text-sm font-semibold text-white">Productos del cobro</h3>
      {cargando ? <LoadingSpinner /> : error ? <div><p className="text-sm text-red-300">{error}</p><Button variant="ghost" onClick={cargar}>Reintentar</Button></div> : <ProductosCobro productos={productos} items={items} onChange={setItems} compacto />}
    </div>
    <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm text-gray-300"><input type="checkbox" className="h-4 w-4 accent-gold" checked={cambiarMetodo} onChange={e => setCambiarMetodo(e.target.checked)} />Cambiar método de pago</label>
    {cambiarMetodo ? <SelectorMetodoPago value={metodo} onChange={setMetodo} /> : <p className="text-xs text-gray-500">Se conservará el método y los datos de cuenta originales.</p>}
    <Input label="Motivo de la corrección" maxLength={200} value={motivo} onChange={e => setMotivo(e.target.value)} placeholder="Ej. cantidad de productos incorrecta" />
    <div className="flex flex-wrap justify-between gap-2 rounded-xl bg-gold/10 p-4 font-display text-xl font-bold text-gold"><span>Total corregido</span><span>{formatCOP(total)}</span></div>
    <div className="form-actions"><Button variant="ghost" disabled={guardando} onClick={onCancel}>Cancelar edición</Button><Button loading={guardando} disabled={cargando || !!error} onClick={guardar}>Guardar corrección</Button></div>
  </div>;
}
