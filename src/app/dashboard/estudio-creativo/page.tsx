import { PageHeader } from "@/components/dashboard/ui/PageHeader";
import { LiveTicker } from "@/components/orchestrator/LiveTicker";
import { SampleBadge } from "@/components/orchestrator/SampleBadge";
import { GreenLightQueue, type QueueItem } from "@/components/orchestrator/GreenLightQueue";
import { Play } from "lucide-react";

// Estudio Creativo: Creative Strategist, Hook, UGC y Ad Creative Agent. Toma lo que dicen los
// clientes reales (Voz del cliente) y los hooks de la competencia, y produce ángulos, guiones UGC
// y variaciones que esperan tu luz verde. Datos de ejemplo hasta conectar /api/ai/creative.

const KPIS = [
  { value: "2.7/3", label: "lo muestran en 3 s" },
  { value: "57%", label: "compra por impulso" },
  { value: "260", label: "reseñas leídas" },
  { value: "36", label: "variaciones hoy" },
];

const VOICE = [
  { phrase: "Limpia el sofá en segundos", pct: 82 },
  { phrase: "Sin repuestos ni pilas", pct: 64 },
  { phrase: "Funciona con pelo de husky", pct: 51 },
  { phrase: "Cabe en el cajón", pct: 33 },
];

type HookStatus = "ganador" | "probando" | "sin probar" | "bloqueado";
const HOOK_TONE: Record<HookStatus, string> = {
  ganador: "bg-lime-100 text-lime-800",
  probando: "bg-sky-50 text-sky-700",
  "sin probar": "bg-neutral-100 text-neutral-600",
  bloqueado: "bg-red-50 text-red-700",
};
const HOOKS: { text: string; status: HookStatus }[] = [
  { text: "“Mi sofá era una cobija de pelo. Mira esto.”", status: "ganador" },
  { text: "“Dueños de husky, esto es para ustedes.”", status: "ganador" },
  { text: "“Una pasada. Mira el pelo en la tapa.”", status: "probando" },
  { text: "“La herramienta de $25 que salvó mi sofá gris.”", status: "sin probar" },
  { text: "“POV: tu perro bota pelo y no te importa.”", status: "sin probar" },
  { text: "“Elimina el 100% del pelo garantizado.”", status: "bloqueado" },
];

const ANGLES = [
  { name: "Rescate del sofá", note: "Antes y después en el mismo cojín", tag: "probado" },
  { name: "Razas que botan mucho", note: "Husky, golden, pastor alemán", tag: "sin explotar" },
  { name: "Satisfactorio / ASMR", note: "El sonido del rodillo llenándose", tag: "sin explotar" },
  { name: "Asientos del carro", note: "Limpieza de la perrera en 1 min", tag: "sin explotar" },
];

const SCRIPTS = [
  {
    title: "Rescate del sofá · 15 s",
    beats: ["0-3 s: plano del sofá lleno de pelo", "3-8 s: tres pasadas lentas", "8-12 s: abrir la tapa, mostrar el pelo", "12-15 s: “$25, link abajo”"],
  },
  {
    title: "Prueba husky · 15 s",
    beats: ["0-2 s: “Dueños de husky…”", "2-9 s: cobija negra, pasadas rápidas", "9-15 s: reacción + oferta 2x1"],
  },
];

const QUEUE: QueueItem[] = [
  { id: "c1", title: "“Mi sofá era una cobija de pelo. Mira esto.”", meta: "Rescate del sofá · UGC 15 s · 6 variaciones", tone: "amber" },
  { id: "c2", title: "“Una pasada. Mira el pelo en la tapa.”", meta: "Satisfactorio · 4 variaciones", tone: "sky" },
  { id: "c3", title: "“Dueños de husky, esto es para ustedes.”", meta: "Razas · UGC 15 s · 8 variaciones", tone: "pink" },
  { id: "c4", title: "“La herramienta de $25 que salvó mi sofá gris.”", meta: "Precio ancla · estático + video", tone: "lime" },
  { id: "c5", title: "“POV: tu perro bota pelo y no te importa.”", meta: "Humor · 3 variaciones", tone: "violet" },
];

export default function CreativeStudioPage() {
  return (
    <div className="flex flex-col gap-6">
      <LiveTicker />

      <PageHeader
        eyebrow="Estudio Creativo · 4 agentes"
        title="Hooks, guiones UGC y variaciones"
        subtitle="Lo que dicen los clientes reales se convierte en ángulos, guiones y anuncios — y nada sale sin tu luz verde."
        action={<SampleBadge />}
      />

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {KPIS.map((k) => (
          <div key={k.label} className="rounded-2xl border border-neutral-200 bg-white p-4">
            <p className="font-mono text-2xl font-semibold text-neutral-900">{k.value}</p>
            <p className="mt-1 text-[11px] uppercase tracking-[0.12em] text-neutral-500">{k.label}</p>
          </div>
        ))}
      </section>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 2xl:grid-cols-4">
        <section className="rounded-2xl border border-neutral-200 bg-white p-5">
          <p className="mb-3 text-[11px] font-semibold uppercase tracking-[0.14em] text-neutral-500">Voz del cliente</p>
          <ul className="flex flex-col gap-3">
            {VOICE.map((v) => (
              <li key={v.phrase}>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-neutral-700">{v.phrase}</span>
                  <span className="font-mono text-neutral-500">{v.pct}%</span>
                </div>
                <div className="mt-1 h-1.5 rounded-full bg-neutral-100">
                  <div className="h-1.5 rounded-full bg-lime-400" style={{ width: `${v.pct}%` }} />
                </div>
              </li>
            ))}
          </ul>
          <p className="mt-4 text-[11px] text-neutral-400">% de reseñas que mencionan la frase.</p>
        </section>

        <section className="rounded-2xl border border-neutral-200 bg-white p-5">
          <p className="mb-3 text-[11px] font-semibold uppercase tracking-[0.14em] text-neutral-500">Hooks · Hook Agent</p>
          <ul className="flex flex-col gap-2">
            {HOOKS.map((h) => (
              <li key={h.text} className="flex items-start justify-between gap-2 text-xs">
                <span className="text-neutral-800">{h.text}</span>
                <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${HOOK_TONE[h.status]}`}>{h.status}</span>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-[11px] text-neutral-400">“Bloqueado”: promesa absoluta que Meta rechaza.</p>
        </section>

        <section className="rounded-2xl border border-neutral-200 bg-white p-5">
          <p className="mb-3 text-[11px] font-semibold uppercase tracking-[0.14em] text-neutral-500">Ángulos · Creative Strategist</p>
          <ul className="flex flex-col gap-2.5">
            {ANGLES.map((a) => (
              <li key={a.name} className="rounded-lg bg-neutral-50 p-2.5">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-neutral-900">{a.name}</p>
                  <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${a.tag === "probado" ? "bg-lime-100 text-lime-800" : "bg-amber-50 text-amber-700"}`}>{a.tag}</span>
                </div>
                <p className="mt-0.5 text-[11px] text-neutral-500">{a.note}</p>
              </li>
            ))}
          </ul>
        </section>

        <section className="rounded-2xl border border-neutral-200 bg-white p-5">
          <p className="mb-3 text-[11px] font-semibold uppercase tracking-[0.14em] text-neutral-500">Guiones UGC · UGC Agent</p>
          <div className="flex flex-col gap-4">
            {SCRIPTS.map((s) => (
              <div key={s.title}>
                <p className="text-xs font-semibold text-neutral-900">{s.title}</p>
                <ul className="mt-1 flex flex-col gap-0.5">
                  {s.beats.map((b) => (
                    <li key={b} className="text-[11px] text-neutral-600">· {b}</li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </section>
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <section className="rounded-2xl border border-neutral-200 bg-white p-5">
          <header className="mb-3 flex items-center justify-between">
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-neutral-500">Variaciones · Ad Creative Agent</p>
            <span className="rounded-full bg-neutral-900 px-2.5 py-0.5 text-[10px] font-semibold text-lime-300">36 variaciones</span>
          </header>
          <div className="grid grid-cols-4 gap-2 sm:grid-cols-6">
            {Array.from({ length: 12 }, (_, i) => (
              <div key={i} className="relative flex aspect-[9/16] items-center justify-center rounded-lg bg-gradient-to-b from-neutral-200 to-neutral-300">
                <Play size={14} className="text-white" />
                <span className="absolute bottom-1 left-1 rounded bg-black/60 px-1 font-mono text-[9px] text-white">V{i + 1}</span>
              </div>
            ))}
          </div>
          <p className="mt-3 text-[11px] text-neutral-400">Cada variación cambia hook, primer plano o música sobre el mismo guion.</p>
        </section>

        <GreenLightQueue
          title="Cola de aprobación"
          items={QUEUE}
          footer="Ejemplo: estos botones no guardan nada todavía. Las aprobaciones reales están en Finanzas y en Aprobaciones."
        />
      </div>
    </div>
  );
}
