import { fmtUnit, hoursFmt, money, pct, type ScenarioTotals } from '../calc';
import { useStore } from '../store';
import { countryOf, flagId, regionName } from '../tax/regions';
import { TAX_YEAR } from '../tax/engine';
import { KINDS, KIND_META, PERIODS, describePoi, fmtDate, type Scenario } from '../types';
import { Flag } from './Flag';
import { HoursMeter } from './HoursMeter';
import { useAllTotals } from './hooks';

export const BRAND = 'Equivalent Disposable Income Group';

/** The EDI mark: a small rounded badge, used in the report header. */
export function BrandMark({ size = 34 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" aria-hidden="true">
      <defs>
        <linearGradient id="edi-mark-g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#4fb3e8" />
          <stop offset="0.55" stopColor="#6a7bf0" />
          <stop offset="1" stopColor="#b062d8" />
        </linearGradient>
      </defs>
      <rect x="1" y="1" width="38" height="38" rx="10" fill="url(#edi-mark-g)" />
      <text x="20" y="25.5" textAnchor="middle" fontSize="13.5" fontWeight="800" fill="#fff" fontFamily="Inter, 'Segoe UI', system-ui, sans-serif" letterSpacing="0.5">
        EDI
      </text>
    </svg>
  );
}

const PER_ROW = 3;
const chunk = <T,>(xs: T[], n: number) => Array.from({ length: Math.ceil(xs.length / n) }, (_, i) => xs.slice(i * n, i * n + n));

/**
 * Light, print-friendly summary of the Analysis stage (in stage order), rendered off-screen
 * and rasterised for PNG / PDF export. Sections carry data-part so the PDF can paginate.
 */
export function ReportView({ scenarios }: { scenarios: Scenario[] }) {
  const totals = useAllTotals();
  const period = useStore((s) => s.period);
  const project = useStore((s) => s.projects.find((p) => p.id === s.currentProjectId));
  const pm = PERIODS.find((p) => p.id === period)!;
  const ts = scenarios.map((s) => totals.get(s.id)!);
  const sorted = [...scenarios].sort((a, b) => (totals.get(b.id)!.ediPerHour ?? -Infinity) - (totals.get(a.id)!.ediPerHour ?? -Infinity));
  const ranks = new Map(sorted.map((s, i) => [s.id, i + 1]));
  const maxEph = Math.max(1e-9, ...ts.map((t) => Math.abs(t.ediPerHour ?? 0)));
  const maxes = {
    net: Math.max(1e-9, ...ts.map((t) => Math.abs(t.netIncome) || 0)),
    exp: Math.max(1e-9, ...ts.map((t) => Math.abs(t.expenses) || 0)),
    edi: Math.max(1e-9, ...ts.map((t) => Math.abs(t.edi) || 0)),
  };
  const today = new Date().toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' });

  return (
    <div className="report">
      <header className="rp-head" data-part="head">
        <div className="rp-brand">
          <BrandMark />
          <div>
            <div className="rp-brand-name">EDI</div>
            <div className="rp-brand-sub">{BRAND}</div>
          </div>
        </div>
        <div className="rp-title">
          <h1>{project?.name || 'EDI analysis'}</h1>
          {project?.description && <p>{project.description}</p>}
        </div>
        <div className="rp-meta">
          <div>Scenario analysis</div>
          <div>{today}</div>
          <div>Figures per {pm.label === 'Annual' ? 'year' : pm.label.toLowerCase().replace(/ly$/, '')} · ranked by EDI / hour</div>
        </div>
      </header>

      {chunk(scenarios, PER_ROW).map((row, ri) => (
        <div key={ri} className="rp-row" data-part="row">
          {row.map((sc) => (
            <ReportCard key={sc.id} scenario={sc} t={totals.get(sc.id)!} rank={ranks.get(sc.id)!} maxEph={maxEph} maxes={maxes} />
          ))}
          {Array.from({ length: PER_ROW - row.length }, (_, i) => <div key={'pad' + i} className="rp-card rp-card--pad" />)}
        </div>
      ))}

      <footer className="rp-foot" data-part="foot">
        <span className="rp-foot-brand">
          <BrandMark size={16} /> Made with <b>EDI</b> — {BRAND} · {location.host}
        </span>
        <span className="rp-foot-note">EDI = net income − expenses; EDI / hour = EDI ÷ hours. Estimates using {TAX_YEAR} tax brackets.</span>
      </footer>
    </div>
  );
}

function ReportCard({ scenario: sc, t, rank, maxEph, maxes }: {
  scenario: Scenario;
  t: ScenarioTotals;
  rank: number;
  maxEph: number;
  maxes: Record<'net' | 'exp' | 'edi', number>;
}) {
  const period = useStore((s) => s.period);
  const pm = PERIODS.find((p) => p.id === period)!;
  const per = (n: number) => n / pm.perYear;
  const loc = t.location;
  const bad = t.needsPeriod || t.overHours;
  const eph = t.needsPeriod ? 'Needs a period' : t.overHours ? 'Over 168 h/wk' : t.ediPerHour == null ? '—' : money(t.ediPerHour);
  const rows: { key: 'net' | 'exp' | 'edi'; label: string; v: number }[] = [
    { key: 'net', label: 'Net income', v: t.netIncome },
    { key: 'exp', label: 'Expenses', v: t.expenses },
    { key: 'edi', label: 'EDI', v: t.edi },
  ];
  return (
    <section className={'rp-card' + (rank === 1 ? ' is-top' : '')}>
      <div className="rp-card-head">
        <span className={'rp-rank rp-rank--' + rank}>#{rank}</span>
        <div className="rp-card-title">
          <h2>{sc.name || 'Untitled'}</h2>
          <div className="rp-loc">
            <Flag id={flagId(loc.country)} title={countryOf(loc.country).name} />
            <Flag id={flagId(loc.country, loc.region)} title={regionName(loc.country, loc.region)} />
            {regionName(loc.country, loc.region)}, {countryOf(loc.country).short}
            {t.poi && <> · {describePoi(t.poi)}</>}
          </div>
        </div>
      </div>

      <div className="rp-hero">
        <div>
          <div className="rp-label">EDI / hour</div>
          <div className={'rp-eph' + ((t.ediPerHour ?? 0) < 0 || bad ? ' neg' : '')}>{eph}</div>
        </div>
        <div className="rp-hero-total">
          <div className="rp-label">Total EDI /{pm.short}</div>
          <div className={'rp-total' + (t.edi < 0 || t.needsPeriod ? ' neg' : '')}>{t.needsPeriod ? '—' : money(per(t.edi), true)}</div>
        </div>
      </div>
      <RBar value={t.ediPerHour ?? 0} max={maxEph} cls="eph" />

      <div className="rp-metrics">
        {rows.map((r) => (
          <div key={r.key}>
            <div className="rp-mrow"><span>{r.label} <small>/{pm.short}</small></span><b className={r.v < 0 ? 'neg' : ''}>{fmtUnit(per(r.v), '$')}</b></div>
            <RBar value={Number.isFinite(r.v) ? r.v : 0} max={maxes[r.key]} cls={r.key} />
          </div>
        ))}
        <div className="rp-hours">
          <div className="rp-mrow"><span>Hours</span>{period !== 'weekly' && <small>≈ {hoursFmt(per(t.hours))}/{pm.short}</small>}</div>
          <HoursMeter weekly={t.weeklyHours} wide />
        </div>
        <div className="rp-mrow rp-tax">
          <span>Income tax · {pct(t.taxDetail.effectiveRate)} effective</span>
          <span>{money(-per(t.tax), true)}</span>
        </div>
      </div>

      <div className="rp-breakdown">
        {KINDS.map((k) => {
          const items = t.items.filter((i) => i.def.kind === k);
          return (
            <div key={k} className={'rp-bd rp-bd--' + k}>
              <h3><span className={'rp-dot rp-dot--' + k} />{KIND_META[k].plural}</h3>
              {items.length === 0 ? (
                <p className="rp-none">None</p>
              ) : (
                <ul>
                  {items.map((i) => (
                    <li key={i.card.id}>
                      <span>
                        {i.def.name}
                        {i.def.frequency === 'once' && <em> · one-time{i.def.date ? ', ' + fmtDate(i.def.date) : ''}</em>}
                      </span>
                      <span>{KIND_META[k].unit === 'h' ? hoursFmt(per(i.annual)) : money(per(i.annual))}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}

function RBar({ value, max, cls }: { value: number; max: number; cls: string }) {
  const w = Math.min(100, (Math.abs(value) / max) * 100);
  return (
    <div className={'rp-bar rp-bar--' + cls + (value < 0 ? ' is-neg' : '')}>
      <span style={{ width: w + '%' }} />
    </div>
  );
}
