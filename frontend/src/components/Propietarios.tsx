import {useEffect,useState} from 'react';
import {panelFinancieroApi,type ConfigPropietarios} from '../services/panel-financiero';
import {useLiveQuery} from '../services/tiempo-real';
import {getApiError} from '../services/api';
import {Button,Card,Select} from './ui';
import {useToast} from './Toast';

export default function Propietarios(){
  const [data,setData]=useState<ConfigPropietarios|null>(null),[error,setError]=useState(''),[b,setB]=useState(''),[m,setM]=useState(''),[ocupado,setOcupado]=useState(false),[sucio,setSucio]=useState(false);
  const toast=useToast();
  const aplicar=(d:ConfigPropietarios)=>{setData(d);setB(String(d.titulares.BARBERIA?.id_propietario || ''));setM(String(d.titulares.MANICURISMO?.id_propietario || ''));setError('');};
  useEffect(()=>{let vigente=true;panelFinancieroApi.titulares().then(d=>{if(vigente)aplicar(d);}).catch(e=>{if(vigente)setError(getApiError(e));});return()=>{vigente=false;};},[]);
  useLiveQuery(['usuarios','finanzas'],panelFinancieroApi.titulares,aplicar,{enabled:!sucio&&!ocupado});
  return <Card className="space-y-4">
    <div><h2 className="font-display text-xl font-semibold text-white">Propietarios por área</h2><p className="mt-1 text-sm text-gray-400">Cada dueño recibe sus servicios, las comisiones de empleados de su área y sus productos. Los gastos compartidos se reparten 50/50.</p></div>
    {error?<p role="alert" className="text-sm text-red-300">{error}</p>:!data?<p className="text-sm text-gray-400">Cargando propietarios…</p>:<>
      <div className="grid gap-3 sm:grid-cols-2">{[['BARBERIA','Propietario de barbería',b,setB],['MANICURISMO','Propietario de manicurismo',m,setM]].map(([area,label,value,set])=><Select key={String(area)} label={String(label)} value={String(value)} onChange={e=>{(set as (v:string)=>void)(e.target.value);setSucio(true);}} disabled={ocupado}>
        <option value="">Pendiente de asignar</option>{data.administradores.map(u=><option key={u.id_usuario} value={u.id_usuario}>{u.nombre} · {u.email}</option>)}
      </Select>)}</div>
      <p className="text-xs text-gray-400">Si falta la segunda cuenta, créala con rol Administrador. Cambiar esta asignación se aplica a nuevos movimientos; los anteriores conservan su propietario.</p>
      <Button variant="outline" loading={ocupado} disabled={!sucio} onClick={async()=>{setOcupado(true);try{await panelFinancieroApi.guardarTitulares({BARBERIA:b?Number(b):null,MANICURISMO:m?Number(m):null});aplicar(await panelFinancieroApi.titulares());setSucio(false);toast.success('Propietarios guardados');}catch(e){toast.error(getApiError(e));}finally{setOcupado(false);}}}>Guardar propietarios</Button>
    </>}
  </Card>;
}
