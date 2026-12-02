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
import axios from 'axios';
import type { Usuario } from "../types";
interface AuthState {
  user: Usuario | null;
  loading: boolean;
  login: (user: Usuario) => void;
  logout: () => void;
  refreshUser: () => Promise<void>;
  sessionError:string;
  retrySession:()=>void;
}
const AuthContext = createContext<AuthState>({} as AuthState);
export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<Usuario | null>(null);
  const [loading, setLoading] = useState(true);
  const [sessionError,setSessionError]=useState('');
  const [intento,setIntento]=useState(0);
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
    let vigente=true;
    setLoading(true);setSessionError('');
    // Remove legacy JavaScript-readable credentials; the server now uses HttpOnly cookies.
    localStorage.removeItem("rcb_token");
    localStorage.removeItem("rcb_user");
    api
      .get("/auth/me")
      .then(async (r) => {
        // Upgrade this already verified login without asking the user to sign in again.
        if (!r.data.sesion_recordada) await api.post("/auth/recordar");
        if(vigente)setUser(r.data.usuario);
      })
      .catch(e => {
        if(!vigente)return;
        if(axios.isAxiosError(e)&&e.response?.status===401)setUser(null);
        else setSessionError('No pudimos comprobar tu sesión. Revisa la conexión y vuelve a intentarlo; no necesitas solicitar otro código todavía.');
      })
      .finally(() => {if(vigente)setLoading(false);});
    return()=>{vigente=false;};
  }, [intento]);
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
      value={{ user, loading, login: setUser, logout, refreshUser,sessionError,retrySession:()=>setIntento(n=>n+1) }}
    >
      {children}
    </AuthContext.Provider>
  );
}
export const useAuth = () => useContext(AuthContext);
