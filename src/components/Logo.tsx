import { useSettings } from "../features/settings/useSettings";
/** variant="light": texto dorado sobre fondo azul. variant="dark": texto azul sobre fondo claro. */
export default function Logo({ className = "", variant = "light", size = "md" }: { className?: string; variant?: "light" | "dark"; size?: "md" | "lg" }) {
  const s = useSettings();
  const box = size === "lg" ? "h-14 w-14" : "h-10 w-10";
  return (
    <div className={`flex items-center gap-3 ${className}`}>
      {s.logoUrl && <img src={s.logoUrl} alt="" className={`${box} shrink-0 rounded-full bg-white object-contain ring-2 ring-gold/70`} />}
      <span className={`font-display font-semibold leading-tight ${size === "lg" ? "text-2xl" : "text-lg"} ${variant === "light" ? "text-gold" : "text-brand"}`}>{s.academyName}</span>
    </div>
  );
}
