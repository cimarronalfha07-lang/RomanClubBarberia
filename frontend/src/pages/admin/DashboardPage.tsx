import { useLiveQuery } from '../../services/tiempo-real';
import PanelFinanciero from '../../components/PanelFinanciero';
import MonthFilter from '../../components/MonthFilter';
import { fechaLocal } from '../../services/finanzas';
import { getApiError } from '../../services/api';
import { useEffect, useState, type ComponentType } from 'react';
import {
  CalendarDays,
  Clock,
  CheckCircle2,
  XCircle,
  AlertTriangle,
} from 'lucide-react';
import { dashboardApi, usuariosApi } from '../../services';
import type { ResumenDashboard, Usuario } from '../../types';
import { useAuth } from '../../services/AuthContext';
import { Badge, Button, Card, LoadingSpinner, Select } from '../../components/ui';
import { formatCOP, formatFecha, formatHora } from '../../utils/format';

export default function DashboardPage() {
  const { user } = useAuth();
  const [empleado, setEmpleado] = useState('');
  const [equipo, setEquipo] = useState<Usuario[]>([]);
  useEffect(() => { if (user?.rol === 'ADMIN') usuariosApi.listar().then(setEquipo).catch(() => setError('No se pudo cargar el equipo.')); }, [user?.rol]);
  const nombre = equipo.find(u => String(u.id_usuario) === empleado)?.nombre;
  const [data, setData] = useState<ResumenDashboard | null>(null);
  const [loading, setLoading] = useState(true);
  const [mes, setMes] = useState(fechaLocal().slice(0, 7));
  const [error, setError] = useState('');
  const [intento, setIntento] = useState(0);

  useEffect(() => {
    let vigente = true;
    setLoading(true); setError('');
    dashboardApi
      .resumen(mes, empleado,true)
      .then(d => { if (vigente) setData(d); })
      .catch(e => { if (vigente) setError(getApiError(e)); })
      .finally(() => { if (vigente) setLoading(false); });
    return () => { vigente = false; };
  }, [mes, intento, empleado]);

  useLiveQuery(['dashboard'], () => dashboardApi.resumen(mes, empleado,true), d => {setData(d);setError('');}, {key:mes+'|'+empleado, enabled:!loading});
  useLiveQuery(['usuarios'], usuariosApi.listar, setEquipo, {enabled:user?.rol === 'ADMIN'});
  if (loading) return <LoadingSpinner />;
  if (error) return <Card><p role="alert" className="text-sm text-red-300">{error}</p><Button variant="ghost" onClick={() => setIntento(n => n + 1)}>Reintentar</Button></Card>;
  if (!data) return null;

  const cards: {
    label: string;
    value: number;
    icon: ComponentType<{ className?: string }>;
    color: string;
  }[] = [
    {
      label: 'Citas hoy',
      value: data.citasHoy.total,
      icon: CalendarDays,
      color: 'text-blue-300',
    },
    {
      label: 'Pendientes',
      value: data.citasHoy.PENDIENTE,
      icon: Clock,
      color: 'text-yellow-300',
    },
    {
      label: 'Completadas',
      value: data.citasHoy.COMPLETADA,
      icon: CheckCircle2,
      color: 'text-green-300',
    },
    {
      label: 'Canceladas',
      value: data.citasHoy.CANCELADA,
      icon: XCircle,
      color: 'text-red-300',
    },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-white">
          Hola,{' '}
          {user?.nombre?.split('(')[0].trim().split(' ')[0] || 'bienvenido'}
        </h1>
        <p className="text-sm text-gray-400">{user?.rol === 'ADMIN' ? 'Tu negocio y tu actividad, de un vistazo' : 'Tus citas y lo que has generado con tus servicios.'}</p>
      </div>

      <PanelFinanciero />
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h2 className="font-display text-xl font-bold text-white">{empleado ? `Actividad de ${nombre || 'profesional'}` : 'Mi actividad'}</h2>
        <div className={`grid w-full min-w-0 max-w-full items-end gap-3 ${user?.rol === 'ADMIN' ? 'sm:w-[31rem] sm:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)]' : 'sm:w-72'}`}>
          {user?.rol === 'ADMIN' && <Select label="Profesional" value={empleado} onChange={e => setEmpleado(e.target.value)}><option value="">Mis servicios</option>{equipo.map(u => <option key={u.id_usuario} value={u.id_usuario}>{u.nombre}</option>)}</Select>}
          <MonthFilter value={mes} onChange={setMes} fullWidth />
        </div>
      </div>
      <h3 className="text-sm text-gray-400">Citas de hoy</h3>
      {/* KPIs */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {cards.map((c) => (
          <Card key={c.label} className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-xs uppercase tracking-wide text-gray-500">
                {c.label}
              </p>
              <p className={`mt-1 font-display text-3xl font-bold ${c.color}`}>
                {c.value}
              </p>
            </div>
            <c.icon className={`h-8 w-8 opacity-70 ${c.color}`} />
          </Card>
        ))}
      </div>

      <p className="text-sm text-gray-400">En el mes: {data.citasMes.COMPLETADA} citas atendidas · {data.citasMes.PENDIENTE} pendientes · {data.citasMes.CANCELADA} canceladas.</p>
      <div className="grid gap-6 lg:grid-cols-2">
        {/* Próximas citas */}
        <Card>
          <h3 className="mb-4 font-display text-lg font-semibold text-white">
            Próximas citas del profesional
          </h3>
          <div className="space-y-3">
            {data.proximas.length ? (
              data.proximas.map((c) => (
                <div
                  key={c.id_cita}
                  className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-white/5 bg-ink-50/40 px-4 py-3"
                >
                  <div>
                    <p className="text-sm font-medium text-white">
                      {c.nombre_cliente}
                    </p>
                    <p className="text-xs text-gray-500">
                      {c.servicio_nombre || 'Servicio'} · {formatFecha(c.fecha)}{' '}
                      {formatHora(c.hora_inicio)}
                    </p>
                  </div>
                  <Badge>{c.estado}</Badge>
                </div>
              ))
            ) : (
              <p className="text-sm text-gray-500">Sin citas próximas.</p>
            )}
          </div>
        </Card>

        {/* Más vendidos */}
        <Card>
          <h3 className="mb-4 font-display text-lg font-semibold text-white">
            Servicios más realizados del mes
          </h3>
          <div className="space-y-3">
            {data.masVendidos.length ? (
              data.masVendidos.map((s, i) => (
                <div key={i} className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="flex h-7 w-7 items-center justify-center rounded-full bg-gold/15 text-xs font-bold text-gold">
                      {i + 1}
                    </span>
                    <span className="text-sm text-gray-200">
                      {s.nombre || 'Servicio'}
                    </span>
                  </div>
                  <div className="text-right">
                    <p className="text-sm font-semibold text-white">
                      {s.cantidad}×
                    </p>
                    <p className="text-xs text-gray-500">
                      {formatCOP(s.ingresos)}
                    </p>
                  </div>
                </div>
              ))
            ) : (
              <p className="text-sm text-gray-500">Aún no hay datos.</p>
            )}
          </div>
        </Card>
      </div>

      {/* Solo ADMIN: inventario + empleados */}
      {user?.rol === 'ADMIN' && !empleado && (
        <div className="grid gap-6">
          <Card>
            <h3 className="mb-4 flex items-center gap-2 font-display text-lg font-semibold text-white">
              <AlertTriangle className="h-5 w-5 text-yellow-300" /> Alertas de
              inventario
            </h3>
            <div className="space-y-2">
              {data.alertasInventario.length ? (
                data.alertasInventario.map((p, i) => (
                  <div
                    key={i}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-red-500/20 bg-red-500/5 px-4 py-2.5 text-sm"
                  >
                    <span className="text-gray-200">{p.nombre}</span>
                    <span className="text-red-300">
                      {p.stock_actual} / mín {p.stock_minimo} {p.unidad}
                    </span>
                  </div>
                ))
              ) : (
                <p className="flex items-center gap-2 text-sm text-gray-500">
                  <CheckCircle2 className="h-4 w-4 text-green-400" /> Todo el
                  inventario está en orden
                </p>
              )}
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}
