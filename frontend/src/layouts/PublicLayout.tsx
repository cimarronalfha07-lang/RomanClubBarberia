import { useLiveQuery } from '../services/tiempo-real';
import { useEffect, useState } from 'react';
import { Outlet } from 'react-router-dom';
import Navbar from '../components/public/Navbar';
import Footer from '../components/public/Footer';
import { configApi,usuariosApi } from '../services';
import type { ConfigSitio,Usuario } from '../types';
import {EquipoPublicoContext} from '../services/EquipoPublicoContext';

export default function PublicLayout() {
  const [config, setConfig] = useState<ConfigSitio>({});
  const [equipo,setEquipo]=useState<Usuario[]>([]);

  useEffect(() => {
    configApi.publica().then(setConfig).catch(() => {});
    usuariosApi.equipoPublic().then(setEquipo).catch(()=>{});
  }, []);

  useLiveQuery(['configuracion'], configApi.publica, setConfig);
  useLiveQuery(['servicios'],usuariosApi.equipoPublic,setEquipo);
  return (
    <EquipoPublicoContext.Provider value={equipo}><div className="min-h-screen bg-ink">
      <Navbar />
      <main>
        {/* La landing recibe la config por contexto del Outlet */}
        <Outlet context={config} />
      </main>
      <Footer config={config} equipo={equipo} />
    </div></EquipoPublicoContext.Provider>
  );
}
