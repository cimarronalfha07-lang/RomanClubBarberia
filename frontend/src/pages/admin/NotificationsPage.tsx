import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, CalendarDays, Package, MessageCircle, Receipt, ShieldAlert, CheckCheck, ArrowUpRight } from 'lucide-react';
import { alertasApi, type Alerta, type BandejaAlertas, type CategoriaAlerta } from '../../services/alertas';
import { useLiveQuery, solicitarActualizacion } from '../../services/tiempo-real';
import { getApiError } from '../../services/api';
import { useToast } from '../../components/Toast';
import { Button, Card, EmptyState, LoadingSpinner, Select } from '../../components/ui';
import { useAuth } from '../../services/AuthContext';

const iconos={CITAS:CalendarDays,PRODUCTOS:Package,WHATSAPP:MessageCircle,GASTOS:Receipt,SISTEMA:ShieldAlert};
const fecha=(valor:string)=>new Intl.DateTimeFormat('es-CO',{timeZone:'America/Bogota',dateStyle:'medium',timeStyle:'short'}).format(new Date(valor.replace(' ','T')+'Z'));

export default function NotificationsPage(){
  const {user}=useAuth(), toast=useToast(), navigate=useNavigate();
  const [categoria,setCategoria]=useState<CategoriaAlerta>('TODAS');
  const [estado,setEstado]=useState('NO_LEIDAS'),[pagina,setPagina]=useState(1);
  const [data,setData]=useState<BandejaAlertas|null>(null),[loading,setLoading]=useState(true),[error,setError]=useState('');
  const [ocupada,setOcupada]=useState<number|string|null>(null);
  const secuencia=useRef(0);
  const cargar=()=>{
    const consulta=++secuencia.current;setLoading(true);setError('');
    alertasApi.listar(categoria,estado,pagina).then(d=>{if(consulta===secuencia.current)setData(d);})
      .catch(e=>{if(consulta===secuencia.current)setError(getApiError(e));})
      .finally(()=>{if(consulta===secuencia.current)setLoading(false);});
    return()=>{if(consulta===secuencia.current)secuencia.current++;};
  };
  useEffect(cargar,[categoria,estado,pagina]);
  useLiveQuery(['alertas'],()=>alertasApi.listar(categoria,estado,pagina),d=>{setData(d);setError('');},
    {key:`${categoria}|${estado}|${pagina}`,enabled:!loading&&ocupada===null});
  const leer=async(a:Alerta,abrir=false)=>{
    setOcupada(a.id);
    try{
      if(!a.leida_utc)await alertasApi.leer(a.id);
      solicitarActualizacion(['alertas']);
      if(abrir&&a.url.startsWith('/admin/'))navigate(a.url);
      else setData(await alertasApi.listar(categoria,estado,pagina));
    }catch(e){toast.error(getApiError(e));}finally{setOcupada(null);}
  };
  return <div className="space-y-5">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div><h1 className="flex items-center gap-2 font-display text-2xl font-bold text-white"><Bell className="h-6 w-6 text-gold"/>Notificaciones</h1>
        <p className="mt-1 text-sm text-gray-400">{user?.rol==='ADMIN'?'Tu agenda, tu equipo y lo que necesita atención en el negocio.':'Tus citas, tu WhatsApp y los avisos de tu cuenta.'}</p>
        {!!data&&<p className="mt-2 text-sm text-gold">{data.sin_leer} {data.sin_leer===1?'aviso pendiente de leer':'avisos pendientes de leer'}</p>}
      </div>
      <Button variant="outline" disabled={!data?.sin_leer||ocupada!==null} loading={ocupada==='todas'} onClick={async()=>{
        setOcupada('todas');try{await alertasApi.leerTodas();solicitarActualizacion(['alertas']);setData(await alertasApi.listar(categoria,estado,pagina));}
        catch(e){toast.error(getApiError(e));}finally{setOcupada(null);}
      }}><CheckCheck size={16}/>Marcar todas como leídas</Button>
    </div>
    <div className="grid items-end gap-3 sm:max-w-xl sm:grid-cols-2">
      <Select disabled={ocupada!==null} label="Mostrar" value={estado} onChange={e=>{setEstado(e.target.value);setPagina(1);}}>
        <option value="NO_LEIDAS">Pendientes de leer</option><option value="TODAS">Todo el historial</option>
      </Select>
      <Select disabled={ocupada!==null} label="Tipo de aviso" value={categoria} onChange={e=>{setCategoria(e.target.value as CategoriaAlerta);setPagina(1);}}>
        <option value="TODAS">Todos los avisos</option><option value="CITAS">Citas</option>
        {user?.rol==='ADMIN'&&<option value="PRODUCTOS">Productos y existencias</option>}
        <option value="WHATSAPP">WhatsApp</option>{user?.rol==='ADMIN'&&<option value="GASTOS">Gastos y vencimientos</option>}
        <option value="SISTEMA">Cuenta y configuración</option>
      </Select>
    </div>
    {loading?<LoadingSpinner/>:error?<Card><p role="alert" className="text-sm text-red-300">{error}</p><Button variant="ghost" onClick={cargar}>Reintentar</Button></Card>
      :!data?.items.length?<EmptyState title={estado==='NO_LEIDAS'?'No tienes avisos por leer':'Sin avisos en esta vista'} subtitle="Los avisos nuevos aparecerán aquí automáticamente."/>
      :<div className="space-y-3">{data.items.map(a=>{
        const Icono=iconos[a.categoria]||Bell;
        return <article key={a.id} className={`flex min-w-0 gap-3 rounded-2xl border p-4 sm:gap-4 sm:p-5 ${a.resuelta?'border-white/5 bg-ink-100/40':a.prioridad==='CRITICA'?'border-red-400/25 bg-red-400/[0.03]':!a.leida_utc?'border-gold/30 bg-gold/[0.04]':'border-white/10 bg-ink-100/40'}`}>
          <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${a.prioridad==='CRITICA'&&!a.resuelta?'bg-red-400/10 text-red-300':'bg-gold/10 text-gold'}`}><Icono size={19}/></span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="break-words text-base font-semibold text-white">{a.titulo}</h2>
              <span className={`text-xs ${a.resuelta?'text-gray-500':!a.leida_utc?'text-gold':'text-gray-400'}`}>{a.resuelta?'Resuelta':!a.leida_utc?'Nueva':'Leída'}</span></div>
            <p className="mt-2 break-words text-sm leading-relaxed text-gray-300">{a.mensaje}</p>
            <time dateTime={a.creada_utc.replace(' ','T')+'Z'} className="mt-2 block text-xs text-gray-500">{fecha(a.creada_utc)}</time>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button variant="outline" disabled={ocupada!==null} onClick={()=>leer(a,true)}>Abrir <ArrowUpRight size={14}/></Button>
              {!a.leida_utc&&<Button variant="ghost" loading={ocupada===a.id} disabled={ocupada!==null&&ocupada!==a.id} onClick={()=>leer(a)}>Marcar como leída</Button>}
            </div>
          </div>
        </article>;
      })}</div>}
    {!!data&&data.paginas>1&&<div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-4">
      <p className="text-xs text-gray-400">Página {data.pagina} de {data.paginas} · {data.total} avisos</p>
      <div className="flex gap-2"><Button variant="outline" disabled={loading||ocupada!==null||data.pagina<=1} onClick={()=>setPagina(data.pagina-1)}>Anterior</Button><Button variant="outline" disabled={loading||ocupada!==null||data.pagina>=data.paginas} onClick={()=>setPagina(data.pagina+1)}>Siguiente</Button></div>
    </div>}
    <p className="text-xs leading-relaxed text-gray-500">Las alertas se resuelven cuando deja de existir el pendiente. El historial leído o resuelto se conserva durante 90 días. Marcar un aviso como leído no registra pagos ni cambia citas.</p>
  </div>;
}
