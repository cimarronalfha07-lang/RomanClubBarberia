import { useEffect, useRef, useSyncExternalStore } from 'react';
import { api, API_ORIGIN } from './api';

export type Tema = 'citas' | 'agenda' | 'clientes' | 'usuarios' | 'servicios' | 'finanzas' | 'inventario' | 'catalogo' | 'dashboard' | 'metodos' | 'galeria' | 'configuracion' | 'whatsapp' | 'alertas';
type Estado = 'iniciando' | 'conectado' | 'reconectando' | 'sinconexion';
const todos: Tema[] = ['citas','agenda','clientes','usuarios','servicios','finanzas','inventario','catalogo','dashboard','metodos','galeria','configuracion','whatsapp','alertas'];
const subs = new Set<{temas: Set<Tema>; actualizar: () => void}>();
const errores = new Set<symbol>();
const observadores = new Set<() => void>();
let estado: Estado = 'iniciando';
let snapshot: {estado: Estado; error: boolean} = { estado, error: false };
function notificarEstado(nuevo = estado) {
  estado = nuevo;
  snapshot = { estado, error: errores.size > 0 };
  observadores.forEach(fn => fn());
}
export function useEstadoTiempoReal() {
  return useSyncExternalStore(fn => { observadores.add(fn); return () => { observadores.delete(fn); }; }, () => snapshot);
}
let pendientes = new Set<Tema>();
let espera: ReturnType<typeof setTimeout> | undefined;
export function solicitarActualizacion(temas: Tema[] = todos) {
  temas.forEach(t => pendientes.add(t));
  if (espera || document.visibilityState === 'hidden') return;
  espera = setTimeout(() => {
    espera = undefined;
    if (document.visibilityState === 'hidden') return;
    const cambios = pendientes; pendientes = new Set();
    subs.forEach(s => { if ([...s.temas].some(t => cambios.has(t))) s.actualizar(); });
  }, 350);
}

// Applies only read results. Existing forms keep their own draft state and stay mounted.
export function useLiveQuery<T>(temas: Tema[], cargar: () => Promise<T>, aplicar: (data: T) => void,
  { key = '', enabled = true }: { key?: string; enabled?: boolean } = {}) {
  const actual = useRef({ cargar, aplicar, key, enabled, generacion:0 });
  const generacion = actual.current.key === key && actual.current.enabled === enabled ? actual.current.generacion : actual.current.generacion+1;
  actual.current = { cargar, aplicar, key, enabled, generacion };
  const lanzar = useRef<() => void>(() => {});
  const firma = temas.join('|');
  useEffect(() => {
    let montado = true, ocupado = false, repetir = false;
    const identificador = Symbol();
    const ejecutar = async () => {
      if (!montado) return;
      if (!actual.current.enabled || ocupado) { repetir = true; return; }
      ocupado = true; repetir = false;
      const consulta = actual.current;
      try {
        const data = await consulta.cargar();
        if (montado && consulta.generacion === actual.current.generacion && actual.current.enabled) {
          actual.current.aplicar(data);
          if (errores.delete(identificador)) notificarEstado();
        } else if (montado) repetir = true;
      } catch {
        if (montado && consulta.generacion === actual.current.generacion) { errores.add(identificador); notificarEstado(); }
      } finally {
        ocupado = false;
        if (montado && repetir && actual.current.enabled) void ejecutar();
      }
    };
    const sub = { temas: new Set(firma.split('|') as Tema[]), actualizar: () => { void ejecutar(); } };
    lanzar.current = () => { if (repetir) void ejecutar(); };
    subs.add(sub);
    return () => { montado = false; subs.delete(sub); if (errores.delete(identificador)) notificarEstado(); };
  }, [firma]);
  useEffect(() => { if (enabled) lanzar.current(); }, [enabled, key]);
}

export function iniciarTiempoReal(privado: boolean) {
  let terminado = false, source: EventSource | undefined, conectando = false;
  let reintento: ReturnType<typeof setTimeout> | undefined;
  let demora = 1_000;
  notificarEstado('iniciando');
  const detenerCanal = () => { source?.close(); source = undefined; };
  const programar = () => {
    if (terminado || reintento || document.visibilityState === 'hidden' || !navigator.onLine) return;
    notificarEstado('reconectando');
    reintento = setTimeout(() => { reintento = undefined; void conectar(); }, demora);
    demora = Math.min(demora * 2, 30_000);
  };
  const conectar = async () => {
    if (terminado || conectando || source || document.visibilityState === 'hidden' || !navigator.onLine) return;
    conectando = true;
    try {
      // Axios renews an expired access cookie through the existing remembered-session flow.
      if (privado) await api.get('/auth/me');
      if (terminado || String(document.visibilityState) === 'hidden') return;
      if (typeof EventSource === 'undefined') { notificarEstado('reconectando'); return; }
      const canal = new EventSource(`${API_ORIGIN}/api/eventos${privado ? '' : '/public'}`, {withCredentials:true});
      source = canal;
      const cambios = (event: Event) => {
        if (source !== canal || terminado) return;
        try {
          const data = JSON.parse((event as MessageEvent).data);
          if (Array.isArray(data.temas)) solicitarActualizacion(data.temas.filter((t: Tema) => todos.includes(t)));
        } catch { /* Ignore malformed notices; periodic resync still reads authoritative data. */ }
      };
      canal.addEventListener('conectado', event => {
        if (source !== canal || terminado) return;
        demora = 1_000; notificarEstado('conectado'); cambios(event);
      });
      canal.addEventListener('cambio', cambios);
      const reconectar = () => {
        if (source !== canal || terminado) return;
        detenerCanal(); programar();
      };
      canal.addEventListener('renovar', reconectar);
      canal.onerror = reconectar;
    } catch { programar(); }
    finally { conectando = false; }
  };
  const visible = () => {
    if (document.visibilityState === 'hidden') { detenerCanal(); return; }
    solicitarActualizacion(); void conectar();
  };
  const online = () => { solicitarActualizacion(); void conectar(); };
  const offline = () => { detenerCanal(); notificarEstado('sinconexion'); };
  window.addEventListener('online', online);
  window.addEventListener('offline', offline);
  document.addEventListener('visibilitychange', visible);
  // One lightweight safety resync per visible tab, including after server restarts or missed notices.
  const respaldo = setInterval(() => { if (navigator.onLine && document.visibilityState !== 'hidden') { solicitarActualizacion(); void conectar(); } }, 60_000);
  if (navigator.onLine) void conectar(); else offline();
  return () => {
    terminado = true; detenerCanal(); clearTimeout(reintento); clearInterval(respaldo);
    clearTimeout(espera); espera = undefined; pendientes.clear();
    window.removeEventListener('online', online); window.removeEventListener('offline', offline);
    document.removeEventListener('visibilitychange', visible);
  };
}
