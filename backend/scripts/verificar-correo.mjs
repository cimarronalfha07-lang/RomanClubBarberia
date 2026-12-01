import 'dotenv/config';
import { crearTransporteCorreo,correoConfigurado } from '../src/services/correo.service.js';
let transporte;
try {
  if(process.env.EMAIL_PROVIDER==='resend'){
    if(!correoConfigurado())throw new Error('Missing HTTPS email configuration');
    console.log('Configuración de correo HTTPS presente. La clave y la entrega real deben validarse con un código autorizado desde el login. No se envió ningún mensaje.');
  }else{
    transporte = crearTransporteCorreo();
    await transporte.verify();
    console.log('SMTP: conexión y autenticación correctas. No se envió ningún mensaje.');
  }
} catch {
  console.error('No se pudo verificar el correo. Revisa las variables del proveedor seleccionado.');
  process.exitCode = 1;
} finally { transporte?.close(); }
