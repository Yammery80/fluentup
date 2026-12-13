export interface Pt { label: string; value: number }
const W = 340, H = 130, P = 28;
export const short = (cents: number) => "$" + Math.round(cents / 100).toLocaleString("es-MX");

export function BarChart({ data, fmt = (n: number) => String(n), title }: { data: Pt[]; fmt?: (n: number) => string; title: string }) {
  const max = Math.max(1, ...data.map(d => d.value)), bw = (W - P) / Math.max(1, data.length);
  return (<figure><figcaption className="mb-1 text-sm font-semibold text-brand">{title}</figcaption>
    {data.every(d => d.value === 0) ? <p className="text-sm text-slate-500">Sin datos todavía.</p> :
      <svg viewBox={`0 0 ${W} ${H + 26}`} className="w-full" role="img" aria-label={title}>{data.map((d, i) => { const h = (d.value / max) * (H - 14), x = P + i * bw + 4;
        return <g key={i}><rect x={x} y={H - h} width={Math.max(4, bw - 8)} height={h} rx="6" fill="#032566" /><text x={x + (bw - 8) / 2} y={H - h - 3} textAnchor="middle" fontSize="8" fill="#334155">{fmt(d.value)}</text>
          <text x={x + (bw - 8) / 2} y={H + 14} textAnchor="middle" fontSize="8" fill="#64748b">{d.label.slice(0, 9)}</text></g>; })}</svg>}</figure>);
}
export function LineChart({ data, fmt = (n: number) => String(n), title }: { data: Pt[]; fmt?: (n: number) => string; title: string }) {
  const max = Math.max(1, ...data.map(d => d.value)), step = data.length > 1 ? (W - P - 10) / (data.length - 1) : 0, pts = data.map((d, i) => [P + i * step, H - (d.value / max) * (H - 14)]);
  return (<figure><figcaption className="mb-1 text-sm font-semibold text-brand">{title}</figcaption>
    {data.length === 0 || data.every(d => d.value === 0) ? <p className="text-sm text-slate-500">Sin datos todavía.</p> :
      <svg viewBox={`0 0 ${W} ${H + 26}`} className="w-full" role="img" aria-label={title}><polyline fill="none" stroke="#D4AF37" strokeWidth="2.5" points={pts.map(p => p.join(",")).join(" ")} />
        {pts.map(([x, y], i) => <g key={i}><circle cx={x} cy={y} r="3.5" fill="#032566" /><text x={x} y={y - 7} textAnchor="middle" fontSize="8" fill="#334155">{fmt(data[i].value)}</text><text x={x} y={H + 14} textAnchor="middle" fontSize="8" fill="#64748b">{data[i].label}</text></g>)}</svg>}</figure>);
}
