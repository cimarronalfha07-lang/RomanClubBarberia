import {
  generateMessageIDV2,
  generateWAMessage,
  jidNormalizedUser,
} from '@whiskeysockets/baileys';
export const RETENCION_REINTENTOS_MS = 7 * 24 * 3600000;

// A send deadline controls when a NEW alert may leave the queue. The encrypted
// message's original content must survive longer for WhatsApp's protocol retries.
export async function transmitirTexto({
  sock,
  usuario,
  numero,
  texto,
  vigente,
  guardar,
  preparar = () => {},
  ahora = Date.now,
}) {
  const propio = jidNormalizedUser(sock.user?.id || '');
  const destino = `${numero}@s.whatsapp.net`;
  const esPropio = propio === destino;
  const [info] = esPropio
    ? [{ exists: true, jid: propio }]
    : await sock.onWhatsApp(numero);
  if (!info?.exists || !(await vigente())) return false;
  const messageId = generateMessageIDV2(sock.user?.id);
  const retenerHasta = ahora() + RETENCION_REINTENTOS_MS;
  const lidPropio =
    esPropio && sock.user?.lid ? jidNormalizedUser(sock.user.lid) : null;
  const jid =
    lidPropio ||
    (await sock.signalRepository?.lidMapping?.getLIDForPN(info.jid)) ||
    info.jid;
  const completo = await generateWAMessage(
    jid,
    { text: texto },
    { userJid: sock.user.id, messageId },
  );
  await guardar(usuario, messageId, completo.message, retenerHasta);
  if (!(await vigente())) return false;
  const mensaje = completo.message;
  const registro = {
    id: messageId,
    propio: esPropio,
    estado: 'PREPARANDO',
    fecha: new Date(ahora()).toISOString(),
  };
  preparar(registro);
  // Generate and persist the actual v7 payload (including message context) before relay.
  try {
    await sock.relayMessage(jid, mensaje, { messageId, useUserDevicesCache: false });
  } catch(e) { registro.estado='ERROR'; throw e; }
  if (registro.estado === 'PREPARANDO') registro.estado = 'TRANSMITIDO';
  return true;
}
