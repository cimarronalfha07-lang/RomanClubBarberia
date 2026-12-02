import { useLiveQuery } from '../../services/tiempo-real';
import { Link, useSearchParams } from 'react-router-dom';
import { MetodosPagoModal } from '../../components/MetodosPago';
import VerCobroModal from '../../components/VerCobroModal';
import { CompletarModal } from '../../components/CobrarCitaModal';
import { useEffect, useRef, useState } from 'react';
import {
  Clock,
  Scissors,
  Phone,
  IdCard,
  Check,
  Pencil,
  Ban,
  Trash2,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import {
  citasApi,
  serviciosApi,
  usuariosApi,
  clientesApi,
} from '../../services';
import { getApiError } from '../../services/api';
import type { Cita, Cliente, EstadoCita, Servicio, Usuario } from '../../types';
import { useToast } from '../../components/Toast';
import {
  Badge,
  Button,
  EmptyState,
  Input,
  LoadingSpinner,
  Select,
} from '../../components/ui';
import { Modal, ConfirmDialog } from '../../components/Modal';
import DateTimePicker from '../../components/DateTimePicker';
import { formatCOP, formatFecha, formatHora } from '../../utils/format';
import { ymd, MESES, DIAS_SEMANA } from '../../utils/horario';

type Periodo = 'DIA' | 'SEMANA' | 'MES' | 'TODAS';
function rango(p: Periodo, base: Date) {
  if (p === 'TODAS') return {};
  if (p === 'DIA') return { desde: ymd(base), hasta: ymd(base) };
  if (p === 'MES')
    return {
      desde: ymd(new Date(base.getFullYear(), base.getMonth(), 1)),
      hasta: ymd(new Date(base.getFullYear(), base.getMonth() + 1, 0)),
    };
  const lunes = new Date(base);
  lunes.setDate(base.getDate() - ((base.getDay() + 6) % 7));
  const domingo = new Date(lunes);
  domingo.setDate(lunes.getDate() + 6);
  return { desde: ymd(lunes), hasta: ymd(domingo) };
}
function AgendaCitas() {
  const toast = useToast();
  const [paramsAlerta] = useSearchParams();
  const enlaceAlerta = paramsAlerta.toString();
  const [empleados, setEmpleados] = useState<Usuario[]>([]);
  const [empleado, setEmpleado] = useState('');
  const solicitud = useRef(0);
  const [citas, setCitas] = useState<Cita[]>([]),
    [servicios, setServicios] = useState<Servicio[]>([]),
    [perfil, setPerfil] = useState<Usuario | null>(null);
  const [loading, setLoading] = useState(true),
    [error, setError] = useState('');
  const [periodo, setPeriodo] = useState<Periodo>('DIA'),
    [base, setBase] = useState(() => new Date()),
    [filtro, setFiltro] = useState('PENDIENTE');
  const [cobro, setCobro] = useState<number | null>(null);
  const [dia, setDia] = useState(ymd(new Date()));
  const [seleccion, setSeleccion] = useState<number | null>(null),
    [editOpen, setEditOpen] = useState(false),
    [editing, setEditing] = useState<Cita | null>(null),
    [completar, setCompletar] = useState<Cita | null>(null),
    [eliminar, setEliminar] = useState<Cita | null>(null);
  const parametros = () => {
    const r = rango(periodo, base);
    const p: Record<string, string> = {};
    if (r.desde) p.desde = r.desde;
    if (r.hasta) p.hasta = r.hasta;
    if (filtro) p.estado = filtro;
    if (empleado) p.id_empleado = empleado;
    return p;
  };
  const cargar = () => {
    const actual = ++solicitud.current;
    setLoading(true);
    setError('');
    citasApi
      .listar(parametros())
      .then((data) => { if (actual === solicitud.current) setCitas(data); })
      .catch((e) => { if (actual === solicitud.current) setError(getApiError(e)); })
      .finally(() => { if (actual === solicitud.current) setLoading(false); });
    return () => { if (actual === solicitud.current) solicitud.current++; };
  };
  useEffect(cargar, [periodo, base, filtro, empleado]);
  useEffect(() => { const cita=paramsAlerta.get('cita');setSeleccion(cita && /^[1-9]\d*$/.test(cita) ? Number(cita) : null); }, [empleado, enlaceAlerta]);
  useEffect(() => {
    Promise.all([usuariosApi.miPerfil(), serviciosApi.listar()])
      .then(([u, s]) => {
        setPerfil(u);
        setServicios(s);
        if (u.rol === 'ADMIN')
          usuariosApi.listar().then(setEmpleados).catch((e) => toast.error(getApiError(e)));
      })
      .catch((e) => toast.error(getApiError(e)));
  }, []);
  useLiveQuery(['citas'], () => citasApi.listar(parametros()), setCitas, {key:`${periodo}|${base.toISOString()}|${filtro}|${empleado}`, enabled:!loading});
  useLiveQuery(['usuarios','servicios'], () => Promise.all([usuariosApi.miPerfil(), serviciosApi.listar()]), ([u,s]) => {setPerfil(u);setServicios(s);});
  useLiveQuery(['usuarios'], usuariosApi.listar, setEmpleados, {enabled:perfil?.rol === 'ADMIN'});
  const sinComision = perfil?.rol === 'EMPLEADO' && perfil.comision_configurada === false;
  useEffect(() => {
    const params = new URLSearchParams(enlaceAlerta);
    const fecha = params.get('fecha'), profesional = params.get('profesional'), cita = params.get('cita');
    if (!fecha || !/^\d{4}-\d{2}-\d{2}$/.test(fecha) || !Number.isFinite(Date.parse(fecha+'T12:00:00'))) return;
    setBase(new Date(fecha+'T12:00:00'));setDia(fecha);setPeriodo('DIA');setFiltro('');
    if(perfil) setEmpleado(perfil.rol === 'ADMIN' && profesional && /^\d+$/.test(profesional) && Number(profesional)!==perfil.id_usuario ? profesional : '');
    if(cita && /^\d+$/.test(cita))setSeleccion(Number(cita));
  }, [enlaceAlerta,perfil?.id_usuario,perfil?.rol]);
  const accion = async (fn: Promise<unknown>, mensaje: string) => {
    try {
      await fn;
      toast.success(mensaje);
      setSeleccion(null);
      cargar();
    } catch (e) {
      toast.error(getApiError(e));
    }
  };
  const mover = (delta: number) => {
    const d = new Date(base);
    if (periodo === 'MES') d.setMonth(d.getMonth() + delta, 1);
    else d.setDate(d.getDate() + delta * (periodo === 'SEMANA' ? 7 : 1));
    setBase(d);
    setDia(ymd(d));
  };
  const porDia = (fecha: string) =>
    citas.filter((c) => c.fecha.slice(0, 10) === fecha);
  const tarjeta = (c: Cita, compacta = false) => (
    <article
      key={c.id_cita}
      className={`rounded-xl border bg-ink-100 p-3 transition ${seleccion === c.id_cita ? 'border-gold/60 ring-1 ring-gold/20' : 'border-white/10 hover:border-gold/30'}`}
    >
      <button
        type="button"
        onClick={() => setSeleccion(seleccion === c.id_cita ? null : c.id_cita)}
        aria-expanded={seleccion === c.id_cita}
        className="w-full space-y-2 text-left"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="flex items-center gap-1.5 font-semibold text-gold">
            <Clock className="h-3.5 w-3.5" />
            {formatHora(c.hora_inicio)}
          </span>
          <Badge>{c.estado}</Badge>
        </div>
        <p className="truncate font-display text-base font-semibold text-white">
          {c.nombre_cliente}
        </p>
        <p className="flex items-start gap-1.5 text-xs text-gray-400">
          <Scissors className="h-3.5 w-3.5 shrink-0" />
          {c.servicios_nombres || c.servicio_nombre || 'Servicio'}
        </p>
        {!compacta && (
          <p className="flex items-center gap-1.5 text-xs text-gray-500">
            <Phone className="h-3 w-3" />
            {c.telefono_cliente}
          </p>
        )}
        <div className="flex justify-between gap-2 text-xs">
          <span className="text-gray-500">Hasta {formatHora(c.hora_fin)}</span>
          <span className="font-semibold text-gray-200">
            {formatCOP(
              Number(c.precio_final ?? c.precio_estimado ?? 0) +
                Number(c.productos_total || 0),
            )}
            {Number(c.productos_total) > 0 && (
              <span className="block text-[10px] font-normal text-gold">
                Servicio + productos
              </span>
            )}
          </span>
        </div>
      </button>
      {seleccion === c.id_cita && Number(c.id_empleado) === perfil?.id_usuario && (
        <div className="mt-3 flex flex-wrap gap-2 border-t border-white/10 pt-3">
          {c.estado === 'PENDIENTE' && (
            <>
              <button
                disabled={sinComision}
                className="agenda-action text-green-300 disabled:cursor-not-allowed disabled:opacity-40"
                onClick={() => {
                  setCompletar(c);
                }}
              >
                <Check size={13} />
                Cobrar
              </button>
              <button
                disabled={sinComision}
                className="agenda-action text-gold disabled:cursor-not-allowed disabled:opacity-40"
                onClick={() => {
                  setEditing(c);
                  setEditOpen(true);
                }}
              >
                <Pencil size={13} />
                Editar
              </button>
              <button
                className="agenda-action text-orange-300"
                onClick={() =>
                  accion(citasApi.cancelar(c.id_cita), 'Cita cancelada')
                }
              >
                <Ban size={13} />
                Cancelar
              </button>
            </>
          )}
          {c.estado === 'COMPLETADA' && (
            <button type="button" onClick={() => setCobro(c.id_cita)} className="agenda-action text-gold">
              Ver cobro
            </button>
          )}
          {c.estado !== 'COMPLETADA' && (
            <button
              className="agenda-action text-red-300"
              onClick={() => setEliminar(c)}
            >
              <Trash2 size={13} />
              Eliminar
            </button>
          )}
        </div>
      )}
    </article>
  );
  const dayHeader = (fecha: string) => {
    const d = new Date(fecha + 'T12:00:00');
    return (
      <div
        className={`mb-3 flex items-center gap-3 border-b border-white/10 pb-3 ${fecha === ymd(new Date()) ? 'text-gold' : 'text-white'}`}
      >
        <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-gold/10 font-display text-2xl font-bold">
          {d.getDate()}
        </span>
        <div>
          <p className="text-sm font-semibold capitalize">
            {d.toLocaleDateString('es-CO', { weekday: 'long' })}
          </p>
          <p className="text-xs text-gray-500">
            {MESES[d.getMonth()]} · {porDia(fecha).length} citas
          </p>
        </div>
      </div>
    );
  };
  const r = rango(periodo, base);
  const dias: string[] = [];
  if (periodo === 'SEMANA' && r.desde)
    for (let i = 0; i < 7; i++) {
      const d = new Date(r.desde + 'T12:00:00');
      d.setDate(d.getDate() + i);
      dias.push(ymd(d));
    }
  if (periodo === 'TODAS')
    dias.push(...Array.from(new Set(citas.map((c) => c.fecha.slice(0, 10)))));
  const offset =
    (new Date(base.getFullYear(), base.getMonth(), 1).getDay() + 6) % 7;
  const titulo =
    periodo === 'MES'
      ? `${MESES[base.getMonth()]} ${base.getFullYear()}`
      : periodo === 'SEMANA'
        ? `${formatFecha(r.desde!)} — ${formatFecha(r.hasta!)}`
        : periodo === 'TODAS'
          ? 'Todas las citas'
          : formatFecha(ymd(base));
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold text-white">
            {empleado ? `Citas de ${empleados.find((u) => String(u.id_usuario) === empleado)?.nombre || 'profesional'}` : 'Mis citas'}
          </h1>
          <p className="text-sm text-gray-400">
            {empleado ? 'Consulta la agenda y el estado de las citas de este profesional.' : 'Tus citas, servicios y horarios en un solo lugar.'}
          </p>
        </div>
        <Button
          disabled={!perfil || sinComision}
          onClick={() => {
            setEditing(null);
            setEditOpen(true);
          }}
        >
          {empleado ? '+ Nueva cita para mí' : '+ Nueva cita'}
        </Button>
      </div>
      {sinComision && <div role="status" className="rounded-xl border border-gold/30 bg-gold/5 p-4 text-sm text-gray-300">El dueño debe configurar tu comisión antes de que puedas agendar o cobrar servicios. Puedes completar tu perfil desde Usuario.<div className="mt-2"><Button variant="ghost" onClick={() => usuariosApi.miPerfil().then(setPerfil).catch(e => toast.error(getApiError(e)))}>Volver a comprobar</Button></div></div>}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-ink-100 p-3">
        <div className="grid w-full grid-cols-4 gap-1 sm:w-auto">
          {(['DIA', 'SEMANA', 'MES', 'TODAS'] as Periodo[]).map((p) => (
            <button
              key={p}
              onClick={() => setPeriodo(p)}
              aria-pressed={periodo === p}
              className={`min-h-11 rounded-xl px-2 py-2 text-xs sm:px-4 sm:text-sm font-medium transition ${periodo === p ? 'bg-gold/15 text-gold' : 'text-gray-400 hover:bg-white/5'}`}
            >
              {{ DIA: 'Hoy', SEMANA: 'Semana', MES: 'Mes', TODAS: 'Todas' }[p]}
            </button>
          ))}
        </div>
        <div className="flex w-full min-w-0 flex-wrap gap-3 sm:w-auto">
        {perfil?.rol === 'ADMIN' && (
          <Select
            aria-label="Ver citas de"
            value={empleado}
            onChange={(e) => setEmpleado(e.target.value)}
          >
            <option value="">Mis citas</option>
            {empleados.map((u) => (
              <option key={u.id_usuario} value={u.id_usuario}>
                {u.nombre}{u.estado === 'INACTIVO' ? ' (inactivo)' : ''}
              </option>
            ))}
          </Select>
        )}
        <Select
          aria-label="Filtrar por estado"
          value={filtro}
          onChange={(e) => setFiltro(e.target.value)}
        >
          <option value="">Todos los estados</option>
          <option value="PENDIENTE">Pendientes</option>
          <option value="COMPLETADA">Completadas</option>
          <option value="CANCELADA">Canceladas</option>
        </Select>
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-display text-lg font-semibold text-white">
          {titulo}
        </h2>
        {periodo !== 'TODAS' && (
          <div className="flex shrink-0 items-center gap-1">
            <button
              className="agenda-nav"
              aria-label="Periodo anterior"
              onClick={() => mover(-1)}
            >
              <ChevronLeft size={18} />
            </button>
            <button
              className="agenda-nav text-xs"
              onClick={() => {
                setBase(new Date());
                setDia(ymd(new Date()));
              }}
            >
              Hoy
            </button>
            <button
              className="agenda-nav"
              aria-label="Periodo siguiente"
              onClick={() => mover(1)}
            >
              <ChevronRight size={18} />
            </button>
          </div>
        )}
      </div>
      {error ? (
        <p role="alert" className="text-red-300">
          {error}
        </p>
      ) : loading ? (
        <LoadingSpinner />
      ) : periodo === 'MES' ? (
        <>
          <div className="overflow-hidden rounded-2xl border border-white/10 bg-ink-100">
            <div className="grid grid-cols-7 border-b border-white/10 bg-gold/5 text-center text-xs text-gold">
              {DIAS_SEMANA.map((d) => (
                <span key={d} className="py-3">
                  {d}
                </span>
              ))}
            </div>
            <div className="grid grid-cols-7">
              {Array.from({ length: offset }, (_, i) => (
                <div
                  key={'empty' + i}
                  className="border-b border-r border-white/5 bg-ink-900/40"
                />
              ))}
              {Array.from(
                {
                  length: new Date(
                    base.getFullYear(),
                    base.getMonth() + 1,
                    0,
                  ).getDate(),
                },
                (_, i) => {
                  const fecha = ymd(
                      new Date(base.getFullYear(), base.getMonth(), i + 1),
                    ),
                    items = porDia(fecha);
                  return (
                    <div
                      key={fecha}
                      className={`min-h-16 min-w-0 border-b border-r border-white/5 p-1 sm:min-h-32 sm:p-2 ${fecha === dia ? 'bg-gold/5' : ''}`}
                    >
                      <button
                        onClick={() => setDia(fecha)}
                        aria-label={`Ver citas del ${formatFecha(fecha)}`}
                        className={`mb-1 flex h-9 w-full sm:h-8 sm:w-8 items-center justify-center rounded-full text-xs ${fecha === dia ? 'bg-gold text-ink-900' : fecha === ymd(new Date()) ? 'text-gold ring-1 ring-gold/40' : 'text-gray-300'}`}
                      >
                        {i + 1}
                      </button>
                      <div className="hidden space-y-1 xl:block">
                        {items.slice(0, 2).map((c) => (
                          <button
                            key={c.id_cita}
                            onClick={() => {
                              setDia(fecha);
                              setSeleccion(c.id_cita);
                            }}
                            className="block w-full truncate rounded bg-gold/10 px-1 py-1 text-left text-[10px] text-gold"
                          >
                            {formatHora(c.hora_inicio)} {c.nombre_cliente}
                          </button>
                        ))}
                      </div>
                      {!!items.length && (
                        <button
                          onClick={() => setDia(fecha)}
                          className="w-full break-normal text-[10px] text-gold sm:w-auto sm:text-xs"
                        >
                          {items.length}
                          <span className="hidden sm:inline"> citas</span>
                        </button>
                      )}
                    </div>
                  );
                },
              )}
            </div>
          </div>
          <section>
            {dayHeader(dia)}
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {porDia(dia).map((c) => tarjeta(c))}
            </div>
            {!porDia(dia).length && (
              <p className="py-5 text-center text-sm text-gray-500">
                Sin citas para este día.
              </p>
            )}
          </section>
        </>
      ) : periodo === 'DIA' ? (
        <section className="rounded-2xl border border-white/10 bg-ink-100/40 p-4">
          {dayHeader(ymd(base))}
          <div className="space-y-3">
            {porDia(ymd(base)).map((c) => (
              <div key={c.id_cita} className="min-w-0">
                {tarjeta(c)}
              </div>
            ))}
          </div>
          {!citas.length && (
            <EmptyState
              title={empleado ? 'Sin citas para este día' : 'Tu día está libre'}
              subtitle="Las nuevas reservas aparecerán aquí."
            />
          )}
        </section>
      ) : (
        <div className="min-w-0">
          <div
            className={
              periodo === 'SEMANA'
                ? 'grid gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 min-[1920px]:grid-cols-7'
                : 'grid gap-5 md:grid-cols-2 xl:grid-cols-3'
            }
          >
            {dias.map((fecha) => (
              <section
                key={fecha}
                className="rounded-2xl border border-white/10 bg-ink-100/30 p-3"
              >
                {dayHeader(fecha)}
                <div className="space-y-3">
                  {porDia(fecha).map((c) => tarjeta(c, periodo === 'SEMANA'))}
                </div>
                {!porDia(fecha).length && (
                  <p className="py-6 text-center text-xs text-gray-500">
                    Sin citas
                  </p>
                )}
              </section>
            ))}
          </div>
          {!dias.length && (
            <EmptyState
              title="Sin citas"
              subtitle="Tus reservas aparecerán en la agenda."
            />
          )}
        </div>
      )}
      {editOpen && perfil && (
        <CitaFormModal
          cita={editing}
          servicios={servicios}
          perfil={perfil}
          onClose={() => setEditOpen(false)}
          onSaved={() => {
            setEditOpen(false);
            cargar();
          }}
        />
      )}
      {cobro !== null && <VerCobroModal idCita={cobro} onClose={() => setCobro(null)} onUpdated={cargar} />}
      {completar && (
        <CompletarModal
          cita={completar}
          onClose={() => setCompletar(null)}
          onSaved={() => {
            setCompletar(null);
            cargar();
          }}
        />
      )}
      <ConfirmDialog
        open={!!eliminar}
        title="Eliminar cita"
        message={`¿Eliminar la cita de ${eliminar?.nombre_cliente}?`}
        onCancel={() => setEliminar(null)}
        onConfirm={async () => {
          if (eliminar) {
            await accion(citasApi.eliminar(eliminar.id_cita), 'Cita eliminada');
            setEliminar(null);
          }
        }}
      />
    </div>
  );
}

// ---------- Modal crear/editar ----------
function CitaFormModal({
  cita,
  servicios,
  perfil,
  onClose,
  onSaved,
}: {
  cita: Cita | null;
  servicios: Servicio[];
  perfil: Usuario;
  onClose: () => void;
  onSaved: () => void;
}) {
  const toast = useToast();
  const [f, setF] = useState({
    nombre_cliente: cita?.nombre_cliente || '',
    telefono_cliente: cita?.telefono_cliente || '',
    documento_cliente: cita?.documento_cliente || '',
    id_empleado: String(perfil.id_usuario),
    fecha: cita?.fecha || '',
    hora_inicio: cita?.hora_inicio?.slice(0, 5) || '',
    estado: cita?.estado || 'PENDIENTE',
  });
  const [sel, setSel] = useState<number[]>(
    cita?.id_servicio ? [cita.id_servicio] : [],
  );
  const [loading, setLoading] = useState(false);
  const toggle = (id: number) =>
    setSel((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));

  // Buscador de clientes ya registrados
  const [buscar, setBuscar] = useState('');
  const [resultados, setResultados] = useState<Cliente[]>([]);
  const [mostrarLista, setMostrarLista] = useState(false);

  // Al editar, carga los servicios reales de la cita
  useEffect(() => {
    if (cita)
      citasApi
        .obtener(cita.id_cita)
        .then((c) => setSel(c.servicios || []))
        .catch(() => {});
  }, [cita]);

  // Busca clientes mientras el barbero escribe (con pequeño retardo)
  useEffect(() => {
    if (buscar.trim().length < 2) {
      setResultados([]);
      return;
    }
    const t = setTimeout(() => {
      clientesApi
        .listar(buscar.trim())
        .then((data) => {
          setResultados(data.slice(0, 6));
          setMostrarLista(true);
        })
        .catch(() => {});
    }, 300);
    return () => clearTimeout(t);
  }, [buscar]);

  const elegirCliente = (c: Cliente) => {
    setF((p) => ({
      ...p,
      nombre_cliente: c.nombre,
      telefono_cliente: c.telefono || '',
      documento_cliente: c.documento,
    }));
    setBuscar('');
    setResultados([]);
    setMostrarLista(false);
  };

  const limpiarCliente = () => {
    setF((p) => ({
      ...p,
      nombre_cliente: '',
      telefono_cliente: '',
      documento_cliente: '',
    }));
    setBuscar('');
    setResultados([]);
  };

  const totalPrecio = servicios
    .filter((s) => sel.includes(s.id_servicio))
    .reduce((a, s) => a + Number(s.precio || 0), 0);
  const durTotal =
    servicios
      .filter((s) => sel.includes(s.id_servicio))
      .reduce((a, s) => a + (s.duracion_minutos || 0), 0) || 30;

  const serviciosDelProf = servicios.filter((s) =>
    perfil.servicios?.includes(s.id_servicio),
  );

  const guardar = async () => {
    if (!f.nombre_cliente)
      return toast.error('Busca y selecciona un cliente registrado.');
    if (!sel.length) return toast.error('Selecciona al menos un servicio.');
    if (!f.fecha || !f.hora_inicio)
      return toast.error('Elige el día y la hora de la cita.');
    setLoading(true);
    try {
      const payload = {
        nombre_cliente: f.nombre_cliente,
        telefono_cliente: f.telefono_cliente,
        documento_cliente: f.documento_cliente || undefined,
        servicios: sel,
        id_empleado: f.id_empleado ? Number(f.id_empleado) : null,
        fecha: f.fecha,
        hora_inicio: f.hora_inicio,
        estado: f.estado as EstadoCita,
      };
      if (cita) await citasApi.actualizar(cita.id_cita, payload);
      else await citasApi.crear(payload);
      toast.success(cita ? 'Cita actualizada' : 'Cita creada');
      onSaved();
    } catch (e) {
      toast.error(getApiError(e));
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal open onClose={onClose} title={cita ? 'Editar cita' : 'Nueva cita'}>
      <div className="space-y-4">
        {/* Cliente: se elige desde el buscador (debe estar registrado en Clientes) */}
        {f.nombre_cliente ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-gold/30 bg-gold/5 p-3">
            <div className="flex min-w-0 items-center gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-full bg-gold-gradient font-bold text-ink-900">
                {f.nombre_cliente.charAt(0).toUpperCase()}
              </span>
              <div>
                <p className="font-semibold text-white">{f.nombre_cliente}</p>
                <p className="flex items-center gap-1.5 text-xs text-gray-400">
                  <IdCard className="h-3 w-3" /> {f.documento_cliente || '—'}
                  {f.telefono_cliente ? (
                    <>
                      <span className="mx-1">·</span>
                      <Phone className="h-3 w-3" /> {f.telefono_cliente}
                    </>
                  ) : (
                    ''
                  )}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={limpiarCliente}
              className="text-xs font-semibold text-gold hover:underline"
            >
              Cambiar
            </button>
          </div>
        ) : (
          <div className="relative">
            <Input
              label="Buscar cliente *"
              value={buscar}
              onChange={(e) => setBuscar(e.target.value)}
              onFocus={() => resultados.length && setMostrarLista(true)}
              placeholder="Nombre, documento o teléfono"
              autoComplete="off"
            />
            {mostrarLista && resultados.length > 0 && (
              <ul className="absolute z-20 mt-1 max-h-56 w-full overflow-y-auto rounded-xl border border-white/10 bg-ink-900 shadow-card">
                {resultados.map((c) => (
                  <li key={c.id_cliente}>
                    <button
                      type="button"
                      onClick={() => elegirCliente(c)}
                      className="flex w-full items-center justify-between gap-2 px-4 py-2.5 text-left text-sm transition hover:bg-gold/10"
                    >
                      <span className="text-white">{c.nombre}</span>
                      <span className="flex items-center gap-1 text-xs text-gray-500">
                        <IdCard className="h-3 w-3" /> {c.documento}
                        {c.telefono ? ` · ${c.telefono}` : ''}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {buscar.trim().length >= 2 && !resultados.length && (
              <p className="mt-1 text-xs text-gray-500">
                Sin resultados. Registra al cliente primero en{' '}
                <span className="text-gold">Clientes</span>.
              </p>
            )}
          </div>
        )}
        {/* Luego los servicios que ese profesional ofrece */}
        <div>
          <p className="mb-2 text-xs font-medium uppercase tracking-wide text-gray-400">
            Servicios (elige uno o varios)
          </p>
          {!serviciosDelProf.length ? (
            <p className="rounded-xl border border-dashed border-white/10 p-3 text-xs text-gray-400">
              Configura los servicios que ofreces en{' '}
              <Link to="/admin/usuario" className="text-gold">
                Usuario
              </Link>
              .
            </p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {serviciosDelProf.map((s) => (
                <button
                  key={s.id_servicio}
                  type="button"
                  onClick={() => toggle(s.id_servicio)}
                  className={`rounded-full border px-3 py-1.5 text-xs font-medium transition ${
                    sel.includes(s.id_servicio)
                      ? 'border-gold bg-gold/15 text-gold'
                      : 'border-white/10 text-gray-400 hover:border-gold/40'
                  }`}
                >
                  {s.nombre} · {formatCOP(s.precio)}
                </button>
              ))}
            </div>
          )}
          {!!sel.length && (
            <p className="mt-2 text-xs text-gray-400">
              Total estimado:{' '}
              <span className="font-bold text-gold">
                {formatCOP(totalPrecio)}
              </span>
            </p>
          )}
        </div>

        {/* Selector visual de día y hora */}
        <div>
          <p className="mb-2 text-xs font-medium uppercase tracking-wide text-gray-400">
            Fecha y hora *
          </p>
          <DateTimePicker
            idEmpleado={f.id_empleado ? Number(f.id_empleado) : undefined}
            duracion={durTotal}
            fecha={f.fecha?.slice(0, 10) || ''}
            hora={f.hora_inicio || ''}
            onChange={(fe, ho) =>
              setF((p) => ({ ...p, fecha: fe, hora_inicio: ho }))
            }
            excluir={
              cita
                ? {
                    fecha: cita.fecha?.slice(0, 10),
                    hora: cita.hora_inicio?.slice(0, 5),
                  }
                : undefined
            }
            apertura={perfil.hora_apertura}
            cierre={perfil.hora_cierre}
            dias={perfil.dias_atencion}
          />
          {f.fecha && f.hora_inicio && (
            <p className="mt-2 text-xs text-gray-400">
              Seleccionado:{' '}
              <span className="font-semibold text-gold">
                {formatFecha(f.fecha)} · {formatHora(f.hora_inicio)}
              </span>
            </p>
          )}
        </div>

        <div className="form-actions">
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button loading={loading} onClick={guardar}>
            Guardar
          </Button>
        </div>
      </div>
    </Modal>
  );
}

export default function AppointmentsPage() {
  const [metodosOpen, setMetodosOpen] = useState(false);
  return (
    <div className="space-y-5">
      <div className="flex justify-end">
        <Button
          variant="outline"
          className="sm:ml-auto"
          onClick={() => setMetodosOpen(true)}
        >
          Métodos de pago
        </Button>
      </div>
      {metodosOpen && (
        <MetodosPagoModal onClose={() => setMetodosOpen(false)} />
      )}
      <AgendaCitas />
    </div>
  );
}
