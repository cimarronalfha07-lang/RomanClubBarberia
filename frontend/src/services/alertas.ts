import { api } from './api';

export type CategoriaAlerta = 'TODAS' | 'CITAS' | 'PRODUCTOS' | 'WHATSAPP' | 'GASTOS' | 'SISTEMA';
export interface Alerta {
  id:number;categoria:Exclude<CategoriaAlerta,'TODAS'>;tipo:string;prioridad:'INFO'|'AVISO'|'CRITICA';
  titulo:string;mensaje:string;url:string;creada_utc:string;leida_utc:string|null;resuelta:number;
}
export interface BandejaAlertas { items:Alerta[];total:number;pagina:number;paginas:number;sin_leer:number; }
export const alertasApi={
  listar:(categoria:CategoriaAlerta,estado:string,pagina:number)=>api.get('/alertas',{params:{categoria,estado,pagina}}).then(r=>r.data.data as BandejaAlertas),
  contador:()=>api.get('/alertas/contador').then(r=>r.data.data.sin_leer as number),
  leer:(id:number)=>api.put(`/alertas/${id}/leida`),
  leerTodas:()=>api.put('/alertas/leidas'),
};
