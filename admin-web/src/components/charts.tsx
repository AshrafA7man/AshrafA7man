import { useState } from 'react';

const num = (v: number) => v.toLocaleString('ar-EG-u-nu-latn');

export interface Series { name: string; color: string }

/**
 * أعمدة مجمّعة على محور زمني (مثلاً بلاغات جديدة مقابل مغلقة لكل يوم).
 * الزمن بيمشي من الشمال لليمين، وعند الوقوف على يوم بيظهر tooltip بالقيم.
 */
export function GroupedBarChart({
  data, series, height = 220, formatLabel = (s) => s,
}: {
  data: { label: string; values: number[] }[];
  series: Series[];
  height?: number;
  formatLabel?: (label: string) => string;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const [asTable, setAsTable] = useState(false);
  const max = Math.max(1, ...data.flatMap((d) => d.values));
  const step = niceStep(max);
  const top = Math.ceil(max / step) * step;
  const W = 720, H = height, padL = 32, padB = 26, padT = 8;
  const plotW = W - padL - 8, plotH = H - padB - padT;
  const groupW = plotW / data.length;
  const gap = 2;
  const barW = Math.max(2, Math.min(14, (groupW * 0.7 - gap * (series.length - 1)) / series.length));
  const y = (v: number) => padT + plotH - (v / top) * plotH;
  const ticks = Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step);
  const labelEvery = Math.ceil(data.length / 8);
  const totals = series.map((_, si) => data.reduce((s, d) => s + d.values[si], 0));

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-4 text-[13px] text-ink-secondary">
        {series.map((s, i) => (
          <span key={s.name} className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm" style={{ background: s.color }} />
            {s.name} <b className="num text-ink">{num(totals[i])}</b>
          </span>
        ))}
        <button onClick={() => setAsTable(!asTable)} className="mr-auto text-xs font-medium text-primary">{asTable ? 'عرض كرسم' : 'عرض كجدول'}</button>
      </div>
      {asTable ? (
        <div className="max-h-72 overflow-y-auto">
          <table className="table-base">
            <thead><tr><th>اليوم</th>{series.map((s) => <th key={s.name}>{s.name}</th>)}</tr></thead>
            <tbody>{data.map((d) => <tr key={d.label}><td>{formatLabel(d.label)}</td>{d.values.map((v, i) => <td key={i}>{num(v)}</td>)}</tr>)}</tbody>
          </table>
        </div>
      ) : (
        <div className="relative" dir="ltr">
          <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label={series.map((s) => s.name).join(' و ')}>
            {ticks.map((t) => (
              <g key={t}>
                <line x1={padL} x2={W - 8} y1={y(t)} y2={y(t)} stroke="#e5e7eb" strokeWidth={1} />
                <text x={padL - 6} y={y(t) + 4} textAnchor="end" fontSize={11} fill="#6b717c" className="num">{num(t)}</text>
              </g>
            ))}
            {data.map((d, i) => {
              const gx = padL + i * groupW;
              const inner = barW * series.length + gap * (series.length - 1);
              return (
                <g key={d.label} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
                  <rect x={gx} y={padT} width={groupW} height={plotH} fill={hover === i ? '#f6f7f9' : 'transparent'} />
                  {d.values.map((v, si) => {
                    const x = gx + (groupW - inner) / 2 + si * (barW + gap);
                    const h = Math.max(0, padT + plotH - y(v));
                    return h > 0 ? <path key={si} d={roundedTop(x, y(v), barW, h, Math.min(4, barW / 2))} fill={series[si].color} /> : null;
                  })}
                  {i % labelEvery === 0 && (
                    <text x={gx + groupW / 2} y={H - 8} textAnchor="middle" fontSize={11} fill="#6b717c">{formatLabel(d.label)}</text>
                  )}
                </g>
              );
            })}
            <line x1={padL} x2={W - 8} y1={padT + plotH} y2={padT + plotH} stroke="#cfd3da" strokeWidth={1} />
          </svg>
          {hover !== null && (
            <div
              className="pointer-events-none absolute top-2 z-10 rounded-lg border border-hairline bg-white px-3 py-2 text-xs shadow-level-2"
              style={{ left: `${Math.min(80, Math.max(0, ((padL + hover * groupW) / W) * 100 - 6))}%` }}
              dir="rtl"
            >
              <div className="mb-1 font-semibold text-ink">{formatLabel(data[hover].label)}</div>
              {series.map((s, si) => (
                <div key={s.name} className="flex items-center gap-2 text-ink-secondary">
                  <span className="h-2 w-2 rounded-sm" style={{ background: s.color }} />
                  {s.name}: <b className="num text-ink">{num(data[hover].values[si])}</b>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** قائمة أعمدة أفقية لسلسلة واحدة (توزيع حسب النوع / التصنيف) */
export function HBarList({ rows, color = '#0b9eda', format = num }: { rows: { label: string; value: number }[]; color?: string; format?: (v: number) => string }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  if (!rows.length) return <div className="py-6 text-center text-sm text-ink-mute">لا توجد بيانات</div>;
  return (
    <ul className="space-y-3">
      {rows.map((r) => (
        <li key={r.label} title={`${r.label}: ${format(r.value)}`}>
          <div className="mb-1 flex justify-between text-[13px]">
            <span className="text-ink-secondary">{r.label}</span>
            <span className="num font-semibold text-ink">{format(r.value)}</span>
          </div>
          <div className="h-2 rounded-full bg-canvas-soft">
            <div className="h-2 rounded-full" style={{ width: `${(r.value / max) * 100}%`, background: color, minWidth: r.value ? 4 : 0 }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

/** عمود صغير داخل خلية جدول */
export function InlineBar({ value, max, color = '#0b9eda' }: { value: number; max: number; color?: string }) {
  return (
    <div className="h-1.5 w-full min-w-16 rounded-full bg-canvas-soft">
      <div className="h-1.5 rounded-full" style={{ width: `${max ? (value / max) * 100 : 0}%`, background: color, minWidth: value ? 3 : 0 }} />
    </div>
  );
}

function niceStep(max: number) {
  const raw = max / 4;
  const pow = 10 ** Math.floor(Math.log10(raw || 1));
  const n = raw / pow;
  return Math.max(1, (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * pow);
}

/** عمود بحواف علوية مدوّرة ومثبّت على خط الأساس */
function roundedTop(x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.min(r, h);
  return `M${x},${y + h} V${y + rr} Q${x},${y} ${x + rr},${y} H${x + w - rr} Q${x + w},${y} ${x + w},${y + rr} V${y + h} Z`;
}
