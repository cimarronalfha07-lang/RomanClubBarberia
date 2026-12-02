import {useLogo} from '../../services/MarcaContext';
import { useLiveQuery } from '../../services/tiempo-real';
import { APERTURA, CIERRE, DIAS_SEMANA, DIAS_ATENCION_DEFAULT, MESES, toMin, toHHMM, toHora12, ymd, horaAMin, calcularSlots, type BusyRange } from '../../utils/horario';
import { useEffect, useMemo, useState, useRef } from 'react';
import { Link } from 'react-router-dom';
import { citasApi, serviciosApi, configApi, clientesApi } from '../../services';
import { getApiError } from '../../services/api';
import type { Servicio, ConfigSitio, CategoriaServicio } from '../../types';
import {
  CheckCircle2,
  MessageCircle,
  Scissors,
  Sparkles,
  Clock,
} from 'lucide-react';
import { Button, Input } from '../../components/ui';
import { useToast } from '../../components/Toast';
import { formatCOP } from '../../utils/format';

interface Prof {
  id_usuario: number;
  nombre: string;
  hora_apertura?: string | null;
  hora_cierre?: string | null;
  dias_atencion?: number[];
}

export default function BookingPage() {
  const logo=useLogo();
  const toast = useToast();

  const [config, setConfig] = useState<ConfigSitio>({});
  const [servicios, setServicios] = useState<Servicio[]>([]);
  const [paso, setPaso] = useState(1);
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, [paso]);

  // Selecciones
  const [categoria, setCategoria] = useState<CategoriaServicio | null>(null);
  const [serviciosSel, setServiciosSel] = useState<Servicio[]>([]);
  const [profesional, setProfesional] = useState<Prof | null>(null);
  const [fecha, setFecha] = useState<string | null>(null);
  const [hora, setHora] = useState<number | null>(null);
  const [datos, setDatos] = useState({
    documento_cliente: '',
    nombre_cliente: '',
    telefono_cliente: '',
  });

  const [autocompletado, setAutocompletado] = useState('');
  const secuencia = useRef(0);
  const ultimaConsulta = useRef('');
  const datosEditados = useRef({nombre: false, telefono: false});
  const cambiarDocumento = (valor: string) => {
    secuencia.current++;
    ultimaConsulta.current = '';
    datosEditados.current = {nombre: false, telefono: false};
    setAutocompletado('');
    setDatos({documento_cliente: valor, nombre_cliente: '', telefono_cliente: ''});
  };
  const buscarCliente = async () => {
    const documento = datos.documento_cliente.trim();
    if (!documento || documento === ultimaConsulta.current) return;
    ultimaConsulta.current = documento;
    const consulta = ++secuencia.current;
    setAutocompletado('Buscando tus datos…');
    try {
      const resultado = await clientesApi.autocompletar(documento);
      if (consulta !== secuencia.current) return;
      if (resultado.coincide) {
        const nombre = datosEditados.current.nombre;
        const telefono = datosEditados.current.telefono;
        setDatos(d => ({...d,
          nombre_cliente: nombre ? d.nombre_cliente : resultado.nombre || '',
          telefono_cliente: telefono ? d.telefono_cliente : resultado.telefono || '',
        }));
        setAutocompletado('Datos encontrados. Revisa tu nombre y WhatsApp antes de confirmar.');
      } else setAutocompletado('Primera visita: completa tu nombre y WhatsApp.');
    } catch(e) {
      if (consulta !== secuencia.current) return;
      ultimaConsulta.current = '';
      setAutocompletado(getApiError(e, 'Puedes escribir tus datos y continuar.'));
    }
  };

  const [busyError, setBusyError] = useState(false);
  const [consultando, setConsultando] = useState(false);
  const [busy, setBusy] = useState<Record<string, BusyRange[]>>({});
  const [enviando, setEnviando] = useState(false);
  const [listo, setListo] = useState(false);

  const ahora = useMemo(() => new Date(), []);
  const hoyStr = ymd(ahora);
  const ahoraMin = ahora.getHours() * 60 + ahora.getMinutes();

  useEffect(() => {
    serviciosApi
      .publicos()
      .then(setServicios)
      .catch(() => {});
    configApi
      .publica()
      .then(setConfig)
      .catch(() => {});
  }, []);

  const categorias = useMemo(
    () => Array.from(new Set(servicios.map((s) => s.categoria))),
    [servicios]
  );
  const serviciosCat = servicios.filter((s) => s.categoria === categoria);

  // Duración y precio totales de los servicios elegidos
  const durTotal =
    serviciosSel.reduce((a, s) => a + (s.duracion_minutos || 0), 0) || 30;
  const precioTotal = serviciosSel.reduce(
    (a, s) => a + Number(s.precio || 0),
    0
  );

  // Profesionales que pueden hacer TODOS los servicios elegidos (intersección)
  const profesionales = useMemo<Prof[]>(() => {
    if (!serviciosSel.length) return [];
    let comunes: Prof[] = serviciosSel[0].profesionales || [];
    for (const s of serviciosSel.slice(1)) {
      const ids = new Set((s.profesionales || []).map((p) => p.id_usuario));
      comunes = comunes.filter((p) => ids.has(p.id_usuario));
    }
    return comunes;
  }, [serviciosSel]);

  // ===== Calendario =====
  const [verMes, setVerMes] = useState(
    () => new Date(ahora.getFullYear(), ahora.getMonth(), 1)
  );

  const aplicarDisponibilidad = (rows: Awaited<ReturnType<typeof citasApi.disponibilidad>>) => {
    const map: Record<string, BusyRange[]> = {};
    rows.forEach(r => { (map[r.fecha] ||= []).push({startMin:toMin(r.hora_inicio),endMin:toMin(r.hora_fin || r.hora_inicio)}); });
    setBusy(map); setBusyError(false);
  };
  const consultarDisponibilidad = () => citasApi.disponibilidad({
    id_empleado:profesional?.id_usuario,
    desde:ymd(new Date(verMes.getFullYear(),verMes.getMonth(),1)),
    hasta:ymd(new Date(verMes.getFullYear(),verMes.getMonth()+1,0)),
  });
  useEffect(() => {
    if (!profesional || !serviciosSel.length) return;
    let vigente = true;
    setConsultando(true); setBusyError(false);
    consultarDisponibilidad().then(rows => { if (vigente) aplicarDisponibilidad(rows); })
      .catch(() => { if (vigente) setBusyError(true); })
      .finally(() => { if (vigente) setConsultando(false); });
    return () => { vigente = false; };
  }, [profesional, serviciosSel, verMes]);
  useLiveQuery(['agenda'], () => consultarDisponibilidad().catch(e => {setBusyError(true);throw e;}), aplicarDisponibilidad,
    {key:`${profesional?.id_usuario}|${ymd(verMes)}`, enabled:!!profesional && !!serviciosSel.length && !consultando && !listo});
  useLiveQuery(['configuracion'], configApi.publica, setConfig);
  useLiveQuery(['servicios'], serviciosApi.publicos, nuevos => {
    setServicios(nuevos);
    setServiciosSel(prev => prev.map(s => nuevos.find(n => n.id_servicio === s.id_servicio) || s));
    setProfesional(prev => prev ? nuevos.flatMap(s => s.profesionales || []).find(p => p.id_usuario === prev.id_usuario) || prev : null);
  }, {enabled:!listo});

  // Jornada del profesional elegido (su propio horario)
  const diasAtencion = profesional?.dias_atencion ?? DIAS_ATENCION_DEFAULT;
  const apertura = horaAMin(profesional?.hora_apertura, APERTURA);
  const cierre = horaAMin(profesional?.hora_cierre, CIERRE);

  const celdas = useMemo(() => {
    const y = verMes.getFullYear(),
      m = verMes.getMonth();
    const offset = (new Date(y, m, 1).getDay() + 6) % 7;
    const dias = new Date(y, m + 1, 0).getDate();
    const arr: ({
      dia: number;
      fecha: string;
      estado: 'pasado' | 'lleno' | 'libre' | 'cerrado';
    } | null)[] = [];
    for (let i = 0; i < offset; i++) arr.push(null);
    for (let d = 1; d <= dias; d++) {
      const f = ymd(new Date(y, m, d));
      let estado: 'pasado' | 'lleno' | 'libre' | 'cerrado';
      if (f < hoyStr) estado = 'pasado';
      else if (!diasAtencion.includes(new Date(f + 'T12:00:00').getDay())) estado = 'cerrado';
      else
        estado = calcularSlots(
          f,
          busy[f] || [],
          durTotal,
          hoyStr,
          ahoraMin,
          apertura,
          cierre,
          diasAtencion
        ).some((s) => s.free)
          ? 'libre'
          : 'lleno';
      arr.push({ dia: d, fecha: f, estado });
    }
    return arr;
  }, [verMes, busy, durTotal, hoyStr, ahoraMin, apertura, cierre, diasAtencion]);

  const slotsDia = fecha
    ? calcularSlots(
        fecha,
        busy[fecha] || [],
        durTotal,
        hoyStr,
        ahoraMin,
        apertura,
        cierre,
        diasAtencion
      )
    : [];

  // ===== Navegación =====
  const elegirCategoria = (c: CategoriaServicio) => {
    setCategoria(c);
    setServiciosSel([]);
    setProfesional(null);
    setPaso(2);
  };
  const toggleServicio = (s: Servicio) => {
    setServiciosSel((prev) =>
      prev.some((x) => x.id_servicio === s.id_servicio)
        ? prev.filter((x) => x.id_servicio !== s.id_servicio)
        : [...prev, s]
    );
    setProfesional(null);
    setFecha(null);
    setHora(null);
  };
  const continuarServicios = () => {
    if (!serviciosSel.length) return toast.error('Elige al menos un servicio.');
    if (profesionales.length === 1) {
      setProfesional(profesionales[0]);
      setPaso(4);
    } else {
      setPaso(3);
    }
  };
  const elegirProfesional = (p: Prof) => {
    setProfesional(p);
    setFecha(null);
    setHora(null);
    setPaso(4);
  };
  const elegirFecha = (f: string) => {
    setFecha(f);
    setHora(null);
    setPaso(5);
  };
  const elegirHora = (m: number) => {
    setHora(m);
    setPaso(6);
  };

  const horarioVigente = !consultando && !busyError && hora !== null && slotsDia.some(s => s.start === hora && s.free);
  const seleccionVigente = serviciosSel.every(s => servicios.some(n => n.id_servicio === s.id_servicio && n.profesionales?.some(p => p.id_usuario === profesional?.id_usuario)));
  const confirmar = async () => {
    if (!horarioVigente || !seleccionVigente) return toast.error('Revisa el profesional y el horario antes de confirmar. Tus datos siguen guardados en el formulario.');
    if (!datos.documento_cliente) return toast.error('Ingresa tu documento.');
    if (!datos.nombre_cliente || !datos.telefono_cliente)
      return toast.error('Ingresa tu nombre y teléfono.');
    const payload = {
      documento_cliente: datos.documento_cliente,
      nombre_cliente: datos.nombre_cliente,
      telefono_cliente: datos.telefono_cliente,
      servicios: serviciosSel.map((s) => s.id_servicio),
      id_empleado: profesional?.id_usuario,
      fecha: fecha!,
      hora_inicio: toHHMM(hora!),
    };
    setEnviando(true);
    try {
      await citasApi.crearPublic(payload);
      setListo(true);
    } catch (e) {
      toast.error(getApiError(e));
      if (profesional && fecha) {
        citasApi
          .disponibilidad({ id_empleado: profesional.id_usuario, fecha })
          .then((rows) => {
            setBusy((prev) => ({
              ...prev,
              [fecha]: rows.map((r) => ({
                startMin: toMin(r.hora_inicio),
                endMin: toMin(r.hora_fin || r.hora_inicio),
              })),
            }));
          });
        setPaso(5);
      }
    } finally {
      setEnviando(false);
    }
  };

  const pasoActual = listo ? 7 : paso;
  const enCurso =
    new Date(verMes.getFullYear(), verMes.getMonth(), 1) <=
    new Date(ahora.getFullYear(), ahora.getMonth(), 1);

  const resumen = (
    <Resumen
      servicios={serviciosSel}
      precioTotal={precioTotal}
      durTotal={durTotal}
      profesional={profesional}
      fecha={fecha}
      hora={hora}
    />
  );

  // ===== Éxito =====
  if (listo) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-ink p-4">
        <div className="animate-fade-up max-w-md w-full card-dark p-4 text-center sm:p-8">
          <div className="mx-auto mb-4 flex h-20 w-20 items-center justify-center rounded-full bg-green-500/15 text-green-400">
            <CheckCircle2 className="h-10 w-10" />
          </div>
          <h1 className="font-display text-2xl font-bold text-white">
            ¡Solicitud enviada!
          </h1>
          <p className="mt-3 text-gray-400">
            Tu cita quedó como pendiente. Te confirmaremos pronto por WhatsApp.
          </p>
          <div className="mt-6 rounded-xl border border-white/10 bg-ink-50/40 p-4 text-left text-sm">
            {resumen}
          </div>
          <div className="mt-6 flex flex-col gap-3">
            {config.whatsapp && (
              <a
                href={`https://wa.me/${config.whatsapp}`}
                target="_blank"
                rel="noreferrer"
                className="btn-gold w-full"
              >
                <MessageCircle className="h-4 w-4" /> Escríbenos por WhatsApp
              </a>
            )}
            <Link to="/" className="btn-outline w-full">
              Volver al inicio
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-ink">
      <header className="sticky top-0 z-30 border-b border-white/10 bg-ink/90 backdrop-blur">
        <div className="mx-auto flex max-w-4xl items-center justify-between px-4 sm:px-6 py-3">
          <Link to="/" className="flex min-w-0 items-center gap-3">
            <img
              src={logo}
              alt="Roman Club"
              className="h-10 w-10 rounded-full ring-1 ring-gold/40"
            />
            <div className="leading-tight">
              <p className="font-display font-bold text-white">Roman Club</p>
              <p className="text-[10px] uppercase tracking-[0.25em] text-gold">
                Reservas
              </p>
            </div>
          </Link>
          <Link to="/" className="text-sm text-gray-400 hover:text-gold">
            ✕ Cerrar
          </Link>
        </div>
      </header>

      <div className="mx-auto max-w-4xl px-4 py-5 sm:px-6 sm:py-8">
        <Stepper
          paso={pasoActual}
          onJump={(p) => {
            if (p < pasoActual) setPaso(p);
          }}
        />

        <div className="mt-8">
          {/* PASO 1: Categoría */}
          {paso === 1 && (
            <Step
              titulo="¿Qué te quieres hacer?"
              sub="Elige el tipo de servicio"
            >
              <div className="grid gap-4 sm:grid-cols-2">
                {categorias.map((c) => (
                  <button
                    key={c}
                    onClick={() => elegirCategoria(c)}
                    className="group card-dark flex flex-col items-center gap-3 p-5 transition sm:p-8 hover:-translate-y-1 hover:border-gold/40 hover:shadow-gold-sm"
                  >
                    <span className="text-gold">
                      {c === 'BARBERIA' ? (
                        <Scissors className="h-12 w-12" />
                      ) : (
                        <Sparkles className="h-12 w-12" />
                      )}
                    </span>
                    <span className="font-display text-xl font-semibold text-white">
                      {c === 'BARBERIA'
                        ? 'Barbería'
                        : c === 'MANICURISMO'
                          ? 'Manicurismo'
                          : 'Otros'}
                    </span>
                    <span className="text-xs text-gray-500">
                      {servicios.filter((s) => s.categoria === c).length}{' '}
                      servicios
                    </span>
                  </button>
                ))}
              </div>
            </Step>
          )}

          {/* PASO 2: Servicios (selección múltiple) */}
          {paso === 2 && (
            <Step titulo="Elige tus servicios" sub="Puedes elegir varios">
              <div className="grid gap-3 sm:grid-cols-2">
                {serviciosCat.map((s) => {
                  const sel = serviciosSel.some(
                    (x) => x.id_servicio === s.id_servicio
                  );
                  return (
                    <button
                      key={s.id_servicio}
                      onClick={() => toggleServicio(s)}
                      className={`group flex items-center justify-between gap-3 rounded-2xl border p-4 text-left sm:p-5 transition ${
                        sel
                          ? 'border-gold bg-gold/10 shadow-gold-sm'
                          : 'border-white/5 bg-ink-100 hover:border-gold/40'
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <span
                          className={`flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-md border text-xs ${sel ? 'border-gold bg-gold text-ink-900' : 'border-white/20 text-transparent'}`}
                        >
                          ✓
                        </span>
                        <div>
                          <p className="font-semibold text-white">{s.nombre}</p>
                          <p className="flex items-center gap-1 text-xs text-gray-500">
                            <Clock className="h-3 w-3" /> {s.duracion_minutos}{' '}
                            min
                          </p>
                        </div>
                      </div>
                      <span className="shrink-0 font-display text-base font-bold text-gold sm:text-lg">
                        {formatCOP(s.precio)}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Resumen flotante + continuar */}
              <div className="mt-5 flex flex-col items-stretch justify-between gap-3 sm:sticky sm:bottom-4 sm:flex-row sm:items-center sm:gap-4 rounded-2xl border border-gold/30 bg-ink-900/95 p-4 backdrop-blur">
                <div className="text-sm">
                  <p className="text-gray-400">
                    {serviciosSel.length} servicio(s) · {durTotal} min
                  </p>
                  <p className="shrink-0 font-display text-base font-bold text-gold sm:text-lg">
                    {formatCOP(precioTotal)}
                  </p>
                </div>
                <Button
                  onClick={continuarServicios}
                  disabled={!serviciosSel.length}
                >
                  Continuar →
                </Button>
              </div>
            </Step>
          )}

          {/* PASO 3: Profesional */}
          {paso === 3 && (
            <Step
              titulo="¿Con quién quieres tu cita?"
              sub="Profesionales listos para atenderte"
            >
              <div className="grid gap-4 sm:grid-cols-2">
                {profesionales.map((p) => (
                  <button
                    key={p.id_usuario}
                    onClick={() => elegirProfesional(p)}
                    className="group card-dark flex items-center gap-4 p-5 text-left transition hover:border-gold/40 hover:shadow-gold-sm"
                  >
                    <span className="flex h-12 w-12 shrink-0 items-center sm:h-14 sm:w-14 justify-center rounded-full bg-gold-gradient text-xl font-bold text-ink-900">
                      {p.nombre.charAt(0)}
                    </span>
                    <div>
                      <p className="font-semibold text-white">{p.nombre}</p>
                      <p className="text-xs text-gold">Disponible</p>
                    </div>
                  </button>
                ))}
                {!profesionales.length && (
                  <p className="text-sm text-gray-500">
                    Ningún profesional realiza todos esos servicios juntos.
                    Prueba reservándolos por separado.
                  </p>
                )}
              </div>
            </Step>
          )}

          {/* PASO 4: Calendario */}
          {paso === 4 && (
            <Step
              titulo="Elige el día"
              sub="Elige uno de los días de atención del profesional. Los días sin cupo aparecen en rojo."
            >
              <div className="mx-auto max-w-md card-dark p-3 sm:p-5">
                <div className="mb-4 flex items-center justify-between">
                  <button
                    disabled={enCurso}
                    onClick={() =>
                      setVerMes(
                        new Date(verMes.getFullYear(), verMes.getMonth() - 1, 1)
                      )
                    }
                    className="calendar-nav"
                  >
                    ‹
                  </button>
                  <p className="font-display font-semibold text-white">
                    {MESES[verMes.getMonth()]} {verMes.getFullYear()}
                  </p>
                  <button
                    onClick={() =>
                      setVerMes(
                        new Date(verMes.getFullYear(), verMes.getMonth() + 1, 1)
                      )
                    }
                    className="calendar-nav"
                  >
                    ›
                  </button>
                </div>
                <div className="calendar-weekdays">
                  {DIAS_SEMANA.map((d) => (
                    <span key={d}>{d}</span>
                  ))}
                </div>
                <div className="grid grid-cols-7 gap-1">
                  {celdas.map((c, i) =>
                    c === null ? (
                      <span key={i} />
                    ) : (
                      <button
                        key={i}
                        disabled={c.estado !== 'libre' || busyError || consultando}
                        onClick={() => elegirFecha(c.fecha)}
                        className="calendar-day"
                data-selected={fecha === c.fecha && c.estado === 'libre'}
                data-state={c.estado}
                title={c.estado === 'cerrado' ? 'No atiende este día' : undefined}
                aria-pressed={fecha === c.fecha}
                aria-label={c.fecha}
                      >
                        {c.dia}
                      </button>
                    )
                  )}
                </div>
                <div className="mt-4 flex justify-center gap-4 text-[11px] text-gray-500">
                  <span className="flex items-center gap-1">
                    <span className="h-3 w-3 rounded bg-ink-50/60" /> Libre
                  </span>
                  <span className="flex items-center gap-1">
                    <span className="h-3 w-3 rounded bg-red-500/30" /> Lleno
                  </span>
          <span className="flex items-center gap-1"><span className="h-2 w-2 rounded border border-white/15" /> No atiende</span>
                </div>
              </div>
            </Step>
          )}

          {/* PASO 5: Hora */}
          {paso === 5 && (
            <Step
              titulo="Elige la hora"
              sub={`Duración total: ${durTotal} min · en rojo lo ocupado, en gris lo que ya pasó`}
            >
              <div className="grid grid-cols-2 gap-2 min-[380px]:grid-cols-3 sm:grid-cols-4 md:grid-cols-6">
                {slotsDia.map((s) => (
                  <button
                    key={s.start}
                    disabled={!s.free || busyError || consultando}
                    title={
                      s.estado === 'pasado'
                        ? 'Ya pasó'
                        : s.estado === 'ocupado'
                          ? 'Ocupado'
                          : ''
                    }
                    onClick={() => elegirHora(s.start)}
                    className={`rounded-xl border px-2 py-3 text-sm font-medium transition ${
                      s.estado === 'libre'
                        ? 'border-white/10 text-gray-200 hover:border-gold hover:bg-gold/10 hover:text-gold'
                        : s.estado === 'ocupado'
                          ? 'cursor-not-allowed border-red-500/20 bg-red-500/10 text-red-400/70 line-through'
                          : 'cursor-not-allowed border-white/5 text-gray-600 opacity-50'
                    } ${hora === s.start ? '!border-gold !bg-gold !text-ink-900' : ''}`}
                  >
                    {toHora12(s.start)}
                  </button>
                ))}
              </div>
              {!slotsDia.some((s) => s.free) && (
                <p className="mt-4 text-center text-sm text-gray-400">
                  No hay horas disponibles este día. Elige otra fecha.
                </p>
              )}
            </Step>
          )}

          {/* PASO 6: Datos */}
          {paso === 6 && (
            <Step titulo="Tus datos" sub="Confirma tu reserva">
              <div className="mx-auto max-w-lg space-y-5">
                <div className="rounded-xl border border-gold/20 bg-gold/5 p-4 text-sm">
                  {resumen}
                </div>
                <p className="text-sm text-gray-400">Si ya nos visitaste, escribe tu documento para completar tu nombre y WhatsApp.</p>
                <Input
                  label="Documento *"
                  value={datos.documento_cliente}
                  onChange={e=>cambiarDocumento(e.target.value)}
                  onBlur={buscarCliente}
                  maxLength={40}
                  placeholder="Tu cédula / identificación"
                />
                <Input
                  label="Nombre completo *"
                  value={datos.nombre_cliente}
                  onChange={e=>{datosEditados.current.nombre=true; setDatos(d=>({...d,nombre_cliente:e.target.value}));}}
                  autoComplete="name"
                  maxLength={120}
                  placeholder="Tu nombre completo"
                />
                <Input
                  label="Teléfono / WhatsApp *"
                  value={datos.telefono_cliente}
                  onChange={e=>{datosEditados.current.telefono=true; setDatos(d=>({...d,telefono_cliente:e.target.value}));}}
                  type="tel"
                  autoComplete="tel"
                  maxLength={30}
                  placeholder="300 000 0000"
                />
                <p role="status" aria-live="polite" className="min-h-5 text-sm text-gold">{autocompletado}</p>

                {(!horarioVigente || !seleccionVigente) && <p role="status" className="rounded-xl border border-gold/25 bg-gold/5 p-3 text-sm text-gray-300">{busyError ? 'No pudimos comprobar la disponibilidad. Espera a recuperar la conexión.' : consultando ? 'Comprobando disponibilidad…' : 'El profesional o el horario ya no está disponible. Regresa y elige otra opción; tus datos se conservarán.'}</p>}
                <Button
                  disabled={!horarioVigente || !seleccionVigente}
                  loading={enviando}
                  onClick={confirmar}
                  className="w-full text-base"
                >
                  Confirmar reserva
                </Button>
              </div>
            </Step>
          )}
        </div>
      </div>
    </div>
  );
}

// ===== Subcomponentes =====
function Step({
  titulo,
  sub,
  children,
}: {
  titulo: string;
  sub?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="animate-fade-up">
      <div className="mb-6 text-center">
        <h1 className="font-display text-2xl font-bold text-white sm:text-3xl">
          {titulo}
        </h1>
        {sub && <p className="mt-1 text-sm text-gray-400">{sub}</p>}
      </div>
      {children}
    </div>
  );
}

function Stepper({
  paso,
  onJump,
}: {
  paso: number;
  onJump: (p: number) => void;
}) {
  const labels = ['Tipo', 'Servicios', 'Profesional', 'Día', 'Hora', 'Datos'];
  return (
    <div aria-label="Progreso de la reserva" className="mx-auto max-w-2xl">
      <div className="relative grid grid-cols-6 gap-1">
        <div
          aria-hidden
          className="absolute left-5 right-5 top-5 h-px bg-gold/20"
        />
        {labels.map((label, i) => {
          const n = i + 1,
            done = paso > n;
          return (
            <div key={label} className="relative min-w-0 text-center">
              <button
                type="button"
                aria-label={`Paso ${n}: ${label}`}
                aria-current={paso === n ? 'step' : undefined}
                disabled={!done}
                onClick={() => onJump(n)}
                className={`relative mx-auto flex h-10 w-10 items-center justify-center rounded-full text-xs font-bold ${paso === n ? 'bg-gold-gradient text-ink-900' : done ? 'bg-ink-100 text-gold ring-1 ring-gold/40' : 'bg-ink-100 text-gray-500'}`}
              >
                {done ? '✓' : n}
              </button>
              <span className="mt-2 hidden text-[11px] text-gray-400 sm:block">
                {label}
              </span>
            </div>
          );
        })}
      </div>
      <p className="mt-3 text-center text-xs text-gold sm:hidden">
        Paso {Math.min(paso, 6)} de 6 · {labels[Math.min(paso - 1, 5)]}
      </p>
    </div>
  );
}

function Resumen({
  servicios,
  precioTotal,
  durTotal,
  profesional,
  fecha,
  hora,
}: {
  servicios: Servicio[];
  precioTotal: number;
  durTotal: number;
  profesional: Prof | null;
  fecha: string | null;
  hora: number | null;
}) {
  const fechaTxt = fecha
    ? new Date(fecha + 'T00:00:00').toLocaleDateString('es-CO', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
      })
    : '—';
  return (
    <ul className="space-y-1.5 text-gray-300">
      <li>
        <span className="text-gray-500">Servicios</span>
        <div className="mt-1 space-y-0.5">
          {servicios.length ? (
            servicios.map((s) => (
              <div
                key={s.id_servicio}
                className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] gap-3 [&>span:last-child]:text-right"
              >
                <span className="text-white">{s.nombre}</span>
                <span className="text-gray-400">{formatCOP(s.precio)}</span>
              </div>
            ))
          ) : (
            <span className="text-white">—</span>
          )}
        </div>
      </li>
      <li className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] gap-3 [&>span:last-child]:text-right border-t border-white/10 pt-1.5">
        <span className="text-gray-500">Total ({durTotal} min)</span>
        <span className="font-bold text-gold">{formatCOP(precioTotal)}</span>
      </li>
      <li className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] gap-3 [&>span:last-child]:text-right">
        <span className="text-gray-500">Profesional</span>
        <span className="font-medium text-white">
          {profesional?.nombre || 'Sin preferencia'}
        </span>
      </li>
      <li className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] gap-3 [&>span:last-child]:text-right">
        <span className="text-gray-500">Fecha</span>
        <span className="font-medium capitalize text-white">{fechaTxt}</span>
      </li>
      <li className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] gap-3 [&>span:last-child]:text-right">
        <span className="text-gray-500">Hora</span>
        <span className="font-medium text-white">
          {hora !== null ? toHora12(hora) : '—'}
        </span>
      </li>
    </ul>
  );
}
