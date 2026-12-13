// Todo el dinero se guarda en centavos enteros (MXN).
export const pesosToCents = (p: number) => Math.round(p * 100);
export const formatMXN = (cents: number) =>
  new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" }).format(cents / 100);
export const formatDate = (d: Date | number) =>
  new Intl.DateTimeFormat("es-MX", { day: "2-digit", month: "2-digit", year: "numeric" }).format(d);
