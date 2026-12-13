import { FormEvent, useEffect, useState } from "react";
import { collection, doc, getCountFromServer, getDoc, getDocs, orderBy, query, serverTimestamp, setDoc, where } from "firebase/firestore";
import { db } from "../../lib/firebase";
import { sendAnnouncementFn, errText } from "../../lib/api";
import { useAuth } from "../auth/AuthContext";
import { Group, list } from "../academic/data";

interface A { id: string; title: string; content: string; senderName: string; target: string; recipientCount: number; createdAt?: { toDate(): Date } }
const TARGET: Record<string, string> = { maestros: "Todos los maestros", alumnos: "Todos los alumnos", padres: "Todos los padres", grupo: "Un grupo" };
const fmt = (a: A) => a.createdAt ? new Intl.DateTimeFormat("es-MX", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }).format(a.createdAt.toDate()) : "…";

export default function ComunicadosPage() {
  const { role, user } = useAuth(); const staff = role === "admin" || role === "directora"; const canSend = staff || role === "maestro";
  const [inbox, setInbox] = useState<A[]>([]); const [sent, setSent] = useState<A[]>([]); const [groups, setGroups] = useState<Group[]>([]); const [read, setRead] = useState<Set<string>>(new Set());
  const [openId, setOpenId] = useState(""); const [stat, setStat] = useState<Record<string, number>>({}); const [err, setErr] = useState(""); const [ok, setOk] = useState(""); const [busy, setBusy] = useState(false);
  const [f, setF] = useState({ title: "", content: "", target: staff ? "padres" : "grupo", groupId: "" });

  const load = async () => {
    try {
      const mk = (s: { docs: { id: string; data(): object }[] }) => s.docs.map(d => ({ id: d.id, ...d.data() }) as A);
      const i = mk(await getDocs(query(collection(db, "announcements"), where("recipientUids", "array-contains", user!.uid), orderBy("createdAt", "desc"))));
      setInbox(i); setRead(new Set((await Promise.all(i.map(async a => (await getDoc(doc(db, "announcements", a.id, "reads", user!.uid))).exists() ? a.id : ""))).filter(Boolean)));
      if (canSend) setSent(mk(await getDocs(query(collection(db, "announcements"), where("senderId", "==", user!.uid), orderBy("createdAt", "desc")))));
    } catch { setErr("No se pudieron cargar los comunicados."); }
  };
  useEffect(() => { load(); if (canSend) list<Group>("groups").then(g => setGroups(role === "maestro" ? g.filter(x => x.teacherId === user!.uid) : g)).catch(() => {}); }, []);

  async function send(e: FormEvent) {
    e.preventDefault(); setErr(""); setOk("");
    if (f.title.trim().length < 3 || f.content.trim().length < 3) return setErr("Escribe el título y el mensaje.");
    if (f.target === "grupo" && !f.groupId) return setErr("Elige el grupo.");
    setBusy(true);
    try { const r = await sendAnnouncementFn({ title: f.title, content: f.content, target: f.target, groupId: f.target === "grupo" ? f.groupId : undefined });
      setOk(`Comunicado enviado a ${r.data.recipients} persona(s).`); setF({ ...f, title: "", content: "" }); await load(); } catch (x) { setErr(errText(x)); } finally { setBusy(false); }
  }
  async function open(a: A, mine: boolean) {
    setOpenId(openId === a.id ? "" : a.id);
    if (mine) { try { setStat(s => ({ ...s })); const c = await getCountFromServer(collection(db, "announcements", a.id, "reads")); setStat(s => ({ ...s, [a.id]: c.data().count })); } catch {} return; }
    if (!read.has(a.id)) try { await setDoc(doc(db, "announcements", a.id, "reads", user!.uid), { at: serverTimestamp() }); setRead(new Set([...read, a.id])); } catch {}
  }
  const item = (a: A, mine: boolean) => <div key={a.id} className="card text-sm"><button className="w-full text-left" onClick={() => open(a, mine)}>
    <div className="flex justify-between gap-2"><span className={!mine && !read.has(a.id) ? "font-bold text-brand" : "text-brand"}>{!mine && !read.has(a.id) && "● "}{a.title}</span><span className="text-xs text-slate-500">{fmt(a)}</span></div>
    <div className="text-xs text-slate-500">{mine ? `Para: ${TARGET[a.target] ?? a.target} · ${a.recipientCount} destinatarios` : `De: ${a.senderName}`}</div></button>
    {openId === a.id && <div className="mt-2 whitespace-pre-wrap border-t pt-2">{a.content}{mine && <p className="mt-2 text-xs text-slate-500">Leído por {stat[a.id] ?? "…"} de {a.recipientCount}</p>}</div>}</div>;
  return (
    <div className="space-y-4"><h1 className="text-2xl font-bold text-brand">Comunicados</h1>
      {canSend && <form onSubmit={send} className="card grid gap-3 md:grid-cols-2"><h2 className="font-semibold text-brand md:col-span-2">Nuevo comunicado</h2>
        <select className="input" value={f.target} onChange={e => setF({ ...f, target: e.target.value })} disabled={!staff}>{(staff ? Object.entries(TARGET) : [["grupo", TARGET.grupo]]).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        {f.target === "grupo" ? <select className="input" value={f.groupId} onChange={e => setF({ ...f, groupId: e.target.value })}><option value="">Grupo…</option>{groups.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}</select> : <span />}
        <input className="input md:col-span-2" placeholder="Título" value={f.title} maxLength={120} onChange={e => setF({ ...f, title: e.target.value })} />
        <textarea className="input md:col-span-2" rows={4} placeholder="Mensaje" value={f.content} maxLength={5000} onChange={e => setF({ ...f, content: e.target.value })} />
        <button className="btn-primary md:col-span-2" disabled={busy}>{busy ? "Enviando…" : "Enviar comunicado"}</button></form>}
      {err && <p role="alert" className="rounded-lg bg-red-50 p-2 text-sm text-red-700">{err}</p>}
      {ok && <p role="status" className="rounded-lg bg-emerald-50 p-2 text-sm text-emerald-700">{ok}</p>}
      {(role !== "admin" || inbox.length > 0) && <><h2 className="font-semibold text-slate-700">Recibidos</h2>{inbox.length === 0 ? <div className="card text-sm text-slate-500">No tienes comunicados.</div> : inbox.map(a => item(a, false))}</>}
      {canSend && <><h2 className="font-semibold text-slate-700">Enviados</h2>{sent.length === 0 ? <div className="card text-sm text-slate-500">Aún no has enviado comunicados.</div> : sent.map(a => item(a, true))}</>}</div>
  );
}
