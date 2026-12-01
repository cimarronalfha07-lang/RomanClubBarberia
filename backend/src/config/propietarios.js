import {pool} from './db.js';

export async function prepararPropietarios(conn=pool){
  await conn.query(`CREATE TABLE IF NOT EXISTS negocio_auditoria (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,id_usuario INT NOT NULL,accion VARCHAR(60) NOT NULL,
    referencia VARCHAR(100) NOT NULL,anterior JSON NULL,posterior JSON NULL,
    fecha TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,INDEX idx_auditoria_fecha(fecha)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
  await conn.query(`CREATE TABLE IF NOT EXISTS negocio_entregas (
    id INT AUTO_INCREMENT PRIMARY KEY,clave VARCHAR(100) NOT NULL UNIQUE,
    tipo ENUM('PAGO_EMPLEADO','ANTICIPO','RETIRO') NOT NULL,
    area ENUM('BARBERIA','MANICURISMO') NOT NULL,id_persona INT NOT NULL,id_propietario INT NOT NULL,
    id_registro INT NOT NULL,valor DECIMAL(14,2) NOT NULL,concepto VARCHAR(200) NOT NULL,
    metodo VARCHAR(80) NOT NULL,metodo_detalle JSON NOT NULL,
    fecha TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    anulada TINYINT NOT NULL DEFAULT 0,motivo_anulacion VARCHAR(200) NULL,anulada_por INT NULL,
    anulada_fecha TIMESTAMP NULL DEFAULT NULL,
    INDEX idx_entrega_persona(id_persona,area,anulada,fecha),INDEX idx_entrega_fecha(fecha)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
  await conn.query(`CREATE TABLE IF NOT EXISTS negocio_propietarios (
    area ENUM('BARBERIA','MANICURISMO') PRIMARY KEY,id_usuario INT NOT NULL,
    actualizado TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_propietario_usuario FOREIGN KEY(id_usuario) REFERENCES usuarios(id_usuario) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
  const agregar=async(table,column,definition)=>{
    const [cols]=await conn.query('SHOW COLUMNS FROM ??',[table]);
    if(!cols.some(c=>c.Field===column))await conn.query(`ALTER TABLE \`${table}\` ADD \`${column}\` ${definition}`);
  };
  await agregar('inventario_productos','area_financiera',"VARCHAR(20) NULL");
  await agregar('inventario_productos','valor_stock','DECIMAL(16,2) NULL');
  await conn.query('UPDATE inventario_productos SET valor_stock=ROUND(stock_actual*costo_unitario,2) WHERE valor_stock IS NULL');
  await conn.query("UPDATE inventario_productos SET area_financiera=IF(categoria='MANICURISMO','MANICURISMO','BARBERIA') WHERE area_financiera IS NULL");
  await agregar('servicios_realizados','area_financiera','VARCHAR(20) NULL');
  await agregar('servicios_realizados','id_propietario','INT NULL');
  await agregar('servicios_realizados','es_servicio_propietario','TINYINT NULL');
  await agregar('servicios_realizados','titulares_cobro','JSON NULL');
  await agregar('negocio_operaciones','area_financiera','VARCHAR(20) NULL');
  await agregar('negocio_operaciones','reparto_areas','JSON NULL');
  await agregar('negocio_gastos_fijos','area_financiera',"VARCHAR(20) NOT NULL DEFAULT 'COMPARTIDO'");
  await agregar('negocio_gastos_fijos','reparto_areas','JSON NULL');
  for(const [table,name,columns] of [
    ['servicios_realizados','idx_sr_prof_fecha','id_empleado,fecha_realizado'],
    ['servicios_realizados','idx_sr_dueno_fecha','id_propietario,fecha_realizado'],
    ['servicios_realizados','idx_sr_area_fecha','area_financiera,fecha_realizado'],
    ['negocio_operaciones','idx_op_tipo_fecha','tipo,anulada,fecha'],
    ['negocio_pagos','idx_pago_fecha_operacion','fecha,id_operacion'],
    ['negocio_pagos','idx_pago_operacion_fecha','id_operacion,fecha,id'],
  ]){
    const [indices]=await conn.query('SHOW INDEX FROM ??',[table]);
    if(!indices.some(i=>i.Key_name===name))await conn.query(`ALTER TABLE \`${table}\` ADD INDEX \`${name}\` (${columns})`);
  }
}
