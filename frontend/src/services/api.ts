import axios, { type InternalAxiosRequestConfig } from "axios";

// Origen del backend.
//  - DEV: vacío -> usa el proxy de Vite (/api -> :4000).
//  - PROD (Vercel): VITE_API_URL = https://tu-backend.up.railway.app
export const API_ORIGIN = (import.meta.env.VITE_API_URL || "").replace(
  /\/$/,
  "",
);

// Cliente Axios central.
export const api = axios.create({
  baseURL: `${API_ORIGIN}/api`,
  withCredentials: true,
});

// Renew only once for concurrent requests, then retry after authentication.
// This client has no interceptors, so a rejected refresh cannot recurse.
const renewalApi = axios.create({
  baseURL: `${API_ORIGIN}/api`,
  withCredentials: true,
});
let renewing: Promise<unknown> | null = null;
function volverAlIngreso() {
  localStorage.removeItem("rcb_token");
  localStorage.removeItem("rcb_user");
  if (
    location.pathname.startsWith("/admin") &&
    !location.pathname.includes("/login")
  )
    location.href = "/admin/login";
}
api.interceptors.response.use(
  (res) => res,
  async (error) => {
    const config = error.config as
      (InternalAxiosRequestConfig & { _sessionRetry?: boolean }) | undefined;
    const path = config?.url || "";
    const canRenew =
      !path.startsWith("/auth/") ||
      ["/auth/me", "/auth/recordar", "/auth/logout"].includes(path);
    if (
      error.response?.status === 401 &&
      config &&
      !config._sessionRetry &&
      canRenew
    ) {
      config._sessionRetry = true;
      try {
        if (!renewing)
          renewing = renewalApi.post("/auth/refresh").finally(() => {
            renewing = null;
          });
        await renewing;
        return api.request(config);
      } catch (renewError) {
        // Connection errors do not erase remembered credentials.
        if (
          axios.isAxiosError(renewError) &&
          renewError.response?.status === 401
        )
          volverAlIngreso();
        return Promise.reject(renewError);
      }
    }
    if (error.response?.status === 401 && canRenew) volverAlIngreso();
    return Promise.reject(error);
  },
);

// Extrae un mensaje de error legible de una respuesta de Axios
export function getApiError(
  err: unknown,
  fallback = "Ocurrió un error",
): string {
  if (axios.isAxiosError(err)) {
    return err.response?.data?.message || err.message || fallback;
  }
  return fallback;
}
