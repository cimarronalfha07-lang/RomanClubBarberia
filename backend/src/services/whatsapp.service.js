import { registrarConexionWhatsapp } from './alertas-panel.service.js';
import { transmitirTexto } from './whatsapp-envio.service.js';
import { rm, access } from 'node:fs/promises';
import path from 'node:path';
import {whatsappPath} from '../config/almacenamiento.js';
import makeWASocket, {
  proto,
  useMultiFileAuthState,
  DisconnectReason,
  fetchLatestBaileysVersion,
  Browsers,
  makeCacheableSignalKeyStore,
} from '@whiskeysockets/baileys';
import pino from 'pino';
import QRCode from 'qrcode';
import {ApiError} from '../utils/ApiError.js';
import { pool } from '../config/db.js';
import { fechaUtcSql } from './recordatorios.service.js';

const estadosPendientes = new Map();
const informarConexion = (id, conectado, vinculadoConocido = false) => {
  const anterior = estadosPendientes.get(id) || Promise.resolve();
  const tarea = anterior.then(() => registrarConexionWhatsapp(id, conectado, vinculadoConocido))
    .catch(() => console.error('No se pudo registrar el estado de conexión de WhatsApp.'));
  estadosPendientes.set(id, tarea);
  void tarea.then(() => { if (estadosPendientes.get(id) === tarea) estadosPendientes.delete(id); });
  return tarea;
};
const logger = pino({ level: 'error' });
const ROOT = whatsappPath;
const sesiones = new Map();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function sesion(id) {
  const key = Number(id);
  if (!Number.isSafeInteger(key) || key < 1)
    throw new Error('Usuario de WhatsApp inválido.');
  if (!sesiones.has(key))
    sesiones.set(key, {
      id: key,
      dir: path.join(ROOT, `usuario-${key}`),
      sock: null,
      conectado: false,
      qr: null,
      iniciando: false,
      error: null,
      timer: null,
      generation: 0,
      cola: [],
      procesando: false,
      enviados: [],
      diagnostico: new Map(),
    });
  return sesiones.get(key);
}
function normalizarTelefono(tel) {
  let d = String(tel || '').replace(/\D/g, '');
  if (d.startsWith('057')) d = d.slice(1);
  if (d.length === 10) d = '57' + d;
  return d.length >= 11 ? d : null;
}
export function getEstado(id) {
  const s = sesion(id);
  return {
    conectado: s.conectado,
    qr: s.conectado ? null : s.qr,
    iniciando: s.iniciando,
    error: s.error,
    mensajes: [...s.diagnostico.values()].slice(-5).map(({ id, ...m }) => m),
  };
}
export async function restaurarWhatsapp() {
  const [usuarios] = await pool.query(
    "SELECT id_usuario FROM usuarios WHERE estado='ACTIVO'",
  );
  for (const u of usuarios) {
    const s = sesion(u.id_usuario);
    try {
      await access(path.join(s.dir, 'creds.json'));
      await informarConexion(s.id, false, true);
      iniciarWhatsapp(s.id);
    } catch {
      /* No saved session for this account. */
    }
  }
}
export function iniciarWhatsapp(id) {
  const s = sesion(id);
  if (s.sock || s.iniciando) return;
  clearTimeout(s.timer);
  s.iniciando = true;
  s.error = null;
  const generation = ++s.generation;
  arrancar(s, generation).catch((e) => {
    if (generation !== s.generation) return;
    s.iniciando = false;
    s.sock = null;
    s.error = 'No se pudo conectar. Intenta nuevamente.';
    console.error(`WhatsApp usuario ${s.id}:`, e.message);
  });
}
export async function solicitarCodigoVinculacion(id,telefono){
  if(typeof telefono!=='string'||!/^[+\d\s()-]{10,25}$/.test(telefono))throw new ApiError(400,'Escribe tu número con código de país, por ejemplo +57 seguido de los 10 dígitos.');
  const numero=normalizarTelefono(telefono);
  if(!numero||numero.length>15)throw new ApiError(400,'Revisa el número y su código de país.');
  const s=sesion(id);
  if(s.conectado||s.sock?.authState?.creds?.registered)throw new ApiError(409,'Tu cuenta ya está vinculada. Usa Vincular otro número para cambiarla.');
  if(s.pairingBusy||Date.now()-(s.ultimoCodigo||0)<60000)throw new ApiError(429,'Espera un minuto antes de solicitar otro código.');
  s.pairingBusy=true;
  try{
    iniciarWhatsapp(id);
    const generacion=s.generation,limite=Date.now()+25000;
    while(!s.sock||!s.qr){
      if(s.generation!==generacion||s.error||s.conectado||Date.now()>limite)throw new ApiError(503,'WhatsApp todavía no está listo. Espera unos segundos e inténtalo de nuevo.');
      await sleep(250);
    }
    s.ultimoCodigo=Date.now();
    const socket=s.sock;
    let codigo;
    try{codigo=await socket.requestPairingCode(numero);}catch{throw new ApiError(503,'No se pudo generar el código de WhatsApp. Espera un minuto y vuelve a intentarlo.');}
    if(s.sock!==socket||s.generation!==generacion)throw new ApiError(409,'La conexión cambió. Solicita un código nuevo.');
    if(typeof codigo!=='string'||!/^[A-Z0-9]{8}$/i.test(codigo))throw new ApiError(503,'WhatsApp devolvió un código no válido. Vuelve a intentarlo más tarde.');
    return codigo.match(/.{1,4}/g).join('-');
  }finally{s.pairingBusy=false;}
}
// Baileys asks for the original payload when a recipient cannot decrypt a message.
// Store only messages sent by this application, isolated by sender account.
export async function guardarMensaje(usuario, id, mensaje, vence) {
  const contenido = Buffer.from(proto.Message.encode(mensaje).finish());
  await pool.query(
    `INSERT INTO whatsapp_mensajes (id_usuario,id_mensaje,contenido,vence_utc) VALUES (?,?,?,?)
  ON DUPLICATE KEY UPDATE contenido=VALUES(contenido),vence_utc=VALUES(vence_utc)`,
    [usuario, id, contenido, fechaUtcSql(vence)],
  );
}
export async function recuperarMensaje(usuario, key) {
  if (!key?.id) return undefined;
  const [[row]] = await pool.query(
    'SELECT contenido FROM whatsapp_mensajes WHERE id_usuario=? AND id_mensaje=? AND vence_utc>UTC_TIMESTAMP(3)',
    [usuario, key.id],
  );
  const d = sesion(usuario).diagnostico.get(key.id);
  if (d) {
    d.reintentos = (d.reintentos || 0) + 1;
    d.originalDisponible = !!row;
  }
  return row ? proto.Message.decode(row.contenido) : undefined;
}
async function arrancar(s, generation) {
  const { state, saveCreds } = await useMultiFileAuthState(s.dir);
  if (generation !== s.generation) return;
  let version;
  try {
    ({ version } = await fetchLatestBaileysVersion({ timeout: 10000 }));
  } catch {}
  if (generation !== s.generation) return;
  const sock = makeWASocket({
    ...(version ? { version } : {}),
    auth: {
      creds: state.creds,
      keys: makeCacheableSignalKeyStore(state.keys, logger),
    },
    logger,
    browser: Browsers.appropriate('Chrome'),
    markOnlineOnConnect: false,
    // Retain initial protocol sync: Baileys needs its LID mappings for decryption.
    // Never persist a chat history store or download media in this application.
    syncFullHistory: false,
    shouldIgnoreJid: jid => jid?.endsWith('@g.us') || jid === 'status@broadcast',
    getMessage: (key) => recuperarMensaje(s.id, key),
  });
  s.sock = sock;
  sock.ev.on('messages.update', (updates) => {
    if (s.generation !== generation) return;
    for (const { key, update } of updates) {
      const d = s.diagnostico.get(key.id);
      if (!d || update.status == null) continue;
      d.estado =
        {
          0: 'ERROR',
          1: 'PENDIENTE',
          2: 'ACEPTADO',
          3: 'ENTREGADO',
          4: 'LEIDO',
          5: 'LEIDO',
        }[update.status] || d.estado;
    }
  });
  sock.ev.on('creds.update', async () => {
    if (s.generation === generation) await saveCreds();
  });
  sock.ev.on('connection.update', async (u) => {
    if (s.generation !== generation) return;
    if (u.qr) {
      const qr = await QRCode.toDataURL(u.qr);
      if (s.generation === generation) {
        s.qr = qr;
        s.conectado = false;
        s.iniciando = false;
      }
    }
    if (u.connection === 'open') {
      informarConexion(s.id, true);
      s.conectado = true;
      s.qr = null;
      s.iniciando = false;
      s.error = null;
    }
    if (u.connection === 'close') {
      informarConexion(s.id, false);
      s.conectado = false;
      s.sock = null;
      s.iniciando = false;
      const code = u.lastDisconnect?.error?.output?.statusCode;
      if (
        code === DisconnectReason.loggedOut ||
        code === DisconnectReason.badSession
      ) {
        s.qr = null;
        s.error = 'WhatsApp cerró la sesión. Vuelve a vincular tu número.';
      } else if (code === DisconnectReason.connectionReplaced) {
        s.qr = null;
        s.error =
          'La sesión se abrió en otra instancia. Revisa la conexión antes de volver a vincular.';
      } else {
        s.timer = setTimeout(() => iniciarWhatsapp(s.id), 5000);
      }
    }
  });
}
export async function cerrarSesionWhatsapp(id) {
  const s = sesion(id);
  ++s.generation;
  clearTimeout(s.timer);
  const sock = s.sock;
  s.sock = null;
  s.conectado = false;
  informarConexion(s.id, false);
  s.qr = null;
  s.iniciando = false;
  try {
    await sock?.logout();
  } catch {}
  try {
    sock?.end?.(new Error('Sesión reiniciada por su usuario.'));
  } catch {}
  // Each directory is a validated numeric child of ROOT, never the shared root.
  if (path.dirname(s.dir) !== ROOT) throw new Error('Ruta de sesión inválida.');
  await rm(s.dir, { recursive: true, force: true });
  iniciarWhatsapp(s.id);
}
// Check expiration and appointment state again after waiting in the send queue.
export async function itemVigente(item, ahora = Date.now()) {
  if (item.vence && ahora >= item.vence) return false;
  return !item.vigente || (await item.vigente());
}
async function procesar(s) {
  if (s.procesando) return;
  s.procesando = true;
  try {
    while (s.cola.length) {
      const next = s.cola[0];
      try {
        if (!(await itemVigente(next))) {
          s.cola.shift().resolve(false);
          continue;
        }
      } catch (e) {
        s.cola.shift().resolve(false);
        console.error('Validación de envío:', e.message);
        continue;
      }
      s.enviados = s.enviados.filter((t) => t > Date.now() - 3600000);
      if (s.enviados.length >= 40) {
        await sleep(
          Math.min(
            10_000,
            Math.max(1, (next.vence || Date.now() + 10_000) - Date.now()),
          ),
        );
        continue;
      }
      const item = s.cola.shift();
      let ok = false;
      try {
        if (s.conectado && s.sock) {
          const sock = s.sock;
          ok = await transmitirTexto({
            sock,
            usuario: s.id,
            numero: item.num,
            texto: item.texto,
            vigente: async () =>
              s.conectado && s.sock === sock && (await itemVigente(item)),
            guardar: guardarMensaje,
            preparar: (d) => {
              s.diagnostico.set(d.id, d);
              if (s.diagnostico.size > 20)
                s.diagnostico.delete(s.diagnostico.keys().next().value);
            },
          });
          if (ok) s.enviados.push(Date.now());
        }
      } catch (e) {
        console.error(`WhatsApp usuario ${s.id}:`, e.message);
      }
      item.resolve(ok);
      if (s.cola.length) await sleep(12_000 + Math.random() * 18_000);
    }
  } finally {
    s.procesando = false;
  }
}
// A successful result means WhatsApp accepted the send, not a delivery/read receipt.
export function enviarWhatsapp(id, telefono, texto, opciones = {}) {
  if (!id) return Promise.resolve(false);
  const s = sesion(id),
    num = normalizarTelefono(telefono);
  if (!s.conectado || !s.sock || !num) return Promise.resolve(false);
  return new Promise((resolve) => {
    s.cola.push({ num, texto, resolve, ...opciones });
    void procesar(s);
  });
}

// A deployment must close sockets without logging out or deleting linked keys.
export async function detenerWhatsapp(){
  for(const s of sesiones.values()){
    s.generation++;
    clearTimeout(s.timer);
    s.conectado=false;
    for(const item of s.cola.splice(0))item.resolve(false);
    try{s.sock?.end(undefined);}catch{}
    s.sock=null;
  }
  await Promise.allSettled([...estadosPendientes.values()]);
}
