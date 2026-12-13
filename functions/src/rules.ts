// Reglas de distribución predeterminadas (hoja «Distribución de empresa» del contador).
// S = entre semana ($150 por clase), F = fin de semana ($125 por clase). En la hoja impresa las letras S/F venían intercambiadas; aquí ya están corregidas.
// El pago al maestro sale de la línea «Maestros» ($25 por alumno y por clase, ambas modalidades).
// El administrador puede cambiarlas desde Finanzas; cada cambio crea una versión nueva y las anteriores no se tocan.
export type Mod = "S" | "F";
export interface RuleItem { key: string; label: string; kind: "perClass"; cents: Record<Mod, number>; beneficiary?: string }
export interface FinRules { version: number; classPriceCents: Record<Mod, number>; items: RuleItem[] }

const it = (key: string, label: string, s: number, f: number, beneficiary?: string): RuleItem =>
  ({ key, label, kind: "perClass", cents: { S: s * 100, F: f * 100 }, ...(beneficiary ? { beneficiary } : {}) });

export const DEFAULT_RULES: FinRules = {
  version: 0,
  classPriceCents: { S: 15000, F: 12500 },
  items: [
    it("impresiones", "Impresiones", 10, 10), it("renta", "Renta", 15, 10), it("administradora", "Administradora", 10, 10),
    it("maestros", "Maestros", 25, 25), it("contador", "Contador", 15, 10), it("material_aula", "Material aula (establecimiento Fluent Up)", 25, 20),
    it("inversores", "Inversores", 5, 5), it("admin_dinero", "Administración de dinero", 15, 10), it("directora", "Dirección de academia", 10, 10, "Meribeth"),
    it("marketing", "Marketing academia", 10, 5), it("graduacion", "Graduación", 5, 5), it("fondo_crecimiento", "Fondo de crecimiento", 5, 5),
  ],
};
// Días de la semana (0 = domingo) que cuentan para cada tipo de clase. Una reposición debe caer en un día del mismo tipo que la clase original.
export const TYPE_DAYS: Record<Mod, number[]> = { S: [1, 2, 3, 4], F: [5, 6, 0] };
export const sumItems = (r: Pick<FinRules, "items">, m: Mod) => r.items.reduce((a, i) => a + i.cents[m], 0);
