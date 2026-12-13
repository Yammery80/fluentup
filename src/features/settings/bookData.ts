export type OrderStatus = "pendiente_pago" | "pagado" | "entregado" | "cancelado";
export const ORDER_STATUS: Record<OrderStatus, string> = { pendiente_pago: "Pendiente de pago", pagado: "Pagado", entregado: "Entregado", cancelado: "Cancelado" };
export interface BookOrder { id: string; folio: string; title: string; priceCents: number; studentName: string; buyerName: string; creditUsedCents: number; payCents: number; payMethod: "bbva" | "paypal" | null; status: OrderStatus; reference?: string; createdAt?: { toMillis(): number } }
