import { registrarOperacion, numero } from '../services/finanzas.service.js';
import { pool } from '../config/db.js';
import { ApiError, asyncHandler } from '../utils/ApiError.js';
import {areaFinanciera} from '../services/propietarios.service.js';

// ---------- PRODUCTOS ----------

// GET /api/inventario/productos
export const listarProductos = asyncHandler(async (req, res) => {
  const { categoria, activo = '1' } = req.query;
  const where = [];
  const params = [];
  if (categoria) {
    where.push('categoria = ?');
    params.push(categoria);
  }
  if (activo !== undefined) {
    where.push('activo = ?');
    params.push(activo === 'true' || activo === '1' ? 1 : 0);
  }
  const [rows] = await pool.query(
    `SELECT * FROM inventario_productos ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY nombre`,
    params,
  );
  res.json({ ok: true, data: rows });
});

// POST /api/inventario/productos
function validarProducto(b) {
  areaFinanciera(b.area_financiera || (b.categoria==='MANICURISMO'?'MANICURISMO':'BARBERIA'),!['VENTA','AMBOS'].includes(b.destino || 'AMBOS'));
  if (!String(b.nombre || '').trim() || String(b.nombre).length > 150)
    throw new ApiError(400, 'Escribe un nombre de hasta 150 caracteres.');
  if (
    ![
      'BARBERIA',
      'MANICURISMO',
      'LIMPIEZA',
      'HERRAMIENTA',
      'VENTA',
      'OTRO',
    ].includes(b.categoria)
  )
    throw new ApiError(400, 'Categoría inválida.');
  if (
    !['VENTA', 'CONSUMO', 'AMBOS', 'HERRAMIENTA'].includes(b.destino || 'AMBOS')
  )
    throw new ApiError(400, 'Selecciona el uso del producto.');
  if (!String(b.unidad || '').trim() || String(b.unidad).length > 30)
    throw new ApiError(400, 'Escribe la unidad de control.');
  if (!Number.isInteger(Number(b.stock_minimo || 0)))
    throw new ApiError(400, 'El aviso de reposición debe ser una cantidad entera de unidades.');
  for (const k of [
    'stock_minimo',
    'costo_unitario',
    'stock_actual',
    'precio_venta',
  ]) {
    if (
      b[k] != null &&
      (!Number.isFinite(Number(b[k])) ||
        Number(b[k]) < 0 ||
        Number(b[k]) > 99999999)
    )
      throw new ApiError(
        400,
        'Las cantidades y precios deben ser válidos y positivos.',
      );
  }
}
export const crearProducto = asyncHandler(async (req, res) => {
  const b = { ...req.body, unidad: 'unidad', unidades_paquete: 1, presentacion_compra: 'unidad' };
  if (b.destino === 'HERRAMIENTA') b.destino = 'CONSUMO';
  if (!['VENTA', 'AMBOS'].includes(b.destino || 'AMBOS')) b.precio_venta = null;
  validarProducto(b);
  const compra = b.compra;
  if (compra !== undefined && (!compra || typeof compra !== 'object' || Array.isArray(compra)))
    throw new ApiError(400, 'Compra inválida.');
  const cantidad = compra ? numero(compra.cantidad, 'Cantidad de compra') : 0;
  if (!Number.isInteger(cantidad) || (compra && !Number.isInteger(Number(compra.cantidad))))
    throw new ApiError(400, 'La compra debe indicar unidades enteras.');
  if (!compra && !Number.isInteger(Number(b.stock_actual || 0)))
    throw new ApiError(400, 'Las cantidades deben indicar unidades enteras.');
  const c = await pool.getConnection();
  try {
    await c.query('SET TRANSACTION ISOLATION LEVEL READ COMMITTED');
    await c.beginTransaction();
    if (compra) {
      if (!/^[\w-]{8,100}$/.test(compra.clave || '')) throw new ApiError(400, 'Falta la referencia de la compra.');
      const [[prev]] = await c.query('SELECT id_usuario,tipo,detalle FROM negocio_operaciones WHERE clave=?', [compra.clave]);
      if (prev) {
        const detalle = typeof prev.detalle === 'string' ? JSON.parse(prev.detalle) : prev.detalle;
        if (prev.id_usuario !== req.user.id || prev.tipo !== 'COMPRA' || detalle.length !== 1)
          throw new ApiError(409, 'Referencia ya utilizada.');
        await c.commit();
        return res.status(201).json({ ok: true, id: detalle[0].id_producto });
      }
    }
    const [r] = await c.query(
      `INSERT INTO inventario_productos (nombre,categoria,stock_actual,stock_minimo,unidad,costo_unitario,precio_venta,destino,unidades_paquete,presentacion_compra,area_financiera,valor_stock) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
      [b.nombre.trim(), b.categoria, compra ? 0 : b.stock_actual || 0, b.stock_minimo || 0, 'unidad', b.costo_unitario || 0, b.precio_venta ?? null, b.destino || 'AMBOS', 1, 'unidad',b.area_financiera || (b.categoria==='MANICURISMO'?'MANICURISMO':'BARBERIA'),compra?0:Math.round(Number(b.stock_actual || 0)*Number(b.costo_unitario || 0)*100)/100],
    );
    if (cantidad > 0) await registrarOperacion(c, req.user, {
      clave: compra.clave, tipo: 'COMPRA', concepto: 'Compra de ' + b.nombre.trim(),
      items: [{ id_producto: r.insertId, cantidad, precio: b.costo_unitario || 0 }],
      metodo: compra.metodo, pagado: compra.pagado,
    });
    await c.commit();
    res.status(201).json({ ok: true, id: r.insertId });
  } catch (e) {
    await c.rollback();
    if (e.code === 'ER_DUP_ENTRY') throw new ApiError(409, 'La compra ya fue registrada. Actualiza la lista.');
    throw e;
  } finally { c.release(); }
});
export const actualizarProducto = asyncHandler(async (req, res) => {
  const c = await pool.getConnection();
  try {
    await c.beginTransaction();
    const [[p]] = await c.query(
      'SELECT * FROM inventario_productos WHERE id_producto=? FOR UPDATE',
      [req.params.id],
    );
    if (!p) throw new ApiError(404, 'Producto no encontrado.');
    const b = { ...p, ...req.body, unidades_paquete: 1, presentacion_compra: 'unidad' };
    if (b.destino === 'HERRAMIENTA') b.destino = 'CONSUMO';
    if (!['VENTA', 'AMBOS'].includes(b.destino)) b.precio_venta = null;
    validarProducto(b);
    if(b.area_financiera!==p.area_financiera && Number(p.stock_actual)>0)throw new ApiError(409,'El área de un producto con existencias no puede cambiarse; primero debe quedar sin unidades.');
    if (b.unidad !== p.unidad && Number(p.stock_actual) > 0)
      throw new ApiError(
        409,
        'La unidad de un producto con existencias no se puede cambiar.',
      );
    // Average cost changes through purchases; catalog edits cannot rewrite stock valuation.
    await c.query(
      `UPDATE inventario_productos SET nombre=?,categoria=?,descripcion=?,stock_minimo=?,unidad=?,precio_venta=?,proveedor=?,destino=?,unidades_paquete=?,presentacion_compra=?,area_financiera=? WHERE id_producto=?`,
      [
        b.nombre.trim(),
        b.categoria,
        b.descripcion || null,
        b.stock_minimo,
        b.unidad,
        b.precio_venta ?? null,
        b.proveedor || null,
        b.destino,
        b.unidades_paquete || 1,
        b.presentacion_compra || 'paquete',
        b.area_financiera,req.params.id,
      ],
    );
    await c.commit();
    res.json({ ok: true });
  } catch (e) {
    await c.rollback();
    throw e;
  } finally {
    c.release();
  }
});
export const eliminarProducto = asyncHandler(async (req, res) => {
  const c = await pool.getConnection();
  try {
    await c.beginTransaction();
    const [[p]] = await c.query(
      'SELECT stock_actual FROM inventario_productos WHERE id_producto=? AND activo=1 FOR UPDATE',
      [req.params.id],
    );
    if (!p) throw new ApiError(404, 'Producto no encontrado.');
    if (Number(p.stock_actual) !== 0)
      throw new ApiError(
        409,
        'Registra primero la salida o el conteo de sus existencias.',
      );
    await c.query(
      'UPDATE inventario_productos SET activo=0 WHERE id_producto=?',
      [req.params.id],
    );
    await c.commit();
    res.json({
      ok: true,
      message: 'Producto archivado; su historia se conserva.',
    });
  } catch (e) {
    await c.rollback();
    throw e;
  } finally {
    c.release();
  }
});

// ---------- MOVIMIENTOS ----------

// GET /api/inventario/movimientos
export const listarMovimientos = asyncHandler(async (req, res) => {
  const { id_producto } = req.query;
  const where = [];
  const params = [];
  if (id_producto) {
    where.push('m.id_producto = ?');
    params.push(id_producto);
  }
  if (req.user.rol !== 'ADMIN') {
    where.push('m.id_usuario = ?');
    params.push(req.user.id);
  }
  const [rows] = await pool.query(
    `
    SELECT m.*, p.nombre AS producto_nombre, p.unidad, u.nombre AS usuario_nombre
    FROM inventario_movimientos m
    JOIN inventario_productos p ON p.id_producto = m.id_producto
    LEFT JOIN usuarios u ON u.id_usuario = m.id_usuario
    ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
    ORDER BY m.fecha_movimiento DESC
    LIMIT 300
  `,
    params,
  );
  res.json({ ok: true, data: rows });
});

// POST /api/inventario/movimientos - actualiza stock según el tipo
export const crearMovimiento = asyncHandler(async (_req, _res) => {
  throw new ApiError(
    400,
    'Registra la compra, venta, consumo o conteo desde Productos o Caja para conservar también sus valores.',
  );
});

// GET /api/inventario/alertas - productos con stock <= mínimo
export const alertas = asyncHandler(async (_req, res) => {
  const [rows] = await pool.query(`
    SELECT id_producto, nombre, categoria, stock_actual, stock_minimo, unidad
    FROM inventario_productos
    WHERE activo = 1 AND stock_actual <= stock_minimo
    ORDER BY (stock_minimo - stock_actual) DESC
  `);
  res.json({ ok: true, data: rows });
});
