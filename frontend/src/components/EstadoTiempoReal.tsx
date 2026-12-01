import { useEffect, useState } from 'react';
import { solicitarActualizacion, useEstadoTiempoReal } from '../services/tiempo-real';

export default function EstadoTiempoReal() {
  const {estado, error} = useEstadoTiempoReal();
  const [mostrar, setMostrar] = useState(false);
  useEffect(() => {
    if (estado === 'conectado' && !error) { setMostrar(false); return; }
    const id = setTimeout(() => setMostrar(true), 4_000);
    return () => clearTimeout(id);
  }, [estado, error]);
  if (!mostrar) return null;
  return <div role="status" className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-gold/20 bg-gold/5 px-4 py-3 text-xs text-gray-300">
    <span>{estado === 'sinconexion' ? 'Sin conexión. Tus formularios siguen abiertos; los datos se actualizarán al volver.' : error ? 'Algunos datos no se pudieron actualizar. Se conservan los últimos datos cargados.' : 'Reconectando las actualizaciones automáticas. Tus formularios siguen abiertos.'}</span>
    {estado !== 'sinconexion' && <button type="button" className="min-h-9 text-gold hover:underline" onClick={() => solicitarActualizacion()}>Reintentar actualización</button>}
  </div>;
}
