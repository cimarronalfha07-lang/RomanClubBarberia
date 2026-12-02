import { validarEntornoSeguro } from "./config/entorno-seguro.js";
import { validarSecreto } from "./utils/jwt.js";
import {diagnosticoArranque} from './utils/diagnostico-arranque.js';
import { prepararSeguridad } from "./config/seguridad.js";
import { prepararFinanzas } from "./config/finanzas.js";
import { prepararDisponibilidad } from "./config/disponibilidad.js";
import dotenv from "dotenv";
dotenv.config();

import app from "./app.js";
import { testConnection, pool } from "./config/db.js";
import { restaurarWhatsapp, detenerWhatsapp } from "./services/whatsapp.service.js";
import { prepararAlmacenamiento } from './config/almacenamiento.js';
import { prepararNotificaciones } from "./config/notificaciones.js";
import { iniciarScheduler } from "./services/scheduler.js";
import { prepararAlertas } from './config/alertas.js';
import { iniciarAlertasPanel } from './services/alertas-panel.service.js';
import { iniciarRespaldos } from './services/respaldo.service.js';

const PORT = process.env.PORT || 4000;
let server,pararScheduler,pararAlertas,pararRespaldos,cerrando=false;

async function cerrar(codigo=0){
  if(cerrando)return;
  cerrando=true;
  pararScheduler?.();pararAlertas?.();pararRespaldos?.();
  // Bound draining, including open SSE streams; never delete WhatsApp credentials.
  const limite=setTimeout(()=>{server?.closeAllConnections();},20000);
  const salida=setTimeout(()=>process.exit(codigo || 1),25000);
  salida.unref();
  try{
    if(server)await new Promise(resolve=>server.close(resolve));
    await detenerWhatsapp();
    await pool.end();
  }finally{clearTimeout(limite);clearTimeout(salida);process.exit(codigo);}
}
process.once('SIGTERM',()=>void cerrar());
process.once('SIGINT',()=>void cerrar());

// Registra errores inesperados de procesos auxiliares.
process.on("unhandledRejection", () => {
  console.error('Error inesperado; reiniciando el proceso de forma segura.');
  void cerrar(1);
});
process.on("uncaughtException", () => {
  console.error('Error inesperado; reiniciando el proceso de forma segura.');
  void cerrar(1);
});

(async () => {
  let etapa='configuración de producción';
  try {
    validarEntornoSeguro();
    etapa='secreto de sesión JWT_SECRET';
    validarSecreto();
    etapa='almacenamiento persistente';
    await prepararAlmacenamiento();
    etapa='conexión a MySQL';
    await testConnection();
    etapa='preparación de disponibilidad';
    await prepararDisponibilidad();
    etapa='preparación de seguridad';
    await prepararSeguridad();
    etapa='preparación de notificaciones';
    await prepararNotificaciones();
    etapa='preparación de finanzas';
    await prepararFinanzas();
    etapa='preparación de alertas';
    await prepararAlertas();
    server=app.listen(PORT, "0.0.0.0", () => {
      console.log(`🚀 Servidor escuchando en http://localhost:${PORT}`);
      console.log(`   API base: http://localhost:${PORT}/api`);
    });
    // WhatsApp (vincular desde el panel) + recordatorios automáticos
    await restaurarWhatsapp().catch((err) =>
      console.error("Restauración de WhatsApp:", err.message),
    );
    if(!cerrando){pararScheduler=iniciarScheduler();pararAlertas=iniciarAlertasPanel();pararRespaldos=iniciarRespaldos();}
  } catch (err) {
    console.error(diagnosticoArranque(err,etapa));
    process.exit(1);
  }
})();
