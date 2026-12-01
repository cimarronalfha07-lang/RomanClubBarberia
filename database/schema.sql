-- ============================================================
--  Roman Club Barbería - Esquema de base de datos (MySQL puro)
--  Charset utf8mb4 para soportar acentos y la "Ñ" (categoría MANICURISMO)
-- ============================================================

CREATE DATABASE IF NOT EXISTS roman_club_barberia
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE roman_club_barberia;

-- Eliminar tablas en orden inverso de dependencias (para reinstalar limpio)
DROP TABLE IF EXISTS alertas_panel;
DROP TABLE IF EXISTS alertas_whatsapp_estado;
DROP TABLE IF EXISTS negocio_cobro_correcciones;
DROP TABLE IF EXISTS negocio_metodos_pago;
DROP TABLE IF EXISTS negocio_pagos;
DROP TABLE IF EXISTS negocio_operaciones;
DROP TABLE IF EXISTS negocio_gastos_fijos;
DROP TABLE IF EXISTS negocio_comisiones;
DROP TABLE IF EXISTS negocio_propietarios;
DROP TABLE IF EXISTS negocio_cierres;
DROP TABLE IF EXISTS negocio_cobros_directos;
DROP TABLE IF EXISTS cita_notificaciones;
DROP TABLE IF EXISTS cita_recordatorios;
DROP TABLE IF EXISTS whatsapp_mensajes;
DROP TABLE IF EXISTS servicios_realizados;
DROP TABLE IF EXISTS inventario_movimientos;
DROP TABLE IF EXISTS inventario_productos;
DROP TABLE IF EXISTS cita_servicios;
DROP TABLE IF EXISTS citas;
DROP TABLE IF EXISTS clientes;
DROP TABLE IF EXISTS empleado_servicios;
DROP TABLE IF EXISTS servicios;
DROP TABLE IF EXISTS empleados_perfiles;
DROP TABLE IF EXISTS galeria;
DROP TABLE IF EXISTS configuracion_sitio;
DROP TABLE IF EXISTS negocio_entregas;
DROP TABLE IF EXISTS negocio_auditoria;
DROP TABLE IF EXISTS usuarios;

-- ============================================================
--  USUARIOS  (dueño/admin y empleados que inician sesión)
-- ============================================================
CREATE TABLE usuarios (
  id_usuario        INT AUTO_INCREMENT PRIMARY KEY,
  nombre            VARCHAR(120)  NOT NULL,
  email             VARCHAR(160)  NOT NULL UNIQUE,
  password_hash     VARCHAR(255)  NOT NULL,
  telefono          VARCHAR(40)   DEFAULT NULL,
  rol               ENUM('ADMIN','EMPLEADO') NOT NULL DEFAULT 'EMPLEADO',
  estado            ENUM('ACTIVO','INACTIVO') NOT NULL DEFAULT 'ACTIVO',
  fecha_creacion    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  fecha_actualizacion TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_usuarios_rol (rol),
  INDEX idx_usuarios_estado (estado)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================
--  EMPLEADOS_PERFILES  (datos extra de cada empleado)
-- ============================================================
CREATE TABLE empleados_perfiles (
  id_perfil       INT AUTO_INCREMENT PRIMARY KEY,
  id_usuario      INT NOT NULL,
  especialidad    ENUM('BARBERO','MANICURISTA','OTRO') NOT NULL DEFAULT 'OTRO',
  bio             TEXT DEFAULT NULL,
  foto_url        VARCHAR(255) DEFAULT NULL,
  hora_apertura   TIME NOT NULL DEFAULT '09:00:00',
  hora_cierre     TIME NOT NULL DEFAULT '20:00:00',
  puede_completar_citas TINYINT(1) NOT NULL DEFAULT 1,
  dias_atencion VARCHAR(30) NOT NULL DEFAULT '[1,2,3,4,5,6]',
  fecha_creacion  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_perfil_usuario (id_usuario),
  CONSTRAINT fk_perfil_usuario FOREIGN KEY (id_usuario)
    REFERENCES usuarios(id_usuario) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================
--  SERVICIOS
-- ============================================================
CREATE TABLE servicios (
  id_servicio      INT AUTO_INCREMENT PRIMARY KEY,
  nombre           VARCHAR(120) NOT NULL,
  descripcion      TEXT DEFAULT NULL,
  categoria        ENUM('BARBERIA','MANICURISMO','OTRO') NOT NULL DEFAULT 'BARBERIA',
  precio           DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  duracion_minutos INT NOT NULL DEFAULT 30,
  imagen_url       VARCHAR(255) DEFAULT NULL,
  activo           TINYINT(1) NOT NULL DEFAULT 1,
  fecha_creacion   TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_servicios_categoria (categoria),
  INDEX idx_servicios_activo (activo)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================
--  EMPLEADO_SERVICIOS  (relación N:M servicios <-> empleados)
-- ============================================================
CREATE TABLE empleado_servicios (
  id_usuario   INT NOT NULL,
  id_servicio  INT NOT NULL,
  PRIMARY KEY (id_usuario, id_servicio),
  CONSTRAINT fk_es_usuario FOREIGN KEY (id_usuario)
    REFERENCES usuarios(id_usuario) ON DELETE CASCADE,
  CONSTRAINT fk_es_servicio FOREIGN KEY (id_servicio)
    REFERENCES servicios(id_servicio) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================
--  CLIENTES  (registro de clientes, identificados por documento)
-- ============================================================
CREATE TABLE clientes (
  id_cliente     INT AUTO_INCREMENT PRIMARY KEY,
  documento      VARCHAR(40)  NOT NULL UNIQUE,
  nombre         VARCHAR(120) NOT NULL,
  telefono       VARCHAR(40)  DEFAULT NULL,
  email          VARCHAR(160) DEFAULT NULL,
  notas          TEXT DEFAULT NULL,
  fecha_creacion TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  fecha_actualizacion TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_clientes_nombre (nombre)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================
--  CITAS
-- ============================================================
CREATE TABLE citas (
  id_cita              INT AUTO_INCREMENT PRIMARY KEY,
  id_cliente           INT DEFAULT NULL,
  documento_cliente    VARCHAR(40) DEFAULT NULL,
  nombre_cliente       VARCHAR(120) NOT NULL,
  telefono_cliente     VARCHAR(40)  NOT NULL,
  id_servicio          INT DEFAULT NULL,
  id_empleado          INT DEFAULT NULL,
  fecha                DATE NOT NULL,
  hora_inicio          TIME NOT NULL,
  hora_fin             TIME DEFAULT NULL,
  estado               ENUM('PENDIENTE','COMPLETADA','CANCELADA')
                         NOT NULL DEFAULT 'PENDIENTE',
  comentarios_cliente  TEXT DEFAULT NULL,
  observaciones_internas TEXT DEFAULT NULL,
  precio_estimado      DECIMAL(10,2) DEFAULT NULL,
  precio_final         DECIMAL(10,2) DEFAULT NULL,
  confirmacion_enviada     TINYINT(1) NOT NULL DEFAULT 0,
  recordatorio_1h_enviado  TINYINT(1) NOT NULL DEFAULT 0,
  recordatorio_20m_enviado TINYINT(1) NOT NULL DEFAULT 0,
  creado_por           ENUM('CLIENTE','ADMIN','EMPLEADO') NOT NULL DEFAULT 'CLIENTE',
  fecha_creacion       TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  fecha_actualizacion  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_cita_servicio FOREIGN KEY (id_servicio)
    REFERENCES servicios(id_servicio) ON DELETE SET NULL,
  CONSTRAINT fk_cita_empleado FOREIGN KEY (id_empleado)
    REFERENCES usuarios(id_usuario) ON DELETE SET NULL,
  CONSTRAINT fk_cita_cliente FOREIGN KEY (id_cliente)
    REFERENCES clientes(id_cliente) ON DELETE SET NULL,
  INDEX idx_citas_fecha (fecha),
  INDEX idx_citas_estado (estado),
  INDEX idx_citas_empleado (id_empleado),
  INDEX idx_citas_cliente (id_cliente),
  INDEX idx_citas_empleado_fecha (id_empleado, fecha, estado)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================
--  CITA_SERVICIOS  (una cita puede tener varios servicios)
-- ============================================================
CREATE TABLE cita_servicios (
  id_cita          INT NOT NULL,
  id_servicio      INT NOT NULL,
  precio           DECIMAL(10,2) NOT NULL DEFAULT 0,
  duracion_minutos INT NOT NULL DEFAULT 30,
  PRIMARY KEY (id_cita, id_servicio),
  CONSTRAINT fk_cs_cita FOREIGN KEY (id_cita)
    REFERENCES citas(id_cita) ON DELETE CASCADE,
  CONSTRAINT fk_cs_servicio FOREIGN KEY (id_servicio)
    REFERENCES servicios(id_servicio) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================
--  GALERIA
-- ============================================================
CREATE TABLE galeria (
  id_imagen      INT AUTO_INCREMENT PRIMARY KEY,
  titulo         VARCHAR(150) DEFAULT NULL,
  descripcion    TEXT DEFAULT NULL,
  imagen_url     VARCHAR(255) NOT NULL,
  categoria      ENUM('CORTES','BARBA','MANICURISMO','LOCAL','DESTACADOS','OTRO')
                   NOT NULL DEFAULT 'OTRO',
  destacada      TINYINT(1) NOT NULL DEFAULT 0,
  orden          INT NOT NULL DEFAULT 0,
  activa         TINYINT(1) NOT NULL DEFAULT 1,
  fecha_creacion TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_galeria_destacada (destacada),
  INDEX idx_galeria_activa (activa),
  INDEX idx_galeria_categoria (categoria)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================
--  CONFIGURACION_SITIO  (clave/valor para contenido editable)
-- ============================================================
CREATE TABLE configuracion_sitio (
  id_config      INT AUTO_INCREMENT PRIMARY KEY,
  clave          VARCHAR(80)  NOT NULL UNIQUE,
  valor          TEXT DEFAULT NULL,
  tipo           ENUM('TEXTO','TEXTO_LARGO','URL','IMAGEN','COLOR','TELEFONO','EMAIL')
                   NOT NULL DEFAULT 'TEXTO',
  fecha_actualizacion TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================
--  INVENTARIO_PRODUCTOS
-- ============================================================
CREATE TABLE inventario_productos (
  id_producto    INT AUTO_INCREMENT PRIMARY KEY,
  destino ENUM('VENTA','CONSUMO','AMBOS','HERRAMIENTA') NOT NULL DEFAULT 'AMBOS',
  unidades_paquete DECIMAL(10,2) NOT NULL DEFAULT 1,
  presentacion_compra VARCHAR(30) NOT NULL DEFAULT 'paquete',
  nombre         VARCHAR(150) NOT NULL,
  categoria      ENUM('BARBERIA','MANICURISMO','LIMPIEZA','HERRAMIENTA','VENTA','OTRO')
                   NOT NULL DEFAULT 'OTRO',
  descripcion    TEXT DEFAULT NULL,
  stock_actual   DECIMAL(10,2) NOT NULL DEFAULT 0,
  stock_minimo   DECIMAL(10,2) NOT NULL DEFAULT 0,
  unidad         VARCHAR(30) NOT NULL DEFAULT 'unidad',
  costo_unitario DECIMAL(10,2) NOT NULL DEFAULT 0,
  valor_stock DECIMAL(16,2) NULL,
  area_financiera VARCHAR(20) NULL,
  precio_venta   DECIMAL(10,2) DEFAULT NULL,
  proveedor      VARCHAR(150) DEFAULT NULL,
  activo         TINYINT(1) NOT NULL DEFAULT 1,
  fecha_creacion TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_inv_categoria (categoria),
  INDEX idx_inv_activo (activo)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================
--  INVENTARIO_MOVIMIENTOS
-- ============================================================
CREATE TABLE inventario_movimientos (
  id_movimiento   INT AUTO_INCREMENT PRIMARY KEY,
  id_producto     INT NOT NULL,
  id_usuario      INT DEFAULT NULL,
  tipo_movimiento ENUM('ENTRADA','SALIDA','AJUSTE','USO_EN_SERVICIO') NOT NULL,
  cantidad        DECIMAL(10,2) NOT NULL,
  motivo          VARCHAR(200) DEFAULT NULL,
  observaciones   TEXT DEFAULT NULL,
  fecha_movimiento TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_mov_producto FOREIGN KEY (id_producto)
    REFERENCES inventario_productos(id_producto) ON DELETE CASCADE,
  CONSTRAINT fk_mov_usuario FOREIGN KEY (id_usuario)
    REFERENCES usuarios(id_usuario) ON DELETE SET NULL,
  INDEX idx_mov_producto (id_producto),
  INDEX idx_mov_fecha (fecha_movimiento)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================
--  SERVICIOS_REALIZADOS  (se crea al COMPLETAR una cita)
-- ============================================================
CREATE TABLE servicios_realizados (
  id_servicio_realizado INT AUTO_INCREMENT PRIMARY KEY,
  comision DECIMAL(12,2) NULL,
  comision_porcentaje DECIMAL(10,6) NULL,
  area_financiera VARCHAR(20) NULL,
  id_propietario INT NULL,
  es_servicio_propietario TINYINT NULL,
  titulares_cobro JSON NULL,
  id_cita          INT DEFAULT NULL,
  id_servicio      INT DEFAULT NULL,
  id_empleado      INT DEFAULT NULL,
  nombre_cliente   VARCHAR(120) DEFAULT NULL,
  telefono_cliente VARCHAR(40)  DEFAULT NULL,
  precio_cobrado   DECIMAL(10,2) NOT NULL DEFAULT 0,
  metodo_pago VARCHAR(80) NOT NULL DEFAULT 'EFECTIVO',
  metodo_detalle JSON NULL,
  fecha_realizado  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  observaciones    TEXT DEFAULT NULL,
  CONSTRAINT fk_sr_cita FOREIGN KEY (id_cita)
    REFERENCES citas(id_cita) ON DELETE SET NULL,
  CONSTRAINT fk_sr_servicio FOREIGN KEY (id_servicio)
    REFERENCES servicios(id_servicio) ON DELETE SET NULL,
  CONSTRAINT fk_sr_empleado FOREIGN KEY (id_empleado)
    REFERENCES usuarios(id_usuario) ON DELETE SET NULL,
  INDEX idx_sr_fecha (fecha_realizado),
  INDEX idx_sr_empleado (id_empleado),
  INDEX idx_sr_prof_fecha (id_empleado,fecha_realizado),
  INDEX idx_sr_dueno_fecha (id_propietario,fecha_realizado),
  INDEX idx_sr_area_fecha (area_financiera,fecha_realizado)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS cita_recordatorios (
  id_recordatorio BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  id_cita INT NOT NULL,
  minutos SMALLINT UNSIGNED NOT NULL,
  programado_utc DATETIME(3) NOT NULL,
  estado ENUM('PENDIENTE','ENVIANDO','ENVIADO','OMITIDO') NOT NULL DEFAULT 'PENDIENTE',
  reservado_utc DATETIME(3) DEFAULT NULL,
  enviado_utc DATETIME(3) DEFAULT NULL,
  ultimo_error TEXT DEFAULT NULL,
  UNIQUE KEY uq_cita_aviso (id_cita,minutos),
  INDEX idx_recordatorios_pendientes (estado,programado_utc),
  CONSTRAINT fk_recordatorio_cita FOREIGN KEY (id_cita) REFERENCES citas(id_cita) ON DELETE CASCADE
 ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS whatsapp_mensajes (
  id_usuario INT NOT NULL,
  id_mensaje VARCHAR(128) NOT NULL,
  contenido LONGBLOB NOT NULL,
  vence_utc DATETIME(3) NOT NULL,
  PRIMARY KEY (id_usuario,id_mensaje),
  INDEX idx_mensajes_vencimiento (vence_utc),
  CONSTRAINT fk_mensaje_usuario FOREIGN KEY (id_usuario) REFERENCES usuarios(id_usuario) ON DELETE CASCADE
 ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS cita_notificaciones (
    id_notificacion BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    id_cita INT NOT NULL,
    id_empleado INT NOT NULL,
    tipo ENUM('ACTUALIZADA','REAGENDADA','CANCELADA') NOT NULL,
    telefono VARCHAR(40) NOT NULL,
    mensaje TEXT NOT NULL,
    estado ENUM('PENDIENTE','ENVIANDO','ENVIADO','OMITIDO') NOT NULL DEFAULT 'PENDIENTE',
    creado_utc DATETIME(3) NOT NULL,
    vence_utc DATETIME(3) NOT NULL,
    reservado_utc DATETIME(3) DEFAULT NULL,
    enviado_utc DATETIME(3) DEFAULT NULL,
    ultimo_error TEXT DEFAULT NULL,
    INDEX idx_notificaciones_estado (estado,creado_utc),
    INDEX idx_notificaciones_cita (id_cita),
    CONSTRAINT fk_notificacion_cita FOREIGN KEY (id_cita) REFERENCES citas(id_cita) ON DELETE CASCADE,
    CONSTRAINT fk_notificacion_profesional FOREIGN KEY (id_empleado) REFERENCES usuarios(id_usuario) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;


-- INVENTARIO Y FINANZAS INTEGRADAS (instalación nueva)
CREATE TABLE IF NOT EXISTS negocio_cobros_directos (
    clave VARCHAR(100) PRIMARY KEY, id_usuario INT NOT NULL,
    fecha TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS negocio_operaciones (
    id INT AUTO_INCREMENT PRIMARY KEY, clave VARCHAR(100) NOT NULL UNIQUE,
    tipo ENUM('VENTA','COMPRA','CONSUMO','AJUSTE','GASTO') NOT NULL,
    clase_gasto VARCHAR(20) NOT NULL DEFAULT 'GENERAL', beneficiario INT NULL,
    id_usuario INT NOT NULL, id_cita INT NULL, concepto VARCHAR(200) NOT NULL,
    total DECIMAL(14,2) NOT NULL DEFAULT 0, costo DECIMAL(14,2) NOT NULL DEFAULT 0,
    detalle JSON NOT NULL, fecha TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    anulada TINYINT NOT NULL DEFAULT 0, motivo_anulacion VARCHAR(200),
    anulada_por INT NULL, anulada_fecha TIMESTAMP NULL DEFAULT NULL,
    recurrente_id INT NULL, periodo CHAR(7) NULL,
    area_financiera VARCHAR(20) NULL, reparto_areas JSON NULL,
    INDEX idx_op_tipo_fecha (tipo,anulada,fecha),
    INDEX idx_gasto_periodo (recurrente_id,periodo), INDEX idx_negocio_fecha(fecha)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS negocio_pagos (
    id INT AUTO_INCREMENT PRIMARY KEY, id_operacion INT NOT NULL, clave VARCHAR(100) NOT NULL UNIQUE,
    valor DECIMAL(14,2) NOT NULL, metodo VARCHAR(80) NOT NULL DEFAULT 'EFECTIVO',
    metodo_detalle JSON NULL,
    fecha TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (id_operacion) REFERENCES negocio_operaciones(id), INDEX idx_pago_fecha(fecha),
    INDEX idx_pago_fecha_operacion (fecha,id_operacion), INDEX idx_pago_operacion_fecha (id_operacion,fecha,id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS negocio_gastos_fijos (
    id INT AUTO_INCREMENT PRIMARY KEY, concepto VARCHAR(200) NOT NULL,
    valor DECIMAL(14,2) NOT NULL, dia TINYINT NOT NULL, inicio CHAR(7) NOT NULL,
    fin CHAR(7) NULL, activo TINYINT NOT NULL DEFAULT 1,
    area_financiera VARCHAR(20) NOT NULL DEFAULT 'COMPARTIDO', reparto_areas JSON NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS negocio_propietarios (
    area ENUM('BARBERIA','MANICURISMO') PRIMARY KEY, id_usuario INT NOT NULL,
    actualizado TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_propietario_usuario FOREIGN KEY(id_usuario) REFERENCES usuarios(id_usuario) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS negocio_comisiones (
    id_usuario INT PRIMARY KEY, porcentaje DECIMAL(5,2) NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS negocio_cierres (
    fecha DATE PRIMARY KEY, apertura DECIMAL(14,2) NOT NULL, esperado DECIMAL(14,2) NOT NULL,
    contado DECIMAL(14,2) NOT NULL, id_usuario INT NOT NULL, nota VARCHAR(200),
    actualizado TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS negocio_metodos_pago (
    codigo VARCHAR(40) PRIMARY KEY, entidad VARCHAR(100) NOT NULL,
    titular VARCHAR(120) NOT NULL, numero_cuenta VARCHAR(80) NOT NULL,
    activo TINYINT NOT NULL DEFAULT 1,
    creado TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    actualizado TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uq_cuenta (entidad,titular,numero_cuenta)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS negocio_cobro_correcciones (
  clave VARCHAR(100) PRIMARY KEY, id_cita INT NOT NULL, id_usuario INT NOT NULL,
  motivo VARCHAR(200) NOT NULL, anterior JSON NOT NULL, posterior JSON NOT NULL,
  fecha TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP, INDEX idx_correccion_cita(id_cita)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;


-- Centro de notificaciones del panel
CREATE TABLE IF NOT EXISTS alertas_panel (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    id_usuario INT NOT NULL, clave VARCHAR(190) NOT NULL, activa_clave VARCHAR(160) NULL,
    categoria ENUM('CITAS','PRODUCTOS','WHATSAPP','GASTOS','SISTEMA') NOT NULL,
    tipo VARCHAR(40) NOT NULL, prioridad ENUM('INFO','AVISO','CRITICA') NOT NULL DEFAULT 'INFO',
    titulo VARCHAR(160) NOT NULL, mensaje VARCHAR(700) NOT NULL, url VARCHAR(255) NOT NULL,
    solo_admin TINYINT NOT NULL DEFAULT 0, origen_tipo VARCHAR(20) NULL, origen_id INT NULL,
    creada_utc DATETIME(3) NOT NULL, leida_utc DATETIME(3) NULL,
    resuelta_utc DATETIME(3) NULL, caduca_utc DATETIME(3) NULL,
    UNIQUE KEY uq_alerta_evento (id_usuario,clave), UNIQUE KEY uq_alerta_activa (id_usuario,activa_clave),
    INDEX idx_alertas_bandeja (id_usuario,leida_utc,creada_utc),
    INDEX idx_alertas_origen (origen_tipo,origen_id), INDEX idx_alertas_retencion (creada_utc),
    CONSTRAINT fk_alerta_destinatario FOREIGN KEY (id_usuario) REFERENCES usuarios(id_usuario) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS alertas_whatsapp_estado (
    id_usuario INT PRIMARY KEY, vinculado TINYINT NOT NULL DEFAULT 0,
    conectado TINYINT NOT NULL DEFAULT 0, caida_utc DATETIME(3) NULL,
    CONSTRAINT fk_alerta_whatsapp_usuario FOREIGN KEY (id_usuario) REFERENCES usuarios(id_usuario) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;


CREATE TABLE IF NOT EXISTS negocio_entregas (
    id INT AUTO_INCREMENT PRIMARY KEY,clave VARCHAR(100) NOT NULL UNIQUE,
    tipo ENUM('PAGO_EMPLEADO','ANTICIPO','RETIRO') NOT NULL,
    area ENUM('BARBERIA','MANICURISMO') NOT NULL,id_persona INT NOT NULL,id_propietario INT NOT NULL,
    id_registro INT NOT NULL,valor DECIMAL(14,2) NOT NULL,concepto VARCHAR(200) NOT NULL,
    metodo VARCHAR(80) NOT NULL,metodo_detalle JSON NOT NULL,
    fecha TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    anulada TINYINT NOT NULL DEFAULT 0,motivo_anulacion VARCHAR(200) NULL,anulada_por INT NULL,
    anulada_fecha TIMESTAMP NULL DEFAULT NULL,
    INDEX idx_entrega_persona(id_persona,area,anulada,fecha),INDEX idx_entrega_fecha(fecha)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;




CREATE TABLE IF NOT EXISTS negocio_auditoria (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,id_usuario INT NOT NULL,accion VARCHAR(60) NOT NULL,
    referencia VARCHAR(100) NOT NULL,anterior JSON NULL,posterior JSON NULL,
    fecha TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,INDEX idx_auditoria_fecha(fecha)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
