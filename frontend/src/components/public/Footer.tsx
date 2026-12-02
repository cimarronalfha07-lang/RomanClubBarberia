import {useLogo} from '../../services/MarcaContext';
import {MapPin,Phone,Mail,MessageCircle,Clock} from 'lucide-react';
import type {ConfigSitio,Usuario} from '../../types';
import {DIRECCION_NEGOCIO,MAPS_NEGOCIO,INSTAGRAM_NEGOCIO} from '../../utils/negocio';
import InstagramIcon from '../InstagramIcon';
import {formatHora} from '../../utils/format';
import {DIAS_ATENCION_DEFAULT} from '../../utils/horario';

const areas=[{label:'Barbería',especialidad:'BARBERO'},{label:'Manicurismo',especialidad:'MANICURISTA'}];
function diasTexto(dias:number[]){
  if(dias.length===6&&[1,2,3,4,5,6].every(d=>dias.includes(d)))return 'Lunes a sábado';
  if(dias.length===7)return 'Todos los días';
  const nombres=['Dom','Lun','Mar','Mié','Jue','Vie','Sáb'];
  return [1,2,3,4,5,6,0].filter(d=>dias.includes(d)).map(d=>nombres[d]).join(' · ')||'Sin días disponibles';
}
export default function Footer({config,equipo}:{config:ConfigSitio;equipo:Usuario[]}){
 const logo=useLogo(),year=new Date().getFullYear();
 const contactos=areas.map(area=>({...area,persona:equipo.find(u=>u.rol==='ADMIN'&&u.especialidad===area.especialidad)}));
 return <footer id="contacto" className="border-t border-white/10 bg-ink-900">
  <div className="mx-auto grid max-w-7xl gap-7 px-4 py-10 sm:grid-cols-2 sm:px-6 sm:py-14 lg:grid-cols-4 lg:gap-8 lg:px-8">
   <div className="min-w-0">
    <div className="flex items-center gap-3"><img src={logo} width="56" height="56" alt="Roman Club Barbería" className="h-14 w-14 rounded-full ring-1 ring-gold/40"/><div><p className="font-display text-lg font-bold text-white">Roman Club</p><p className="text-[10px] uppercase tracking-[0.15em] text-gold">Barbería y manicurismo</p></div></div>
    <p className="mt-4 text-sm text-gray-400">{config.slogan||'Estilo, presencia y actitud'}</p>
    <p className="mt-3 text-sm leading-relaxed text-gray-400">Cortes de cabello, cuidado de barba y uñas en Villavicencio. Elige tu profesional y reserva tu cita en línea.</p>
   </div>
   <div className="min-w-0">
    <h3 className="mb-3 font-semibold text-white">Contacto por área</h3>
    <p className="flex items-start gap-2 text-sm leading-relaxed text-gray-400"><MapPin className="mt-1 h-4 w-4 shrink-0 text-gold"/>{config.direccion?.trim()||DIRECCION_NEGOCIO}</p>
    <ul className="mt-4 space-y-4">
     {contactos.map(({label,persona})=>{
      const telefono=persona?.telefono?.trim(),digits=telefono?.replace(/\D/g,''),numero=digits?.length===10?'57'+digits:digits;
      return <li key={label} className="text-sm"><p className="font-semibold text-white">{label}</p>{persona&&<p className="mt-1 break-words text-xs text-gray-400">{persona.nombre}</p>}{telefono?<div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1"><a href={'tel:'+(telefono.startsWith('+')?'+':'')+digits} className="flex min-h-11 items-center gap-2 text-gray-300"><Phone className="h-4 w-4 shrink-0 text-gold"/>{telefono}</a>{numero&&/^[1-9]\d{10,14}$/.test(numero)&&<a href={'https://wa.me/'+numero} target="_blank" rel="noreferrer" aria-label={'WhatsApp de '+label} className="flex min-h-11 items-center gap-1 text-green-300"><MessageCircle className="h-4 w-4"/>WhatsApp</a>}</div>:<p className="mt-1 text-xs text-gray-400">Consulta el contacto en el perfil del profesional.</p>}</li>;
     })}
    </ul>
    {config.email&&<a href={'mailto:'+config.email} className="mt-3 flex min-h-11 items-center gap-2 break-all text-sm text-gray-400"><Mail className="h-4 w-4 shrink-0 text-gold"/>{config.email}</a>}
   </div>
   <div className="min-w-0">
    <h3 className="mb-3 font-semibold text-white">Horarios por área</h3>
    <ul className="space-y-4 text-sm">{contactos.map(({label,persona})=><li key={label}><p className="flex items-center gap-2 font-semibold text-white"><Clock className="h-4 w-4 shrink-0 text-gold"/>{label}</p>{persona?<><p className="mt-2 text-gray-400">{diasTexto(persona.dias_atencion??DIAS_ATENCION_DEFAULT)}</p><p className="mt-1 text-gray-300">{persona.hora_apertura&&persona.hora_cierre?formatHora(persona.hora_apertura)+' a '+formatHora(persona.hora_cierre):'Consulta disponibilidad al reservar.'}</p></>:<p className="mt-2 text-gray-400">Consulta disponibilidad al reservar.</p>}</li>)}</ul>
    <a href="/#ubicacion" className="mt-3 inline-flex min-h-11 items-center text-sm text-gold">Ver horarios de profesionales →</a>
   </div>
   <div className="min-w-0">
    <h3 className="mb-3 font-semibold text-white">Síguenos</h3>
    <a href={INSTAGRAM_NEGOCIO} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center gap-2 break-all text-sm text-gold"><InstagramIcon className="h-5 w-5 shrink-0"/>@romanclubbarberia</a>
    {(config.facebook||config.tiktok)&&<div className="flex flex-wrap gap-4 text-sm text-gold">{config.facebook&&<a href={config.facebook} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center">Facebook</a>}{config.tiktok&&<a href={config.tiktok} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center">TikTok</a>}</div>}
    <p className="mt-2 text-sm leading-relaxed text-gray-400">Conoce nuestros trabajos y novedades en Instagram.</p>
    <a href={MAPS_NEGOCIO} target="_blank" rel="noreferrer" className="mt-4 inline-flex min-h-11 items-center gap-2 text-sm text-gold"><MapPin className="h-4 w-4 shrink-0"/>Encuéntranos en Google Maps</a>
   </div>
  </div>
  <div className="border-t border-white/5 px-4 py-5 text-center text-xs text-gray-400">© {year} Roman Club Barbería. Todos los derechos reservados.</div>
 </footer>;
}
