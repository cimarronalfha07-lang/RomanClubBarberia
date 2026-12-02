import MonthFilter from './MonthFilter';
import AreaFinancieraSelect from './AreaFinanciera';
import type {AreaFinanciera} from '../services/panel-financiero';
import { SelectorMetodoPago } from './MetodosPago';
import { useEffect, useRef, useState } from 'react';
import { Button, Input } from './ui';
import { Modal } from './Modal';
import { useToast } from './Toast';
import { getApiError } from '../services/api';
import {
  finanzasApi,
  type Operacion,
} from '../services/finanzas';
import { formatCOP } from '../utils/format';
export function Comision({
  usuario,
  onSaved,
}: {
  usuario: {
    id_usuario: number;
    nombre: string;
    porcentaje: number | null;
    porcentaje_dueno: number | null;
    pendiente: number;
  };
  onSaved: () => void;
}) {
  const [valor, setValor] = useState(
      usuario.porcentaje_dueno === null ? '' : String(usuario.porcentaje_dueno),
    ),
    [loading, setLoading] = useState(false),
    toast = useToast();
  const anterior = useRef(usuario.porcentaje_dueno);
  useEffect(() => {
    const previo = anterior.current === null ? '' : String(anterior.current);
    const siguiente = usuario.porcentaje_dueno === null ? '' : String(usuario.porcentaje_dueno);
    setValor(v => v === previo ? siguiente : v);
    anterior.current = usuario.porcentaje_dueno;
  }, [usuario.porcentaje_dueno]);
  return (
    <div className="space-y-2 rounded-xl border border-white/10 p-3">
      <p className="text-sm font-medium text-white">{usuario.nombre}</p>
      <p className="text-xs text-gray-400">
        El reparto se calcula automáticamente al cobrar cada servicio.
      </p>
      <div className="grid items-end gap-2 sm:grid-cols-[1fr_auto]">
        <Input
          label="Parte del dueño (%)"
          type="number"
          min="0"
          max="100"
          step="0.01"
          placeholder="Sin configurar"
          value={valor}
          onChange={(e) => setValor(e.target.value)}
        />
        <Button
          variant="outline"
          loading={loading}
          onClick={async () => {
            setLoading(true);
            try {
              await finanzasApi.comision(
                usuario.id_usuario,
                valor === '' ? null : Number(valor),
              );
              toast.success('Se aplicará a los próximos cobros');
              onSaved();
            } catch (e) {
              toast.error(getApiError(e));
            } finally {
              setLoading(false);
            }
          }}
        >
          Guardar
        </Button>
      </div>
      {valor !== '' && Number.isFinite(Number(valor)) && Number(valor) >= 0 && Number(valor) <= 100 && <p className="text-xs text-gray-400">Dueño: {Number(valor)} % · Profesional: {Math.round((100 - Number(valor)) * 100) / 100} %. Por cada $100.000 cobrados: {formatCOP(Number(valor) * 1000)} para el dueño y {formatCOP((100 - Number(valor)) * 1000)} para el profesional.</p>}
    </div>
  );
}
export function FijoModal({
  mes,
  onClose,
  onSaved,
}: {
  mes: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [area,setArea]=useState<AreaFinanciera>('COMPARTIDO');
  const [concepto, setConcepto] = useState(''),
    [valor, setValor] = useState(''),
    [dia, setDia] = useState('1'),
    [inicio, setInicio] = useState(mes),
    [loading, setLoading] = useState(false),
    toast = useToast();
  return (
    <Modal open title="Nuevo gasto fijo mensual" onClose={onClose}>
      <div className="space-y-5">
        <AreaFinancieraSelect value={area} onChange={setArea} />
        <Input
          label="Concepto"
          placeholder="Arriendo, internet, sueldo…"
          value={concepto}
          onChange={(e) => setConcepto(e.target.value)}
        />
        <Input
          label="Valor mensual (COP)"
          type="number"
          min="0"
          value={valor}
          onChange={(e) => setValor(e.target.value)}
        />
        <fieldset className="min-w-0 space-y-3 rounded-xl border border-white/10 p-3 sm:p-4">
          <legend className="px-1 text-sm font-medium text-gray-200">Programación mensual</legend>
          <div className="grid min-w-0 items-end gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.7fr)]">
            <Input
              label="Vence el día (1–28)"
              className="min-h-11"
              type="number"
              min="1"
              max="28"
              value={dia}
              onChange={(e) => setDia(e.target.value)}
            />
            <MonthFilter value={inicio} onChange={setInicio} fullWidth />
          </div>
          <p className="text-xs leading-relaxed text-gray-400">Se repite cada mes, desde el mes y año seleccionados.</p>
        </fieldset>
        <p className="text-sm leading-relaxed text-gray-400">
          Cada mes quedará pendiente hasta que registres su pago.
        </p>
        <div className="form-actions border-t border-white/10 pt-4">
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button
            loading={loading}
            onClick={async () => {
              setLoading(true);
              try {
                await finanzasApi.fijo({
                  area_financiera:area,
                  concepto,
                  valor: Number(valor),
                  dia: Number(dia),
                  inicio,
                });
                onSaved();
                toast.success('Gasto fijo creado');
              } catch (e) {
                toast.error(getApiError(e));
              } finally {
                setLoading(false);
              }
            }}
          >
            Guardar
          </Button>
        </div>
      </div>
    </Modal>
  );
}
export function PagoModal({
  operacion: o,
  onClose,
  onSaved,
}: {
  operacion: Operacion;
  onClose: () => void;
  onSaved: () => void;
}) {
  const saldo = Number(o.total) - Number(o.pagado),
    [valor, setValor] = useState(String(saldo)),
    [metodo, setMetodo] = useState('EFECTIVO'),
    [clave] = useState(() => crypto.randomUUID()),
    [loading, setLoading] = useState(false),
    toast = useToast();
  return (
    <Modal open title="Registrar pago pendiente" onClose={onClose}>
      <div className="space-y-4">
        <p className="text-white">{o.concepto}</p>
        <p className="text-gold">Saldo: {formatCOP(saldo)}</p>
        <Input
          label="Abono (COP)"
          type="number"
          min="0"
          max={saldo}
          value={valor}
          onChange={(e) => setValor(e.target.value)}
        />
        <SelectorMetodoPago value={metodo} onChange={setMetodo} />
        <Button
          loading={loading}
          onClick={async () => {
            setLoading(true);
            try {
              await finanzasApi.pagar(o.id, {
                clave,
                valor: Number(valor),
                metodo,
              });
              toast.success('Pago registrado sin duplicar el gasto');
              onSaved();
            } catch (e) {
              toast.error(getApiError(e));
            } finally {
              setLoading(false);
            }
          }}
        >
          Registrar pago
        </Button>
      </div>
    </Modal>
  );
}
export function AnularModal({
  operacion: o,
  onClose,
  onSaved,
}: {
  operacion: Operacion;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [motivo, setMotivo] = useState(''),
    [loading, setLoading] = useState(false),
    toast = useToast();
  return (
    <Modal open title={`Anular comprobante #${o.id}`} onClose={onClose}>
      <div className="space-y-4">
        <p className="text-sm text-gray-400">
          Úsalo para corregir un registro equivocado y su pago. Si el dinero ya
          se entregó o recibió, confirma también su devolución. Esta acción
          conserva la historia.
        </p>
        <Input
          label="Motivo de la corrección"
          maxLength={200}
          value={motivo}
          onChange={(e) => setMotivo(e.target.value)}
        />
        <Button
          variant="danger"
          loading={loading}
          onClick={async () => {
            setLoading(true);
            try {
              await finanzasApi.anular(o.id, motivo);
              toast.success('Registro anulado');
              onSaved();
            } catch (e) {
              toast.error(getApiError(e));
            } finally {
              setLoading(false);
            }
          }}
        >
          Anular registro
        </Button>
      </div>
    </Modal>
  );
}
