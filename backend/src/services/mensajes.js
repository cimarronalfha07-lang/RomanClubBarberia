// Plantillas de los mensajes de WhatsApp para las citas
const NEGOCIO = 'Roman Club Barbería';
const DIAS = [
  'domingo',
  'lunes',
  'martes',
  'miércoles',
  'jueves',
  'viernes',
  'sábado',
];
const MESES = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
];

// "2026-06-30" -> "martes 30 de junio"
function fechaLarga(fecha) {
  if (!fecha) return '';
  const [y, m, d] = String(fecha).slice(0, 10).split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return `${DIAS[dt.getDay()]} ${d} de ${MESES[m - 1]}`;
}

// Hora "HH:MM:SS" (24h) -> "2:00 p.m."
function hora12(h) {
  if (!h) return '';
  const [hh, mm] = String(h).split(':').map(Number);
  const p = hh < 12 ? 'a.m.' : 'p.m.';
  const h12 = hh % 12 === 0 ? 12 : hh % 12;
  return `${h12}:${String(mm || 0).padStart(2, '0')} ${p}`;
}

// data: { nombre, fecha, hora, servicios, profesional }
export function msgConfirmacion({
  nombre,
  fecha,
  hora,
  servicios,
  profesional,
}) {
  const serv = servicios ? `\n💈 Servicio: ${servicios}` : '';
  const prof = profesional ? `\n👤 Te atiende: ${profesional}` : '';
  return (
    `¡Hola ${nombre}! 👋\n\n` +
    `Tu cita en *${NEGOCIO}* quedó agendada ✅${serv}${prof}\n` +
    `🗓️ ${fechaLarga(fecha)}\n` +
    `🕒 ${hora12(hora)}\n\n` +
    `Te esperamos. Si necesitas cambiarla, respóndenos por aquí.`
  );
}

export function msgRecordatorio({
  nombre,
  hora,
  servicios,
  profesional,
  minutos,
}) {
  const serv = servicios ? ` (${servicios})` : '';
  const prof = profesional ? ` con ${profesional}` : '';
  const tiempo = minutos === 60 ? '1 hora' : '25 minutos';
  return `Hola ${nombre} ⏰\n\nTe recordamos tu cita en *${NEGOCIO}* hoy a las *${hora12(hora)}*${serv}${prof}.\n${minutos === 60 ? 'Falta' : 'Faltan'} aproximadamente *${tiempo}*. ¡Te esperamos!`;
}

export function msgCambioCita({
  tipo,
  nombre,
  fecha,
  hora,
  fechaAnterior,
  horaAnterior,
  servicios,
  profesional,
}) {
  const cita = `🗓️ ${fechaLarga(fecha)}\n🕒 ${hora12(hora)}`;
  const detalle = `${servicios ? `\n💈 Servicio: ${servicios}` : ''}${profesional ? `\n👤 Profesional: ${profesional}` : ''}`;
  if (tipo === 'CANCELADA')
    return `Hola ${nombre}.\n\nTu cita en *${NEGOCIO}* ha sido *cancelada*.\n${cita}${detalle}\n\nSi deseas reservar nuevamente, escríbenos por aquí.`;
  if (tipo === 'REAGENDADA')
    return `Hola ${nombre} 👋\n\nTu cita en *${NEGOCIO}* ha sido *reagendada*.\n\nAntes: ${fechaLarga(fechaAnterior)} a las ${hora12(horaAnterior)}.\n\n*Nueva fecha y hora*\n${cita}${detalle}\n\nLos recordatorios se ajustaron al nuevo horario. ¡Te esperamos!`;
  return `Hola ${nombre} 👋\n\nTu cita en *${NEGOCIO}* fue *actualizada*. Estos son los datos vigentes:\n${cita}${detalle}\n\nSi tienes alguna duda, respóndenos por aquí.`;
}
