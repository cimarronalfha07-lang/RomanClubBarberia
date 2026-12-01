import PesosInput from './PesosInput';
import AreaFinancieraSelect from './AreaFinanciera';
import type {AreaFinanciera} from '../services/panel-financiero';
import { SelectorMetodoPago } from './MetodosPago';
import { useState } from 'react';
import type { Producto } from '../types';
import { Button, Input, Select } from './ui';
import { Modal } from './Modal';
import { useToast } from './Toast';
import { getApiError } from '../services/api';
import {
  finanzasApi,
  tituloOperacion,
  type TipoOperacion,
  type LineaProducto,
  type GastoFijo,
} from '../services/finanzas';
import { formatCOP } from '../utils/format';

export function ProductosCobro({
  productos,
  items,
  onChange,
  tipo = 'VENTA',
  compacto = false,
  abrirSelector = false,
  productoFijo = false,
}: {
  productos: Producto[];
  items: LineaProducto[];
  onChange: (v: LineaProducto[]) => void;
  tipo?: TipoOperacion;
  compacto?: boolean;
  abrirSelector?: boolean;
  productoFijo?: boolean;
}) {
  const [busqueda, setBusqueda] = useState('');
  const [agregando, setAgregando] = useState(!compacto || abrirSelector);
  const disponibles = productos.filter(
    (p) =>
      !items.some((i) => i.id_producto === p.id_producto) &&
      (tipo === 'VENTA'
        ? ['VENTA', 'AMBOS'].includes(p.destino || 'AMBOS')
        : tipo === 'CONSUMO'
          ? ['CONSUMO', 'AMBOS', 'HERRAMIENTA'].includes(p.destino || 'AMBOS')
          : true),
  );
  const normalizar = (v: string) =>
    v
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLocaleLowerCase();
  const termino = normalizar(busqueda.trim());
  const encontrados = termino
    ? disponibles.filter((p) =>
        termino
          .split(/\s+/)
          .every((t) => normalizar(p.nombre + ' ' + p.categoria).includes(t)),
      )
    : [];
  const agregar = (p: Producto) => {
    onChange([
      ...items,
      {
        id_producto: p.id_producto,
        cantidad: tipo === 'AJUSTE' ? Number(p.stock_actual) : 1,
        precio: Number(
          tipo === 'COMPRA'
            ? p.costo_unitario
            : p.precio_venta || 0,
        ),
        presentacion: 'UNIDAD',
      },
    ]);
    setBusqueda('');
    if (compacto) setAgregando(false);
  };
  const modificar = (index: number, k: string, v: string) =>
    onChange(items.map((i, n) => (n === index ? { ...i, [k]: Number(v) } : i)));
  return (
    <div className="space-y-3">
      {compacto && !productoFijo && (
        <Button variant="outline" onClick={() => setAgregando((v) => !v)}>
          + Producto
        </Button>
      )}
      {agregando && !productoFijo && (
        <div className="space-y-2">
          <Input
            label="Buscar producto"
            type="search"
            autoFocus
            placeholder="Escribe el nombre: cera, cuchillas…"
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
          />
          <p className="text-xs text-gray-500" aria-live="polite">
            {!termino
              ? 'Escribe para encontrar y agregar un producto.'
              : !encontrados.length
                ? 'No hay coincidencias disponibles.'
                : `${encontrados.length} ${encontrados.length === 1 ? 'producto encontrado' : 'productos encontrados'}${encontrados.length > 8 ? ' · Afina la búsqueda para ver otros resultados' : ''}`}
          </p>
          {termino && (
            <ul
              aria-label="Resultados de productos"
              className="max-h-72 space-y-2 overflow-y-auto"
            >
              {encontrados.slice(0, 8).map((p) => (
                <li key={p.id_producto}>
                  <button
                    type="button"
                    aria-label={`Agregar ${p.nombre}`}
                    disabled={tipo === 'VENTA' && Number(p.stock_actual) <= 0}
                    onClick={() => agregar(p)}
                    className="flex min-h-14 w-full flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/[0.02] p-3 text-left transition hover:border-gold/50 hover:bg-gold/5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-gold disabled:opacity-40"
                  >
                    <span className="min-w-0">
                      <span className="block font-medium text-white">
                        {p.nombre}
                      </span>
                      <span className="mt-1 block text-xs text-gray-400">
                        {Number(p.stock_actual)} unidades disponibles
                        {tipo === 'VENTA' && Number(p.stock_actual) <= 0
                          ? ' · Agotado'
                          : ''}
                      </span>
                    </span>
                    <span className="text-sm font-semibold text-gold">
                      {tipo === 'VENTA'
                        ? formatCOP(p.precio_venta || 0)
                        : '+ Agregar'}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      {items.map((i, n) => {
        const p = productos.find((p) => p.id_producto === i.id_producto);
        return (
          <div
            key={i.id_producto}
            className="space-y-3 rounded-xl border border-white/10 bg-white/[0.02] p-3"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="font-medium text-white">{p?.nombre}</p>
                <p className="text-xs text-gray-400">
                  Disponibles: {p?.stock_actual} unidades
                </p>
              </div>
              {!productoFijo && <Button
                variant="ghost"
                aria-label={`Quitar ${p?.nombre}`}
                onClick={() => onChange(items.filter((_, j) => j !== n))}
              >
                Quitar
              </Button>}
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Input
                label={
                  tipo === 'AJUSTE'
                    ? 'Cantidad contada'
                    : tipo === 'COMPRA' ? 'Cantidad de compra (unidades)' : 'Cantidad (unidades)'
                }
                type="number"
                min={tipo === 'AJUSTE' ? 0 : 1}
                step="1"
                value={i.cantidad}
                onChange={(e) => modificar(n, 'cantidad', e.target.value)}
              />
              {tipo === 'VENTA' ? <PesosInput
                label="Precio por unidad (COP)"
                value={i.precio}
                onValueChange={v => modificar(n, 'precio', v)}
              /> : tipo === 'COMPRA' && (
                <Input
                  label={
                    tipo === 'COMPRA'
                      ? 'Costo por unidad (COP)'
                      : 'Precio por unidad (COP)'
                  }
                  type="number"
                  min="0"
                  step="0.01"
                  value={i.precio}
                  onChange={(e) => modificar(n, 'precio', e.target.value)}
                />
              )}
            </div>
            {['VENTA', 'COMPRA'].includes(tipo) && (
              <p className="text-right text-sm font-semibold text-gold">
                {formatCOP(i.cantidad * i.precio)}
              </p>
            )}
          </div>
        );
      })}
      {!disponibles.length && !items.length && (
        <p className="text-sm text-gray-400">
          No hay productos configurados para esta operación.
        </p>
      )}
    </div>
  );
}

export default function OperacionModal({
  tipo,
  productos,
  onClose,
  onSaved,
  producto,
  fijo,
}: {
  tipo: TipoOperacion;
  productos: Producto[];
  onClose: () => void;
  onSaved: () => void;
  producto?: Producto;
  fijo?: GastoFijo;
}) {
  const toast = useToast();
  const [clave] = useState(() => crypto.randomUUID());
  const [items, setItems] = useState<LineaProducto[]>(
    producto
      ? [
          {
            id_producto: producto.id_producto,
            cantidad: tipo === 'AJUSTE' ? Number(producto.stock_actual) : 1,
            precio: Number(
              tipo === 'COMPRA'
                ? producto.costo_unitario
                : producto.precio_venta || 0,
            ),
            presentacion: 'UNIDAD',
          },
        ]
      : [],
  );
  const [concepto, setConcepto] = useState(fijo?.concepto || '');
  const [area,setArea]=useState<AreaFinanciera>(fijo?.area_financiera || 'COMPARTIDO');
  const [valor, setValor] = useState(String(fijo?.valor || ''));
  const [metodo, setMetodo] = useState('EFECTIVO');
  const [pago, setPago] = useState('COMPLETO'),
    [abono, setAbono] = useState('');
  const [loading, setLoading] = useState(false);
  const total =
    tipo === 'GASTO'
      ? Number(valor || 0)
      : items.reduce((s, i) => s + i.cantidad * i.precio, 0);
  const monetaria = ['COMPRA', 'VENTA', 'GASTO'].includes(tipo);
  const guardar = async () => {
    setLoading(true);
    try {
      await finanzasApi.crear({
        clave,
        tipo,
        items,
        concepto,
        area_financiera:area,
        total,
        metodo,
        pagado:
          pago === 'COMPLETO'
            ? total
            : pago === 'PENDIENTE'
              ? 0
              : Number(abono),
        recurrente_id: fijo?.id,
        periodo: fijo?.periodo,
      });
      toast.success(
        {
          VENTA: 'Venta guardada. Cobro y existencias actualizados.',
          COMPRA: 'Compra guardada. Existencias y pago registrados.',
          CONSUMO: 'Consumo guardado. Existencias actualizadas.',
          AJUSTE: 'Conteo guardado. Existencias actualizadas.',
          GASTO: 'Gasto guardado. Pago y saldo registrados.',
        }[tipo],
      );
      onSaved();
    } catch (e) {
      toast.error(getApiError(e));
    } finally {
      setLoading(false);
    }
  };
  return (
    <Modal
      open
      onClose={onClose}
      title={
        tipo === 'GASTO'
          ? fijo
            ? 'Registrar gasto fijo'
            : 'Registrar gasto variable'
          : tituloOperacion[tipo]
      }
      size="lg"
    >
      <div className="space-y-5">
        <p className="text-sm text-gray-400">
          {
            {
              VENTA: 'El cobro y la salida de existencias se registran juntos.',
              COMPRA:
                'Ingresa la cantidad total de unidades compradas y el costo de cada unidad. Por ejemplo: una caja de 100 cuchillas se registra como 100 unidades.',
              CONSUMO:
                'Registra lo que se usó en el local. Reduce existencias y reconoce su costo, sin sacar dinero de caja otra vez.',
              AJUSTE:
                'Indica cuánto hay realmente. Una pérdida reconoce su costo; una diferencia a favor lo recupera.',
              GASTO:
                'Registra reparaciones, transporte u otros gastos del negocio. Las compras de mercancía van en «Recibir compra».',
            }[tipo]
          }
        </p>
        {tipo === 'GASTO' ? (
          <>
            <AreaFinancieraSelect value={area} onChange={setArea} disabled={!!fijo} />
            <Input
              label="Concepto"
              value={concepto}
              disabled={!!fijo}
              onChange={(e) => setConcepto(e.target.value)}
            />
            <Input
              label="Valor del gasto (COP)"
              type="number"
              min="0"
              disabled={!!fijo}
              value={valor}
              onChange={(e) => setValor(e.target.value)}
            />
            {fijo && (
              <p className="text-sm text-gold">Gasto fijo de {fijo.periodo}</p>
            )}
          </>
        ) : (
          <>
            <ProductosCobro
              productos={producto ? [producto] : productos}
              productoFijo={!!producto}
              items={items}
              onChange={setItems}
              tipo={tipo}
            />
            <Input
              label={
                tipo === 'AJUSTE'
                  ? 'Motivo del conteo (obligatorio)'
                  : 'Referencia o motivo (opcional)'
              }
              value={concepto}
              maxLength={200}
              onChange={(e) => setConcepto(e.target.value)}
            />
          </>
        )}
        {monetaria && (
          <div className="space-y-4 rounded-xl bg-gold/5 p-4">
            <div className="flex flex-wrap justify-between gap-2 text-lg font-semibold text-gold">
              <span>Total</span>
              <span>{formatCOP(total)}</span>
            </div>
            {tipo !== 'VENTA' && (
              <Select
                label="¿Cuánto se pagó?"
                value={pago}
                onChange={(e) => setPago(e.target.value)}
              >
                <option value="COMPLETO">Pagado completo</option>
                <option value="PARCIAL">Solo un abono</option>
                <option value="PENDIENTE">Queda pendiente de pago</option>
              </Select>
            )}
            {pago === 'PARCIAL' && (
              <Input
                label="Abono realizado (COP)"
                type="number"
                min="0"
                max={total}
                value={abono}
                onChange={(e) => setAbono(e.target.value)}
              />
            )}
            {pago !== 'PENDIENTE' && (
              <SelectorMetodoPago value={metodo} onChange={setMetodo} />
            )}
          </div>
        )}
        <div className="form-actions">
          <Button variant="ghost" onClick={onClose} disabled={loading}>
            Cancelar
          </Button>
          <Button loading={loading} onClick={guardar}>
            Registrar{' '}
            {tipo === 'VENTA'
              ? 'venta'
              : tipo === 'COMPRA'
                ? 'compra'
                : tipo === 'GASTO'
                  ? 'gasto'
                  : tipo === 'CONSUMO'
                    ? 'consumo'
                    : 'conteo'}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
