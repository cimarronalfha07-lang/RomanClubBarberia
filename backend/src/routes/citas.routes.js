import { rateLimit } from "express-rate-limit";
import { Router } from "express";
import * as ctrl from "../controllers/citas.controller.js";
import { authRequired } from "../middlewares/auth.middleware.js";

const router = Router();

// Público: cliente sin login
router.get("/disponibilidad", ctrl.disponibilidad);
const limitarReservas = rateLimit({
  windowMs: 15 * 60_000,
  limit: 20,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: {
    ok: false,
    message:
      "Demasiados intentos de reserva. Espera 15 minutos e intenta de nuevo.",
  },
});
router.post("/public", limitarReservas, ctrl.crearPublic);

// Privadas
router.get("/productos-venta", authRequired, ctrl.productosVenta);
router.get("/", authRequired, ctrl.listar); // Propias por defecto; ADMIN puede consultar por empleado.
router.get("/:id", authRequired, ctrl.obtener);
router.get("/:id/cobro", authRequired, ctrl.obtenerCobro);
router.put("/:id/cobro", authRequired, ctrl.editarCobro);
router.post("/", authRequired, ctrl.crear); // creación manual
router.put("/:id", authRequired, ctrl.actualizar);
router.put("/:id/cancelar", authRequired, ctrl.cancelar);
router.put("/:id/completar", authRequired, ctrl.completar); // ADMIN o EMPLEADO con permiso
router.delete("/:id", authRequired, ctrl.eliminar);

export default router;
