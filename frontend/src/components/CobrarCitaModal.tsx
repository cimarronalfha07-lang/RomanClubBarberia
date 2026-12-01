import { useLiveQuery } from '../services/tiempo-real';
import PesosInput from './PesosInput';
import { UserRound } from 'lucide-react';
import { SelectorMetodoPago } from './MetodosPago';
import { useEffect, useState } from 'react';
import { ProductosCobro } from './OperacionModal';
import { citasApi } from '../services';
import type { Producto, Cita } from '../types';
import type { LineaProducto } from '../services/finanzas';
import { useToast } from './Toast';
import { getApiError } from '../services/api';
import { Button } from './ui';
import { Modal } from './Modal';
import { formatCOP, formatFecha, formatHora } from '../utils/format';
export function CompletarModal({
  cita,
  agregarProducto = false,
  onClose,
  onSaved,
}: {
  cita: Cita;
  agregarProducto?: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const toast = useToast();
  const [precio, setPrecio] = useState(cita.precio_estimado == null ? '' : String(Math.round(Number(cita.precio_estimado))));
  const [metodo, setMetodo] = useState('EFECTIVO');
  const [productos, setProductos] = useState<Producto[]>([]);
  const [items, setItems] = useState<LineaProducto[]>([]);
  useEffect(() => {
    citasApi
      .productosVenta()
      .then(setProductos)
      .catch((e) => toast.error(getApiError(e)));
  }, []);
  useLiveQuery(['catalogo'], citasApi.productosVenta, setProductos);
  const totalProductos = items.reduce((s, i) => s + i.cantidad * i.precio, 0);
  const [loading, setLoading] = useState(false);

  const guardar = async () => {
    if (precio === '' || !Number.isFinite(Number(precio)) || Number(precio) < 0)
      return toast.error('Ingresa el valor del servicio en pesos.');
    setLoading(true);
    try {
      const payload = {
        precio_final: precio ? Number(precio) : undefined,
        metodo_pago: metodo,
        productos: items,
      };
      await citasApi.completar(cita.id_cita, payload);
      toast.success('Cita cobrada · servicio y productos guardados juntos');
      onSaved();
    } catch (e) {
      toast.error(getApiError(e));
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal open onClose={onClose} title="Cobrar cita" size="lg">
      <div className="space-y-5">
        <div className="flex min-w-0 items-start gap-3 rounded-2xl border border-white/10 bg-white/[0.02] p-4">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gold/10 text-gold"><UserRound size={20} /></span>
          <div className="min-w-0">
            <p className="text-xs uppercase tracking-wide text-gray-500">Cliente</p>
            <h3 className="mt-1 break-words font-display text-xl font-semibold text-white">{cita.nombre_cliente}</h3>
            <p className="mt-1 text-xs leading-relaxed text-gray-400">{formatFecha(cita.fecha)} · {formatHora(cita.hora_inicio)}</p>
            {(cita.servicios_nombres || cita.servicio_nombre) && <p className="mt-2 break-words text-sm text-gray-300">{cita.servicios_nombres || cita.servicio_nombre}</p>}
          </div>
        </div>
        <div className="grid items-start gap-4 sm:grid-cols-2">
          <PesosInput
            label="Valor del servicio (COP)"
            className="min-h-11"
            value={precio}
            onValueChange={setPrecio}
            placeholder="0"
          />
          <SelectorMetodoPago value={metodo} onChange={setMetodo} />
        </div>
        <section className="space-y-3 rounded-2xl border border-white/10 bg-white/[0.02] p-4">
          <h3 className="text-sm font-semibold text-white">Productos vendidos al cliente</h3>
          <ProductosCobro
            productos={productos}
            items={items}
            onChange={setItems}
            compacto
            abrirSelector={agregarProducto}
          />
        </section>
        <div className="space-y-3 rounded-2xl border border-gold/20 bg-gold/10 p-4 sm:p-5">
          {items.length > 0 && <div className="space-y-2 border-b border-gold/15 pb-3 text-sm text-gray-300">
            <div className="flex flex-wrap justify-between gap-2"><span>Servicios</span><span>{formatCOP(precio)}</span></div>
            <div className="flex flex-wrap justify-between gap-2"><span>Productos</span><span>{formatCOP(totalProductos)}</span></div>
          </div>}
          <div className="flex flex-wrap items-center justify-between gap-2 font-display text-xl font-bold text-gold sm:text-2xl">
            <span>Total a cobrar</span>
            <span>{formatCOP(Number(precio || 0) + totalProductos)}</span>
          </div>
        </div>
        <div className="form-actions border-t border-white/10 pt-4">
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button loading={loading} onClick={guardar}>
            Cobrar y completar
          </Button>
        </div>
      </div>
    </Modal>
  );
}
