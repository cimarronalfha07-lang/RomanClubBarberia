import { Router } from "express";
import * as ctrl from "../controllers/clientes.controller.js";
import { authRequired } from "../middlewares/auth.middleware.js";

const router = Router();

router.post("/public/autocompletar", ctrl.autocompletarPublic);

// Shared client directory; appointment history remains scoped to its professional.
router.get("/", authRequired, ctrl.listar);
router.get("/:id", authRequired, ctrl.obtener);
router.post("/", authRequired, ctrl.crear);
router.put("/:id", authRequired, ctrl.actualizar);
router.delete("/:id", authRequired, ctrl.eliminar);

export default router;
