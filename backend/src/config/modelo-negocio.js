// Commission sharing is the business model; keep the previous mode explicit.
export const usaAlquilerSillas = () => process.env.MODELO_NEGOCIO === 'ALQUILER_SILLAS';
