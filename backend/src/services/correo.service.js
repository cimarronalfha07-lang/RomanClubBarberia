import nodemailer from "nodemailer";
import { ApiError } from "../utils/ApiError.js";
export function correoConfigurado(env=process.env) {
  if(env.EMAIL_PROVIDER==='resend')return !!env.RESEND_API_KEY && !!env.EMAIL_FROM;
  if(env.EMAIL_PROVIDER && env.EMAIL_PROVIDER!=='smtp')return false;
  return ["SMTP_HOST", "SMTP_USER", "SMTP_PASSWORD", "SMTP_FROM"].every(
    (k) => !!env[k],
  );
}
export function crearTransporteCorreo() {
  if (!correoConfigurado())
    throw new ApiError(
      503,
      "El envío de códigos por correo aún no está configurado. Contacta al administrador.",
    );
  return nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT || 465),
    secure: process.env.SMTP_SECURE !== "false",
    requireTLS: true,
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD },
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 15000,
    disableFileAccess: true,
    disableUrlAccess: true,
    tls: { minVersion: "TLSv1.2", rejectUnauthorized: true },
  });
}
export async function enviarCodigo({ email, codigo, proposito },{fetchImpl=fetch}={}) {
  if(!correoConfigurado())throw new ApiError(503,'El envío de códigos por correo aún no está configurado. Contacta al administrador.');
  const asunto =
    proposito === "RESET" ? "Recupera tu contraseña" : "Confirma tu acceso";
  const mensaje={
    to:email,subject:`${asunto} · Roman Club`,
    text:`${asunto}\n\nTu código de Roman Club es: ${codigo}\n\nVence en 10 minutos y solo puede usarse una vez. No compartas este código. Si no solicitaste este mensaje, ignóralo.`,
  };
  let transporte;
  try {
    if(process.env.EMAIL_PROVIDER==='resend'){
      const response=await fetchImpl('https://api.resend.com/emails',{
        method:'POST',redirect:'error',signal:AbortSignal.timeout(15000),
        headers:{Authorization:`Bearer ${process.env.RESEND_API_KEY}`,'Content-Type':'application/json'},
        body:JSON.stringify({...mensaje,from:`Roman Club <${process.env.EMAIL_FROM}>`}),
      });
      if(!response.ok)throw new Error('Email provider rejected delivery');
      return;
    }
    transporte = crearTransporteCorreo();
    await transporte.sendMail({
      ...mensaje,
      from: { name: "Roman Club", address: process.env.SMTP_FROM },
    });
  } catch {
    // Never log SMTP credentials, message bodies, or recovery codes.
    throw new ApiError(
      503,
      "No pudimos enviar el correo. Intenta más tarde o contacta al administrador.",
    );
  } finally {
    transporte?.close();
  }
}
