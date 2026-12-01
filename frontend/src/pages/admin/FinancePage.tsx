import { useLiveQuery } from '../../services/tiempo-real';
import {nombreArea} from '../../components/AreaFinanciera';
import ReciboOperacion from '../../components/ReciboOperacion';
import FinancialReport from '../../components/FinancialReport';
import { FileText } from 'lucide-react';
import MonthFilter from '../../components/MonthFilter';
import { useEffect, useState } from 'react';
import {
  Button,
  Card,
  EmptyState,
  LoadingSpinner,
} from '../../components/ui';
import { Modal, ConfirmDialog } from '../../components/Modal';
import { useToast } from '../../components/Toast';
import { useAuth } from '../../services/AuthContext';
import { getApiError } from '../../services/api';
import {
  finanzasApi,
  fechaLocal,
  type DatosFinanzas,
  type Operacion,
  type GastoFijo,
} from '../../services/finanzas';
import { formatCOP, formatFecha } from '../../utils/format';
import OperacionModal from '../../components/OperacionModal';
import {
  FijoModal,
  PagoModal,
  AnularModal,
} from '../../components/FinancialForms';

type Vista = 'gastos' | 'inventario';
const clase = (o: Operacion) =>
  ({
    COMPRA: 'Compra de productos',
    VENTA: 'Venta de productos',
    CONSUMO: 'Uso en el local',
    AJUSTE: 'Conteo de existencias',
    GASTO:
      o.clase_gasto === 'COMISION'
        ? 'Pago de comisión'
        : o.recurrente_id
          ? 'Gasto fijo'
          : 'Gasto variable',
  })[o.tipo];
const saldo = (o: Operacion) => Math.max(0, Number(o.total) - Number(o.pagado));

export default function FinancePage({
  vista = 'gastos',
}: {
  vista?: Vista;
}) {
  const { user } = useAuth(),
    admin = user?.rol === 'ADMIN',
    toast = useToast();
  const [mes, setMes] = useState(fechaLocal().slice(0, 7)),
    [data, setData] = useState<DatosFinanzas | null>(null),
    [loading, setLoading] = useState(true),
    [error, setError] = useState('');
  const [gastosTab, setGastosTab] = useState<'FIJOS' | 'VARIABLES'>('FIJOS');
  const [gasto, setGasto] = useState<{ fijo?: GastoFijo } | null>(null),
    [nuevoFijo, setNuevoFijo] = useState(false);
  const [reporte, setReporte] = useState(false);
  const [detalle, setDetalle] = useState<Operacion | null>(null),
    [abonar, setAbonar] = useState<Operacion | null>(null),
    [anular, setAnular] = useState<Operacion | null>(null),
    [quitar, setQuitar] = useState<GastoFijo | null>(null);
  const cargar = () => {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(mes)) return;
    const [y, m] = mes.split('-').map(Number),
      hasta = mes + '-' + new Date(y, m, 0).getDate();
    setLoading(true);
    setError('');
    finanzasApi.listar(mes + '-01', hasta)
      .then(setData)
      .catch((e) => setError(getApiError(e)))
      .finally(() => setLoading(false));
  };
  useEffect(cargar, [mes, vista]);
  useLiveQuery(['finanzas', 'inventario'], () => {
    const [y,m] = mes.split('-').map(Number);
    return finanzasApi.listar(mes+'-01', mes+'-'+new Date(y,m,0).getDate());
  }, d => {setData(d);setError('');}, {key:mes+'|'+vista, enabled:!loading});
  const guardado = () => {
    setGasto(null);
    setNuevoFijo(false);
    setDetalle(null);
    setAbonar(null);
    setAnular(null);
    cargar();
  };
  const operaciones = data?.operaciones || [];
  const fijoPendiente =
    data?.pendientes.filter(
      (o) => o.tipo === 'GASTO' && o.recurrente_id && o.periodo !== mes,
    ) || [];
  const variablesPendientes =
    data?.pendientes.filter(
      (o) =>
        o.tipo === 'GASTO' && !o.recurrente_id && o.fecha.slice(0, 7) !== mes,
    ) || [];
  const comprasPendientes =
    data?.pendientes.filter((o) => o.tipo === 'COMPRA') || [];
  const pendientes = (items: Operacion[], titulo: string) =>
    items.length > 0 && (
      <Card className="space-y-3">
        <h3 className="font-display text-lg font-semibold text-white">
          {titulo}
        </h3>
        {items.map((o) => (
          <div
            key={o.id}
            className="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-3"
          >
            <div>
              <p className="font-medium text-white">{o.concepto}</p>
              <p className="text-xs text-gray-400">
                {o.periodo || formatFecha(o.fecha.slice(0, 10))} · Por pagar:{' '}
                <span className="text-amber-200">{formatCOP(saldo(o))}</span>
              </p>
            </div>
            <Button variant="outline" onClick={() => setAbonar(o)}>
              Registrar pago
            </Button>
          </div>
        ))}
      </Card>
    );
  const historial = (lista: Operacion[], titulo: string) => (
    <div className="space-y-3">
      <h3 className="font-display text-lg font-semibold text-white">
        {titulo}
      </h3>
      {!lista.length ? (
        <EmptyState title="Sin registros en este mes" />
      ) : (
        <div className="grid gap-3 xl:grid-cols-2">
          {lista.map((o) => (
            <Card key={o.id} className={o.anulada ? 'opacity-60' : ''}>
              <div className="flex flex-wrap justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs text-gold">
                    {clase(o)} · #{o.id}
                    {o.anulada ? ' · ANULADO' : ''}
                  </p>
                  <h4 className="mt-1 font-semibold text-white">
                    {o.concepto}
                  </h4>
                  <p className="mt-1 text-xs text-gray-500">
                    {formatFecha(o.fecha.slice(0, 10))} · Registrado por {o.usuario_nombre}{o.tipo==='GASTO'?' · '+nombreArea(o.area_financiera):''}
                  </p>
                </div>
                <p className="font-semibold text-white">
                  {formatCOP(
                    ['CONSUMO', 'AJUSTE'].includes(o.tipo) ? o.costo : o.total,
                  )}
                </p>
              </div>
              {!['CONSUMO', 'AJUSTE'].includes(o.tipo) && (
                <p className="mt-3 text-xs text-gray-400">
                  {o.anulada ? 'Anulado' : saldo(o) === 0 ? 'Pagado' : null}
                  {!o.anulada && saldo(o) > 0 && (
                    <span className="text-amber-200">
                      Por pagar: {formatCOP(saldo(o))}
                    </span>
                  )}
                </p>
              )}
              <div className="mt-3 flex flex-wrap gap-2">
                <Button variant="ghost" onClick={() => setDetalle(o)}>
                  {['CONSUMO', 'AJUSTE'].includes(o.tipo) ? 'Ver detalle' : 'Ver recibo'}
                </Button>
                {admin &&
                  !o.anulada &&
                  saldo(o) > 0 &&
                  ['COMPRA', 'GASTO'].includes(o.tipo) && (
                    <Button variant="outline" onClick={() => setAbonar(o)}>
                      Registrar pago
                    </Button>
                  )}
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
  return (
    <section
      className="space-y-5"
      aria-label={
        vista === 'gastos' ? 'Gastos' : 'Compras y consumos'
      }
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          {vista === 'inventario' ? (
            <h2 className="font-display text-lg font-bold text-white">
              Compras y consumos
            </h2>
          ) : (
            <h1 className="font-display text-2xl font-bold text-white">
              Gastos
            </h1>
          )}
          <p className="mt-1 text-sm text-gray-400">
            {
              {
                gastos:
                  'Organiza lo que pagas cada mes y los gastos que van surgiendo.',
                inventario:
                  'Comprobantes de compras, productos usados y conteos.',
              }[vista]
            }
          </p>
        </div>
        <div className="flex w-full flex-wrap items-end gap-3 sm:w-auto">
          <MonthFilter value={mes} onChange={setMes} />
          {admin && vista !== 'inventario' && <Button variant="outline" onClick={() => setReporte(true)}><FileText size={16} />Ver resumen</Button>}
        </div>
      </div>
      {error ? (
        <Card>
          <p className="mb-3 text-red-300">{error}</p>
          <Button variant="outline" onClick={cargar}>
            Volver a intentar
          </Button>
        </Card>
      ) : loading ? (
        <LoadingSpinner />
      ) : (
        data && (
          <>
            {vista === 'gastos' && admin && (
              <>
                <div className="grid gap-3 sm:grid-cols-2" role="group" aria-label="Tipo de gastos">
                  {(['FIJOS', 'VARIABLES'] as const).map(t => <button key={t} aria-pressed={gastosTab === t} onClick={() => setGastosTab(t)} className={`min-w-0 space-y-2 rounded-2xl border p-4 text-left transition ${gastosTab === t ? 'border-gold/60 bg-gold/10' : 'border-white/10 bg-ink-100 hover:border-gold/30'}`}>
                    <span className={`block font-display text-lg font-semibold ${gastosTab === t ? 'text-gold' : 'text-white'}`}>{t === 'FIJOS' ? 'Gastos fijos' : 'Gastos variables'}</span>
                    <span className="block text-sm text-gray-400">{t === 'FIJOS' ? 'Se repiten cada mes: arriendo, internet o sueldos.' : 'Gastos ocasionales: reparaciones, publicidad o transporte.'}</span>
                  </button>)}
                </div>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p className="max-w-xl text-sm text-gray-400">{gastosTab === 'FIJOS' ? 'Configura cada gasto una vez. Luego registra su pago, abono o saldo pendiente cada mes.' : 'Registra cada gasto cuando ocurra e indica si ya lo pagaste o queda pendiente.'}</p>
                  <Button onClick={() => gastosTab === 'FIJOS' ? setNuevoFijo(true) : setGasto({})}>{gastosTab === 'FIJOS' ? '+ Nuevo gasto fijo' : '+ Registrar gasto variable'}</Button>
                </div>
                <p className="text-xs text-gray-500">Las compras de productos se registran en Productos → Recibir compra.</p>
                {gastosTab === 'FIJOS' ? (
                  <>
                    {!data.fijos.length ? (
                      <EmptyState
                        title="Aún no tienes gastos fijos"
                        subtitle="Agrega el arriendo u otro pago mensual con «+ Nuevo gasto fijo»."
                      />
                    ) : (
                      <div className="grid gap-3 xl:grid-cols-2">
                        {data.fijos.map((g) => (
                          <Card
                            key={g.id + '-' + g.periodo}
                            className="space-y-3"
                          >
                            <div className="flex flex-wrap justify-between gap-2">
                              <h3 className="font-semibold text-white">
                                {g.concepto}
                              </h3>
                              <span className="font-semibold text-gold">
                                {formatCOP(g.valor)}
                              </span>
                            </div>
                            <p className="text-xs text-gray-400">
                              Mes {g.periodo} · Vence el día {g.dia}
                            </p>
                            <p
                              className={`text-sm ${g.operacion && saldo(g.operacion) === 0 ? 'text-green-300' : 'text-amber-200'}`}
                            >
                              {g.operacion
                                ? saldo(g.operacion) > 0
                                  ? 'Por pagar: ' +
                                    formatCOP(saldo(g.operacion))
                                  : 'Pagado'
                                : 'Pendiente de registrar este mes'}
                            </p>
                            <div className="flex flex-wrap gap-2">
                              {!g.operacion ? (
                                <Button
                                  variant="outline"
                                  onClick={() => setGasto({ fijo: g })}
                                >
                                  Registrar gasto del mes
                                </Button>
                              ) : (
                                <>
                                  <Button
                                    variant="ghost"
                                    onClick={() => setDetalle(g.operacion!)}
                                  >
                                    Ver recibo
                                  </Button>
                                  {saldo(g.operacion) > 0 && (
                                    <Button
                                      variant="outline"
                                      onClick={() => setAbonar(g.operacion!)}
                                    >
                                      Registrar pago
                                    </Button>
                                  )}
                                </>
                              )}
                              {g.activo !== 0 && (
                                <Button
                                  variant="ghost"
                                  onClick={() => setQuitar(g)}
                                >
                                  Dejar de repetir
                                </Button>
                              )}
                            </div>
                          </Card>
                        ))}
                      </div>
                    )}
                    {pendientes(
                      fijoPendiente,
                      'Gastos fijos pendientes de otros meses',
                    )}
                  </>
                ) : (
                  <>
                    {pendientes(
                      variablesPendientes,
                      'Variables pendientes de otros meses',
                    )}
                    {historial(
                      operaciones.filter(
                        (o) => o.tipo === 'GASTO' && !o.recurrente_id,
                      ),
                      'Gastos variables',
                    )}
                  </>
                )}
              </>
            )}
            {vista === 'inventario' && (
              <>
                {admin &&
                  pendientes(comprasPendientes, 'Compras pendientes de pago')}
                {historial(
                  operaciones.filter((o) =>
                    ['COMPRA', 'CONSUMO', 'AJUSTE'].includes(o.tipo),
                  ),
                  'Compras, consumos y conteos del mes',
                )}
              </>
            )}
          </>
        )
      )}
      {gasto && (
        <OperacionModal
          tipo="GASTO"
          fijo={gasto.fijo}
          productos={[]}
          onClose={() => setGasto(null)}
          onSaved={guardado}
        />
      )}
      {nuevoFijo && (
        <FijoModal
          mes={mes}
          onClose={() => setNuevoFijo(false)}
          onSaved={guardado}
        />
      )}
      {abonar && (
        <PagoModal
          operacion={abonar}
          onClose={() => setAbonar(null)}
          onSaved={guardado}
        />
      )}
      {anular && (
        <AnularModal
          operacion={anular}
          onClose={() => setAnular(null)}
          onSaved={guardado}
        />
      )}
      {reporte && <Modal open title="Resumen financiero del negocio" size="lg" onClose={() => setReporte(false)}><FinancialReport mesInicial={mes} /></Modal>}
      {detalle && (
        <Modal
          open
          title={`${['CONSUMO', 'AJUSTE'].includes(detalle.tipo) ? 'Detalle' : 'Recibo'} #${detalle.id}`}
          onClose={() => setDetalle(null)}
        >
          <ReciboOperacion id={detalle.id} onCorregir={admin ? o => { setAnular(o); setDetalle(null); } : undefined} />
        </Modal>
      )}
      <ConfirmDialog
        open={!!quitar}
        title="Dejar de repetir gasto"
        message={`¿Dejar de generar ${quitar?.concepto} en los siguientes meses? El mes actual y los registros anteriores se conservan.`}
        onCancel={() => setQuitar(null)}
        onConfirm={async () => {
          try {
            await finanzasApi.quitarFijo(quitar!.id);
            setQuitar(null);
            cargar();
          } catch (e) {
            toast.error(getApiError(e));
          }
        }}
      />
    </section>
  );
}
