import { EventEmitter } from 'node:events';

export const TEMAS = ['citas', 'agenda', 'clientes', 'usuarios', 'servicios', 'finanzas', 'inventario', 'catalogo', 'dashboard', 'metodos', 'galeria', 'configuracion', 'whatsapp', 'alertas'];
const bus = new EventEmitter();
bus.setMaxListeners(0);
const publicos = new Set(['agenda', 'servicios', 'galeria', 'configuracion']);
const empleados = new Set(TEMAS.filter(t => t !== 'inventario'));

export function temasPermitidos(temas, rol) {
  const permitidos = rol === 'ADMIN' ? new Set(TEMAS) : rol === 'EMPLEADO' ? empleados : publicos;
  return [...new Set(temas)].filter(t => permitidos.has(t));
}
// Only invalidation topics travel over the stream: never names, IDs, amounts or tokens.
export function avisarCambios(temas) {
  bus.emit('cambio', temas.filter(t => TEMAS.includes(t)));
}
export function escucharCambios(callback) {
  bus.on('cambio', callback);
  return () => bus.off('cambio', callback);
}
export function temasDeMutacion(path) {
  const modulo = path.split('/')[1];
  return ({
    citas: ['alertas', 'citas', 'agenda', 'clientes', 'finanzas', 'inventario', 'catalogo', 'dashboard'],
    clientes: ['clientes', 'citas'],
    alertas: ['alertas'],
    usuarios: ['usuarios', 'servicios', 'agenda', 'citas', 'finanzas', 'dashboard'],
    servicios: ['servicios', 'agenda', 'citas', 'dashboard'],
    inventario: ['inventario', 'catalogo', 'finanzas', 'dashboard'],
    finanzas: path.includes('/metodos-pago') ? ['metodos', 'finanzas', 'dashboard']
      : path.includes('/comisiones') ? ['usuarios', 'servicios', 'agenda', 'citas', 'finanzas', 'dashboard']
      : ['finanzas', 'inventario', 'catalogo', 'citas', 'dashboard'],
    galeria: ['galeria'], configuracion: ['configuracion'], whatsapp: ['whatsapp'],
  })[modulo] || [];
}
export function avisarTrasMutacion(req, res, next) {
  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method) && !req.path.includes('/public/autocompletar')) {
    const temas = temasDeMutacion(req.path);
    if (temas.length) res.once('finish', () => {
      if (res.statusCode >= 200 && res.statusCode < 300) avisarCambios(temas);
    });
  }
  next();
}
