import { api } from './api';
import type {
  Usuario, Servicio, Cita, Cliente, ImagenGaleria, Producto, Movimiento, ConfigSitio, ResumenDashboard,
} from '../types';

// ---------- SERVICIOS ----------
export const serviciosApi = {
  publicos: () => api.get('/servicios/public').then((r) => r.data.data as Servicio[]),
  listar: () => api.get('/servicios').then((r) => r.data.data as Servicio[]),
  crear: (data: FormData) => api.post('/servicios', data).then((r) => r.data),
  actualizar: (id: number, data: FormData) => api.put(`/servicios/${id}`, data).then((r) => r.data),
  eliminar: (id: number) => api.delete(`/servicios/${id}`).then((r) => r.data),
};

// ---------- CITAS ----------
export const citasApi = {
  productosVenta: () => api.get('/citas/productos-venta').then(r => r.data.data as Producto[]),
  crearPublic: (data: Partial<Cita>) => api.post('/citas/public', data).then((r) => r.data),
  disponibilidad: (params: { id_empleado?: number; fecha?: string; desde?: string; hasta?: string }) =>
    api.get('/citas/disponibilidad', { params }).then((r) => r.data.data as { fecha: string; hora_inicio: string; hora_fin: string }[]),
  listar: (params?: Record<string, string>) =>
    api.get('/citas', { params }).then((r) => r.data.data as Cita[]),
  obtener: (id: number) => api.get(`/citas/${id}`).then((r) => r.data.data as Cita),
  crear: (data: Partial<Cita>) => api.post('/citas', data).then((r) => r.data),
  actualizar: (id: number, data: Partial<Cita>) => api.put(`/citas/${id}`, data).then((r) => r.data),
  cancelar: (id: number) =>
    api.put(`/citas/${id}/cancelar`, {}).then((r) => r.data),
  completar: (id: number, data: { precio_final?: number; metodo_pago?: string; productos?: {id_producto:number;cantidad:number;precio:number}[] }) =>
    api.put(`/citas/${id}/completar`, data).then((r) => r.data),
  eliminar: (id: number) => api.delete(`/citas/${id}`).then((r) => r.data),
};

// ---------- CLIENTES ----------
export const clientesApi = {
  autocompletar: (documento: string) =>
    api.post('/clientes/public/autocompletar', { documento }).then(r => r.data as { ok:boolean; coincide:boolean; nombre?:string; telefono?:string }),
  listar: (q?: string) => api.get('/clientes', { params: q ? { q } : {} }).then((r) => r.data.data as Cliente[]),
  obtener: (id: number, params?: { pagina: number; limite: number }) => api.get(`/clientes/${id}`, { params }).then((r) => r.data.data as Cliente),
  crear: (data: Partial<Cliente>) => api.post('/clientes', data).then((r) => r.data),
  actualizar: (id: number, data: Partial<Cliente>) => api.put(`/clientes/${id}`, data).then((r) => r.data),
  eliminar: (id: number) => api.delete(`/clientes/${id}`).then((r) => r.data),
};

// ---------- USUARIOS / EMPLEADOS ----------
export const usuariosApi = {
  miPerfil: () => api.get('/usuarios/me').then(r => r.data.data as Usuario),
  actualizarPerfil: (data: FormData) => api.put('/usuarios/me', data).then(r => r.data),
  cambiarRol: (id: number, rol: string) => api.put(`/usuarios/${id}/rol`, {rol}).then(r => r.data),
  equipoPublic: () => api.get('/usuarios/public/equipo').then((r) => r.data.data as Usuario[]),
  listar: () => api.get('/usuarios').then((r) => r.data.data as Usuario[]),
  obtener: (id: number) => api.get(`/usuarios/${id}`).then((r) => r.data.data as Usuario),
  crear: (data: FormData) => api.post('/usuarios', data).then((r) => r.data),
  cambiarEstado: (id: number, estado: string) =>
    api.put(`/usuarios/${id}/estado`, { estado }).then((r) => r.data),
  eliminar: (id: number) => api.delete(`/usuarios/${id}`).then((r) => r.data),
};

// ---------- GALERIA ----------
export const galeriaApi = {
  publicas: (categoria?: string) =>
    api.get('/galeria/public', { params: categoria ? { categoria } : {} }).then((r) => r.data.data as ImagenGaleria[]),
  listar: () => api.get('/galeria').then((r) => r.data.data as ImagenGaleria[]),
  crear: (data: FormData) => api.post('/galeria', data).then((r) => r.data),
  actualizar: (id: number, data: FormData) => api.put(`/galeria/${id}`, data).then((r) => r.data),
  eliminar: (id: number) => api.delete(`/galeria/${id}`).then((r) => r.data),
};

// ---------- CONFIGURACION ----------
export const configApi = {
  publica: () => api.get('/configuracion/public').then((r) => r.data.data as ConfigSitio),
};

// ---------- INVENTARIO ----------
export const inventarioApi = {
  productos: (params?: Record<string, string>) =>
    api.get('/inventario/productos', { params }).then((r) => r.data.data as Producto[]),
  crearProducto: (data: Partial<Producto> & { compra?: { clave: string; cantidad: number; metodo: string; pagado: number } }) => api.post('/inventario/productos', data).then((r) => r.data),
  actualizarProducto: (id: number, data: Partial<Producto>) =>
    api.put(`/inventario/productos/${id}`, data).then((r) => r.data),
  eliminarProducto: (id: number) => api.delete(`/inventario/productos/${id}`).then((r) => r.data),
  movimientos: (id_producto?: number) =>
    api.get('/inventario/movimientos', { params: id_producto ? { id_producto } : {} }).then((r) => r.data.data as Movimiento[]),
};

// ---------- WHATSAPP ----------
export const whatsappApi = {
  estado: () => api.get('/whatsapp/estado').then((r) => r.data as { ok: boolean; conectado: boolean; qr: string | null; iniciando: boolean; error?:string|null; mensajes?:{propio:boolean;estado:string;fecha:string;reintentos?:number;originalDisponible?:boolean}[] }),
  reconectar: () => api.post('/whatsapp/reconectar').then((r) => r.data),
};

// ---------- DASHBOARD / REPORTES ----------
export const dashboardApi = {
  resumen: (mes?: string, idEmpleado?: string,ligero=false) => api.get('/dashboard/resumen', { params: { mes,...(ligero?{ligero:'1'}:{}), ...(idEmpleado ? { id_empleado: idEmpleado } : {}) } }).then((r) => r.data.data as ResumenDashboard),
};
