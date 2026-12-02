import { randomUUID } from "node:crypto";
import helmet from "helmet";
import { rateLimit } from "express-rate-limit";
import { ApiError } from "./utils/ApiError.js";
import { leerCookie } from "./utils/jwt.js";
import { imageVariant } from "./middlewares/image-variants.middleware.js";
import express from "express";
import cors from "cors";
import morgan from "morgan";
import { uploadsPath } from './config/almacenamiento.js';
import { servirFrontend } from './middlewares/frontend.middleware.js';
import { pool } from './config/db.js';
import routes from "./routes/index.js";
import { avisarTrasMutacion } from './services/tiempo-real.service.js';
import { notFound, errorHandler } from "./middlewares/error.middleware.js";
import {servirMarcaPublica} from './services/marca-publica.service.js';

const app = express();
app.disable("x-powered-by");
app.use((req, res, next) => {
  req.id = randomUUID();
  res.set("X-Request-ID", req.id);
  next();
});
// Set only when the deployment proxy topology is known (never trust all proxies).
if (process.env.TRUST_PROXY_HOPS)
  app.set("trust proxy", Number(process.env.TRUST_PROXY_HOPS));
app.use(helmet({
  crossOriginResourcePolicy:{policy:'cross-origin'},
  contentSecurityPolicy:{directives:{
    'img-src':["'self'",'data:','blob:','https:'],
    'frame-src':["'self'",'https://maps.google.com','https://www.google.com'],
    'object-src':["'none'"],
    'upgrade-insecure-requests':process.env.NODE_ENV==='production'?[]:null,
  }},
}));

// ---- CORS ----
// FRONTEND_URL admite varias URLs separadas por coma. Ej:
//   FRONTEND_URL=https://roman-club.vercel.app,https://www.romanclub.com
const allowedOrigins = (process.env.FRONTEND_URL || "")
  .split(",")
  .map((o) => o.trim().replace(/\/$/, "")) // sin espacios ni "/" final
  .filter(Boolean);

const corsOptions = {
  origin(origin, cb) {
    if (!origin) return cb(null, true);
    const clean = origin.replace(/\/$/, "");
    if (allowedOrigins.includes(clean)) {
      return cb(null, true);
    }
    return cb(new ApiError(403, "Origen no permitido."));
  },
  credentials: true,
};

app.use(cors(corsOptions));
app.use('/api/auth',(_req,res,next)=>{res.set('Cache-Control','private, no-store');next();});
// Cookie requests require an explicit matching Origin on every state-changing route.
// Bearer API clients do not use ambient browser cookies.
app.use("/api", (req, _res, next) => {
  if (
    !["GET", "HEAD", "OPTIONS"].includes(req.method) &&
    (leerCookie(req) || leerCookie(req, "rcb_refresh"))
  ) {
    const origin = (req.headers.origin || "").replace(/\/$/, "");
    if (!origin || !allowedOrigins.includes(origin))
      return next(new ApiError(403, "Origen no permitido. Recarga la página."));
  }
  next();
});
app.use(
  "/api/auth",
  rateLimit({
    windowMs: 15 * 60_000,
    limit: 100,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: { ok: false, message: "Demasiados intentos. Espera 15 minutos." },
  }),
);
app.use(
  "/api",
  rateLimit({
    windowMs: 60_000,
    limit: 300,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: {
      ok: false,
      message: "Demasiadas solicitudes. Espera un momento e intenta de nuevo.",
    },
  }),
);
app.use(express.json({ limit: "100kb" }));
app.use(express.urlencoded({ extended: false, limit: "100kb" }));
app.use(morgan(process.env.NODE_ENV==='production'?'short':'dev'));

app.get('/healthz', async (_req,res)=>{
  try{
    await pool.query({sql:'SELECT 1',timeout:3000});
    res.set('Cache-Control','no-store').json({ok:true});
  }catch{
    res.status(503).set('Cache-Control','no-store').json({ok:false});
  }
});

// Archivos subidos (imágenes) servidos estáticamente
app.use("/uploads", imageVariant);
app.use("/uploads", express.static(uploadsPath,{dotfiles:'deny'}));

// Evita que el navegador cachee respuestas de la API (disponibilidad, citas, etc.)
app.use("/api", (_req, res, next) => {
  res.set("Cache-Control", "no-store, no-cache, must-revalidate");
  next();
});

// API
app.use('/api', avisarTrasMutacion);
app.use("/api", routes);

servirMarcaPublica(app);
servirFrontend(app,process.env.FRONTEND_DIST_PATH);

// 404 + errores
app.use(notFound);
app.use(errorHandler);

export default app;
