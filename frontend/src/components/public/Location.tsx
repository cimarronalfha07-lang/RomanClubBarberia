import {MapPin,Phone,Clock,MessageCircle} from 'lucide-react';
import type {ConfigSitio,Usuario} from '../../types';
import {formatHora} from '../../utils/format';
import {DIAS_ATENCION_DEFAULT} from '../../utils/horario';
import {DIRECCION_NEGOCIO,MAPS_NEGOCIO,COORDENADAS_NEGOCIO,INSTAGRAM_NEGOCIO} from '../../utils/negocio';
import InstagramIcon from '../InstagramIcon';
const dias=['Domingo','Lunes','Martes','Miércoles','Jueves','Viernes','Sábado'];
export default function Location({config,equipo}:{config:ConfigSitio;equipo:Usuario[]}){
 const direccion=config.direccion?.trim()||DIRECCION_NEGOCIO;
 const ubicacion=direccion===DIRECCION_NEGOCIO?COORDENADAS_NEGOCIO:direccion;
 const mapsEmbed=`https://maps.google.com/maps?q=${encodeURIComponent(ubicacion)}&z=18&output=embed`;
 const mapsLink=direccion===DIRECCION_NEGOCIO?MAPS_NEGOCIO:`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(direccion)}`;
 const profesionales=equipo.filter(p=>p.especialidad==='BARBERO'||p.especialidad==='MANICURISTA');
 return <section id="ubicacion" className="mx-auto max-w-7xl px-4 py-10 sm:px-6 sm:py-14 lg:px-8 lg:py-16">
  <div className="text-center"><span className="section-eyebrow">Te esperamos</span><h2 className="section-title">Ubicación y horarios</h2><p className="mx-auto mt-3 max-w-2xl text-sm text-gray-400">Consulta los días, horarios y contacto de quien te atenderá.</p></div>
  <div className="mt-7 grid items-start gap-5 sm:mt-10 lg:grid-cols-2 lg:gap-8">
   <div className="min-w-0 overflow-hidden rounded-2xl border border-white/10 bg-ink-100/60">
    <iframe title="Ubicación de Roman Club Barbería" src={mapsEmbed} className="h-60 w-full sm:h-80" loading="lazy"/>
    <p className="flex items-start gap-2 p-4 text-sm text-white"><MapPin className="mt-0.5 h-4 w-4 shrink-0 text-gold"/>{direccion}</p>
    <a href={mapsLink} target="_blank" rel="noreferrer" className="btn-outline mx-4 mb-4 flex min-h-11 items-center justify-center gap-2 text-sm"><MapPin className="h-4 w-4 shrink-0"/>Cómo llegar</a>
   </div>
   <div className="min-w-0 space-y-3"><h3 className="flex items-center gap-2 font-display text-lg font-semibold text-white"><Clock className="h-5 w-5 text-gold"/>Atención por profesional</h3>
    {!profesionales.length&&<p className="text-sm text-gray-400">Pronto publicaremos los horarios y contactos del equipo.</p>}
    {profesionales.map(p=>{
     const telefono=p.telefono?.trim(),digitos=telefono?.replace(/\D/g,''),whatsapp=digitos?.length===10?'57'+digitos:digitos;
     const atencion=p.dias_atencion??DIAS_ATENCION_DEFAULT;
     return <article key={p.id_usuario} className="min-w-0 rounded-2xl border border-white/10 bg-ink-100/60 p-4 sm:p-5"><h4 className="break-words font-display text-lg font-semibold text-white">{p.nombre}</h4><p className="mt-1 text-xs font-medium text-gold">{p.especialidad==='BARBERO'?'Barbería':'Manicurismo'}</p><p className="mt-3 text-sm leading-relaxed text-gray-300">{atencion.length?[1,2,3,4,5,6,0].filter(d=>atencion.includes(d)).map(d=>dias[d]).join(' · '):'Sin días de atención disponibles'}</p><p className="mt-2 flex items-center gap-2 text-sm text-gray-400"><Clock className="h-4 w-4 shrink-0"/>{p.hora_apertura&&p.hora_cierre?`${formatHora(p.hora_apertura)} a ${formatHora(p.hora_cierre)}`:'Horario por confirmar'}</p>{telefono?<div className="mt-4 flex flex-wrap items-center gap-3"><a href={'tel:'+(telefono.startsWith('+')?'+':'')+digitos} className="flex min-h-11 items-center gap-2 break-all text-sm text-white"><Phone className="h-4 w-4 shrink-0 text-gold"/>{telefono}</a>{whatsapp&&/^[1-9]\d{10,14}$/.test(whatsapp)&&<a href={'https://wa.me/'+whatsapp} target="_blank" rel="noreferrer" className="flex min-h-11 items-center gap-2 rounded-full border border-green-500/30 px-3 text-xs font-semibold text-green-300"><MessageCircle className="h-4 w-4"/>WhatsApp</a>}{p.rol==='ADMIN'&&p.especialidad==='BARBERO'&&<a href={INSTAGRAM_NEGOCIO} target="_blank" rel="noreferrer" className="flex min-h-11 items-center gap-2 rounded-full border border-gold/30 px-3 text-xs font-semibold text-gold"><InstagramIcon/>Instagram</a>}</div>:<p className="mt-3 text-xs text-gray-500">Contacto por confirmar</p>}</article>;
    })}
   </div>
  </div>
 </section>;
}
