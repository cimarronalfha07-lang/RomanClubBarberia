import { Router } from "express";
import {
  login,
  me,
  recuperar,
  verificarLogin,
  verificarRecuperacion,
  cambiarRecuperada,
  logout,
  refresh,
  recordar,
} from "../controllers/auth.controller.js";
import { authRequired } from "../middlewares/auth.middleware.js";

const router = Router();

router.post("/login", login);
router.post("/login/verificar", verificarLogin);
router.post("/recuperar", recuperar);
router.post("/recuperar/verificar", verificarRecuperacion);
router.post("/recuperar/cambiar", cambiarRecuperada);
router.post("/refresh", refresh);
router.post("/recordar", authRequired, recordar);
router.post("/logout", authRequired, logout);
router.get("/me", authRequired, me);

export default router;
