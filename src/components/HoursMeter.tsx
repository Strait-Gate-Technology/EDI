export function hourTier(weekly: number) {
  const h = Number.isFinite(weekly) ? Math.max(0, weekly) : 0;
  return HOUR_TIERS.find((t) => h < t.max) ?? HOUR_TIERS[HOUR_TIERS.length - 1];
}

/** Weekly-hours tiers (h/week): how busy a schedule this is. */
export const HOUR_TIERS = [
  { max: 15, label: 'Light', color: '#8fd0f5' },
  { max: 30, label: 'Moderate', color: '#9ee39a' },
  { max: 40, label: 'Full-time', color: '#f5c04a' },
  { max: 45, label: 'Full / active', color: '#f58a4a' },
  { max: 55, label: 'Busy', color: '#e8484a' },
  { max: 60, label: 'Very busy', color: '#3d5cc7' },
  { max: Infinity, label: 'Maxed', color: '#9b2d55' },
];
export const METER_MAX = 80;
/** 16 waking hours a day (8 h sleep a night). */
export const WAKING_PER_WEEK = 16 * 7;

/** Slim bar (beside the Hours title, or full-width with `wide`): 0–80+ h/week, coloured by how busy that is. */
export function HoursMeter({ weekly, wide, className }: { weekly: number; wide?: boolean; className?: string }) {
  const h = Number.isFinite(weekly) ? Math.max(0, weekly) : 0;
  const tier = HOUR_TIERS.find((t) => h < t.max) ?? HOUR_TIERS[HOUR_TIERS.length - 1];
  const shown = h >= 10 ? Math.round(h) : Math.round(h * 10) / 10;
  const over = h > METER_MAX;
  const ranges = HOUR_TIERS.map((t, i) => {
    const lo = i ? HOUR_TIERS[i - 1].max : 0;
    return `${t.label}: ${lo}${Number.isFinite(t.max) ? `–${t.max}` : '+'} h`;
  });
  const title = [
    `${shown} h/week · ${tier.label}`,
    `≈ ${Math.round((h / WAKING_PER_WEEK) * 100)}% of ${WAKING_PER_WEEK} waking hours (8 h sleep a night)`,
    '',
    ...ranges,
  ].join('\n');
  return (
    <span
      className={'hours-meter' + (wide ? ' hours-meter--wide' : '') + (className ? ' ' + className : '')}
      role="meter"
      aria-valuemin={0}
      aria-valuemax={METER_MAX}
      aria-valuenow={Math.min(h, METER_MAX)}
      aria-valuetext={`${shown} hours a week, ${tier.label}`}
      aria-label="Weekly hours"
      title={title}
    >
      <span className="hm-track">
        {HOUR_TIERS.map((t, i) => {
          const lo = i ? HOUR_TIERS[i - 1].max : 0;
          const hi = Math.min(t.max, METER_MAX);
          return (
            <span
              key={t.label}
              className="hm-band"
              style={{ left: `${(lo / METER_MAX) * 100}%`, width: `${((hi - lo) / METER_MAX) * 100}%`, background: t.color }}
            />
          );
        })}
        <span className="hm-fill" style={{ width: `${(Math.min(h, METER_MAX) / METER_MAX) * 100}%`, background: tier.color }} />
      </span>
      <span className="hm-label">
        <b>{shown}{over ? '+' : ''}</b> h/wk · <span style={{ color: tier.color }}>{tier.label}</span>
      </span>
    </span>
  );
}
