import { useEffect, useState } from "react";
import { doc, onSnapshot } from "firebase/firestore";
import { db } from "../../lib/firebase";

export interface Site {
  heroTitle: string; heroSubtitle: string; about: string; englishIntro: string; englishPoints: string[]; computingIntro: string;
  computingCourses: { name: string; text: string }[]; benefits: { title: string; text: string }[]; faq: { q: string; a: string }[]; pricingNote: string;
}
// Contenido inicial: solo datos que ya definió la academia. La directora o el administrador lo editan en «Página Pública».
export const DEFAULT_SITE: Site = {
  heroTitle: "Aprende inglés y computación con seguimiento real",
  heroSubtitle: "Clases de 1 hora, dos veces por semana, con evaluación mensual y reportes para los padres.",
  about: "Fluent Up Academy es una academia de inglés y computación. Acompañamos a cada alumno con seguimiento individual, material didáctico y un reporte mensual para su familia.",
  englishIntro: "Programa anual de 12 meses dividido en niveles, con 2 clases de 1 hora a la semana.",
  englishPoints: ["Programa anual por niveles", "Clases de cultura estadounidense", "Evaluación mensual: examen escrito y oral", "Material didáctico", "Seguimiento individual", "Reporte mensual para padres", "Actividades prácticas"],
  computingIntro: "Cursos para usar la computadora y las herramientas digitales con confianza.",
  computingCourses: [
    { name: "Computación básica", text: "Primeros pasos para usar la computadora." }, { name: "Microsoft Word", text: "Documentos y textos." }, { name: "Microsoft Excel", text: "Hojas de cálculo." },
    { name: "PowerPoint", text: "Presentaciones." }, { name: "Inteligencia artificial", text: "Uso responsable de herramientas de IA." }, { name: "Herramientas digitales", text: "Recursos en línea para estudiar y trabajar." }, { name: "Seguridad en internet", text: "Cómo navegar de forma segura." }],
  benefits: [
    { title: "Seguimiento individual", text: "Cada alumno tiene su expediente y retroalimentación." }, { title: "Reporte mensual", text: "Las familias reciben un reporte con asistencia y calificaciones." },
    { title: "Evaluación mensual", text: "Un examen escrito y uno oral cada mes." }, { title: "Clases prácticas", text: "Actividades para practicar lo aprendido." }],
  faq: [
    { q: "¿Cuántas clases son por semana?", a: "Dos clases de 1 hora por semana." }, { q: "¿Cuánto dura el programa de inglés?", a: "El programa es anual: 12 meses." },
    { q: "¿Cómo es cada mes?", a: "Cada mes tiene 4 semanas: dos de clases normales, una cultural y una de evaluación." }, { q: "¿Cómo sabré cómo va mi hijo?", a: "Recibirás un reporte mensual y podrás consultar calificaciones y asistencia en la plataforma." },
    { q: "¿Cómo me inscribo?", a: "Escríbenos por WhatsApp desde esta página y te damos la información." }],
  pricingNote: "Escríbenos por WhatsApp para confirmar inscripciones, horarios y precios vigentes.",
};
export function useSite() {
  const [site, setSite] = useState<Site>(DEFAULT_SITE);
  useEffect(() => onSnapshot(doc(db, "academySettings", "site"), s => setSite({ ...DEFAULT_SITE, ...(s.data() as Partial<Site> | undefined) }), () => setSite(DEFAULT_SITE)), []);
  return site;
}
