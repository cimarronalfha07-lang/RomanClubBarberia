// Tipos compartidos del dominio Roman Club Barbería

export type Rol = 'ADMIN' | 'EMPLEADO';
export type Estado = 'ACTIVO' | 'INACTIVO';
export type CategoriaServicio = 'BARBERIA' | 'MANICURISMO' | 'OTRO';
export type EstadoCita = 'PENDIENTE' | 'CANCELADA' | 'COMPLETADA';
export type Especialidad = 'BARBERO' | 'MANICURISTA' | 'OTRO';
export type CategoriaInventario = 'BARBERIA' | 'MANICURISMO' | 'LIMPIEZA' | 'HERRAMIENTA' | 'VENTA' | 'OTRO';
export type TipoMovimiento = 'ENTRADA' | 'SALIDA' | 'AJUSTE' | 'USO_EN_SERVICIO';
export type CategoriaGaleria = 'CORTES' | 'BARBA' | 'MANICURISMO' | 'LOCAL' | 'DESTACADOS' | 'OTRO';

export interface Usuario {
  id_usuario: number;
  id?: number; // alias devuelto por /auth/login y /auth/me
  nombre: string;
  email: string;
  telefono?: string | null;
  rol: Rol;
  estado?: Estado;
  especialidad?: Especialidad;
  bio?: string | null;
  foto_url?: string | null;
  hora_apertura?: string | null;
  hora_cierre?: string | null;
  dias_atencion?: number[];
  puede_completar_citas?: number;
  comision_configurada?: boolean;
  servicios?: number[];
  fecha_creacion?: string;
}

export interface Servicio {
  id_servicio: number;
  nombre: string;
  descripcion?: string | null;
  categoria: CategoriaServicio;
  precio: number;
  duracion_minutos: number;
  imagen_url?: string | null;
  profesionales?: { id_usuario: number; nombre: string; hora_apertura?: string | null; hora_cierre?: string | null; dias_atencion?: number[] }[];
}

export interface Cliente {
  id_cliente: number;
  documento: string;
  nombre: string;
  telefono?: string | null;
  total_citas?: number;
  ultima_visita?: string | null;
  historial_pagina?: number;
  historial_limite?: number;
  historial_paginas?: number;
  historial?: {
    id_cita: number; fecha: string; hora_inicio: string; estado: EstadoCita;
    precio_final?: number | null; precio_estimado?: number | null;
    servicio_nombre?: string | null; empleado_nombre?: string | null;
  }[];
}

export interface Cita {
  productos_total?:number;
  id_cita: number;
  id_cliente?: number | null;
  documento_cliente?: string | null;
  nombre_cliente: string;
  telefono_cliente: string;
  id_servicio?: number | null;
  servicios?: number[];
  servicios_nombres?: string | null;
  id_empleado?: number | null;
  fecha: string;
  hora_inicio: string;
  hora_fin?: string | null;
  estado: EstadoCita;
  precio_estimado?: number | null;
  precio_final?: number | null;
  creado_por: string;
  servicio_nombre?: string | null;
  servicio_categoria?: string | null;
  empleado_nombre?: string | null;
}

export interface ImagenGaleria {
  id_imagen: number;
  titulo?: string | null;
  descripcion?: string | null;
  imagen_url: string;
  categoria: CategoriaGaleria;
  destacada: number;
  orden: number;
  activa: number;
}

export interface Producto {
  area_financiera?: 'BARBERIA'|'MANICURISMO'|'COMPARTIDO';
  unidades_paquete?:number;
  presentacion_compra?:string;
  destino?: 'VENTA'|'CONSUMO'|'AMBOS'|'HERRAMIENTA';
  id_producto: number;
  nombre: string;
  categoria: CategoriaInventario;
  descripcion?: string | null;
  stock_actual: number;
  stock_minimo: number;
  unidad: string;
  costo_unitario: number;
  precio_venta?: number | null;
  proveedor?: string | null;
  activo: number;
}

export interface Movimiento {
  id_movimiento: number;
  id_producto: number;
  producto_nombre?: string;
  unidad?: string;
  usuario_nombre?: string;
  tipo_movimiento: TipoMovimiento;
  cantidad: number;
  motivo?: string | null;
  observaciones?: string | null;
  fecha_movimiento: string;
}

export type ConfigSitio = Record<string, string>;

export interface ResumenDashboard {
  repartoMes: {
    total: number; paraDueno: number; paraEmpleado: number; sinConfigurar: number; sinRepartir: number;
    detalle: { id_servicio_realizado: number; id_cita: number | null; fecha_realizado: string;
      nombre_cliente: string; servicio_nombre: string | null; precio_cobrado: number;
      paraDueno: number | null; paraEmpleado: number | null; porcentajeDueno: number | null; porcentajeEmpleado: number | null }[];
  };
  mes: string;
  citasMes: { PENDIENTE: number; COMPLETADA: number; CANCELADA: number };
  citasHoy: Record<EstadoCita | 'total', number>;
  ingresoDia: number;
  ingresoMes: number;
  masVendidos: { nombre: string; cantidad: number; ingresos: number }[];
  proximas: Cita[];
  alertasInventario: { nombre: string; stock_actual: number; stock_minimo: number; unidad: string }[];
  resumenEmpleados: { id_usuario: number; nombre: string; servicios: number; ingresos: number }[];
}
