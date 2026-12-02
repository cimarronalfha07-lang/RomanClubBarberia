import { useEffect, useRef, useState } from 'react';
import { MessageCircle, CheckCircle2, RefreshCw } from 'lucide-react';
import { whatsappApi } from '../../services';
import { api, getApiError } from '../../services/api';
import { useToast } from '../../components/Toast';
import { Button, Card, Input, LoadingSpinner } from '../../components/ui';
import { ConfirmDialog } from '../../components/Modal';

export default function WhatsappPage() {
  const [telefono, setTelefono] = useState('');
  const [codigo, setCodigo] = useState('');
  const [generando, setGenerando] = useState(false);
  const [errorCodigo, setErrorCodigo] = useState('');
  const [confirmarCambio, setConfirmarCambio] = useState(false);
  const toast = useToast();
  const [estado, setEstado] = useState<Awaited<ReturnType<typeof whatsappApi.estado>> | null>(null);
  const [loading, setLoading] = useState(true);
  const [reconectando, setReconectando] = useState(false);
  const timer = useRef<number | null>(null);
  useEffect(() => { if (estado?.conectado) setCodigo(''); }, [estado?.conectado]);
  useEffect(() => {
    if (!codigo) return;
    const t = setTimeout(() => setCodigo(''), 180000);
    return () => clearTimeout(t);
  }, [codigo]);

  const cargar = async () => {
    try { setEstado(await whatsappApi.estado()); }
    catch (err) { toast.error(getApiError(err)); }
    finally { setLoading(false); }
  };
  // This only reads state; opening the page never resets an existing session.
  useEffect(() => {
    cargar();
    timer.current = window.setInterval(cargar, 4000);
    return () => { if (timer.current) clearInterval(timer.current); };
  }, []);

  const reconectar = async () => {
    setReconectando(true);
    try {
      await whatsappApi.reconectar();
      setCodigo(''); setErrorCodigo(''); setConfirmarCambio(false);
      toast.success('Ahora escribe el número que quieres vincular y solicita su código.');
      await cargar();
    } catch (err) { toast.error(getApiError(err)); }
    finally { setReconectando(false); }
  };
  const solicitarCodigo = async () => {
    setGenerando(true); setErrorCodigo(''); setCodigo('');
    try {
      const r = await api.post('/whatsapp/codigo', { telefono });
      setCodigo(r.data.codigo);
    } catch (err) { setErrorCodigo(getApiError(err)); }
    finally { setGenerando(false); }
  };

  if (loading) return <LoadingSpinner />;
  return <div className="space-y-6">
    <div>
      <h1 className="flex items-center gap-2 font-display text-2xl font-bold text-white">
        <MessageCircle className="h-6 w-6 text-green-400" /> WhatsApp
      </h1>
      <p className="mt-2 text-sm text-gray-400">Vincula el número desde el que enviarás los avisos automáticos de tus propias citas.</p>
    </div>
    <div className="grid items-start gap-4 xl:grid-cols-2">
      {estado?.conectado ? <Card className="flex flex-col items-center text-center">
        <div className="flex h-16 w-16 items-center justify-center rounded-full bg-green-500/15 text-green-400"><CheckCircle2 className="h-8 w-8" /></div>
        <h2 className="mt-4 font-display text-xl font-semibold text-white">WhatsApp conectado</h2>
        <p className="mt-2 text-sm text-gray-400">Tu sesión está guardada. No necesitas volver a vincularla.</p>
        <Button variant="outline" className="mt-6" onClick={() => setConfirmarCambio(true)}><RefreshCw className="h-4 w-4" /> Vincular otro número</Button>
      </Card> : <Card className="min-w-0 space-y-4">
        <h2 className="font-display text-lg font-semibold text-white">Vincular por número de teléfono</h2>
        <p className="text-sm text-gray-400">Escribe el número de WhatsApp que enviará los mensajes. Después introduce el código en WhatsApp para autorizar la vinculación.</p>
        <Input label="Número de WhatsApp con código de país" type="tel" autoComplete="tel" placeholder="+57 300 123 4567" value={telefono} disabled={generando} onChange={e => { setTelefono(e.target.value); setCodigo(''); setErrorCodigo(''); }} />
        <Button loading={generando} disabled={!telefono.trim()} onClick={solicitarCodigo}>Obtener código de vinculación</Button>
        {errorCodigo && <p role="alert" className="text-sm text-red-300">{errorCodigo}</p>}
        {estado?.error && !errorCodigo && <p role="status" className="text-sm text-gray-400">{estado.error}</p>}
        {codigo && <div className="space-y-2 rounded-xl border border-gold/30 bg-gold/5 p-4">
          <p className="text-sm text-gray-300">Tu código de vinculación</p>
          <p className="break-all text-center font-mono text-2xl font-bold tracking-wider text-gold">{codigo}</p>
          <p className="text-xs text-gray-400">Aparece aquí; no llega por SMS, correo ni mensaje. Introdúcelo ahora en WhatsApp y no lo compartas.</p>
        </div>}
      </Card>}

      <Card className="min-w-0 space-y-4">
        <h2 className="font-display text-lg font-semibold text-gold">¿Cómo funciona?</h2>
        <ol className="list-inside list-decimal space-y-3 text-sm text-gray-300">
          <li>Escribe tu número, solicita el código y cópialo o anótalo.</li>
          <li>Abre WhatsApp → Configuración o Ajustes → Dispositivos vinculados → Vincular dispositivo.</li>
          <li>Elige <b>Vincular con número de teléfono</b> e introduce el código que muestra esta página. El nombre de la opción puede variar según la versión de WhatsApp.</li>
          <li>Vuelve al panel y comprueba que diga <b>WhatsApp conectado</b>.</li>
        </ol>
        <p className="text-sm text-gray-400">Si no aparece la opción por número, comprueba que tengas WhatsApp actualizado.</p>
        <p className="text-sm text-gray-400">Se enviarán confirmaciones, avisos al reagendar o cancelar y recordatorios 1 hora y 25 minutos antes. Solo se envían los avisos cuyo tiempo aún no ha pasado.</p>
        <p className="rounded-xl border border-gold/20 bg-gold/5 p-3 text-sm text-gray-300">La sesión se guarda y se recupera al reiniciar el servidor. Solo debes vincular de nuevo si cierras la sesión desde WhatsApp, cambias de número o se pierde la vinculación.</p>
      </Card>
    </div>
    <ConfirmDialog open={confirmarCambio} title="Vincular otro número" message="Esto desconectará únicamente tu WhatsApp actual. Tendrás que vincular el nuevo número con un código. ¿Quieres continuar?" confirmText="Cambiar mi número" loading={reconectando} onConfirm={reconectar} onCancel={() => setConfirmarCambio(false)} />
  </div>;
}
