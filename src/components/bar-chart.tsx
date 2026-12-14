// One-series daily bar chart (SVG). Each bar has a hover tooltip; values are also in the table view.
export function DailyBars({ data, label }: { data: { day: string; value: number }[]; label: string }) {
  const W = 720, H = 180, padL = 32, padB = 22, padT = 8;
  const max = Math.max(1, ...data.map((d) => d.value));
  // whole-number ticks: top of the axis is an even number so the middle tick is whole too
  const nice = max <= 4 ? 4 : Math.ceil(max / 10) * 10;
  const slot = (W - padL) / Math.max(1, data.length);
  const bw = Math.max(3, Math.min(28, slot - 2));
  const y = (v: number) => padT + (H - padT - padB) * (1 - v / nice);
  const ticks = [0, nice / 2, nice];
  const labelEvery = Math.ceil(data.length / 10);
  return (
    <figure>
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label={label}>
        {ticks.map((tk) => (
          <g key={tk}>
            <line x1={padL} x2={W} y1={y(tk)} y2={y(tk)} strokeWidth={1} style={{ stroke: "var(--pgx-grid)" }} />
            <text x={padL - 6} y={y(tk) + 4} textAnchor="end" fontSize={10} style={{ fill: "var(--pgx-axis)" }}>{tk}</text>
          </g>
        ))}
        {data.map((d, i) => {
          const x = padL + i * slot + (slot - bw) / 2;
          const top = y(d.value);
          const h = Math.max(0, y(0) - top);
          const r = Math.min(4, bw / 2, h);
          return (
            <g key={d.day}>
              {/* full-height hit target, bigger than the mark */}
              <rect x={padL + i * slot} y={padT} width={slot} height={H - padT - padB} fill="transparent">
                <title>{`${d.day}: ${d.value} ${label.toLowerCase()}`}</title>
              </rect>
              {h > 0 && (
                <path pointerEvents="none" style={{ fill: "var(--pgx-chart)" }}
                  d={`M${x},${y(0)} V${top + r} Q${x},${top} ${x + r},${top} H${x + bw - r} Q${x + bw},${top} ${x + bw},${top + r} V${y(0)} Z`} />
              )}
              {i % labelEvery === 0 && <text x={x + bw / 2} y={H - 6} textAnchor="middle" fontSize={10} style={{ fill: "var(--pgx-axis)" }}>{d.day}</text>}
            </g>
          );
        })}
        <line x1={padL} x2={W} y1={y(0)} y2={y(0)} strokeWidth={1} style={{ stroke: "var(--color-slate-400)" }} />
      </svg>
      <details className="mt-2 text-xs text-slate-500">
        <summary className="cursor-pointer select-none">Show as table</summary>
        <table className="mt-2 w-full max-w-sm">
          <tbody>{data.map((d) => <tr key={d.day}><td className="py-0.5 pr-4">{d.day}</td><td className="tabular-nums">{d.value}</td></tr>)}</tbody>
        </table>
      </details>
    </figure>
  );
}
