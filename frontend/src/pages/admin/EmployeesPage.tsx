import { useSearchParams } from 'react-router-dom';
import Propietarios from '../../components/Propietarios';
import { useLiveQuery } from '../../services/tiempo-real';
import { Comision } from '../../components/FinancialForms';
import { finanzasApi, type DatosFinanzas } from '../../services/finanzas';
import { DIAS_ATENCION } from '../../components/DiasAtencion';
import { DIAS_ATENCION_DEFAULT } from '../../utils/horario';
import { useEffect, useState, type ReactNode } from "react";
import { usuariosApi, serviciosApi } from "../../services";
import { getApiError } from "../../services/api";
import type { Servicio, Usuario } from "../../types";
import { useToast } from "../../components/Toast";
import {
  Badge,
  Button,
  EmptyState,
  Input,
  LoadingSpinner,
  Select,
} from "../../components/ui";
import { Modal, ConfirmDialog } from "../../components/Modal";
import { resolveImg, formatHora, formatCOP } from "../../utils/format";
import {
  Phone,
  Mail,
  Clock,
  Scissors,
  ShieldCheck,
  ArrowUpRight,
  Pause,
  Play,
  Trash2,
  UserRound,
} from "lucide-react";

const profesion = (u: Usuario) =>
  u.especialidad === "BARBERO"
    ? "Barbero"
    : u.especialidad === "MANICURISTA"
      ? "Manicurista"
      : "Profesional";
function Avatar({
  persona,
  large = false,
}: {
  persona: Usuario;
  large?: boolean;
}) {
  const cls = large ? "h-24 w-24 sm:h-28 sm:w-28" : "h-20 w-20";
  return (
    <div
      className={`${cls} shrink-0 overflow-hidden rounded-2xl bg-gold/10 ring-1 ring-gold/30`}
    >
      {persona.foto_url ? (
        <img
          src={resolveImg(persona.foto_url)}
          alt={persona.nombre}
          className="h-full w-full object-cover"
        />
      ) : (
        <span className="flex h-full w-full items-center justify-center font-display text-3xl font-bold text-gold">
          {persona.nombre
            .trim()
            .split(/\s+/)
            .slice(0, 2)
            .map((n) => n[0])
            .join("")}
        </span>
      )}
    </div>
  );
}
function Info({
  icon,
  label,
  children,
}: {
  icon: ReactNode;
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="flex min-w-0 gap-3 rounded-xl border border-white/5 bg-ink-900/40 p-3 sm:p-4">
      <span className="mt-0.5 shrink-0 text-gold/80">{icon}</span>
      <div className="min-w-0">
        <p className="mb-1 text-[10px] font-medium uppercase tracking-[.16em] text-gray-500">
          {label}
        </p>
        <div className="break-words text-sm text-gray-200">{children}</div>
      </div>
    </div>
  );
}
const diasTexto = (u: Usuario) => DIAS_ATENCION.filter(d => (u.dias_atencion ?? DIAS_ATENCION_DEFAULT).includes(d.id)).map(d => d.nombre).join(', ') || 'Sin días de atención';

export default function EmployeesPage() {
  const toast = useToast();
  const [paramsAlerta] = useSearchParams();
  const empleadoAlerta = paramsAlerta.get('empleado');
  const [items, setItems] = useState<Usuario[]>([]),
    [servicios, setServicios] = useState<Servicio[]>([]);
  const [loading, setLoading] = useState(true),
    [open, setOpen] = useState(false),
    [detalle, setDetalle] = useState<Usuario | null>(null),
    [del, setDel] = useState<Usuario | null>(null);
  const [nuevoRol, setNuevoRol] = useState("EMPLEADO"),
    [savingRole, setSavingRole] = useState(false);
  const cargar = () => {
    setLoading(true);
    usuariosApi
      .listar()
      .then(setItems)
      .catch((e) => toast.error(getApiError(e)))
      .finally(() => setLoading(false));
  };
  useEffect(() => {
    cargar();
    serviciosApi
      .listar()
      .then(setServicios)
      .catch(() => {});
  }, []);
  useLiveQuery(['usuarios','servicios'], () => Promise.all([usuariosApi.listar(), serviciosApi.listar()]), ([u,s]) => {setItems(u);setServicios(s);}, {enabled:!loading});
  const verPerfil = async (u: Usuario) => {
    try {
      const d = await usuariosApi.obtener(u.id_usuario);
      setDetalle(d);
      setNuevoRol(d.rol);
    } catch (e) {
      toast.error(getApiError(e));
    }
  };
  useEffect(() => {
    if(!empleadoAlerta || !/^[1-9]\d*$/.test(empleadoAlerta))return;
    let vigente=true;
    usuariosApi.obtener(Number(empleadoAlerta)).then(d=>{if(vigente){setDetalle(d);setNuevoRol(d.rol);}}).catch(e=>{if(vigente)toast.error(getApiError(e));});
    return()=>{vigente=false;};
  },[empleadoAlerta]);
  useLiveQuery(['usuarios','servicios'], () => usuariosApi.obtener(detalle!.id_usuario), u => {setDetalle(u);setNuevoRol(u.rol);},
    {key:String(detalle?.id_usuario), enabled:!!detalle && nuevoRol === detalle.rol});
  const toggleEstado = async (u: Usuario) => {
    try {
      await usuariosApi.cambiarEstado(
        u.id_usuario,
        u.estado === "ACTIVO" ? "INACTIVO" : "ACTIVO",
      );
      cargar();
    } catch (e) {
      toast.error(getApiError(e));
    }
  };
  const guardarRol = async () => {
    if (!detalle) return;
    setSavingRole(true);
    try {
      await usuariosApi.cambiarRol(detalle.id_usuario, nuevoRol);
      toast.success("Rol actualizado");
      setDetalle(null);
      cargar();
    } catch (e) {
      toast.error(getApiError(e));
    } finally {
      setSavingRole(false);
    }
  };
  const elegidos = detalle
    ? servicios.filter((s) => detalle.servicios?.includes(s.id_servicio))
    : [];
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="mb-1 text-xs uppercase tracking-[.2em] text-gold">
            Tu equipo
          </p>
          <h1 className="font-display text-2xl font-bold text-white">
            Equipo
          </h1>
          <p className="mt-1 max-w-xl text-sm text-gray-400">
            Consulta sus perfiles, horarios y configura su comisión.
          </p>
        </div>
        <Button onClick={() => setOpen(true)}>+ Nuevo usuario</Button>
      </div>
      <Propietarios />
      {loading ? (
        <LoadingSpinner />
      ) : !items.length ? (
        <EmptyState
          title="Tu equipo empieza aquí"
          subtitle="Crea una cuenta y cada profesional podrá completar su perfil."
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 min-[1600px]:grid-cols-3">
          {items.map((u) => (
            <article key={u.id_usuario} className="card-dark overflow-hidden">
              <div className="relative border-b border-white/5 bg-gradient-to-br from-gold/10 via-transparent to-transparent p-4 sm:p-5">
                <div className="mb-4 flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-xs font-medium text-gold">
                    <Scissors size={13} />
                    {profesion(u)}
                  </span>
                  <Badge>{u.estado || "ACTIVO"}</Badge>
                </div>
                <div className="flex items-center gap-4">
                  <Avatar persona={u} />
                  <div className="min-w-0">
                    <h2 className="break-words font-display text-xl font-semibold text-white">
                      {u.nombre}
                    </h2>
                    <p className="mt-1 text-xs text-gray-500">
                      Miembro del equipo
                    </p>
                  </div>
                </div>
                <p className="mt-4 line-clamp-2 min-h-10 text-sm leading-relaxed text-gray-400">
                  {u.bio ||
                    "Este profesional aún no ha añadido una presentación."}
                </p>
              </div>
              <div className="space-y-3 p-4 sm:p-5">
                <div className="flex min-w-0 items-start gap-2 text-sm text-gray-400">
                  <Mail size={15} className="mt-0.5 shrink-0 text-gray-500" />
                  <span className="break-all">{u.email}</span>
                </div>
                <div className="grid gap-3 min-[400px]:grid-cols-2">
                  <div className="rounded-xl bg-white/[.025] p-3">
                    <p className="mb-1 flex items-center gap-1.5 text-[10px] uppercase tracking-wider text-gray-500">
                      <Clock size={12} />
                      Jornada
                    </p>
                    <p className="text-xs font-medium text-gray-200">
                      {u.hora_apertura && u.hora_cierre
                        ? `${formatHora(u.hora_apertura)} – ${formatHora(u.hora_cierre)}`
                        : "Sin configurar"}
                    </p>
                    <p className="mt-1 text-xs text-gray-400">{diasTexto(u)}</p>
                  </div>
                  <div className="rounded-xl bg-white/[.025] p-3">
                    <p className="mb-1 flex items-center gap-1.5 text-[10px] uppercase tracking-wider text-gray-500">
                      <Scissors size={12} />
                      Servicios
                    </p>
                    <p className="text-xs font-medium text-gray-200">
                      {u.servicios?.length || 0} configurados
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2 border-t border-white/5 pt-4">
                  <Button
                    variant="outline"
                    className="flex-1"
                    onClick={() => verPerfil(u)}
                  >
                    Ver perfil <ArrowUpRight size={15} />
                  </Button>
                  <Button
                    variant="ghost"
                    aria-label={
                      u.estado === "ACTIVO"
                        ? "Inactivar profesional"
                        : "Activar profesional"
                    }
                    title={u.estado === "ACTIVO" ? "Inactivar" : "Activar"}
                    onClick={() => toggleEstado(u)}
                  >
                    {u.estado === "ACTIVO" ? (
                      <Pause size={16} />
                    ) : (
                      <Play size={16} />
                    )}
                  </Button>
                  <Button
                    variant="danger"
                    aria-label="Eliminar profesional"
                    onClick={() => setDel(u)}
                  >
                    <Trash2 size={16} />
                  </Button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
      {open && (
        <EmployeeModal
          onClose={() => setOpen(false)}
          onSaved={() => {
            setOpen(false);
            cargar();
          }}
        />
      )}
      {detalle && (
        <Modal
          open
          size="lg"
          title="Perfil del profesional"
          onClose={() => setDetalle(null)}
        >
          <div className="space-y-5">
            <div className="rounded-2xl border border-gold/15 bg-gradient-to-br from-gold/10 to-transparent p-4 sm:p-5">
              <div className="flex flex-col gap-4 min-[400px]:flex-row min-[400px]:items-center">
                <Avatar persona={detalle} large />
                <div className="min-w-0 flex-1">
                  <p className="mb-1 text-xs font-medium uppercase tracking-[.2em] text-gold">
                    {profesion(detalle)}
                  </p>
                  <h2 className="font-display text-2xl font-semibold text-white sm:text-3xl">
                    {detalle.nombre}
                  </h2>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Badge>{detalle.estado || "ACTIVO"}</Badge>
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 px-2.5 py-1 text-xs text-gray-400">
                      <UserRound size={12} />
                      {detalle.rol === "ADMIN" ? "Administrador" : "Profesional"}
                    </span>
                  </div>
                </div>
              </div>
            </div>
            <section>
              <h3 className="mb-2 font-display text-lg font-semibold text-white">
                Sobre {detalle.nombre.split(" ")[0]}
              </h3>
              <p className="whitespace-pre-wrap text-sm leading-relaxed text-gray-400">
                {detalle.bio || "Aún no ha añadido una presentación."}
              </p>
            </section>
            <div className="grid gap-3 sm:grid-cols-2">
              <Info label="Correo de acceso" icon={<Mail size={17} />}>
                <a
                  className="break-all hover:text-gold"
                  href={`mailto:${detalle.email}`}
                >
                  {detalle.email}
                </a>
              </Info>
              <Info label="Teléfono" icon={<Phone size={17} />}>
                {detalle.telefono ? (
                  <a
                    href={`tel:${detalle.telefono}`}
                    className="hover:text-gold"
                  >
                    {detalle.telefono}
                  </a>
                ) : (
                  "Sin configurar"
                )}
              </Info>
            </div>
            <section className="flex items-start gap-3 rounded-xl border border-gold/15 bg-gold/5 p-4">
              <Clock size={20} className="mt-0.5 shrink-0 text-gold" />
              <div>
                <h3 className="text-sm font-semibold text-white">
                  Horario de atención
                </h3>
                <p className="mt-1 text-sm text-gray-300">
                  {detalle.hora_apertura && detalle.hora_cierre
                    ? `${formatHora(detalle.hora_apertura)} a ${formatHora(detalle.hora_cierre)}`
                    : "Aún sin configurar"}
                </p>
                <p className="mt-1 text-xs text-gray-500">
                  {diasTexto(detalle)}. Las reservas se ajustan a estos días y a esta jornada.
                </p>
              </div>
            </section>
            <section>
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-display text-lg font-semibold text-white">
                  Servicios que ofrece
                </h3>
                <span className="text-xs text-gray-500">
                  {elegidos.length} configurados
                </span>
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                {elegidos.map((s) => (
                  <div
                    key={s.id_servicio}
                    className="flex min-w-0 items-start justify-between gap-3 rounded-xl border border-white/5 bg-ink-900/40 p-3"
                  >
                    <div className="min-w-0">
                      <p className="break-words text-sm font-medium text-white">
                        {s.nombre}
                      </p>
                      <p className="mt-1 text-xs text-gray-500">
                        {s.duracion_minutos} minutos
                      </p>
                    </div>
                    <span className="shrink-0 text-xs font-semibold text-gold">
                      {formatCOP(s.precio)}
                    </span>
                  </div>
                ))}
              </div>
              {!elegidos.length && (
                <p className="rounded-xl border border-dashed border-white/10 p-4 text-sm text-gray-500">
                  Aún no ha configurado los servicios que ofrece.
                </p>
              )}
            </section>
            {detalle.rol === 'EMPLEADO' && <ComisionEmpleado key={detalle.id_usuario} id={detalle.id_usuario} />}
            <section className="rounded-xl border border-white/10 p-4">
              <div className="mb-4 flex items-start gap-3">
                <ShieldCheck size={18} className="mt-0.5 shrink-0 text-gold" />
                <div>
                  <h3 className="text-sm font-semibold text-white">
                    Acceso a la cuenta
                  </h3>
                  <p className="mt-1 text-xs text-gray-500">
                    Como administrador puedes gestionar su rol. El perfil
                    personal lo edita su titular desde Usuario.
                  </p>
                </div>
              </div>
              <div className="grid items-end gap-3 sm:grid-cols-[minmax(0,1fr)_auto]">
                <Select
                  label="Rol de acceso"
                  value={nuevoRol}
                  onChange={(e) => setNuevoRol(e.target.value)}
                >
                  <option value="EMPLEADO">Profesional</option>
                  <option value="ADMIN">Administrador</option>
                </Select>
                <Button
                  loading={savingRole}
                  disabled={nuevoRol === detalle.rol}
                  onClick={guardarRol}
                >
                  Guardar rol
                </Button>
              </div>
            </section>
          </div>
        </Modal>
      )}
      <ConfirmDialog
        open={!!del}
        message={`¿Eliminar a ${del?.nombre}?`}
        onCancel={() => setDel(null)}
        onConfirm={async () => {
          try {
            await usuariosApi.eliminar(del!.id_usuario);
            toast.success("Profesional eliminado");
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

function ComisionEmpleado({id}: {id: number}) {
  const [data, setData] = useState<DatosFinanzas['equipo'][number] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const cargar = () => {
    setLoading(true);
    setError('');
    finanzasApi.obtenerComision(id).then(setData).catch(e => setError(getApiError(e))).finally(() => setLoading(false));
  };
  useEffect(cargar, [id]);
  useLiveQuery(['finanzas','usuarios'], () => finanzasApi.obtenerComision(id), d => {setData(d);setError('');}, {key:String(id), enabled:!loading});
  return <section className="space-y-3">
    <h3 className="font-display text-lg font-semibold text-white">Comisión</h3>
    <p className="text-xs text-gray-400">Configura qué porcentaje de sus servicios recibe el dueño. El resto corresponde al profesional. Los cobros anteriores conservan su reparto. Sin este porcentaje, el profesional no puede agendar ni recibir reservas.</p>
    {loading ? <LoadingSpinner /> : error ? <div><p role="alert" className="text-sm text-red-300">{error}</p><Button variant="ghost" onClick={cargar}>Reintentar</Button></div> : data && <Comision usuario={data} onSaved={cargar} />}
  </section>;
}

function EmployeeModal({
  onClose,
  onSaved,
}: {
  onClose: () => void;
  onSaved: () => void;
}) {
  const toast = useToast();
  const [f, setF] = useState({
    nombre: "",
    email: "",
    password: "",
    rol: "EMPLEADO",
  });
  const [saving, setSaving] = useState(false);
  const guardar = async () => {
    if (
      !f.nombre ||
      !f.email ||
      !/(?=.*[A-Z])(?=.*[a-z])(?=.*[0-9])(?=.*[^a-zA-Z0-9\s])^\S{8,64}$/.test(
        f.password,
      )
    )
      return toast.error(
        "Completa el nombre, correo y una contraseña de 8 a 64 caracteres, con mayúscula, minúscula, número y símbolo.",
      );
    setSaving(true);
    try {
      const fd = new FormData();
      Object.entries(f).forEach(([k, v]) => fd.append(k, v));
      await usuariosApi.crear(fd);
      toast.success("Cuenta creada. Su titular ya puede configurar su perfil.");
      onSaved();
    } catch (e) {
      toast.error(getApiError(e));
    } finally {
      setSaving(false);
    }
  };
  return (
    <Modal open onClose={onClose} title="Nueva cuenta del equipo">
      <div className="space-y-4">
        <p className="text-sm text-gray-400">
          La persona completará su fotografía, profesión, servicios y horario
          desde Usuario. Para habilitar sus citas, configura también su comisión en Ver perfil.
        </p>
        <Input
          label="Nombre"
          value={f.nombre}
          onChange={(e) => setF((p) => ({ ...p, nombre: e.target.value }))}
        />
        <Input
          label="Correo de acceso"
          type="email"
          value={f.email}
          onChange={(e) => setF((p) => ({ ...p, email: e.target.value }))}
        />
        <Input
          label="Contraseña inicial"
          type="password"
          autoComplete="new-password"
          value={f.password}
          onChange={(e) => setF((p) => ({ ...p, password: e.target.value }))}
        />
        <Select
          label="Rol"
          value={f.rol}
          onChange={(e) => setF((p) => ({ ...p, rol: e.target.value }))}
        >
          <option value="EMPLEADO">Profesional</option>
          <option value="ADMIN">Administrador</option>
        </Select>
        <div className="form-actions">
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button loading={saving} onClick={guardar}>
            Crear cuenta
          </Button>
        </div>
      </div>
    </Modal>
  );
}
