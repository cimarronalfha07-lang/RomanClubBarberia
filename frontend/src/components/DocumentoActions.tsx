import { useEffect, useState } from 'react';
import { Download, Printer } from 'lucide-react';
import { configApi } from '../services';
import type { ConfigSitio } from '../types';
import { documentoHtml, type DocumentoRecibo } from '../utils/recibos';
import { Button } from './ui';
import {getApiError} from '../services/api';

export default function DocumentoActions({ crear, archivo }: { crear: (config: ConfigSitio) => DocumentoRecibo | Promise<DocumentoRecibo>; archivo: string }) {
  const [config, setConfig] = useState<ConfigSitio>({});
  const [guardando, setGuardando] = useState(false);
  const [imprimiendo,setImprimiendo]=useState(false);
  const [error, setError] = useState('');
  const [impresion, setImpresion] = useState<{ html: string; id: number } | null>(null);
  useEffect(() => { let vigente = true; configApi.publica().then(c => { if (vigente) setConfig(c); }).catch(() => {}); return () => { vigente = false; }; }, []);
  return <div className="space-y-2">
    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
      <Button loading={guardando} disabled={imprimiendo} onClick={async () => {
        setGuardando(true); setError('');
        try {
          const { crearPdf } = await import('../utils/recibos-pdf');
          const nombre = archivo.replace(/[^a-zA-Z0-9_-]/g, '-');
          await crearPdf(await crear(config)).save(nombre + '.pdf', { returnPromise: true });
        } catch(e) { setError(getApiError(e,'No se pudo guardar el PDF. Vuelve a intentarlo.')); }
        finally { setGuardando(false); }
      }}><Download size={16} />Guardar PDF</Button>
      <Button variant="outline" loading={imprimiendo} disabled={guardando} onClick={async () => { setError('');setImprimiendo(true);try{setImpresion({html:documentoHtml(await crear(config)),id:Date.now()});}catch(e){setError(getApiError(e,'No se pudo preparar el documento. Vuelve a intentarlo.'));}finally{setImprimiendo(false);} }}><Printer size={16} />Imprimir</Button>
    </div>
    {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
    {impresion && <iframe key={impresion.id} title="Documento para imprimir" aria-hidden tabIndex={-1} srcDoc={impresion.html} className="pointer-events-none fixed -left-[10000px] top-0 h-px w-px border-0" onLoad={e => {
      try { const w = e.currentTarget.contentWindow; if (!w) throw new Error(); w.focus(); w.print(); }
      catch { setError('No se pudo abrir la impresión. Puedes guardar el PDF.'); }
    }} />}
  </div>;
}
