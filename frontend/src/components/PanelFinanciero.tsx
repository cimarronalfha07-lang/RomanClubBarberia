import {useEffect,useState,type ReactNode} from 'react';
import {Link} from 'react-router-dom';
import {panelFinancieroApi,type PanelFinanciero as DatosPanel,type FiltroFinanciero,type PeriodoFinanciero,type VistaFinanciera,type DetalleFinanciero,type RegistroServicio,type RegistroOperacion} from '../services/panel-financiero';
import {useAuth} from '../services/AuthContext';
import {useLiveQuery} from '../services/tiempo-real';
import {getApiError} from '../services/api';
import {fechaLocal} from '../services/finanzas';
import {formatCOP,formatFecha} from '../utils/format';
import {informeFinanciero,valorOperacion} from '../utils/informe-financiero';
import {nombreArea} from './AreaFinanciera';
import {Button,Card,LoadingSpinner,Select} from './ui';
import MonthFilter from './MonthFilter';
import DateField from './DateField';
import DocumentoActions from './DocumentoActions';
import EntregasDinero from './EntregasDinero';
import AuditoriaFinanciera from './AuditoriaFinanciera';

const fila=(label:string,value:number|undefined,destacado=false)=><div key={label} className="flex flex-wrap justify-between gap-x-3 gap-y-1 border-b border-white/5 py-2 last:border-0"><dt className="min-w-0 text-sm text-gray-400">{label}</dt><dd className={`break-words text-sm font-semibold ${destacado?'text-gold':'text-white'}`}>{formatCOP(value)}</dd></div>;
function Bloque({titulo,children}:{titulo:string;children:ReactNode}){return <Card><h3 className="mb-2 font-display text-lg font-semibold text-white">{titulo}</h3><dl>{children}</dl></Card>;}
export default function PanelFinanciero({mesInicial,vistaInicial='PERSONAL'}:{mesInicial?:string;vistaInicial?:VistaFinanciera}){
  const {user}=useAuth(),admin=user?.rol==='ADMIN';
  const [periodo,setPeriodo]=useState<PeriodoFinanciero>('MES'),[fecha,setFecha]=useState(mesInicial&&mesInicial!==fechaLocal().slice(0,7)?mesInicial+'-01':fechaLocal()),[vista,setVista]=useState<string>(vistaInicial);
  const [data,setData]=useState<DatosPanel|null>(null),[loading,setLoading]=useState(true),[error,setError]=useState(''),[intento,setIntento]=useState(0);
  const [mostrar,setMostrar]=useState(false),[tipo,setTipo]=useState('SERVICIOS'),[pagina,setPagina]=useState(1),[detalle,setDetalle]=useState<DetalleFinanciero|null>(null),[cargandoDetalle,setCargandoDetalle]=useState(false),[errorDetalle,setErrorDetalle]=useState('');
  const [ambito,id]=vista.split(':');
  const filtro:FiltroFinanciero={periodo,fecha,vista:ambito as VistaFinanciera,...(id?{id}:{})},key=JSON.stringify(filtro);
  useEffect(()=>{let vigente=true;setLoading(true);setError('');panelFinancieroApi.obtener(filtro).then(d=>{if(vigente)setData(d);}).catch(e=>{if(vigente)setError(getApiError(e));}).finally(()=>{if(vigente)setLoading(false);});return()=>{vigente=false;};},[key,intento]);
  useLiveQuery(['finanzas','dashboard','inventario','usuarios'],()=>panelFinancieroApi.obtener(filtro),d=>{setData(d);setError('');},{key,enabled:!loading});
  const cambiar=(fn:()=>void)=>{setLoading(true);setPagina(1);setDetalle(null);fn();};
  const cargarDetalle=()=>panelFinancieroApi.detalle(filtro,tipo,pagina);
  useEffect(()=>{if(!mostrar)return;let vigente=true;setCargandoDetalle(true);setErrorDetalle('');cargarDetalle().then(d=>{if(vigente)setDetalle(d);}).catch(e=>{if(vigente)setErrorDetalle(getApiError(e));}).finally(()=>{if(vigente)setCargandoDetalle(false);});return()=>{vigente=false;};},[key,mostrar,tipo,pagina,intento]);
  useLiveQuery(['finanzas','inventario'],cargarDetalle,d=>{setDetalle(d);setErrorDetalle('');},{key:key+'|'+tipo+'|'+pagina,enabled:mostrar&&!cargandoDetalle});
  const profesional=data?.personas.find(p=>String(p.id_usuario)===id);
  const empleado=!admin||ambito==='PROFESIONAL';
  const titulo=ambito==='PERSONAL'?(admin?'Mi resultado':'Mis servicios y comisión'):ambito==='NEGOCIO'?'Todo el negocio':ambito==='PROPIETARIO'?`Resultado de ${profesional?.nombre || 'propietario'}`:ambito==='PROFESIONAL'?`Servicios de ${profesional?.nombre || 'profesional'}`:nombreArea(ambito);
  const r=data?.resultado;
  return <section className="min-w-0 space-y-4" aria-label="Resumen financiero">
    <div className="flex flex-wrap items-end justify-between gap-3"><div><h2 className="font-display text-xl font-bold text-white">{admin?'Finanzas':'Lo que has generado'}</h2><p className="mt-1 text-sm text-gray-400">Servicios cobrados y reparto de hoy, la semana y el mes.</p></div>
      <div className={`grid w-full min-w-0 gap-3 ${admin?'sm:w-[34rem] sm:grid-cols-2':'sm:w-72'}`}>
        {admin&&<Select label="Ver resultados de" value={vista} onChange={e=>cambiar(()=>setVista(e.target.value))}>
          <option value="PERSONAL">Mi resultado</option><option value="NEGOCIO">Todo el negocio</option><option value="BARBERIA">Área de barbería</option><option value="MANICURISMO">Área de manicurismo</option>
          {data?.personas.filter(p=>p.rol==='ADMIN'&&p.id_usuario!==user?.id).map(p=><option key={'p'+p.id_usuario} value={'PROPIETARIO:'+p.id_usuario}>Resultado de {p.nombre}</option>)}
          {data?.personas.filter(p=>p.rol==='EMPLEADO').map(p=><option key={'e'+p.id_usuario} value={'PROFESIONAL:'+p.id_usuario}>Servicios de {p.nombre}{p.estado==='INACTIVO'?' · inactivo':''}</option>)}
        </Select>}
        {periodo==='ANIO'?<Select label="Año" value={fecha.slice(0,4)} onChange={e=>cambiar(()=>setFecha(e.target.value+'-01-01'))}>{Array.from({length:15},(_,i)=>Number(fechaLocal().slice(0,4))+2-i).map(y=><option key={y} value={y}>{y}</option>)}</Select>:periodo==='MES'?<MonthFilter value={fecha.slice(0,7)} onChange={m=>cambiar(()=>setFecha(m===fechaLocal().slice(0,7)?fechaLocal():m+'-01'))} fullWidth/>:<DateField label={periodo==='SEMANA'?'Fecha de la semana':'Fecha'} value={fecha} onChange={v=>cambiar(()=>setFecha(v))}/>}
      </div>
    </div>
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" role="group" aria-label="Periodo financiero">{(['DIA','SEMANA','MES','ANIO'] as const).map(p=><button key={p} aria-pressed={periodo===p} onClick={()=>cambiar(()=>setPeriodo(p))} className={`min-h-11 rounded-xl border px-2 py-2 text-sm font-semibold ${periodo===p?'border-gold/40 bg-gold/10 text-gold':'border-white/10 text-gray-300'}`}>{p==='DIA'?'Día':p==='SEMANA'?'Semana':p==='ANIO'?'Año':'Mes'}</button>)}</div>
    {loading?<LoadingSpinner/>:error?<Card><p role="alert" className="text-sm text-red-300">{error}</p><Button variant="ghost" onClick={()=>setIntento(n=>n+1)}>Reintentar</Button></Card>:data&&r&&<>
      {!!data.configuracionPendiente.length&&<div className="rounded-xl border border-amber-400/30 bg-amber-400/5 p-3 text-sm text-amber-200">Falta asignar propietario de {data.configuracionPendiente.map(nombreArea).join(' y ')}. <Link className="underline" to="/admin/empleados">Configurar en Profesionales</Link>. No se atribuirá dinero por suposición.</div>}
      {!!r.sinAsignar&&<p role="status" className="rounded-xl border border-amber-400/30 p-3 text-sm text-amber-200">Hay movimientos sin atribución completa. Revisa el detalle general; no se adjudicaron a un dueño por suposición.</p>}
      <p className="text-sm text-gold">{titulo} · {formatFecha(data.filtros.desde)}{data.filtros.desde!==data.filtros.hasta?' — '+formatFecha(data.filtros.hasta):''}</p>
      <div className={`grid gap-3 ${data.comparativos.length===4?'sm:grid-cols-2 xl:grid-cols-4':'sm:grid-cols-3'}`}>{data.comparativos.map(c=><button key={c.periodo} onClick={()=>cambiar(()=>setPeriodo(c.periodo))} className={`min-w-0 rounded-2xl border p-4 text-left ${c.periodo===periodo?'border-gold/40 bg-gold/5':'border-white/10 bg-ink-100'}`}>
        <span className="text-xs uppercase tracking-wide text-gray-400">{fecha===fechaLocal()?(c.periodo==='DIA'?'Hoy':c.periodo==='SEMANA'?'Esta semana':c.periodo==='ANIO'?'Este año':'Este mes'):(c.periodo==='DIA'?'Día seleccionado':c.periodo==='SEMANA'?'Semana seleccionada':c.periodo==='ANIO'?'Año seleccionado':'Mes seleccionado')}</span>
        <span className="mt-2 block break-words font-display text-2xl font-bold text-gold">{formatCOP(c.ingresos)}</span><span className="mt-1 block text-xs text-gray-400">{empleado?'Tu parte de los servicios':ambito==='NEGOCIO'?'Parte de propietarios, antes de costos':'Te corresponde, antes de costos'}</span>
      </button>)}</div>
      {!empleado&&<Card className="border-gold/20 bg-gold/[0.04]"><div className="grid gap-4 sm:grid-cols-3">{[['Ingreso de propietarios (sin parte de profesionales)',r.ingresos],['Costos y gastos del periodo',r.costos+r.gastos],['Resultado del periodo',r.resultado]].map(([label,value])=><div key={String(label)}><p className="text-xs text-gray-400">{label}</p><p className="mt-2 break-words font-display text-2xl font-bold text-gold">{formatCOP(Number(value))}</p></div>)}</div></Card>}
      <div className={`grid gap-4 ${empleado?'':'xl:grid-cols-3'}`}>
        <Bloque titulo="Servicios y reparto">{fila('Cobrado a clientes por servicios',r.servicios)}{fila(empleado?'Tu parte':'Parte de profesionales',r.paraEmpleados,empleado)}{fila('Parte de propietarios',r.paraPropietarios,!empleado)}{!empleado&&<>{fila('De servicios propios de dueños',r.serviciosPropios)}{fila('De comisiones por profesionales',r.comisionesRecibidas)}</>}</Bloque>
        {!empleado&&<><Bloque titulo="Productos de propietarios">{fila('Ventas de productos',r.productos)}{fila('Costo de productos vendidos',r.costoProductos)}{fila('Margen de productos',r.productos-r.costoProductos,true)}<p className="mt-3 text-xs text-gray-400">Los productos no generan comisión al profesional.</p></Bloque>
          <Bloque titulo="Costos y gastos">{fila('Productos usados en el local',r.costoUso)}{fila('Ajustes de inventario',r.ajustes)}{fila('Gastos variables',r.gastosVariables)}{fila('Gastos fijos del periodo',r.gastosFijos)}<p className="mt-3 text-xs text-gray-400">Los compartidos se dividen 50/50. Los fijos se distribuyen entre los días del periodo.</p></Bloque></>}
      </div>
      {!empleado&&<Bloque titulo="Cobros y pagos registrados">{fila('Facturación bruta (servicios y productos)',r.cobrosClientes)}{fila('Parte que corresponde a profesionales',r.paraEmpleados)}{fila('Cobros que corresponden a propietarios',r.ingresos)}{fila('Compras pagadas',r.pagosCompras)}{fila('Gastos pagados',r.pagosGastos)}{fila('Neto registrado de propietarios',r.netoRegistrado,true)}{fila('Entregas efectivas a profesionales',r.entregasEmpleados)}{fila('Retiros personales',r.retiros)}{fila('Entradas menos salidas registradas',r.flujoRegistrado,true)}{fila('Por pagar hoy y vencido · saldo actual',r.porPagar)}<p className="mt-3 text-xs leading-relaxed text-gray-400">Comprar inventario es una salida de dinero; su costo se reconoce al venderlo o usarlo. El neto registrado no es un saldo bancario ni confirma entregas de dinero entre personas.</p></Bloque>}
      {admin&&['NEGOCIO','BARBERIA','MANICURISMO'].includes(ambito)&&<div className="space-y-3"><h3 className="font-display text-lg font-semibold text-white">Resultado por propietario</h3><div className="grid gap-3 md:grid-cols-2">{data.propietarios.map(p=><Bloque key={p.id_usuario} titulo={p.nombre}>{fila('Ingresos que le corresponden',p.ingresos)}{fila('Costos y gastos',p.costos+p.gastos)}{fila('Resultado',p.resultado,true)}</Bloque>)}</div></div>}
      {!!data.equipo.length&&<Card><h3 className="mb-3 font-display text-lg font-semibold text-white">Servicios y comisión por profesional</h3><div className="responsive-table-container"><table className="responsive-table w-full text-left text-sm"><thead><tr className="text-xs text-gray-400">{['Profesional','Cobrado','Para profesional','Para dueño'].map(t=><th key={t} className="p-2">{t}</th>)}</tr></thead><tbody>{data.equipo.map(p=><tr key={p.id_usuario} className="border-t border-white/10"><td className="p-2 text-white" data-label="Profesional">{p.nombre}</td><td className="p-2" data-label="Cobrado">{formatCOP(p.servicios)}</td><td className="p-2" data-label="Para profesional">{formatCOP(p.paraEmpleados)}</td><td className="p-2 text-gold" data-label="Para dueño">{formatCOP(p.paraPropietarios)}</td></tr>)}</tbody></table></div></Card>}
      <div className="space-y-3"><Button variant="outline" onClick={()=>setMostrar(v=>!v)}>{mostrar?'Ocultar detalle':'Ver detalle de los movimientos'}</Button>
        {mostrar&&<Card className="space-y-3">
          {!empleado&&<Select label="Detalle" value={tipo} onChange={e=>{setTipo(e.target.value);setPagina(1);}}><option value="SERVICIOS">Servicios y reparto</option><option value="PRODUCTOS">Productos: ventas, compras y uso</option><option value="GASTOS">Gastos variables</option></Select>}
          {cargandoDetalle?<LoadingSpinner/>:errorDetalle?<p role="alert" className="text-sm text-red-300">{errorDetalle}</p>:detalle&&!detalle.items.length?<p className="text-sm text-gray-400">Sin movimientos en este periodo.</p>:detalle?.items.map(row=>'id_servicio_realizado' in row?<ServicioFila key={'s'+row.id_servicio_realizado} row={row}/>:<OperacionFila key={'o'+row.id} row={row}/>)}
          {detalle&&detalle.paginas>1&&<div className="flex flex-wrap items-center justify-between gap-2"><span className="text-xs text-gray-400">Página {detalle.pagina} de {detalle.paginas} · {detalle.total} registros</span><div className="flex gap-2"><Button variant="ghost" disabled={cargandoDetalle||detalle.pagina<=1} onClick={()=>setPagina(detalle.pagina-1)}>Anterior</Button><Button variant="ghost" disabled={cargandoDetalle||detalle.pagina>=detalle.paginas} onClick={()=>setPagina(detalle.pagina+1)}>Siguiente</Button></div></div>}
        </Card>}
      </div>
      <DocumentoActions crear={async config=>informeFinanciero(await panelFinancieroApi.documento(filtro),config,titulo,empleado)} archivo={`finanzas-${ambito}-${data.filtros.desde}-${data.filtros.hasta}`}/>
      <Button variant="outline" onClick={async()=>{try{
        const doc=informeFinanciero(await panelFinancieroApi.documento(filtro),{},titulo,empleado);
        const celda=(v:string)=>'"'+(/^[=+@\-\t\r]/.test(v)?"'"+v:v).replace(/"/g,'""')+'"';
        const filas=[[doc.titulo],...doc.datos.map(d=>[d]),...doc.secciones.flatMap(s=>[[s.titulo],s.columnas,...s.filas,[]]),...doc.notas.map(n=>[n])];
        const url=URL.createObjectURL(new Blob(['\uFEFF'+filas.map(f=>f.map(celda).join(';')).join('\r\n')],{type:'text/csv;charset=utf-8;'}));
        const a=document.createElement('a');a.href=url;a.download=`finanzas-${data.filtros.desde}-${data.filtros.hasta}.csv`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
      }catch(e){setError(getApiError(e));}}}>Exportar a Excel (CSV)</Button>
      <EntregasDinero personas={data.personas}/>
      <details className="rounded-2xl border border-white/10 p-4"><summary className="cursor-pointer text-sm font-semibold text-gold">Evolución {periodo==='ANIO'?'mensual':'diaria'} del periodo</summary><div className="mt-4 space-y-3">{data.evolucion.map(e=><div key={e.fecha} className="text-xs"><div className="flex flex-wrap justify-between gap-2"><span>{formatFecha(e.fecha)}</span><span>Facturado: {formatCOP(e.cobrosClientes)} · {empleado?'Tu parte':'Resultado'}: {formatCOP(empleado?e.ingresos:e.resultado)}</span></div><div className="mt-1 h-2 overflow-hidden rounded bg-white/5"><div className="h-full rounded bg-gold/70" style={{width:`${Math.max(0,e.cobrosClientes)/Math.max(1,...data.evolucion.map(d=>d.cobrosClientes))*100}%`}}/></div></div>)}</div></details>
      {admin&&<AuditoriaFinanciera/>}
      <p className="text-xs text-gray-500">Se usa la fecha del cobro, en horario de Colombia. Las citas pendientes o canceladas no generan ingreso. El porcentaje y el propietario quedan guardados en cada movimiento.</p>
    </>}
  </section>;
}
function ServicioFila({row:s}:{row:RegistroServicio}){return <article className="min-w-0 rounded-xl border border-white/10 p-3 text-sm"><div className="flex flex-wrap justify-between gap-2"><div><p className="font-semibold text-white">{s.servicio_nombre || 'Servicio'} · {s.profesional || 'Profesional'}</p><p className="mt-1 text-xs text-gray-400">{s.nombre_cliente} · {formatFecha(s.fecha_realizado.slice(0,10))} · {nombreArea(s.area_financiera)}</p></div><span className="font-semibold text-gold">{formatCOP(s.precio_cobrado)}</span></div><div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-gray-300"><span>Profesional: {s.comision==null?'Sin configurar':`${formatCOP(s.comision)} (${s.comision_porcentaje ?? '—'} %)`}</span><span>Propietario: {s.comision==null?'Sin configurar':formatCOP(Number(s.precio_cobrado)-Number(s.comision))} · {s.propietario || 'Sin atribuir'}</span></div></article>;}
function OperacionFila({row:o}:{row:RegistroOperacion}){return <article className="min-w-0 rounded-xl border border-white/10 p-3 text-sm"><div className="flex flex-wrap justify-between gap-2"><div><p className="font-semibold text-white">{({VENTA:'Venta',COMPRA:'Compra',CONSUMO:'Uso en el local',AJUSTE:'Ajuste',GASTO:'Gasto'} as Record<string,string>)[o.tipo]} · {o.concepto}</p><p className="mt-1 text-xs text-gray-400">{formatFecha(o.fecha.slice(0,10))} · {Object.keys(o.repartoVisible || {}).map(nombreArea).join(' / ') || 'Sin atribuir'}</p></div><span className="font-semibold text-gold">{formatCOP(valorOperacion(o))}</span></div>{o.detalle.map((p,i)=><p key={i} className="mt-2 text-xs text-gray-300">{p.nombre} × {p.cantidad} · {nombreArea(p.area_financiera)}{o.tipo==='VENTA'?' · '+formatCOP(Number(p.precio)*Number(p.cantidad)):''}</p>)}</article>;}
