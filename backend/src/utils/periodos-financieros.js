export const fechaColombia=(ahora=Date.now())=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Bogota',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(ahora));
export function fechaFinancieraValida(value){
  return typeof value==='string' && /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(value) && new Date(value+'T12:00:00Z').toISOString().slice(0,10)===value;
}
export function rangoPeriodo(periodo,base=fechaColombia()){
  if(!['DIA','SEMANA','MES','ANIO'].includes(periodo)||!fechaFinancieraValida(base))throw new Error('Periodo financiero inválido.');
  const d=new Date(base+'T12:00:00Z');let desde=base,hasta=base;
  if(periodo==='SEMANA'){d.setUTCDate(d.getUTCDate()-(d.getUTCDay()+6)%7);desde=d.toISOString().slice(0,10);d.setUTCDate(d.getUTCDate()+6);hasta=d.toISOString().slice(0,10);}
  if(periodo==='MES'){desde=base.slice(0,7)+'-01';hasta=new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,0,12)).toISOString().slice(0,10);}
  if(periodo==='ANIO'){desde=base.slice(0,4)+'-01-01';hasta=base.slice(0,4)+'-12-31';}
  return {desde,hasta,finExclusivo:new Date(Date.parse(hasta+'T12:00:00Z')+86400000).toISOString().slice(0,10)};
}

// Cumulative cent allocation makes days/weeks add up exactly to the whole month.
export function prorratearMensual(valor, periodo, desde, hasta) {
  const [y,m] = periodo.split('-').map(Number);
  const inicio = Date.UTC(y,m-1,1), fin = Date.UTC(y,m,0), dia = 86400000;
  const a = Math.max(inicio, Date.parse(desde + 'T00:00:00Z'));
  const b = Math.min(fin, Date.parse(hasta + 'T00:00:00Z'));
  if(b<a)return 0;
  const total=Math.round(Number(valor)*100),dias=(fin-inicio)/dia+1;
  return (Math.round(total*((b-inicio)/dia+1)/dias)-Math.round(total*((a-inicio)/dia)/dias))/100;
}
