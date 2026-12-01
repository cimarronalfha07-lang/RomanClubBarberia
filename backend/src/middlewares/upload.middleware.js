import multer from "multer";
import path from "node:path";
import { mkdir, writeFile, unlink } from "node:fs/promises";
import { uploadsPath } from '../config/almacenamiento.js';
import { randomUUID } from "node:crypto";
import sharp from "sharp";
import { rateLimit, ipKeyGenerator } from "express-rate-limit";
import { ApiError } from "../utils/ApiError.js";

const root = uploadsPath;
const formats = new Map([
  ["image/jpeg", "jpeg"],
  ["image/jpg", "jpeg"],
  ["image/png", "png"],
  ["image/webp", "webp"],
  ["image/gif", "gif"],
]);
const limitarSubidas = rateLimit({
  windowMs: 15 * 60_000,
  limit: 40,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  keyGenerator: (req) =>
    req.user ? "user:" + req.user.id : ipKeyGenerator(req.ip),
  message: { ok: false, message: "Demasiadas subidas. Espera 15 minutos." },
});

// Decode and rewrite before placing anything in the public directory. The MIME
// header and original filename are user input and cannot establish image safety.
export function uploadImage(sub = "gallery") {
  if (!/^[a-z][a-z0-9-]{0,39}$/.test(sub))
    throw new Error("Carpeta de imágenes inválida.");
  const directory = path.resolve(root, sub);
  if (!directory.startsWith(root + path.sep))
    throw new Error("Carpeta de imágenes inválida.");
  const uploader = multer({
    storage: multer.memoryStorage(),
    fileFilter: (_req, file, cb) =>
      formats.has(file.mimetype)
        ? cb(null, true)
        : cb(
            new ApiError(
              400,
              "Solo se permiten imágenes (jpg, png, webp, gif).",
            ),
          ),
    limits: {
      fileSize: 5 * 1024 * 1024,
      files: 1,
      fields: 40,
      fieldSize: 100 * 1024,
      parts: 41,
    },
  });
  return {
    single(field) {
      const parse = uploader.single(field);
      return (req, res, next) =>
        limitarSubidas(req, res, () =>
          parse(req, res, async (err) => {
            if (err) return next(err);
            if (!req.file) return next();
            let saved;
            try {
              const image = sharp(req.file.buffer, {
                animated: true,
                limitInputPixels: 20_000_000,
                failOn: "warning",
              });
              const metadata = await image.metadata();
              const pages = metadata.pages || 1;
              if (
                metadata.format !== formats.get(req.file.mimetype) ||
                pages > 100 ||
                !metadata.width ||
                !metadata.height ||
                metadata.width * metadata.height > 20_000_000
              )
                throw new ApiError(
                  400,
                  "El contenido del archivo no corresponde a una imagen permitida.",
                );
              const buffer = await image
                .rotate()
                .resize({
                  width: 2400,
                  height: 2400,
                  fit: "inside",
                  withoutEnlargement: true,
                })
                .webp({ quality: 85 })
                .toBuffer();
              if (buffer.length > 10 * 1024 * 1024)
                throw new ApiError(
                  400,
                  "La imagen procesada supera el tamaño permitido.",
                );
              await mkdir(directory, { recursive: true });
              const filename = randomUUID() + ".webp";
              saved = path.join(directory, filename);
              await writeFile(saved, buffer, { flag: "wx" });
              req.file = {
                ...req.file,
                filename,
                path: saved,
                destination: directory,
                mimetype: "image/webp",
                size: buffer.length,
              };
              delete req.file.buffer;
              const output = saved;
              // Rejected forms must not leave uploaded files behind.
              res.once("finish", () => {
                if (res.statusCode >= 400) void unlink(output).catch(() => {});
              });
              next();
            } catch (e) {
              if (saved) await unlink(saved).catch(() => {});
              if (e.statusCode) return next(e);
              return next(
                new ApiError(
                  400,
                  "No se pudo leer la imagen. Usa un archivo JPG, PNG, WebP o GIF válido.",
                ),
              );
            }
          }),
        );
    },
  };
}
