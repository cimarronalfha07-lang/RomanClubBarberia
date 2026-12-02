import { useLiveQuery } from '../../services/tiempo-real';
import { useEffect, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import Hero from '../../components/public/Hero';
import Team from '../../components/public/Team';
import Gallery from '../../components/public/Gallery';
import BookingCTA from '../../components/public/BookingCTA';
import Location from '../../components/public/Location';
import Faq from '../../components/public/Faq';
import { serviciosApi, galeriaApi, usuariosApi } from '../../services';
import type { ConfigSitio, Servicio, ImagenGaleria, Usuario } from '../../types';

export default function HomePage() {
  const config = useOutletContext<ConfigSitio>();
  const [loading, setLoading] = useState(true);
  const [servicios, setServicios] = useState<Servicio[]>([]);
  const [galeria, setGaleria] = useState<ImagenGaleria[]>([]);
  const [equipo, setEquipo] = useState<Usuario[]>([]);

  useEffect(() => {
    let vigente = true;
    Promise.allSettled([serviciosApi.publicos(), galeriaApi.publicas(), usuariosApi.equipoPublic()]).then(([s,g,e])=>{
      if (!vigente) return;
      if (s.status === 'fulfilled') setServicios(s.value);
      if (g.status === 'fulfilled') setGaleria(g.value);
      if (e.status === 'fulfilled') setEquipo(e.value);
      setLoading(false);
    });
    return () => { vigente = false; };
  }, []);

  useLiveQuery(['servicios','galeria'], () => Promise.all([serviciosApi.publicos(), galeriaApi.publicas(), usuariosApi.equipoPublic()]), ([s,g,e]) => {setServicios(s);setGaleria(g);setEquipo(e);}, {enabled:!loading});

  return (
    <>
      <Hero config={config} />
      {loading ? <div role="status" aria-label="Cargando equipo y servicios" className="mx-auto min-h-[28rem] max-w-7xl px-4 py-10"><div className="mx-auto h-8 w-48 animate-pulse rounded-lg bg-white/5" /><div className="mx-auto mt-8 h-72 w-full max-w-sm animate-pulse rounded-2xl bg-white/5" /></div> : <>
      <Team equipo={equipo} />
      <Gallery imagenes={galeria} />
      <BookingCTA servicios={servicios} config={config} />
      <Location config={config} equipo={equipo} />
      <Faq config={config} />
      </>}
    </>
  );
}
