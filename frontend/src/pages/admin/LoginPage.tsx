import {useLogo} from '../../services/MarcaContext';
import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { api, getApiError } from "../../services/api";
import { useAuth } from "../../services/AuthContext";
import { Button, Input, LoadingSpinner } from "../../components/ui";

type Paso = "login" | "acceso" | "recuperar" | "codigo" | "nueva";
const regla =
  "Entre 8 y 64 caracteres, con mayúscula, minúscula, número y símbolo; sin espacios.";
export default function LoginPage() {
  const logo=useLogo();
  const navigate = useNavigate();
  const { login, user, loading: authLoading,sessionError,retrySession } = useAuth();
  useEffect(() => {
    if (user && !authLoading) navigate("/admin", { replace: true });
  }, [user, authLoading, navigate]);
  const [paso, setPaso] = useState<Paso>("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [codigo, setCodigo] = useState("");
  const [nueva, setNueva] = useState("");
  const [confirmar, setConfirmar] = useState("");
  const [upgrade, setUpgrade] = useState(false);
  const [grant, setGrant] = useState("");
  const [error, setError] = useState("");
  const [aviso, setAviso] = useState("");
  const [loading, setLoading] = useState(false);
  const volver = () => {
    setPaso("login");
    setError("");
    setAviso("");
    setPassword("");
    setCodigo("");
    setNueva("");
    setConfirmar("");
    setGrant("");
  };
  const solicitar = async (reenviar = false) => {
    if (paso === "login" || paso === "acceso") {
      const { data } = await api.post("/auth/login", { email, password });
      setUpgrade(data.cambiar_password);
      setPaso("acceso");
      setAviso(data.message);
    } else {
      const { data } = await api.post("/auth/recuperar", { email });
      setPaso("codigo");
      setAviso(data.message);
    }
    if (reenviar)
      setAviso(
        "Si corresponde, recibirás el código. Espera al menos un minuto entre solicitudes y revisa spam.",
      );
    setCodigo("");
  };
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      if (
        (paso === "nueva" || (paso === "acceso" && upgrade)) &&
        nueva !== confirmar
      )
        throw new Error("Las contraseñas no coinciden.");
      if (paso === "login" || paso === "recuperar") await solicitar();
      else if (paso === "acceso") {
        const { data } = await api.post("/auth/login/verificar", {
          email,
          codigo,
          password_actual: password,
          ...(upgrade ? { password: nueva } : {}),
        });
        login(data.usuario);
        setPassword("");
        setCodigo("");
        navigate("/admin", { replace: true });
      } else if (paso === "codigo") {
        const { data } = await api.post("/auth/recuperar/verificar", {
          email,
          codigo,
        });
        setGrant(data.reset_token);
        setCodigo("");
        setPaso("nueva");
        setAviso("Correo verificado. Elige tu nueva contraseña.");
      } else {
        await api.post("/auth/recuperar/cambiar", {
          email,
          reset_token: grant,
          password: nueva,
        });
        volver();
        setAviso(
          "Contraseña actualizada. Tus sesiones anteriores se cerraron. Ya puedes ingresar.",
        );
      }
    } catch (err) {
      setError(
        err instanceof Error && err.message === "Las contraseñas no coinciden."
          ? err.message
          : getApiError(err, "No se pudo completar la solicitud."),
      );
    } finally {
      setLoading(false);
    }
  };
  const reenviar = async () => {
    setError("");
    setLoading(true);
    try {
      await solicitar(true);
    } catch (e) {
      setError(getApiError(e));
    } finally {
      setLoading(false);
    }
  };
  if (authLoading || user)
    return (
      <div className="flex min-h-[100dvh] items-center justify-center bg-ink p-4">
        <div className="space-y-3 text-center">
          <LoadingSpinner />
          <p className="text-sm text-gray-400">Comprobando tu sesión…</p>
        </div>
      </div>
    );
  if(sessionError)return <div className="flex min-h-screen items-center justify-center bg-ink p-4"><div className="card-dark max-w-md space-y-4 p-5"><p role="alert" className="text-sm text-gray-300">{sessionError}</p><Button onClick={retrySession}>Volver a comprobar sesión</Button></div></div>;
  return (
    <div className="relative flex min-h-[100dvh] items-center justify-center overflow-hidden bg-ink p-3 sm:p-4">
      <div className="absolute inset-0 bg-ink-radial opacity-70" />
      <div className="relative w-full max-w-md py-5">
        <div className="mb-6 text-center">
          <img
            src={logo}
            alt="Roman Club"
            width="96"
            height="96"
            className="mx-auto h-24 w-24 rounded-full ring-2 ring-gold/40"
          />
          <h1 className="mt-4 font-display text-2xl font-bold text-white">
            Roman Club Barbería
          </h1>
          <p className="mt-1 text-sm text-gold">
            {paso === "login"
              ? "Acceso al panel"
              : paso === "acceso"
                ? "Confirma tu acceso"
                : "Recuperar contraseña"}
          </p>
          {paso==='login'&&<p className="mx-auto mt-3 max-w-sm text-xs text-gray-400">Tu sesión se guarda en este navegador. Para conservarla, usa Safari o Chrome en modo normal y entra siempre por romanclubbarberia.com.</p>}
        </div>
        <form onSubmit={submit} className="card-dark space-y-4 p-4 sm:p-8">
          {error && (
            <p
              role="alert"
              className="rounded-xl border border-red-500/40 bg-red-500/10 p-3 text-sm text-red-300"
            >
              {error}
            </p>
          )}
          {aviso && (
            <p
              role="status"
              className="rounded-xl border border-gold/30 bg-gold/10 p-3 text-sm text-gray-200"
            >
              {aviso}
            </p>
          )}
          {paso === "login" || paso === "recuperar" ? (
            <Input
              label="Correo electrónico"
              type="email"
              autoComplete="username"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              maxLength={254}
              required
              autoFocus
            />
          ) : (
            <p className="break-all text-center text-sm text-gray-300">
              {email}
            </p>
          )}
          {paso === "login" && (
            <Input
              label="Contraseña"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              maxLength={72}
              required
            />
          )}
          {(paso === "acceso" || paso === "codigo") && (
            <>
              <Input
                label="Código de 6 dígitos"
                value={codigo}
                onChange={(e) =>
                  setCodigo(e.target.value.replace(/\D/g, "").slice(0, 6))
                }
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="[0-9]{6}"
                minLength={6}
                maxLength={6}
                required
                autoFocus
              />
              <p className="text-xs text-gray-400">
                Vence en 10 minutos. Solo admite 5 intentos.
              </p>
            </>
          )}
          {(paso === "nueva" || (paso === "acceso" && upgrade)) && (
            <>
              {upgrade && paso === "acceso" && (
                <p className="text-sm text-gold">
                  Actualiza tu contraseña para cumplir las nuevas reglas de
                  seguridad.
                </p>
              )}
              <Input
                label="Nueva contraseña"
                type="password"
                autoComplete="new-password"
                value={nueva}
                onChange={(e) => setNueva(e.target.value)}
                minLength={8}
                maxLength={64}
                required
              />
              <p className="text-xs text-gray-400">{regla}</p>
              <Input
                label="Confirmar nueva contraseña"
                type="password"
                autoComplete="new-password"
                value={confirmar}
                onChange={(e) => setConfirmar(e.target.value)}
                minLength={8}
                maxLength={64}
                required
              />
            </>
          )}
          <Button type="submit" loading={loading} className="w-full">
            {paso === "login"
              ? "Continuar"
              : paso === "recuperar"
                ? "Enviar código"
                : paso === "nueva"
                  ? "Guardar contraseña"
                  : "Verificar código"}
          </Button>
          {paso === "login" ? (
            <button
              type="button"
              onClick={() => {
                setPaso("recuperar");
                setError("");
                setAviso("Escribe el correo registrado en tu cuenta.");
                setPassword("");
              }}
              className="block min-h-11 w-full text-sm text-gold hover:underline"
            >
              He olvidado mi contraseña
            </button>
          ) : (
            <>
              {(paso === "acceso" || paso === "codigo") && (
                <button
                  type="button"
                  disabled={loading}
                  onClick={reenviar}
                  className="min-h-11 w-full text-sm text-gold disabled:opacity-50"
                >
                  Reenviar código
                </button>
              )}
              <button
                type="button"
                disabled={loading}
                onClick={volver}
                className="min-h-11 w-full text-sm text-gray-300"
              >
                Volver a iniciar sesión
              </button>
            </>
          )}
          <a
            href="/"
            className="block text-center text-xs text-gray-400 hover:text-gold"
          >
            ← Volver al sitio
          </a>
        </form>
      </div>
    </div>
  );
}
