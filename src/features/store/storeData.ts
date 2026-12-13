import { collection, getDocs, query, where } from "firebase/firestore";
import { db } from "../../lib/firebase";

// Tienda en línea · catálogo. El id del documento es la dirección (slug) del libro: /tienda/<id>.
export const CATEGORIES = [
  { id: "abecedario", label: "Abecedario" }, { id: "vocabulario", label: "Vocabulario" }, { id: "gramatica", label: "Gramática" },
  { id: "phonics", label: "Phonics" }, { id: "sight-words", label: "Sight Words" }, { id: "comprension", label: "Comprensión lectora" },
  { id: "crucigramas", label: "Crucigramas" }, { id: "recortables", label: "Actividades recortables" }, { id: "colorear", label: "Libros para colorear" },
  { id: "computacion", label: "Computación" }, { id: "docentes", label: "Material para docentes" }, { id: "paquetes", label: "Paquetes educativos" },
] as const;
export type CategoryId = typeof CATEGORIES[number]["id"];
export const catLabel = (id: string) => CATEGORIES.find(c => c.id === id)?.label ?? id;

export const LEVEL_ORDER = ["Pre-A1", "A1", "A2", "B1", "B2"];
export const LEVELS = ["Pre-A1", "Pre-A1 a A1", "A1", "A2", "B1", "B2"];
/** "Pre-A1 a A1" cubre ambos niveles; sirve para que el filtro por nivel no deje fuera a los libros mixtos. */
export function levelMatches(level: string, pick: string) {
  const [a, b] = level.split(" a "); const i = Math.max(LEVEL_ORDER.indexOf(a), 0); const j = b ? Math.max(LEVEL_ORDER.indexOf(b), i) : i; const k = LEVEL_ORDER.indexOf(pick);
  return k >= i && k <= j;
}
export const ageText = (p: { ageMin: number; ageMax: number }) => `${p.ageMin} a ${p.ageMax} años`;

export interface Product {
  id: string; title: string; description: string; category: CategoryId; level: string; ageMin: number; ageMax: number; pages: number; samplePages: number;
  priceCents: number; badge: string; coverUrl: string; sampleUrl: string; hasFile: boolean; featured: boolean; active: boolean;
}
export const slugify = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);

// El catálogo es pequeño: se lee una vez por visita y se reutiliza entre /tienda y cada libro (ahorra lecturas de Firestore).
let cache: Product[] | null = null;
export async function fetchActiveProducts(force = false): Promise<Product[]> {
  if (cache && !force) return cache;
  const s = await getDocs(query(collection(db, "storeProducts"), where("active", "==", true)));
  cache = s.docs.map(d => ({ ...d.data(), id: d.id }) as Product);
  return cache;
}
export const clearProductsCache = () => { cache = null; };

type Seed = Omit<Product, "coverUrl" | "sampleUrl" | "hasFile" | "active" | "featured"> & { featured?: boolean };
// Fichas iniciales (borradores). Los precios son los recomendados: se pueden editar en el panel.
export const SEED_PRODUCTS: Seed[] = [
  { id: "my-first-animals", title: "My First Animals – Mis primeros animales en inglés", category: "colorear", level: "Pre-A1", ageMin: 3, ageMax: 6, pages: 13, samplePages: 2, priceCents: 0, badge: "Gratis",
    description: "Descubre 12 animales mientras coloreas y aprendes sus nombres en inglés. Una divertida manera de ampliar el vocabulario, practicar la pronunciación y estimular la creatividad." },
  { id: "color-and-say", title: "Color and Say – Mis primeras palabras en inglés", category: "colorear", level: "Pre-A1", ageMin: 4, ageMax: 8, pages: 50, samplePages: 4, priceCents: 5900, badge: "",
    description: "Aprende inglés con 48 actividades para colorear. Explora animales, partes del cuerpo, ropa y vocabulario cotidiano mientras desarrollas tu creatividad y practicas nuevas palabras." },
  { id: "bilingual-english-starter-pack", title: "Bilingual English Starter Pack – Mi primer paquete de inglés", category: "vocabulario", level: "Pre-A1 a A1", ageMin: 4, ageMax: 9, pages: 105, samplePages: 8, priceCents: 11900, badge: "Paquete especial · 4 en 1", featured: true,
    description: "¡Cuatro materiales educativos en un solo paquete! Aprende tus primeras palabras, números, colores, figuras, abecedario y 20 verbos de acción con actividades bilingües e interactivas en papel." },
  { id: "color-cut-and-paste", title: "Color, Cut and Paste – Colorea, recorta y pega en inglés", category: "recortables", level: "Pre-A1", ageMin: 4, ageMax: 8, pages: 13, samplePages: 2, priceCents: 3500, badge: "",
    description: "Construye seis escenarios mientras aprendes nuevas palabras en inglés. Colorea, recorta y pega cada elemento en su lugar para practicar vocabulario y desarrollar la motricidad fina. Con supervisión de un adulto." },
  { id: "count-color-and-find", title: "Count, Color and Find – Números, colores y figuras en inglés", category: "vocabulario", level: "Pre-A1", ageMin: 4, ageMax: 7, pages: 37, samplePages: 3, priceCents: 4900, badge: "",
    description: "Aprende los números del 1 al 20, ocho colores y seis figuras geométricas en inglés. Diviértete contando, coloreando y encontrando elementos mientras amplías tu vocabulario." },
  { id: "my-first-english-crosswords", title: "My First English Crosswords – 26 crucigramas bilingües", category: "crucigramas", level: "A1", ageMin: 7, ageMax: 12, pages: 30, samplePages: 2, priceCents: 5900, badge: "",
    description: "Pon a prueba tu inglés con 26 crucigramas temáticos. Descubre las palabras utilizando pistas en español y escribe las respuestas en inglés. Incluye banco de palabras y soluciones." },
  { id: "my-first-25-sight-words", title: "My First 25 Sight Words – Mis primeras 25 palabras frecuentes en inglés", category: "sight-words", level: "Pre-A1 a A1", ageMin: 5, ageMax: 8, pages: 13, samplePages: 2, priceCents: 3500, badge: "",
    description: "Practica la lectura y escritura de 25 palabras frecuentes en inglés mediante cinco bloques de actividades. Incluye ejercicios de reconocimiento, lectura, escritura, repaso y respuestas." },
  { id: "trace-and-color", title: "Trace and Color – Aprende el abecedario en inglés", category: "abecedario", level: "Pre-A1", ageMin: 3, ageMax: 7, pages: 27, samplePages: 3, priceCents: 3900, badge: "",
    description: "Descubre las 26 letras del abecedario en inglés con ejercicios de trazado, palabras bilingües y dibujos para colorear. Ideal para comenzar a practicar la escritura y el reconocimiento de letras." },
];
