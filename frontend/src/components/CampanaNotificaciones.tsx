import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bell } from 'lucide-react';
import { alertasApi } from '../services/alertas';
import { useLiveQuery } from '../services/tiempo-real';

export default function CampanaNotificaciones() {
  const [cantidad,setCantidad]=useState(0);
  useEffect(()=>{let vigente=true;alertasApi.contador().then(n=>{if(vigente)setCantidad(n);}).catch(()=>{});return()=>{vigente=false;};},[]);
  useLiveQuery(['alertas'],alertasApi.contador,setCantidad);
  return <Link to="/admin/notificaciones" aria-label={cantidad?`Notificaciones: ${cantidad} sin leer`:'Notificaciones'}
    className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-white/10 text-gold transition hover:border-gold/50 hover:bg-gold/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-gold">
    <Bell size={20}/>
    {cantidad>0&&<span aria-hidden className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-gold px-1 text-[10px] font-bold text-ink-900">{cantidad>99?'99+':cantidad}</span>}
  </Link>;
}
