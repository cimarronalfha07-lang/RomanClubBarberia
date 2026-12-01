import {Select} from './ui';
import type {AreaFinanciera} from '../services/panel-financiero';
export const nombreArea=(area:string|null|undefined)=>({BARBERIA:'Barbería',MANICURISMO:'Manicurismo',COMPARTIDO:'Compartido · 50/50'}[area || ''] || 'Sin asignar');
export default function AreaFinancieraSelect({value,onChange,compartido=true,disabled=false}:{value:AreaFinanciera;onChange:(v:AreaFinanciera)=>void;compartido?:boolean;disabled?:boolean}){
  return <div className="space-y-1"><Select label="¿A qué área corresponde?" value={value} onChange={e=>onChange(e.target.value as AreaFinanciera)} disabled={disabled}>
    <option value="BARBERIA">Barbería</option><option value="MANICURISMO">Manicurismo</option>{compartido&&<option value="COMPARTIDO">Compartido · 50 % para cada área</option>}
  </Select>{value==='COMPARTIDO'&&<p className="text-xs text-gray-400">Su costo se atribuye por mitades a los propietarios de barbería y manicurismo.</p>}</div>;
}
