import { ApiError } from "../utils/ApiError.js";

// 404 para rutas no encontradas
export function notFound(req, _res, next) {
  next(
    new ApiError(404, `Ruta no encontrada: ${req.method} ${req.originalUrl}`),
  );
}

// Manejador centralizado de errores
export function errorHandler(err, req, res, _next) {
  // Errores conocidos de MySQL más comunes
  if (err.code === "ER_DUP_ENTRY") {
    return res
      .status(409)
      .json({ ok: false, message: "Ya existe un registro con esos datos." });
  }
  if (err.code === "LIMIT_FILE_SIZE") {
    return res
      .status(400)
      .json({ ok: false, message: "La imagen supera el tamaño máximo (5MB)." });
  }

  if (err instanceof SyntaxError && err.type === "entity.parse.failed")
    return res
      .status(400)
      .json({ ok: false, message: "El cuerpo de la solicitud no es válido." });
  if (err.type === "entity.too.large")
    return res
      .status(413)
      .json({ ok: false, message: "La solicitud supera el tamaño permitido." });
  if (typeof err.code === "string" && err.code.startsWith("LIMIT_"))
    return res
      .status(400)
      .json({
        ok: false,
        message:
          "Revisa la cantidad y el tamaño de los archivos o campos enviados.",
      });
  const status = err.statusCode || 500;
  const message = err.isOperational
    ? err.message
    : "Error interno del servidor.";

  if (status >= 500) {
    console.error("Error API", {
      requestId: req.id,
      tipo: err.name,
      codigo: err.code || "INTERNAL",
      status,
    });
  }

  res.status(status).json({ ok: false, message });
}
