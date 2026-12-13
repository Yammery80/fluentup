import { useState } from "react";
import BooksPage from "./BooksPage";
import BookOrdersAdmin from "./BookOrdersAdmin";

export default function BooksHub() {
  const [t, setT] = useState(0);
  return (<div className="space-y-4"><div className="flex gap-1 border-b">{["Catálogo", "Pedidos"].map((x, i) => <button key={x} onClick={() => setT(i)} className={`px-3 py-2 text-sm ${t === i ? "border-b-2 border-gold font-semibold text-brand" : "text-slate-500"}`}>{x}</button>)}</div>{t === 0 ? <BooksPage /> : <BookOrdersAdmin />}</div>);
}
