import {useEffect,useState} from 'react';
import {api,getApiError} from '../services/api';
import {Button,Card} from './ui';
import {formatFecha} from '../utils/format';
type Registro={id:number;accion:string;referencia:string;fecha:string;responsable:string|null};
export default function AuditoriaFinanciera(){
 const [abierto,setAbierto]=useState(false),[pagina,setPagina]=useState(1),[rows,setRows]=useState<Registro[]>([]),[siguiente,setSiguiente]=useState(false),[error,setError]=useState('');
 useEffect(()=>{if(!abierto)return;let vigente=true;api.get('/finanzas/auditoria',{params:{pagina}}).then(r=>{if(vigente){setRows(r.data.data.historial);setSiguiente(r.data.data.siguiente);setError('');}}).catch(e=>{if(vigente)setError(getApiError(e));});return()=>{vigente=false;};},[abierto,pagina]);
 return <Card className="space-y-3"><Button variant="ghost" onClick={()=>setAbierto(v=>!v)}>{abierto?'Ocultar historial de cambios':'Ver historial de cambios y entregas'}</Button>{abierto&&<>{error&&<p role="alert" className="text-sm text-red-300">{error}</p>}{rows.map(r=><p key={r.id} className="border-t border-white/10 py-2 text-sm">{({PROPIETARIOS:'Asignación de propietarios',COMISION_GENERAL:'Comisión general de profesional',COMISION_SERVICIO:'Comisión especial por servicio',ENTREGA:'Entrega de dinero',ANULAR_ENTREGA:'Anulación de entrega'} as Record<string,string>)[r.accion]||r.accion}<span className="mt-1 block text-xs text-gray-400">{r.responsable||'Usuario #'+r.id} · {formatFecha(r.fecha.slice(0,10))} · Referencia {r.referencia}</span></p>)}{!rows.length&&<p className="text-sm text-gray-400">Todavía no hay cambios registrados.</p>}<div className="flex gap-2"><Button variant="ghost" disabled={pagina<=1} onClick={()=>setPagina(p=>p-1)}>Anterior</Button><span className="self-center text-xs">Página {pagina}</span><Button variant="ghost" disabled={!siguiente} onClick={()=>setPagina(p=>p+1)}>Siguiente</Button></div></>}</Card>;
}
