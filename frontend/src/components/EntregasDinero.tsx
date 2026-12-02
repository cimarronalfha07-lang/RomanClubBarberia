import {useEffect,useState} from 'react';
import {api,getApiError} from '../services/api';
import {useAuth} from '../services/AuthContext';
import {useLiveQuery,solicitarActualizacion} from '../services/tiempo-real';
import {Button,Card,Input,Select} from './ui';
import PesosInput from './PesosInput';
import {formatCOP,formatFecha} from '../utils/format';
import {nombreArea} from './AreaFinanciera';
import {metodosPagoApi,type MetodoPago} from '../services/pagos';
type Persona={id_usuario:number;nombre:string;rol:string};
type Datos={saldos:{area:string;ganado:number;pagado:number;pendiente:number;anticipoDisponible:number;retirado:number}[];historial:{id:number;tipo:string;area:string;valor:number;concepto:string;fecha:string;anulada:number;registrado_por:string}[];pagina:number;paginas:number};
export default function EntregasDinero({personas}:{personas:Persona[]}){
 const {user}=useAuth(),admin=user?.rol==='ADMIN';
 const [persona,setPersona]=useState(String(user?.id||user?.id_usuario||'')),[pagina,setPagina]=useState(1),[data,setData]=useState<Datos|null>(null),[error,setError]=useState(''),[abierto,setAbierto]=useState(false),[ocupado,setOcupado]=useState(false);
 const [area,setArea]=useState('BARBERIA'),[tipo,setTipo]=useState(admin?'RETIRO':'PAGO_EMPLEADO'),[valor,setValor]=useState(''),[concepto,setConcepto]=useState(''),[metodo,setMetodo]=useState('EFECTIVO'),[metodos,setMetodos]=useState<MetodoPago[]>([]);
 const esDueno=admin&&personas.find(p=>String(p.id_usuario)===persona)?.rol==='ADMIN';
 useEffect(()=>{if(!persona&&(user?.id||user?.id_usuario)){setPersona(String(user.id||user.id_usuario));setTipo(user.rol==='ADMIN'?'RETIRO':'PAGO_EMPLEADO');}},[persona,user?.id,user?.id_usuario,user?.rol]);
 const cargar=()=>api.get('/finanzas/entregas',{params:{persona,pagina}}).then(r=>r.data.data as Datos);
 useEffect(()=>{let vigente=true;setData(null);cargar().then(d=>{if(vigente){setData(d);setError('');}}).catch(e=>{if(vigente)setError(getApiError(e));});return()=>{vigente=false;};},[persona,pagina]);
 useEffect(()=>{if(admin)metodosPagoApi.listar().then(setMetodos).catch(()=>{});},[admin]);
 useLiveQuery(['finanzas','dashboard'],cargar,setData,{key:persona+'|'+pagina});
 return <Card className="space-y-4"><h3 className="font-display text-lg font-semibold text-white">Pagos, anticipos y retiros</h3><p className="text-xs text-gray-400">Saldos acumulados de todos los periodos. Entregar dinero no modifica lo ganado ni vuelve a generar un gasto.</p>
 {admin&&<Select label="Persona" disabled={ocupado} value={persona} onChange={e=>{setPersona(e.target.value);setTipo(personas.find(p=>String(p.id_usuario)===e.target.value)?.rol==='ADMIN'?'RETIRO':'PAGO_EMPLEADO');setPagina(1);}}>{personas.map(p=><option key={p.id_usuario} value={p.id_usuario}>{p.nombre}</option>)}</Select>}
 {error&&<p role="alert" className="text-sm text-red-300">{error}</p>}
 <div className="grid gap-3 sm:grid-cols-2">{data?.saldos.map(s=><div key={s.area} className="rounded-xl border border-white/10 p-3 text-sm"><p className="font-semibold text-gold">{nombreArea(s.area)}</p>{(esDueno?[['Retiros personales',s.retirado]]:[['Comisiones ganadas',s.ganado],['Entregado al profesional',s.pagado],['Pendiente de entregar',s.pendiente],['Anticipo por descontar',s.anticipoDisponible],]).map(([label,v])=><p key={String(label)} className="mt-2 flex flex-wrap justify-between gap-2"><span>{label}</span><strong>{formatCOP(Number(v))}</strong></p>)}</div>)}</div>
 {admin&&<Button variant="outline" onClick={()=>setAbierto(v=>!v)}>{abierto?'Cerrar registro':'Registrar entrega de dinero'}</Button>}
 {admin&&abierto&&<form className="grid gap-3 sm:grid-cols-2" onSubmit={async e=>{e.preventDefault();setOcupado(true);setError('');try{await api.post('/finanzas/entregas',{clave:crypto.randomUUID(),persona:Number(persona),area,tipo,valor:Number(valor),concepto,metodo});setValor('');setConcepto('');setData(await cargar());solicitarActualizacion(['finanzas','dashboard']);setAbierto(false);}catch(e){setError(getApiError(e));}finally{setOcupado(false);}}}>
 <Select label="Movimiento" value={tipo} onChange={e=>setTipo(e.target.value)}><option value="PAGO_EMPLEADO">Pago de comisión ganada</option><option value="ANTICIPO">Anticipo a profesional</option><option value="RETIRO">Retiro del propietario</option></Select>
 <Select label="Área que entrega" value={area} onChange={e=>setArea(e.target.value)}><option value="BARBERIA">Barbería</option><option value="MANICURISMO">Manicurismo</option></Select>
 <PesosInput label="Importe (COP)" value={valor} onValueChange={setValor} required/><Input label="Concepto" value={concepto} maxLength={200} onChange={e=>setConcepto(e.target.value)} required/>
 <Select label="Método de pago" value={metodo} onChange={e=>setMetodo(e.target.value)}><option value="EFECTIVO">Efectivo</option>{metodos.filter(m=>m.codigo!=='EFECTIVO'&&m.activo).map(m=><option key={m.codigo} value={m.codigo}>{m.entidad} · {m.titular} · {m.numero_cuenta}</option>)}</Select>
 <p className="text-xs text-gray-400">Solo puedes registrar entregas del área de la que eres propietario. Un retiro se registra seleccionando tu propia cuenta. No confirma saldo bancario disponible.</p><Button loading={ocupado} type="submit">Guardar entrega</Button></form>}
 <div className="space-y-2">{data?.historial.map(h=><div key={h.id} className="rounded-xl border border-white/10 p-3 text-sm"><p className="break-words font-semibold">{h.concepto} · {formatCOP(h.valor)} {h.anulada?'· Anulado':''}</p><p className="mt-1 text-xs text-gray-400">{formatFecha(h.fecha.slice(0,10))} · {nombreArea(h.area)} · {({PAGO_EMPLEADO:'Pago de comisión',ANTICIPO:'Anticipo',RETIRO:'Retiro'} as Record<string,string>)[h.tipo]} · Registró: {h.registrado_por}</p>{admin&&!h.anulada&&<Button variant="ghost" onClick={async()=>{const motivo=window.prompt('Motivo de anulación (mínimo 5 caracteres)');if(!motivo)return;try{await api.post('/finanzas/entregas/'+h.id+'/anular',{motivo});setData(await cargar());solicitarActualizacion(['finanzas','dashboard']);}catch(e){setError(getApiError(e));}}}>Anular con motivo</Button>}</div>)}</div>
 {data&&data.paginas>1&&<div className="flex flex-wrap items-center gap-2"><Button variant="ghost" disabled={pagina<=1} onClick={()=>setPagina(p=>p-1)}>Anterior</Button><span className="text-xs">Página {pagina} de {data.paginas}</span><Button variant="ghost" disabled={pagina>=data.paginas} onClick={()=>setPagina(p=>p+1)}>Siguiente</Button></div>}
 </Card>;
}
