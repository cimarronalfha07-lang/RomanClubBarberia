import { useLiveQuery } from '../../services/tiempo-real';
import AreaFinancieraSelect from '../../components/AreaFinanciera';
import type {AreaFinanciera} from '../../services/panel-financiero';
import { SelectorMetodoPago } from '../../components/MetodosPago';
import FinancePage from './FinancePage';
import { useEffect, useState } from 'react';
import { inventarioApi } from '../../services';
import { getApiError } from '../../services/api';
import type { Producto, Movimiento } from '../../types';
import { useAuth } from '../../services/AuthContext';
import { useToast } from '../../components/Toast';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Input,
  LoadingSpinner,
  Select,
} from '../../components/ui';
import { Modal, ConfirmDialog } from '../../components/Modal';
import {
  Package,
  Pencil,
  Archive,
} from 'lucide-react';
import { formatCOP, formatFecha } from '../../utils/format';
import OperacionModal from '../../components/OperacionModal';
import { type TipoOperacion } from '../../services/finanzas';
const CATS = [
  'BARBERIA',
  'MANICURISMO',
  'LIMPIEZA',
  'HERRAMIENTA',
  'VENTA',
  'OTRO',
];
const destinos: Record<string, string> = {
  VENTA: 'Solo se vende',
  CONSUMO: 'Solo se usa',
  AMBOS: 'Se vende y se usa',
  HERRAMIENTA: 'Solo se usa',
};

export default function InventoryPage() {
  const { user } = useAuth(),
    admin = user?.rol === 'ADMIN',
    toast = useToast();
  const [items, setItems] = useState<Producto[]>([]),
    [loading, setLoading] = useState(true),
    [busqueda, setBusqueda] = useState(''),
    [filtro, setFiltro] = useState('TODOS');
  const [prodOpen, setProdOpen] = useState(false),
    [editing, setEditing] = useState<Producto | null>(null),
    [del, setDel] = useState<Producto | null>(null);
  const [operacion, setOperacion] = useState<{
    tipo: TipoOperacion;
    producto?: Producto;
  } | null>(null);
  const [historial, setHistorial] = useState(false);
  const cargar = () => {
    setLoading(true);
    inventarioApi
      .productos()
      .then(setItems)
      .catch((e) => toast.error(getApiError(e)))
      .finally(() => setLoading(false));
  };
  useEffect(cargar, []);
  useLiveQuery(['inventario'], inventarioApi.productos, setItems, {enabled:!loading});
  const filtrados = items.filter(
    (p) =>
      p.nombre.toLocaleLowerCase().includes(busqueda.toLocaleLowerCase()) &&
      (filtro === 'TODOS' ||
        (filtro === 'BAJO' &&
          Number(p.stock_actual) <= Number(p.stock_minimo)) ||
        filtro === p.categoria ||
        (filtro === 'VENTA' &&
          ['VENTA', 'AMBOS'].includes(p.destino || 'AMBOS')) ||
        (filtro === 'CONSUMO' &&
          ['CONSUMO', 'AMBOS', 'HERRAMIENTA'].includes(p.destino || 'AMBOS'))),
  );
  if (historial)
    return (
      <div className="space-y-5">
        <Button variant="outline" onClick={() => setHistorial(false)}>
          ← Volver a productos
        </Button>
        <FinancePage vista="inventario" />
        <details className="rounded-2xl border border-white/10 bg-ink-100 p-4">
          <summary className="cursor-pointer font-semibold text-gold">
            Historial completo de existencias
          </summary>
          <div className="mt-4">
            <HistorialStock />
          </div>
        </details>
      </div>
    );
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold text-white">
            Productos
          </h1>
          <p className="mt-1 text-sm text-gray-400">
            Compras y productos usados en el local. Los productos vendidos se
            cobran desde Citas.
          </p>
        </div>
        <div className="page-actions">
          <Button variant="outline" onClick={() => setHistorial(true)}>
            Historial de existencias
          </Button>
          {admin && (
            <Button
              onClick={() => {
                setEditing(null);
                setProdOpen(true);
              }}
            >
              + Nuevo producto
            </Button>
          )}
        </div>
      </div>
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-gray-300">
            <span className="font-bold text-gold">{items.length}</span>{' '}
            productos ·{' '}
            <span className="text-amber-300">
              {
                items.filter(
                  (p) => Number(p.stock_actual) <= Number(p.stock_minimo),
                ).length
              }{' '}
              por reponer
            </span>
          </p>
          <Button variant="ghost" onClick={() => setHistorial(true)}>
            Ver compras y consumos →
          </Button>
        </div>
      </Card>
      <div className="grid gap-3 sm:grid-cols-2">
        <Input
          label="Buscar producto"
          placeholder="Cera, cuchillas, esmalte…"
          value={busqueda}
          onChange={(e) => setBusqueda(e.target.value)}
        />
        <Select
          label="Mostrar"
          value={filtro}
          onChange={(e) => setFiltro(e.target.value)}
        >
          <option value="TODOS">Todos los productos</option>
          <option value="BAJO">Hace falta comprar</option>
          <option value="BARBERIA">Barbería</option>
          <option value="MANICURISMO">Manicurismo</option>
          <option value="VENTA">Para vender</option>
          <option value="CONSUMO">Para usar en el local</option>
          <option value="HERRAMIENTA">Herramientas</option>
          <option value="LIMPIEZA">Limpieza</option>
        </Select>
      </div>
      {loading ? (
        <LoadingSpinner />
      ) : !filtrados.length ? (
        <EmptyState
          title="Sin productos en esta vista"
          subtitle="Crea un producto o cambia la búsqueda."
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
          {filtrados.map((p) => {
            const bajo = Number(p.stock_actual) <= Number(p.stock_minimo);
            return (
              <Card key={p.id_producto} className="flex min-w-0 flex-col gap-4">
                <div className="flex items-start gap-3">
                  <div className="rounded-xl bg-gold/10 p-3 text-gold">
                    <Package size={22} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <h2 className="font-display text-lg font-bold text-white">
                      {p.nombre}
                    </h2>
                    <p className="mt-1 text-xs text-gray-400">
                      {p.categoria} · {destinos[p.destino || 'AMBOS']}
                    </p>
                  </div>
                  {admin && (
                    <button
                      className="rounded-lg p-2 text-gray-400 hover:text-gold"
                      aria-label={`Editar ${p.nombre}`}
                      onClick={() => {
                        setEditing(p);
                        setProdOpen(true);
                      }}
                    >
                      <Pencil size={18} />
                    </button>
                  )}
                </div>
                <div
                  className={`rounded-xl p-4 ${bajo ? 'bg-amber-500/10' : 'bg-white/5'}`}
                >
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <p
                      className={`text-2xl font-bold ${bajo ? 'text-amber-200' : 'text-white'}`}
                    >
                      {Number(p.stock_actual)}{' '}
                      <span className="text-sm font-normal text-gray-400">
                        unidades
                      </span>
                    </p>
                    {bajo && <Badge>Por reponer</Badge>}
                  </div>
                  <p className="mt-1 text-xs text-gray-400">
                    Aviso al llegar a {Number(p.stock_minimo)} unidades
                  </p>
                </div>
                <div className="grid grid-cols-2 gap-2 text-sm">
                  <div>
                    <p className="text-xs text-gray-500">
                      Costo por unidad
                    </p>
                    <p className="mt-1 text-gray-200">
                      {formatCOP(p.costo_unitario)}
                    </p>
                  </div>
                  {['VENTA', 'AMBOS'].includes(p.destino || 'AMBOS') && (
                    <div>
                      <p className="text-xs text-gray-500">Precio de venta</p>
                      <p className="mt-1 font-semibold text-gold">
                        {formatCOP(p.precio_venta || 0)}
                      </p>
                    </div>
                  )}
                </div>
                <div className="mt-auto flex flex-wrap gap-2 border-t border-white/10 pt-3">
                  {['CONSUMO', 'AMBOS', 'HERRAMIENTA'].includes(p.destino || 'AMBOS') && (
                    <Button
                      variant="ghost"
                      onClick={() =>
                        setOperacion({ tipo: 'CONSUMO', producto: p })
                      }
                    >
                      Usar
                    </Button>
                  )}
                  {admin && (
                    <>
                      <Button
                        variant="ghost"
                        onClick={() =>
                          setOperacion({ tipo: 'COMPRA', producto: p })
                        }
                      >
                        Recibir compra
                      </Button>
                      <button
                        className="ml-auto p-3 text-gray-500 hover:text-red-300"
                        aria-label={`Archivar ${p.nombre}`}
                        onClick={() => setDel(p)}
                      >
                        <Archive size={16} />
                      </button>
                    </>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}
      {admin && prodOpen && (
        <ProductModal
          producto={editing}
          onClose={() => setProdOpen(false)}
          onSaved={() => {
            setProdOpen(false);
            cargar();
          }}
        />
      )}
      {operacion && (admin || operacion.tipo === 'CONSUMO') && (
        <OperacionModal
          {...operacion}
          productos={items}
          producto={items.find(p => p.id_producto === operacion.producto?.id_producto) || operacion.producto}
          onClose={() => setOperacion(null)}
          onSaved={() => {
            setOperacion(null);
            cargar();
          }}
        />
      )}
      <ConfirmDialog
        open={admin && !!del}
        title="Archivar producto"
        message={`¿Archivar ${del?.nombre}? Sus comprobantes se conservan. Debe tener cero existencias.`}
        onCancel={() => setDel(null)}
        onConfirm={async () => {
          try {
            await inventarioApi.eliminarProducto(del!.id_producto);
            toast.success('Producto archivado');
            setDel(null);
            cargar();
          } catch (e) {
            toast.error(getApiError(e));
          }
        }}
      />
    </div>
  );
}

function ProductModal({ producto, onClose, onSaved }: {
  producto: Producto | null; onClose: () => void; onSaved: () => void;
}) {
  const toast = useToast();
  const [f, setF] = useState({
    nombre: producto?.nombre || '',
    categoria: producto?.categoria || 'BARBERIA',
    area_financiera:producto?.area_financiera || (producto?.categoria==='MANICURISMO'?'MANICURISMO':'BARBERIA'),
    destino: producto?.destino === 'HERRAMIENTA' ? 'CONSUMO' : producto?.destino || 'AMBOS',
    cantidad: '0',
    stock_minimo: String(producto?.stock_minimo || 0),
    costo_unitario: String(producto?.costo_unitario || 0),
    precio_venta: producto?.precio_venta == null ? '' : String(producto.precio_venta),
  });
  const [clave] = useState(() => crypto.randomUUID());
  const [metodo, setMetodo] = useState('EFECTIVO');
  const [pago, setPago] = useState('COMPLETO');
  const [abono, setAbono] = useState('');
  const [loading, setLoading] = useState(false);
  const set = (k: string, v: string) => setF(p => ({ ...p, [k]: v }));
  const vende = ['VENTA', 'AMBOS'].includes(f.destino);
  const total = Math.round(Number(f.cantidad) * Number(f.costo_unitario) * 100) / 100;
  const guardar = async () => {
    if (!f.nombre.trim()) return toast.error('El nombre es obligatorio');
    if (!Number.isInteger(Number(f.stock_minimo)) || Number(f.stock_minimo) < 0 || f.stock_minimo === '') return toast.error('El aviso debe ser una cantidad entera de unidades.');
    if (!producto && (!Number.isInteger(Number(f.cantidad)) || Number(f.cantidad) < 0 || f.cantidad === '')) return toast.error('Ingresa la cantidad de unidades compradas.');
    if (vende && (f.precio_venta === '' || Number(f.precio_venta) < 0)) return toast.error('Ingresa el precio de venta por unidad.');
    setLoading(true);
    try {
      const payload: Partial<Producto> = {
        area_financiera:f.area_financiera as Producto['area_financiera'],
        nombre: f.nombre.trim(), categoria: f.categoria as Producto['categoria'],
        destino: f.destino as Producto['destino'], stock_minimo: Number(f.stock_minimo),
        costo_unitario: Number(f.costo_unitario), precio_venta: vende ? Number(f.precio_venta) : null,
      };
      if (producto) await inventarioApi.actualizarProducto(producto.id_producto, payload);
      else await inventarioApi.crearProducto({ ...payload, compra: {
        clave, cantidad: Number(f.cantidad), metodo,
        pagado: pago === 'COMPLETO' ? total : pago === 'PENDIENTE' ? 0 : Number(abono),
      }});
      toast.success(producto ? 'Producto actualizado' : Number(f.cantidad) > 0 ? 'Producto y compra registrados' : 'Producto creado');
      onSaved();
    } catch (e) { toast.error(getApiError(e)); }
    finally { setLoading(false); }
  };
  return (
    <Modal open onClose={onClose} title={producto ? 'Editar producto' : 'Nuevo producto'}>
      <div className="space-y-4">
        <Input label="Nombre *" maxLength={150} value={f.nombre} onChange={e => set('nombre', e.target.value)} />
        <Select label="Categoría" value={f.categoria} onChange={e => {set('categoria',e.target.value);if(!producto&&['BARBERIA','MANICURISMO'].includes(e.target.value))set('area_financiera',e.target.value);}}>
          {CATS.map(c => <option key={c} value={c}>{c}</option>)}
        </Select>
        <Select label="¿Para qué se usa?" value={f.destino} onChange={e => {set('destino',e.target.value);if(['VENTA','AMBOS'].includes(e.target.value)&&f.area_financiera==='COMPARTIDO')set('area_financiera','BARBERIA');}}>
          <option value="AMBOS">Se vende y se usa</option>
          <option value="CONSUMO">Solo se usa</option>
          <option value="VENTA">Solo se vende</option>
        </Select>
        {!producto && <>
          <AreaFinancieraSelect value={f.area_financiera as AreaFinanciera} onChange={area=>set('area_financiera',area)} compartido={!vende} />
          <Input label="Cantidad de compra (unidades)" type="number" min="0" max="99999999" step="1" value={f.cantidad} onChange={e => set('cantidad', e.target.value)} />
          <p className="text-xs text-gray-400">Cuenta cada unidad: una caja de 100 cuchillas son 100 unidades. Deja 0 si todavía no lo has comprado.</p>
        </>}
        <Input label="Avisar cuando queden (unidades)" type="number" min="0" max="99999999" step="1" value={f.stock_minimo} onChange={e => set('stock_minimo', e.target.value)} />
        <div className="grid gap-4 sm:grid-cols-2">
          <Input label="Costo por unidad (COP)" type="number" min="0" step="0.01" disabled={!!producto} value={f.costo_unitario} onChange={e => set('costo_unitario', e.target.value)} />
          {vende && <Input label="Precio de venta por unidad (COP)" type="number" min="0" step="0.01" value={f.precio_venta} onChange={e => set('precio_venta', e.target.value)} />}
        </div>
        {producto && <><AreaFinancieraSelect value={f.area_financiera as AreaFinanciera} onChange={area=>set('area_financiera',area)} compartido={!vende} disabled={Number(producto.stock_actual)>0}/><p className="text-xs text-gray-400">Registra nuevas compras con «Recibir compra». El área solo puede cambiar cuando no quedan existencias.</p></>}
        {!producto && Number(f.cantidad) > 0 && <div className="space-y-4 rounded-xl border border-gold/20 bg-gold/5 p-3">
          <p className="flex flex-wrap justify-between gap-2 font-semibold text-gold"><span>Total de compra</span><span>{formatCOP(total)}</span></p>
          <Select label="¿Cuánto se pagó?" value={pago} onChange={e => setPago(e.target.value)}>
            <option value="COMPLETO">Pagado completo</option><option value="PARCIAL">Solo un abono</option><option value="PENDIENTE">Queda pendiente de pago</option>
          </Select>
          {pago === 'PARCIAL' && <Input label="Abono realizado (COP)" type="number" min="0" max={total} step="0.01" value={abono} onChange={e => setAbono(e.target.value)} />}
          {pago !== 'PENDIENTE' && total > 0 && <SelectorMetodoPago value={metodo} onChange={setMetodo} />}
        </div>}
        <div className="form-actions"><Button variant="ghost" onClick={onClose} disabled={loading}>Cancelar</Button><Button loading={loading} onClick={guardar}>Guardar</Button></div>
      </div>
    </Modal>
  );
}

function HistorialStock() {
  const [movimientos, setMovimientos] = useState<Movimiento[]>([]),
    [loading, setLoading] = useState(true),
    [error, setError] = useState('');
  useEffect(() => {
    inventarioApi
      .movimientos()
      .then(setMovimientos)
      .catch((e) => setError(getApiError(e)))
      .finally(() => setLoading(false));
  }, []);
  useLiveQuery(['inventario'], inventarioApi.movimientos, d => {setMovimientos(d);setError('');}, {enabled:!loading});
  const nombres: Record<string, string> = {
    ENTRADA: 'Entrada',
    SALIDA: 'Salida',
    AJUSTE: 'Conteo / corrección',
    USO_EN_SERVICIO: 'Uso en el local',
  };
  return (
    <div>
      <div className="space-y-3">
        <p className="text-sm text-gray-400">
          Últimos 300 movimientos, incluyendo registros anteriores. Los cobros
          de las citas se consultan con «Ver cobro» en su tarjeta.
        </p>
        {loading ? (
          <LoadingSpinner />
        ) : error ? (
          <p className="text-red-300">{error}</p>
        ) : !movimientos.length ? (
          <EmptyState title="Sin movimientos" />
        ) : (
          movimientos.map((m) => (
            <div
              key={m.id_movimiento}
              className="rounded-xl border border-white/10 p-3 text-sm"
            >
              <div className="flex flex-wrap justify-between gap-2">
                <p className="font-semibold text-white">{m.producto_nombre}</p>
                <span className="text-gold">
                  {nombres[m.tipo_movimiento]} · {Number(m.cantidad)} {m.unidad}
                </span>
              </div>
              <p className="mt-1 text-xs text-gray-500">
                {formatFecha(m.fecha_movimiento.slice(0, 10))} ·{' '}
                {m.usuario_nombre || 'Usuario anterior'}
              </p>
              {m.motivo && <p className="mt-2 text-gray-400">{m.motivo}</p>}
            </div>
          ))
        )}
      </div>
    </div>
  );
}
