import { redondear } from './finanzas.service.js';

// The stored commission is always the employee's share, fixed at checkout time.
export function repartirServicios(servicios) {
  const detalle = servicios.map(s => {
    const total = Number(s.precio_cobrado);
    const empleado = s.comision == null ? null : Number(s.comision);
    const porcentajeEmpleado = empleado == null ? null : s.comision_porcentaje == null
      ? total > 0 ? redondear(empleado * 100 / total) : 0
      : Number(s.comision_porcentaje);
    return { ...s, precio_cobrado: total, paraEmpleado: empleado,
      paraDueno: empleado == null ? null : redondear(total - empleado),
      porcentajeEmpleado, porcentajeDueno: porcentajeEmpleado == null ? null : redondear(100 - porcentajeEmpleado) };
  });
  const sumar = key => redondear(detalle.reduce((n, s) => n + Number(s[key] || 0), 0));
  return { total: sumar('precio_cobrado'), paraDueno: sumar('paraDueno'), paraEmpleado: sumar('paraEmpleado'),
    sinConfigurar: detalle.filter(s => s.paraEmpleado == null).length,
    sinRepartir: redondear(detalle.filter(s => s.paraEmpleado == null).reduce((n, s) => n + s.precio_cobrado, 0)), detalle };
}
