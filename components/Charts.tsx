"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { Grade } from "@/lib/types";
import type { Tally } from "@/lib/stats";
import { pct } from "@/lib/stats";

/**
 * Hand-drawn SVG charts (no chart library). Colors: the fixed status palette for grades
 * (good / warning / critical), one brand blue for single-series charts. Every color is
 * paired with a visible label and count, so meaning never rests on color alone.
 */
const C = {
  good: "#0aac23",
  review: "#fbb315",
  bad: "#dc3c3d",
  series: "#257de0",
  grid: "#e7e5e4",
  axis: "#a8a29e",
  text: "#1c1917",
  muted: "#78716c",
};
const GRADES: { key: Grade; label: string }[] = [
  { key: "good", label: "Good" },
  { key: "review", label: "Needs review" },
  { key: "bad", label: "Bad" },
];

function Card({ title, sub, children, className = "" }: { title: string; sub?: string; children: React.ReactNode; className?: string }) {
  return (
    <figure className={`card ${className}`}>
      <figcaption className="mb-3">
        <p className="text-sm font-semibold">{title}</p>
        {sub && <p className="text-xs text-stone-500">{sub}</p>}
      </figcaption>
      {children}
    </figure>
  );
}

function Swatch({ color }: { color: string }) {
  return <span className="inline-block h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: color }} aria-hidden />;
}

// ---------- Donut: lead quality ----------
export function QualityDonut({ t }: { t: Tally }) {
  const [hover, setHover] = useState<Grade | null>(null);
  const parts = GRADES.map((g) => ({ ...g, n: t[g.key], color: C[g.key] })).filter((p) => p.n > 0);
  const R = 62, W = 18, size = 160, cx = size / 2, circ = 2 * Math.PI * R;
  const gap = parts.length > 1 ? 3 : 0; // ~2px surface gap between segments at rendered size
  let offset = 0;
  const active = parts.find((p) => p.key === hover);

  return (
    <Card title="Lead quality" sub={`${t.total} lead${t.total === 1 ? "" : "s"}`}>
      {t.total === 0 ? (
        <p className="py-10 text-center text-sm text-stone-400">No leads in this period</p>
      ) : (
        <div className="flex items-center gap-5">
          <svg viewBox={`0 0 ${size} ${size}`} className="h-36 w-36 shrink-0" role="img"
            aria-label={parts.map((p) => `${p.label} ${p.n}`).join(", ")}>
            <g transform={`rotate(-90 ${cx} ${cx})`}>
              {parts.map((p) => {
                const len = (p.n / t.total) * circ;
                const seg = (
                  <circle
                    key={p.key}
                    cx={cx} cy={cx} r={R} fill="none"
                    stroke={p.color}
                    strokeWidth={hover === p.key ? W + 4 : W}
                    strokeDasharray={`${Math.max(len - gap, 0.5)} ${circ}`}
                    strokeDashoffset={-offset}
                    onMouseEnter={() => setHover(p.key)}
                    onMouseLeave={() => setHover(null)}
                    style={{ cursor: "default", transition: "stroke-width .12s" }}
                  />
                );
                offset += len;
                return seg;
              })}
            </g>
            <text x={cx} y={cx - 4} textAnchor="middle" fontSize="26" fontWeight="600" fill={C.text}>
              {active ? `${pct(active.n, t.total)}%` : t.total}
            </text>
            <text x={cx} y={cx + 16} textAnchor="middle" fontSize="11" fill={C.muted}>
              {active ? active.label : "leads"}
            </text>
          </svg>
          <ul className="min-w-0 flex-1 space-y-2 text-sm">
            {GRADES.map((g) => (
              <li key={g.key} className="flex items-center gap-2" onMouseEnter={() => setHover(g.key)} onMouseLeave={() => setHover(null)}>
                <Swatch color={C[g.key]} />
                <span className="flex-1 text-stone-700">{g.label}</span>
                <span className="font-medium tabular-nums">{t[g.key]}</span>
                <span className="w-10 text-right text-xs tabular-nums text-stone-500">{pct(t[g.key], t.total)}%</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Card>
  );
}

// ---------- Funnel: leads -> responsive -> client replied -> booked ----------
export function LeadFunnel({ t }: { t: Tally }) {
  const stages = [
    { label: "Leads", n: t.total },
    { label: "Responsive", n: t.responsive },
    { label: "Client replied", n: t.clientResponded },
    { label: "Booked", n: t.booked },
  ];
  const max = Math.max(1, t.total);
  return (
    <Card title="Lead funnel" sub="Share of all leads at each stage">
      <ul className="space-y-3">
        {stages.map((s, i) => (
          <li key={s.label} title={`${s.label}: ${s.n} (${pct(s.n, t.total)}% of leads)`}>
            <div className="mb-1 flex items-baseline justify-between text-sm">
              <span className="text-stone-700">{s.label}</span>
              <span className="tabular-nums">
                <span className="font-medium">{s.n}</span>
                {i > 0 && <span className="ml-1.5 text-xs text-stone-500">{pct(s.n, t.total)}%</span>}
              </span>
            </div>
            <div className="h-2.5 rounded-full bg-stone-100">
              <div className="h-2.5 rounded-full" style={{ width: `${(s.n / max) * 100}%`, background: C.series, minWidth: s.n ? 4 : 0 }} />
            </div>
          </li>
        ))}
      </ul>
      {t.awaitingClient > 0 && (
        <p className="mt-3 text-xs text-orange-700">{t.awaitingClient} responsive lead{t.awaitingClient === 1 ? " is" : "s are"} still waiting on the client.</p>
      )}
    </Card>
  );
}

// ---------- Stacked bars: leads per day by grade ----------
export type DayPoint = { ts: string; grade: Grade };

/** Track an element's width so SVG text stays at its real pixel size instead of scaling with the card. */
function useWidth<T extends HTMLElement>(fallback: number) {
  const ref = useRef<T>(null);
  const [w, setW] = useState(fallback);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(280, Math.round(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}

export function LeadsPerDay({ points, days, className = "" }: { points: DayPoint[]; days: number; className?: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const [boxRef, W] = useWidth<HTMLDivElement>(640);
  const buckets = useMemo(() => {
    const out: { key: string; label: string; good: number; review: number; bad: number; total: number }[] = [];
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    for (let i = days - 1; i >= 0; i--) {
      const d = new Date(today);
      d.setDate(today.getDate() - i);
      out.push({
        key: d.toDateString(),
        label: d.toLocaleDateString(undefined, { month: "short", day: "numeric" }),
        good: 0, review: 0, bad: 0, total: 0,
      });
    }
    const idx = new Map(out.map((b, i) => [b.key, i]));
    for (const p of points) {
      const i = idx.get(new Date(p.ts).toDateString());
      if (i == null) continue;
      out[i][p.grade]++;
      out[i].total++;
    }
    return out;
  }, [points, days]);

  const H = 200, padL = 28, padB = 22, padT = 8;
  const plotW = W - padL, plotH = H - padB - padT;
  const maxV = Math.max(1, ...buckets.map((b) => b.total));
  const step = maxV <= 4 ? 1 : maxV <= 10 ? 2 : maxV <= 25 ? 5 : 10;
  const top = Math.ceil(maxV / step) * step;
  const ticks = Array.from({ length: top / step + 1 }, (_, i) => i * step);
  const slot = plotW / buckets.length;
  const barW = Math.max(3, Math.min(28, slot - 4));
  const y = (v: number) => padT + plotH - (v / top) * plotH;
  const labelEvery = Math.max(1, Math.ceil(56 / slot)); // keep date labels from colliding
  const h = hover != null ? buckets[hover] : null;

  return (
    <Card title="Leads per day" sub="By grade" className={className}>
      <div className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-stone-600">
        {GRADES.map((g) => (
          <span key={g.key} className="inline-flex items-center gap-1.5"><Swatch color={C[g.key]} />{g.label}</span>
        ))}
      </div>
      <div className="relative" ref={boxRef}>
        <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} className="block max-w-full" role="img"
          aria-label={`Leads per day over the last ${days} days`} onMouseLeave={() => setHover(null)}>
          {ticks.map((v) => (
            <g key={v}>
              <line x1={padL} x2={W} y1={y(v)} y2={y(v)} stroke={C.grid} strokeWidth={1} />
              <text x={padL - 6} y={y(v) + 3.5} textAnchor="end" fontSize="10" fill={C.muted}>{v}</text>
            </g>
          ))}
          {buckets.map((b, i) => {
            const x = padL + i * slot + (slot - barW) / 2;
            let acc = 0;
            const segs = GRADES.filter((g) => b[g.key] > 0);
            return (
              <g key={b.key} onMouseEnter={() => setHover(i)}>
                {/* hit target: the whole column */}
                <rect x={padL + i * slot} y={padT} width={slot} height={plotH} fill={hover === i ? "#f5f5f4" : "transparent"} />
                {segs.map((g, k) => {
                  const hgt = (b[g.key] / top) * plotH;
                  const yTop = y(acc + b[g.key]);
                  acc += b[g.key];
                  const isTop = k === segs.length - 1;
                  return (
                    <rect key={g.key} x={x} y={yTop + (isTop ? 0 : 1)} width={barW}
                      height={Math.max(hgt - (isTop ? 0 : 2), 1)} rx={isTop ? Math.min(4, barW / 2) : 0}
                      fill={C[g.key]} />
                  );
                })}
                {i % labelEvery === (buckets.length - 1) % labelEvery && (
                  <text x={padL + i * slot + slot / 2} y={H - 6} textAnchor="middle" fontSize="10" fill={C.muted}>{b.label}</text>
                )}
              </g>
            );
          })}
        </svg>
        {h && (
          <div
            className="pointer-events-none absolute top-0 z-10 rounded-lg border border-stone-200 bg-white px-3 py-2 text-xs shadow-lg"
            style={{ left: `${Math.min(80, Math.max(0, ((padL + (hover! + 0.5) * slot) / W) * 100 - 10))}%` }}
          >
            <p className="mb-1 font-semibold">{h.label}: {h.total} lead{h.total === 1 ? "" : "s"}</p>
            {GRADES.map((g) => (
              <p key={g.key} className="flex items-center gap-1.5"><Swatch color={C[g.key]} />{g.label} <span className="ml-auto pl-3 tabular-nums">{h[g.key]}</span></p>
            ))}
          </div>
        )}
      </div>
    </Card>
  );
}

// ---------- Horizontal bars: why leads were Bad ----------
const BAD_CATEGORIES: [RegExp, string][] = [
  [/^Outside/, "Outside service area"],
  [/^Roof too small/, "Roof too small"],
  [/^Roof too large/, "Roof too large"],
  [/^Home( footprint)? too small/, "Home too small"],
  [/^Home( footprint)? too large/, "Home too large"],
  [/^Property type/, "Property type"],
  [/^(No address|No street|Incomplete address)/, "Missing / incomplete address"],
];

export function BadReasons({ leads }: { leads: { grade: Grade; override_grade: Grade | null; reasons: string[] }[] }) {
  const rows = useMemo(() => {
    const counts = new Map<string, number>();
    let bad = 0;
    for (const l of leads) {
      if ((l.override_grade ?? l.grade) !== "bad") continue;
      bad++;
      const cats = new Set<string>();
      if (l.override_grade === "bad" && l.grade !== "bad") cats.add("Marked Bad by the team");
      else for (const r of l.reasons) for (const [re, name] of BAD_CATEGORIES) if (re.test(r)) cats.add(name);
      if (!cats.size) cats.add("Other");
      for (const c of cats) counts.set(c, (counts.get(c) ?? 0) + 1);
    }
    return { bad, list: [...counts.entries()].sort((a, b) => b[1] - a[1]) };
  }, [leads]);
  const max = Math.max(1, ...rows.list.map(([, n]) => n));

  return (
    <Card title="Why leads were Bad" sub={rows.bad ? `${rows.bad} Bad lead${rows.bad === 1 ? "" : "s"}; a lead can have more than one reason` : undefined}>
      {rows.bad === 0 ? (
        <p className="py-10 text-center text-sm text-stone-400">No Bad leads in this period</p>
      ) : (
        <ul className="space-y-3">
          {rows.list.map(([name, n]) => (
            <li key={name} title={`${name}: ${n} of ${rows.bad} Bad leads`}>
              <div className="mb-1 flex items-baseline justify-between text-sm">
                <span className="text-stone-700">{name}</span>
                <span className="tabular-nums"><span className="font-medium">{n}</span><span className="ml-1.5 text-xs text-stone-500">{pct(n, rows.bad)}%</span></span>
              </div>
              <div className="h-2.5 rounded-full bg-stone-100">
                <div className="h-2.5 rounded-full" style={{ width: `${(n / max) * 100}%`, background: C.bad, minWidth: 4 }} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
