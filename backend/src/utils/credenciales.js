import { ApiError } from "./ApiError.js";
const PASSWORD_RULE =
  "Usa entre 8 y 64 caracteres, con mayúscula, minúscula, número y símbolo; sin espacios.";
export function passwordSegura(value) {
  return (
    typeof value === "string" &&
    value.length >= 8 &&
    value.length <= 64 &&
    Buffer.byteLength(value, "utf8") <= 72 &&
    /[A-ZÁÉÍÓÚÜÑ]/.test(value) &&
    /[a-záéíóúüñ]/.test(value) &&
    /[0-9]/.test(value) &&
    /[^\p{L}\p{N}\s]/u.test(value) &&
    !/\s/.test(value)
  );
}
export function validarPassword(value) {
  if (!passwordSegura(value)) throw new ApiError(400, PASSWORD_RULE);
}
export function normalizarEmail(value) {
  if (typeof value !== "string")
    throw new ApiError(400, "Escribe un correo válido.");
  const email = value.trim().toLowerCase();
  if (
    email.length > 254 ||
    !/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/i.test(
      email,
    )
  )
    throw new ApiError(400, "Escribe un correo válido.");
  return email;
}
