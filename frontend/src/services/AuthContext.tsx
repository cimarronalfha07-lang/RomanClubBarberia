import { useLocation } from 'react-router-dom';
import { iniciarTiempoReal, useLiveQuery } from './tiempo-real';
import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { api } from "./api";
import type { Usuario } from "../types";
interface AuthState {
  user: Usuario | null;
  loading: boolean;
  login: (user: Usuario) => void;
  logout: () => void;
  refreshUser: () => Promise<void>;
}
const AuthContext = createContext<AuthState>({} as AuthState);
export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<Usuario | null>(null);
  const [loading, setLoading] = useState(true);
  const ruta = useLocation();
  const id = user?.id_usuario ?? user?.id;
  const canalActivo = !loading && (!!user || !ruta.pathname.startsWith('/admin'));
  useEffect(() => { if (canalActivo) return iniciarTiempoReal(!!id); }, [canalActivo, id]);
  useLiveQuery(['usuarios'], () => api.get('/auth/me').then(r => r.data.usuario as Usuario), setUser, {key:String(id), enabled:!!id && !loading});
  const refreshUser = async () => {
    const r = await api.get("/auth/me");
    setUser(r.data.usuario);
  };
  useEffect(() => {
    // Remove legacy JavaScript-readable credentials; the server now uses HttpOnly cookies.
    localStorage.removeItem("rcb_token");
    localStorage.removeItem("rcb_user");
    api
      .get("/auth/me")
      .then(async (r) => {
        // Upgrade this already verified login without asking the user to sign in again.
        if (!r.data.sesion_recordada) await api.post("/auth/recordar");
        setUser(r.data.usuario);
      })
      .catch(() => setUser(null))
      .finally(() => setLoading(false));
  }, []);
  const logout = async () => {
    try {
      await api.post("/auth/logout");
      setUser(null);
      window.location.href = "/admin/login";
    } catch {
      window.alert(
        "No se pudo cerrar la sesión. Revisa tu conexión e intenta de nuevo.",
      );
    }
  };
  return (
    <AuthContext.Provider
      value={{ user, loading, login: setUser, logout, refreshUser }}
    >
      {children}
    </AuthContext.Provider>
  );
}
export const useAuth = () => useContext(AuthContext);
