import { useLiveQuery } from '../services/tiempo-real';
import { useEffect, useState } from 'react';
import { Copy, CreditCard, Pencil } from 'lucide-react';
import { Button, Card, EmptyState, Input, LoadingSpinner, Select } from './ui';
import { Modal } from './Modal';
import { useAuth } from '../services/AuthContext';
import { useToast } from './Toast';
import { getApiError } from '../services/api';
import {
  efectivo,
  metodosPagoApi,
  cambioMetodos,
  type MetodoPago,
} from '../services/pagos';

function DatosCuenta({ metodo: m }: { metodo: MetodoPago }) {
  const toast = useToast();
  return (
    <div className="space-y-2 text-sm">
      <p className="text-xs text-gray-500">Titular</p>
      <p className="break-words text-gray-200">{m.titular}</p>
      <p className="text-xs text-gray-500">Número de cuenta</p>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="break-all font-semibold tracking-wide text-gold">
          {m.numero_cuenta}
        </p>
        <Button
          variant="ghost"
          aria-label={`Copiar cuenta de ${m.entidad}`}
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(m.numero_cuenta);
              toast.success('Número de cuenta copiado');
            } catch {
              toast.error(
                'No se pudo copiar. Puedes seleccionar el número de cuenta.',
              );
            }
          }}
        >
          <Copy size={15} /> Copiar
        </Button>
      </div>
    </div>
  );
}

export function SelectorMetodoPago({
  value,
  onChange,
}: {
  value: string;
  onChange: (codigo: string) => void;
}) {
  const [items, setItems] = useState<MetodoPago[]>([efectivo]),
    [error, setError] = useState('');
  const cargar = () => {
    setError('');
    metodosPagoApi
      .listar()
      .then(setItems)
      .catch((e) => setError(getApiError(e)));
  };
  useEffect(() => {
    cargar();
    window.addEventListener('metodos-pago:cambio', cargar);
    return () => window.removeEventListener('metodos-pago:cambio', cargar);
  }, []);
  useLiveQuery(['metodos'], () => metodosPagoApi.listar(), d => {setItems(d);setError('');});
  const seleccionado = items.find((m) => m.codigo === value);
  return (
    <div className="space-y-3">
      <Select
        label="Método de pago"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      >
        {items.map((m) => (
          <option key={m.codigo} value={m.codigo}>
            {m.codigo === 'EFECTIVO'
              ? 'Efectivo'
              : `${m.entidad} · ${m.titular} · ${m.numero_cuenta}`}
          </option>
        ))}
      </Select>
      {error && (
        <div className="text-sm text-amber-200">
          <p>No se pudieron cargar las cuentas. Efectivo sigue disponible.</p>
          <Button variant="ghost" onClick={cargar}>
            Reintentar
          </Button>
        </div>
      )}
      {!seleccionado && !error && (
        <p className="text-sm text-amber-200">
          Esta cuenta ya no está disponible. Selecciona un método vigente.
        </p>
      )}

    </div>
  );
}

export function MetodosPagoModal({ onClose }: { onClose: () => void }) {
  const { user } = useAuth(),
    admin = user?.rol === 'ADMIN',
    toast = useToast();
  const [items, setItems] = useState<MetodoPago[]>([]),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(''),
    [archivados, setArchivados] = useState(false);
  const [form, setForm] = useState<{
      codigo?: string;
      entidad: string;
      titular: string;
      numero_cuenta: string;
    } | null>(null),
    [guardando, setGuardando] = useState(false),
    [confirmar, setConfirmar] = useState<string | null>(null),
    [ocupado, setOcupado] = useState<string | null>(null);
  const cargar = () => {
    setLoading(true);
    setError('');
    metodosPagoApi
      .listar(admin && archivados)
      .then(metodos => setItems(metodos.filter(m => m.codigo !== 'EFECTIVO')))
      .catch((e) => setError(getApiError(e)))
      .finally(() => setLoading(false));
  };
  useEffect(cargar, [archivados, admin]);
  useLiveQuery(['metodos'], () => metodosPagoApi.listar(archivados && admin).then(items => items.filter(m => m.codigo !== 'EFECTIVO')), d => {setItems(d);setError('');}, {key:String(archivados), enabled:!loading});
  const guardar = async () => {
    if (!form) return;
    setGuardando(true);
    try {
      if (form.codigo) await metodosPagoApi.editar(form.codigo, form);
      else await metodosPagoApi.crear(form);
      toast.success('Método de pago guardado');
      setForm(null);
      cambioMetodos();
      cargar();
    } catch (e) {
      toast.error(getApiError(e));
    } finally {
      setGuardando(false);
    }
  };
  const cambiarEstado = async (m: MetodoPago) => {
    setOcupado(m.codigo);
    try {
      await metodosPagoApi.estado(m.codigo, !m.activo);
      setConfirmar(null);
      cambioMetodos();
      cargar();
      toast.success(
        m.activo
          ? 'Cuenta archivada; sus cobros se conservan'
          : 'Cuenta reactivada',
      );
    } catch (e) {
      toast.error(getApiError(e));
    } finally {
      setOcupado(null);
    }
  };
  return (
    <Modal open onClose={onClose} title="Métodos de pago" size="lg">
      <div className="space-y-5">
        <p className="text-sm text-gray-400">
          Consulta las cuentas para recibir pagos.
          {admin
            ? ' Las cuentas que agregues estarán disponibles para todo el equipo.'
            : ' El administrador gestiona estas cuentas.'}
        </p>
        {admin && (
          <div className="flex flex-wrap gap-2">
            <Button
              onClick={() =>
                setForm({ entidad: '', titular: '', numero_cuenta: '' })
              }
            >
              + Nuevo método
            </Button>
            <Button
              variant="ghost"
              aria-pressed={archivados}
              onClick={() => setArchivados((v) => !v)}
            >
              {archivados ? 'Ocultar archivados' : 'Ver archivados'}
            </Button>
          </div>
        )}
        {admin && form && (
          <div className="space-y-4 rounded-2xl border border-gold/30 bg-gold/5 p-4">
            <h3 className="font-display text-lg font-semibold text-white">
              {form.codigo
                ? 'Editar cuenta'
                : 'Nueva cuenta para recibir pagos'}
            </h3>
            <Input
              label="Nombre de la entidad"
              autoFocus
              maxLength={100}
              placeholder="Nombre del banco o billetera"
              value={form.entidad}
              onChange={(e) => setForm({ ...form, entidad: e.target.value })}
            />
            <Input
              label="Titular de la cuenta"
              maxLength={120}
              value={form.titular}
              onChange={(e) => setForm({ ...form, titular: e.target.value })}
            />
            <Input
              label="Número de cuenta"
              type="text"
              inputMode="text"
              maxLength={80}
              value={form.numero_cuenta}
              onChange={(e) =>
                setForm({ ...form, numero_cuenta: e.target.value })
              }
            />
            <div className="form-actions">
              <Button
                variant="ghost"
                disabled={guardando}
                onClick={() => setForm(null)}
              >
                Cancelar edición
              </Button>
              <Button loading={guardando} onClick={guardar}>
                Guardar método
              </Button>
            </div>
          </div>
        )}
        {loading ? (
          <LoadingSpinner />
        ) : error ? (
          <Card>
            <p className="text-red-300">{error}</p>
            <Button variant="outline" onClick={cargar}>
              Volver a intentar
            </Button>
          </Card>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {items.map((m) => (
              <Card
                key={m.codigo}
                className={`space-y-3 ${m.activo ? '' : 'opacity-60'}`}
              >
                <div className="flex items-start gap-3">
                  <CreditCard className="mt-1 h-5 w-5 shrink-0 text-gold" />
                  <div className="min-w-0">
                    <h3 className="break-words font-semibold text-white">
                      {m.entidad}
                    </h3>
                    <p className="text-xs text-gray-500">
                      {m.activo ? 'Disponible para cobrar' : 'Archivado'}
                    </p>
                  </div>
                </div>
                <DatosCuenta metodo={m} />
                {admin && (
                  <div className="space-y-2 border-t border-white/10 pt-3">
                    <div className="flex flex-wrap gap-2">
                      <Button
                        variant="ghost"
                        onClick={() => {
                          setForm({
                            codigo: m.codigo,
                            entidad: m.entidad,
                            titular: m.titular,
                            numero_cuenta: m.numero_cuenta,
                          });
                          setConfirmar(null);
                        }}
                      >
                        <Pencil size={14} /> Editar
                      </Button>
                      {m.activo ? (
                        <Button
                          variant="ghost"
                          onClick={() => setConfirmar(m.codigo)}
                        >
                          Archivar
                        </Button>
                      ) : (
                        <Button
                          variant="outline"
                          loading={ocupado === m.codigo}
                          onClick={() => cambiarEstado(m)}
                        >
                          Reactivar
                        </Button>
                      )}
                    </div>
                    {confirmar === m.codigo && (
                      <div className="space-y-2 rounded-xl bg-white/5 p-3">
                        <p className="text-sm text-gray-300">
                          ¿Archivar esta cuenta? Dejará de aparecer en cobros
                          nuevos.
                        </p>
                        <div className="flex flex-wrap gap-2">
                          <Button
                            variant="ghost"
                            onClick={() => setConfirmar(null)}
                          >
                            Cancelar
                          </Button>
                          <Button
                            variant="danger"
                            loading={ocupado === m.codigo}
                            onClick={() => cambiarEstado(m)}
                          >
                            Confirmar archivo
                          </Button>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </Card>
            ))}
          </div>
        )}
        {!loading && !error && items.length === 0 && (
          <EmptyState
            title="Todavía no hay cuentas configuradas"
            subtitle={
              admin
                ? 'Agrega una entidad, titular y número con «+ Nuevo método».'
                : 'Consulta al administrador para agregar las cuentas del negocio.'
            }
          />
        )}
      </div>
    </Modal>
  );
}
