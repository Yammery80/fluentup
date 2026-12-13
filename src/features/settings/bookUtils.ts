// Utilidades del catálogo de libros.
/** Convierte un enlace de Google Drive (compartido como «cualquier persona con el enlace») en una URL de imagen que sí se puede mostrar. Otros enlaces https se usan tal cual. */
export function coverSrc(url?: string): string {
  if (!url) return "";
  const m = url.match(/drive\.google\.com\/(?:file\/d\/|open\?id=|uc\?(?:export=\w+&)?id=)([\w-]+)/);
  return m ? `https://drive.google.com/thumbnail?id=${m[1]}&sz=w800` : url;
}
/** Deja solo los dígitos (lada de país incluida), el formato que pide wa.me. */
export const cleanWa = (s: string) => s.replace(/\D/g, "");
export const isHttps = (s: string) => /^https:\/\/\S+$/i.test(s);
