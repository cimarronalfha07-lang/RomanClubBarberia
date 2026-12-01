// Appointment wall times belong to Colombia, independently of the server timezone.
const AVISOS = [60, 25];
export const VENTANA_MS = 60_000;
export const fechaUtcSql = (ms) =>
  new Date(ms).toISOString().slice(0, 23).replace('T', ' ');
export const inicioCita = (cita) =>
  Date.parse(
    `${String(cita.fecha).slice(0, 10)}T${String(cita.hora_inicio).slice(0, 8).padEnd(8, ':00')}-05:00`
  );
export function planRecordatorios(cita, ahora = Date.now()) {
  const inicio = inicioCita(cita);
  if (!Number.isFinite(inicio)) throw new Error('Fecha de cita inválida.');
  return AVISOS.map((minutos) => {
    const programado = inicio - minutos * 60_000;
    return {
      minutos,
      programado,
      estado: programado > ahora ? 'PENDIENTE' : 'OMITIDO',
    };
  });
}
function vigente(programado, ahora = Date.now()) {
  return ahora >= programado && ahora < programado + VENTANA_MS;
}
export async function programarRecordatorios(
  conn,
  id,
  cita,
  ahora = Date.now()
) {
  await conn.query('DELETE FROM cita_recordatorios WHERE id_cita=?', [id]);
  const values = planRecordatorios(cita, ahora).map((r) => [
    id,
    r.minutos,
    fechaUtcSql(r.programado),
    r.estado,
  ]);
  await conn.query(
    'INSERT INTO cita_recordatorios (id_cita,minutos,programado_utc,estado) VALUES ?',
    [values]
  );
}

// Inject clock, storage and transport so timing can be tested without contacting WhatsApp.
export function crearProcesadorRecordatorios({
  repo,
  enviar,
  crearTexto,
  ahora = Date.now,
}) {
  let ejecutando = false;
  return async function procesar() {
    if (ejecutando) return;
    ejecutando = true;
    try {
      await repo.omitirVencidos(ahora());
      const pendientes = await repo.pendientes(ahora());
      await Promise.allSettled(
        pendientes.map(async (aviso) => {
          if (
            !vigente(aviso.programado, ahora()) ||
            !(await repo.reservar(aviso, ahora()))
          )
            return;
          try {
            const valido = async () =>
              vigente(aviso.programado, ahora()) && (await repo.valido(aviso));
            if (!(await valido())) {
              await repo.terminar(aviso, 'OMITIDO');
              return;
            }
            const ok = await enviar(
              aviso.id_empleado,
              aviso.telefono_cliente,
              crearTexto(aviso),
              {
                vence: aviso.programado + VENTANA_MS,
                vigente: valido,
              }
            );
            if (ok) await repo.terminar(aviso, 'ENVIADO');
            else
              await repo.terminar(
                aviso,
                (await valido()) ? 'PENDIENTE' : 'OMITIDO',
                'Sesión no disponible o envío no confirmado.'
              );
          } catch (e) {
            await repo.terminar(
              aviso,
              vigente(aviso.programado, ahora()) ? 'PENDIENTE' : 'OMITIDO',
              e.message
            );
          }
        })
      );
    } finally {
      ejecutando = false;
    }
  };
}
