import {ApiError} from '../utils/ApiError.js';

export const AREAS=['BARBERIA','MANICURISMO'];
export const jsonFinanzas=value=>typeof value==='string'?JSON.parse(value):value;
export const centavos=value=>Math.round(Number(value || 0)*100);
export const pesos=value=>value/100;
export function proporcionCentavos(total,base,totalBase){
  if(!totalBase)return 0;
  const n=BigInt(total),b=BigInt(base),d=BigInt(totalBase);
  return Number((n*b+d/2n)/d);
}
export function areaFinanciera(value,compartido=true){
  if(![...AREAS,...(compartido?['COMPARTIDO']:[])].includes(value))throw new ApiError(400,'Selecciona barbería, manicurismo o compartido según corresponda.');
  return value;
}
export async function leerTitulares(conn){
  const [rows]=await conn.query("SELECT p.area,u.id_usuario,u.nombre,u.estado FROM negocio_propietarios p JOIN usuarios u ON u.id_usuario=p.id_usuario WHERE u.rol='ADMIN' AND u.estado='ACTIVO'");
  return Object.fromEntries(rows.map(u=>[u.area,{id_propietario:u.id_usuario,nombre:u.nombre}]));
}
export function repartoVacio(titulares){
  return Object.fromEntries(AREAS.map(area=>[area,{
    id_propietario:titulares[area]?.id_propietario ?? null,nombre:titulares[area]?.nombre || null,
    ingreso:0,costo_venta:0,costo_uso:0,ajuste:0,gasto_variable:0,gasto_fijo:0,compra:0,pago_base:0,
  }]));
}
function exigir(reparto,area){
  if(!reparto[area]?.id_propietario)throw new ApiError(400,`Configura el propietario de ${area==='BARBERIA'?'barbería':'manicurismo'} en Empleados → Propietarios antes de registrar dinero de esa área.`);
}
function distribuir(reparto,area,campo,valor){
  if(area==='COMPARTIDO'){
    exigir(reparto,'BARBERIA');exigir(reparto,'MANICURISMO');
    const total=centavos(valor),barberia=Math.round(total/2);
    reparto.BARBERIA[campo]=pesos(centavos(reparto.BARBERIA[campo])+barberia);
    reparto.MANICURISMO[campo]=pesos(centavos(reparto.MANICURISMO[campo])+total-barberia);
  }else{
    exigir(reparto,area);reparto[area][campo]=pesos(centavos(reparto[area][campo])+centavos(valor));
  }
}
export function repartirOperacion(tipo,detalle,total,area,titulares){
  const reparto=repartoVacio(titulares);
  if(tipo==='GASTO'){
    distribuir(reparto,area,'gasto_variable',total);distribuir(reparto,area,'pago_base',total);
  }else for(const linea of detalle){
    const sector=areaFinanciera(linea.area_financiera || 'BARBERIA',tipo!=='VENTA');
    // Existing receipt lines retain the original owner even after configuration changes.
    const previo=linea.titulares;
    if(previo)for(const a of AREAS)if(previo[a]){reparto[a].id_propietario=previo[a].id_propietario;reparto[a].nombre=previo[a].nombre;}
    if(tipo==='VENTA'){distribuir(reparto,sector,'ingreso',Number(linea.cantidad)*Number(linea.precio));distribuir(reparto,sector,'costo_venta',linea.costo);distribuir(reparto,sector,'pago_base',Number(linea.cantidad)*Number(linea.precio));}
    if(tipo==='COMPRA'){distribuir(reparto,sector,'compra',linea.costo);distribuir(reparto,sector,'pago_base',linea.costo);}
    if(tipo==='CONSUMO')distribuir(reparto,sector,'costo_uso',linea.costo);
    if(tipo==='AJUSTE')distribuir(reparto,sector,'ajuste',linea.costo);
  }
  return reparto;
}
export function repartirGastoFijo(valor,area,titulares){
  const reparto=repartoVacio(titulares);distribuir(reparto,area,'gasto_fijo',valor);distribuir(reparto,area,'pago_base',valor);return reparto;
}
