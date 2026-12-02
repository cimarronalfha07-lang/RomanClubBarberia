import { useLiveQuery } from '../../services/tiempo-real';
import LogoEditor from '../../components/LogoEditor';
import DiasAtencion from '../../components/DiasAtencion';
import { DIAS_ATENCION_DEFAULT } from '../../utils/horario';
import TimeField from "../../components/TimeField";
import { useEffect, useState } from "react";
import { usuariosApi, serviciosApi } from "../../services";
import type { Usuario, Servicio } from "../../types";
import { useAuth } from "../../services/AuthContext";
import { useToast } from "../../components/Toast";
import { getApiError } from "../../services/api";
import {
  Button,
  Card,
  Input,
  Select,
  Textarea,
  LoadingSpinner,
  Badge,
} from "../../components/ui";
import { ImageUploader } from "../../components/ImageUploader";

export default function ProfilePage() {
  const [perfil, setPerfil] = useState<Usuario | null>(null);
  const [servicios, setServicios] = useState<Servicio[]>([]);
  const [error, setError] = useState("");
  useEffect(() => {
    Promise.all([usuariosApi.miPerfil(), serviciosApi.listar()])
      .then(([u, s]) => {
        setPerfil(u);
        setServicios(s);
      })
      .catch((e) => setError(getApiError(e)));
  }, []);
  useLiveQuery(['servicios','usuarios'], () => Promise.all([usuariosApi.miPerfil(),serviciosApi.listar()]), ([u,s]) => {if (!perfil) setPerfil(u);setServicios(s);setError('');});
  if (error)
    return (
      <p role="alert" className="text-red-300">
        {error}
      </p>
    );
  if (!perfil) return <LoadingSpinner />;
  return <div className="space-y-5">{perfil.rol==='ADMIN'&&<LogoEditor/>}<ProfileEditor perfil={perfil} servicios={servicios} /></div>;
}
function ProfileEditor({
  perfil,
  servicios,
}: {
  perfil: Usuario;
  servicios: Servicio[];
}) {
  const toast = useToast();
  const { refreshUser } = useAuth();
  const [f, setF] = useState({
    nombre: perfil.nombre,
    email: perfil.email,
    telefono: perfil.telefono || "",
    especialidad: perfil.especialidad || "BARBERO",
    bio: perfil.bio || "",
    hora_apertura: perfil.hora_apertura?.slice(0, 5) || "09:00",
    hora_cierre: perfil.hora_cierre?.slice(0, 5) || "20:00",
    current_password: "",
  });
  const [dias, setDias] = useState<number[]>(perfil.dias_atencion ?? [...DIAS_ATENCION_DEFAULT]);
  const cambiaEmail = f.email.trim().toLowerCase() !== perfil.email.toLowerCase();
  const [sel, setSel] = useState<number[]>(perfil.servicios || []);
  const [foto, setFoto] = useState<File | null>(null);
  const [quitarFoto, setQuitarFoto] = useState(false);
  const [saving, setSaving] = useState(false);
  const set = (key: string, value: string) =>
    setF((p) => ({ ...p, [key]: value }));
  const categoria =
    f.especialidad === "BARBERO"
      ? "BARBERIA"
      : f.especialidad === "MANICURISTA"
        ? "MANICURISMO"
        : "OTRO";
  const disponibles = servicios.filter((s) => s.categoria === categoria);
  const guardar = async () => {
    if (f.hora_apertura >= f.hora_cierre)
      return toast.error("Revisa el inicio y fin de tu jornada.");
    setSaving(true);
    try {
      const fd = new FormData();
      Object.entries(f).forEach(([k, v]) => fd.append(k, v));
      fd.append("dias_atencion", JSON.stringify(dias));
      fd.append(
        "servicios",
        JSON.stringify(
          sel.filter((id) => disponibles.some((s) => s.id_servicio === id)),
        ),
      );
      if (foto) fd.append("foto", foto);
      else if (quitarFoto) fd.append("eliminar_foto", "1");
      const resultado = await usuariosApi.actualizarPerfil(fd);
      if (resultado.requiere_login) {
        window.location.href = "/admin/login";
        return;
      }
      await refreshUser();
      setF((p) => ({ ...p, current_password: "" }));
      toast.success("Tu perfil fue actualizado");
    } catch (e) {
      toast.error(getApiError(e));
    } finally {
      setSaving(false);
    }
  };
  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <div>
        <h1 className="font-display text-2xl font-bold text-white">Usuario</h1>
        <p className="text-sm text-gray-400">
          Tu información, servicios y horario de atención.
        </p>
      </div>
      <Card>
        <div className="mb-5 flex items-center justify-between">
          <h2 className="font-display text-lg text-white">Mi perfil</h2>
          <Badge>{perfil.rol}</Badge>
        </div>
        <div className="grid gap-5 md:grid-cols-[180px_1fr]">
          <ImageUploader
            label="Tu fotografía"
            initialUrl={perfil.foto_url}
            onSelect={(file) => {
              setFoto(file);
              setQuitarFoto(!file);
            }}
          />
          <div className="space-y-4">
            <Input
              label="Nombre"
              value={f.nombre}
              onChange={(e) => set("nombre", e.target.value)}
              required
            />
            <div className="grid gap-4 sm:grid-cols-2">
              <Input
                label="Correo de acceso"
                type="email"
                value={f.email}
                onChange={(e) => set("email", e.target.value)}
              />
              <Input
                label="Teléfono"
                value={f.telefono}
                onChange={(e) => set("telefono", e.target.value)}
              />
            </div>
            {cambiaEmail && <Input label="Confirma tu contraseña actual para cambiar el correo" autoComplete="current-password" type="password" value={f.current_password} onChange={e => set("current_password", e.target.value)} />}
            <Textarea
              label="Sobre ti"
              value={f.bio}
              onChange={(e) => set("bio", e.target.value)}
              rows={3}
            />
          </div>
        </div>
      </Card>
      <Card>
        <h2 className="mb-4 font-display text-lg text-white">
          Profesión y disponibilidad
        </h2>
        <div className="grid gap-4 sm:grid-cols-3">
          <Select
            label="Profesión"
            value={f.especialidad}
            onChange={(e) => {
              set("especialidad", e.target.value);
              setSel([]);
            }}
          >
            <option value="BARBERO">Barbero</option>
            <option value="MANICURISTA">Manicurista</option>
            <option value="OTRO">Otro</option>
          </Select>
          <TimeField
            label="Inicio de jornada"
            value={f.hora_apertura}
            onChange={(hora) => set("hora_apertura", hora)}
          />
          <TimeField
            label="Fin de jornada"
            value={f.hora_cierre}
            onChange={(hora) => set("hora_cierre", hora)}
          />
        </div>
        <DiasAtencion value={dias} onChange={setDias} />
        <h3 className="mb-2 mt-5 text-sm font-medium text-gray-300">
          Servicios que ofrezco
        </h3>
        <div className="flex flex-wrap gap-2">
          {disponibles.map((s) => (
            <button
              type="button"
              key={s.id_servicio}
              aria-pressed={sel.includes(s.id_servicio)}
              onClick={() =>
                setSel((p) =>
                  p.includes(s.id_servicio)
                    ? p.filter((id) => id !== s.id_servicio)
                    : [...p, s.id_servicio],
                )
              }
              className={`rounded-xl border px-3 py-2 text-sm transition ${sel.includes(s.id_servicio) ? "border-gold bg-gold/15 text-gold" : "border-white/10 text-gray-300 hover:border-gold/40"}`}
            >
              {s.nombre}
            </button>
          ))}
          {!disponibles.length && (
            <p className="text-sm text-gray-500">
              Aún no hay servicios disponibles para esta profesión.
            </p>
          )}
        </div>
      </Card>
      <div className="flex justify-end">
        <Button loading={saving} onClick={guardar}>
          Guardar mis datos
        </Button>
      </div>
    </div>
  );
}
