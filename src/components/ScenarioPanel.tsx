import { useEffect, useRef, useState, type DragEvent } from 'react';
import { freeNames } from '../formula';
import { cardFreeNames, effectiveDef, hoursFmt, money, nameToken, pct, type ScenarioTotals } from '../calc';
import { scenarioLocation, useStore } from '../store';
import { TAX_ASSUMPTIONS, TAX_YEAR, hasIncomeTax } from '../tax/engine';
import { countryOf, flagId, regionName } from '../tax/regions';
import { KINDS, KIND_META, PERIODS, describePoi, isTimeAware, poiDetail, type CardDef, type Kind, type Scenario } from '../types';
import { PeriodPicker } from './PeriodPicker';
import { addCardWithToast, askDeleteScenario, focusPeriod, toastNeedsPeriod } from './actions';
import { CardView, FieldRow } from './CardView';
import { EdiAmount, EdiPerHour, NEEDS_PERIOD_MSG, OVER_HOURS_MSG } from './Edi';
import { Flag, LocationPicker, LocationSuffix } from './Flag';
import { DRAG_PARENT_PREFIX, scrollAndFocus, useAllTotals, useLibraryMap } from './hooks';
import { DRAG_LIB } from './LibraryPanel';
import { HoursMeter } from './HoursMeter';
import { Icon, WarnMark, cycle } from './ui';

export const DRAG_MOVE = (k: Kind) => `application/x-edi-move-${k}`;
export { useLibraryMap };

export function ScenarioPanel() {
  const scenarios = useStore((s) => s.scenarios);
  const activeId = useStore((s) => s.activeScenarioId);
  const addScenario = useStore((s) => s.addScenario);
  const scenario = scenarios.find((s) => s.id === activeId);

  return (
    <main className="workspace panel glass-dark cycle" style={cycle('workspace', 400, 720)} aria-label="Scenario editor">
      {scenario ? (
        <ScenarioEditor key={scenario.id} scenario={scenario} />
      ) : (
        <div className="empty-state">
          <div className="empty-orb cycle" style={cycle('empty-orb', 60, 120)} />
          <h2>No scenario selected</h2>
          <p className="muted">Create a scenario, then drag Income, Expense and Hours cards from the library into it.</p>
          <button type="button" className="glass-btn" onClick={addScenario}>
            <Icon name="plus" /> New Scenario
          </button>
        </div>
      )}
    </main>
  );
}

function ScenarioEditor({ scenario }: { scenario: Scenario }) {
  const lib = useLibraryMap();
  const update = useStore((s) => s.updateScenario);
  const dup = useStore((s) => s.duplicateScenario);
  const global = useStore((s) => s.location);
  const totals = useAllTotals().get(scenario.id)!;
  const loc = scenarioLocation(scenario, global);

  // Jump to (and select the name of) a freshly created / duplicated scenario.
  const focusNonce = useStore((s) => (s.focusTarget?.id === scenario.id ? s.focusTarget.nonce : 0));
  const clearFocus = useStore((s) => s.clearFocus);
  const cardRef = useRef<HTMLElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!focusNonce) return;
    cardRef.current?.closest('.workspace')?.scrollTo({ top: 0, behavior: 'smooth' });
    scrollAndFocus(cardRef.current, nameRef.current);
    clearFocus(scenario.id);
  }, [focusNonce, scenario.id, clearFocus]);

  return (
    <article ref={cardRef} className="scenario-card glass-dark cycle" style={cycle(scenario.id + ':scard', 200, 520)}>
      <header className="scenario-head">
        <div className="scenario-title">
          <input
            ref={nameRef}
            className="scenario-name"
            value={scenario.name}
            aria-label="Scenario name"
            spellCheck={false}
            size={Math.max(8, scenario.name.length + 1)}
            onChange={(e) => update(scenario.id, (s) => { s.name = e.target.value; })}
            onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
          />
          <LocationSuffix loc={loc} />
        </div>
        <ScenarioLocationControl scenario={scenario} />
        <div className="zone-location">
          <span className="zone-location-label">Period of interest</span>
          <PeriodPicker scenario={scenario} needed={totals.needsPeriod} />
        </div>
        <div className="scenario-tools">
          <button type="button" className="glass-btn icon-btn" title="Duplicate scenario" aria-label="Duplicate scenario" onClick={() => dup(scenario.id)}>
            <Icon name="copy" />
          </button>
          <button
            type="button"
            className="glass-btn icon-btn danger"
            title="Delete scenario"
            aria-label="Delete scenario"
            onClick={() => askDeleteScenario(scenario.id)}
          >
            <Icon name="trash" />
          </button>
        </div>
      </header>

      <div className="zones">
        {KINDS.map((k) => (
          <Zone key={k} kind={k} scenario={scenario} lib={lib} totals={totals} />
        ))}
        <VariablesZone scenario={scenario} lib={lib} totals={totals} />
      </div>

      <TotalsFooter totals={totals} seed={scenario.id} scenarioId={scenario.id} />
    </article>
  );
}

function ScenarioLocationControl({ scenario }: { scenario: Scenario }) {
  const global = useStore((s) => s.location);
  const setLoc = useStore((s) => s.setScenarioLocation);
  const loc = scenarioLocation(scenario, global);
  const linked = scenario.location.linked;
  return (
    <div className="zone-location">
      <span className="zone-location-label">Tax location</span>
      <LocationPicker value={loc} prefer={global} onChange={(l) => setLoc(scenario.id, l)} labelPrefix="Scenario " />
      <button
        type="button"
        className={'chain' + (linked ? ' is-linked' : ' is-broken')}
        disabled={linked}
        onClick={() => setLoc(scenario.id, global)}
        title={linked ? 'Following the app-wide location (top bar)' : 'Custom location — click to follow the app-wide location again'}
        aria-label={linked ? 'Following app-wide location' : 'Reset to app-wide location'}
      >
        <Icon name={linked ? 'link' : 'unlink'} size={13} />
      </button>
    </div>
  );
}

function TaxCard({ totals }: { totals: ScenarioTotals }) {
  const period = useStore((s) => s.period);
  const pm = PERIODS.find((p) => p.id === period)!;
  const per = (n: number) => n / pm.perYear;
  const { taxDetail: t, location: loc } = totals;
  const fedLabel = loc.country === 'CA' ? 'Federal' : 'Federal (IRS)';
  const regLabel = loc.country === 'CA' ? (['NT', 'NU', 'YT'].includes(loc.region) ? 'Territorial' : 'Provincial') : 'State';
  return (
    <div className="card card--tax cycle" style={cycle('taxcard:' + loc.country + loc.region, 200, 460)}>
      <div className="card-head">
        <span className="type-badge" aria-hidden="true">%</span>
        <span className="card-name static">Income tax · {TAX_YEAR}</span>
        <span className="info" tabIndex={0} title={TAX_ASSUMPTIONS.join('\n') + (t.note ? '\n\n' + t.note : '')} aria-label="Assumptions">ⓘ</span>
      </div>
      <dl className="tax-rows">
        <div><dt>Taxable income</dt><dd>{money(per(t.taxable))}</dd></div>
        <div><dt className="tax-where">{fedLabel} <Flag id={flagId(loc.country)} title={countryOf(loc.country).name} /></dt><dd className="neg">{money(-per(t.federal))}</dd></div>
        <div>
          <dt className="tax-where">
            {regLabel} · {regionName(loc.country, loc.region)} <Flag id={flagId(loc.country, loc.region)} title={regionName(loc.country, loc.region)} />
          </dt>
          <dd className="neg">{hasIncomeTax(loc.country, loc.region) ? money(-per(t.regional)) : 'none'}</dd>
        </div>
        {t.lines.map((l) => (
          <div key={l.label} className="sub"><dt>incl. {l.label}</dt><dd>{money(per(l.amount))}</dd></div>
        ))}
        <div className="total"><dt>Total tax</dt><dd className="neg">{money(-per(t.total))}</dd></div>
      </dl>
      <div className="tax-rates">
        <span>Effective <b>{pct(t.effectiveRate)}</b></span>
        <span>Marginal <b>{pct(t.marginalRate)}</b></span>
        <span className="muted tax-where"><Flag id={flagId(loc.country)} title={countryOf(loc.country).name} /> {countryOf(loc.country).short}</span>
      </div>
    </div>
  );
}

function Zone({ kind, scenario, lib, totals }: { kind: Kind; scenario: Scenario; lib: Map<string, CardDef>; totals: ScenarioTotals }) {
  const addMissing = useStore((s) => s.addMissingVariables);
  const updateCard = useStore((s) => s.updateScenarioCard);
  const unlink = useStore((s) => s.unlinkScenarioCard);
  const remove = useStore((s) => s.removeScenarioCard);
  const move = useStore((s) => s.moveScenarioCard);
  const jump = useStore((s) => s.jumpToLibraryCard);
  const setDate = useStore((s) => s.setScenarioCardDate);
  const [state, setState] = useState<'idle' | 'accept' | 'reject' | 'duplicate'>('idle');

  const cards = scenario.cards.filter((c) => effectiveDef(c, lib).kind === kind);

  const classify = (e: DragEvent): 'accept' | 'reject' | 'duplicate' | null => {
    const types = e.dataTransfer.types;
    if (types.includes(DRAG_LIB(kind))) {
      const parent = types.find((t) => t.startsWith(DRAG_PARENT_PREFIX))?.slice(DRAG_PARENT_PREFIX.length);
      const dup = parent && scenario.cards.some((c) => c.linked && c.parentId?.toLowerCase() === parent);
      return dup ? 'duplicate' : 'accept';
    }
    if (types.includes(DRAG_MOVE(kind))) return 'accept';
    if (types.some((t) => t.startsWith('application/x-edi-lib-') || t.startsWith('application/x-edi-move-'))) return 'reject';
    return null;
  };

  return (
    <section
      className={`zone zone--${kind} zone--${state} cycle`}
      style={cycle(scenario.id + ':zone:' + kind, 180, 460)}
      aria-label={`${KIND_META[kind].plural} drop zone`}
      onDragOver={(e) => {
        const c = classify(e);
        if (!c) return;
        if (c === 'accept') {
          e.preventDefault();
          e.dataTransfer.dropEffect = e.dataTransfer.types.includes(DRAG_LIB(kind)) ? 'copy' : 'move';
        } else e.dataTransfer.dropEffect = 'none';
        if (state !== c) setState(c);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) setState('idle');
      }}
      onDrop={(e) => {
        setState('idle');
        const libId = e.dataTransfer.getData(DRAG_LIB(kind));
        const moveId = e.dataTransfer.getData(DRAG_MOVE(kind));
        if (libId) {
          e.preventDefault();
          addCardWithToast(scenario.id, libId);
        } else if (moveId) {
          e.preventDefault();
          move(scenario.id, moveId, null);
        }
      }}
    >
      <div className="zone-head">
        <h3>
          <span className={`kind-dot kind-dot--${kind}`} />
          {KIND_META[kind].plural}
        </h3>
        {kind === 'hours' && <HoursMeter weekly={totals.weeklyHours} />}
        <span className="zone-hint">
          {state === 'reject'
            ? `Only ${KIND_META[kind].label.toLowerCase()} cards belong here`
            : state === 'duplicate'
              ? 'Already linked here — unlink the existing copy to add another'
              : state === 'accept'
                ? 'Drop to add'
                : `${cards.length} card${cards.length === 1 ? '' : 's'}`}
        </span>
      </div>
      <div className="zone-cards">
        {cards.length === 0 && <div className="zone-empty">Drag {KIND_META[kind].label.toLowerCase()} cards here</div>}
        {cards.map((c) => {
          const def = effectiveDef(c, lib);
          const parentAlive = !!(c.parentId && lib.has(c.parentId));
          const linked = c.linked && parentAlive;
          return (
            <CardView
              key={c.id}
              def={def}
              seed={c.id}
              context="scenario"
              linked={linked}
              focusKey={c.id}
              onChange={(fn) => updateCard(scenario.id, c.id, fn)}
              dateOverride={linked ? c.date : undefined}
              libraryDate={linked ? lib.get(c.parentId!)?.date : undefined}
              onDate={linked ? (v) => setDate(scenario.id, c.id, v) : undefined}
              onUnlink={() => unlink(scenario.id, c.id)}
              onRemove={() => remove(scenario.id, c.id)}
              drag={{ type: DRAG_MOVE(kind), id: c.id }}
              dropAccept={DRAG_MOVE(kind)}
              onDropBefore={(dragged) => move(scenario.id, dragged, c.id)}
              onJumpToParent={linked && c.parentId ? () => jump(c.parentId!) : undefined}
              scope={totals.scope}
              onAddMissing={(names) => addMissing(scenario.id, names)}
              poi={scenario.poi ?? null}
              onSetPeriod={() => focusPeriod(scenario.id)}
              onOneTime={() => !isTimeAware(scenario) && toastNeedsPeriod(def.name, scenario.id)}
            />
          );
        })}
        {kind === 'income' && <TaxCard totals={totals} />}
      </div>
    </section>
  );
}

/** Scenario-specific values (e.g. Distance) that any card in this scenario can use by name. */
function VariablesZone({ scenario, lib, totals }: { scenario: Scenario; lib: Map<string, CardDef>; totals: ScenarioTotals }) {
  const addVar = useStore((s) => s.addScenarioVariable);
  const addMissing = useStore((s) => s.addMissingVariables);
  const updateVar = useStore((s) => s.updateScenarioVariable);
  const removeVar = useStore((s) => s.removeScenarioVariable);
  const clearFocus = useStore((s) => s.clearFocus);
  const focusTarget = useStore((s) => s.focusTarget);
  const [formulaFocus, setFormulaFocus] = useState<string | null>(null);
  const ref = useRef<HTMLElement>(null);

  // Which cards use each variable name.
  const usedBy = new Map<string, string[]>();
  for (const c of scenario.cards) {
    const def = effectiveDef(c, lib);
    for (const n of cardFreeNames(def)) {
      const k = n.toLowerCase();
      usedBy.set(k, [...(usedBy.get(k) ?? []), def.name]);
    }
  }

  // Names that cards (or other variables' formulas) use but no variable defines yet.
  const missing = new Map<string, { name: string; users: string[] }>();
  const need = (n: string, user: string) => {
    const k = n.toLowerCase();
    if (totals.scope.byName.has(k)) return;
    const m = missing.get(k) ?? { name: n, users: [] };
    if (!m.users.includes(user)) m.users.push(user);
    missing.set(k, m);
  };
  for (const c of scenario.cards) {
    const def = effectiveDef(c, lib);
    for (const n of cardFreeNames(def)) need(n, def.name);
  }
  const varRefs = scenario.variables
    .filter((v) => v.name.trim())
    .map((v) => ({ id: v.id, name: v.name.trim(), lower: v.name.trim().toLowerCase() }));
  for (const v of scenario.variables) {
    if (!v.expr.trim().startsWith('=')) continue;
    const src = v.expr.trim().slice(1);
    const user = v.name.trim() || 'a variable';
    for (const n of freeNames(src, varRefs)) need(n, user);
    // Other variables this formula refers to count as "used by" it.
    for (const r of varRefs) {
      if (r.id === v.id) continue;
      if (freeNames(src, varRefs.filter((x) => x.id !== r.id)).some((n) => n.toLowerCase() === r.lower)) {
        usedBy.set(r.lower, [...(usedBy.get(r.lower) ?? []), user]);
      }
    }
  }
  const missingList = [...missing.values()];

  // Focus a variable that was just created (auto-added by a card, or via + Variable).
  const target = focusTarget && scenario.variables.find((v) => focusTarget.id === v.id || focusTarget.id === v.id + ':name');
  const focus = target ? (focusTarget!.id.endsWith(':name') ? target.id + ':name' : target.id + ':expr') : null;
  useEffect(() => {
    if (!target || !focusTarget) return;
    ref.current?.querySelector(`[data-var="${target.id}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    const id = focusTarget.id;
    const t = setTimeout(() => clearFocus(id), 50);
    return () => clearTimeout(t);
  }, [target, focusTarget, clearFocus]);

  const insertName = (name: string) => {
    const el = document.activeElement as HTMLInputElement | null;
    const vid = el?.dataset.field;
    if (!el || !vid) return;
    const token = nameToken(name);
    const a = el.selectionStart ?? el.value.length;
    const before = el.value.slice(0, a);
    const pad = before && !/[\s(=+\-*/^,]$/.test(before) ? ' ' : '';
    updateVar(scenario.id, vid, (f) => { f.expr = before + pad + token + el.value.slice(el.selectionEnd ?? a); });
  };

  return (
    <section ref={ref} className="zone zone--vars cycle" style={cycle(scenario.id + ':zone:vars', 180, 460)} aria-label="Scenario variables">
      <div className="zone-head">
        <h3>
          <span className="kind-dot kind-dot--vars" />
          Variables
        </h3>
        <span className="zone-hint" title="Cards in this scenario can use these names in their formulas, e.g. =Fuel Price * Distance / 100">
          Used by name in this scenario’s cards
        </span>
      </div>
      <div className="zone-vars">
        {scenario.variables.length === 0 && missingList.length === 0 && (
          <div className="zone-empty">
            No variables yet. Add one, or add a card whose formula uses a name it doesn’t define.
          </div>
        )}
        {scenario.variables.map((v) => {
          const users = usedBy.get(v.name.trim().toLowerCase()) ?? [];
          return (
            <div key={v.id} className="var-row" data-var={v.id}>
              <FieldRow
                name={v.name}
                expr={v.expr}
                role="variable"
                fieldId={v.id}
                result={totals.scope.results.get(v.id)}
                readOnly={false}
                unit={null}
                focus={focus}
                names={scenario.variables.filter((x) => x.id !== v.id && x.name.trim()).map((x) => x.name.trim())}
                placeholder="value"
                onFocusFormula={setFormulaFocus}
                onName={(n) => updateVar(scenario.id, v.id, (f) => { f.name = n; })}
                onExpr={(e) => updateVar(scenario.id, v.id, (f) => { f.expr = e; })}
                onRemove={() => removeVar(scenario.id, v.id)}
              />
              <div className={'var-users' + (users.length ? '' : ' is-unused')}>
                {users.length ? `Used by ${[...new Set(users)].join(', ')}` : 'Unused'}
              </div>
            </div>
          );
        })}
        {formulaFocus && scenario.variables.length > 1 && (
          <div className="name-chips" onMouseDown={(e) => e.preventDefault()}>
            <span>Insert:</span>
            {scenario.variables
              .filter((v) => v.id !== formulaFocus && v.name.trim())
              .map((v) => (
                <button type="button" key={v.id} className="chip" onClick={() => insertName(v.name.trim())}>
                  {v.name.trim()}
                </button>
              ))}
          </div>
        )}
        {missingList.length > 0 && (
          <div className="needs var-missing">
            <span className="needs-label" title="Names used in this scenario’s formulas that no variable defines yet">
              <Icon name="variable" size={12} /> Missing:
            </span>
            {missingList.map((m) => (
              <button
                type="button"
                key={m.name}
                className="var-chip var-chip--add var-chip--suggest"
                title={`Used by ${m.users.join(', ')} — click to add`}
                onClick={() => addMissing(scenario.id, [m.name])}
              >
                <Icon name="plus" size={11} /> {m.name}
              </button>
            ))}
            {missingList.length > 1 && (
              <button type="button" className="var-chip var-chip--add" onClick={() => addMissing(scenario.id, missingList.map((m) => m.name))}>
                Add all
              </button>
            )}
          </div>
        )}
        <button type="button" className="glass-btn add-var" onClick={() => addVar(scenario.id)}>
          <Icon name="plus" size={14} /> Variable
        </button>
      </div>
    </section>
  );
}

export function TotalsFooter({ totals, seed, scenarioId }: { totals: ScenarioTotals; seed: string; scenarioId?: string }) {
  const period = useStore((s) => s.period);
  const pm = PERIODS.find((p) => p.id === period)!;
  const per = (n: number) => n / pm.perYear;
  // On phones the breakdown is collapsed so the sticky bar stays small.
  const [open, setOpen] = useState(false);
  return (
    <footer className={'totals cycle' + (open ? ' is-open' : '')} style={cycle(seed + ':totals', 120, 360)} aria-live="polite">
      <dl className="totals-grid">
        <div><dt>Gross income</dt><dd>{money(per(totals.grossIncome))}</dd></div>
        <div><dt>Income tax ({pct(totals.taxDetail.effectiveRate)})</dt><dd className="neg">{money(-per(totals.tax))}</dd></div>
        <div><dt>Net income</dt><dd>{money(per(totals.netIncome))}</dd></div>
        <div><dt>Expenses</dt><dd className="neg">{money(-per(totals.expenses))}</dd></div>
        <div>
          <dt>Hours</dt>
          <dd className={totals.overHours ? 'neg' : ''}>
            {hoursFmt(per(totals.hours))}
            {totals.overHours && <WarnMark title={OVER_HOURS_MSG} />}
          </dd>
        </div>
      </dl>
      <div className="headline">
        <div className="big">
          <span className="big-label">EDI <small>/{pm.short}</small></span>
          <span className={'big-value' + (totals.edi < 0 || totals.needsPeriod ? ' neg' : '')}>
            {totals.needsPeriod ? <>—<WarnMark title={NEEDS_PERIOD_MSG} /></> : <EdiAmount value={per(totals.edi)} />}
          </span>
        </div>
        <div className="big big--accent">
          <span className="big-label">EDI / hour</span>
          <span className={'big-value' + ((totals.ediPerHour ?? 0) < 0 || totals.needsPeriod ? ' neg' : '')}>
            <EdiPerHour t={totals} />
          </span>
        </div>
      </div>
      {totals.needsPeriod && (
        <p className="totals-warn">
          One-time cards need a Period of Interest (top of the scenario), such as “2026 · 1 year”.{' '}
          {scenarioId && <button type="button" className="link-btn" onClick={() => focusPeriod(scenarioId)}>Set period</button>}
        </p>
      )}
      {totals.poi && totals.periodEdi != null && (
        <p className="totals-period">
          Over <span title={poiDetail(totals.poi)}>{describePoi(totals.poi)}</span> ({totals.poiDays} days): EDI <b className={totals.periodEdi < 0 ? 'neg' : ''}>{money(totals.periodEdi)}</b>
          {(totals.oneTimeIncome > 0 || totals.oneTimeExpense > 0) && (
            <> · one-time {totals.oneTimeIncome > 0 && `+${money(totals.oneTimeIncome)}`}{totals.oneTimeIncome > 0 && totals.oneTimeExpense > 0 && ' / '}{totals.oneTimeExpense > 0 && money(-totals.oneTimeExpense)}</>
          )}
        </p>
      )}
      {totals.errors > 0 && <p className="totals-warn">{totals.errors} card{totals.errors > 1 ? 's have' : ' has'} errors (counted as 0).</p>}
      {totals.overHours && (
        <p className="totals-warn">
          Hours average {hoursFmt(totals.weeklyHours)}/week, more than the 168 h a week holds. EDI / hour isn’t computed until they fit.
        </p>
      )}
      {totals.hours <= 0 && totals.counts.income + totals.counts.expense > 0 && (
        <p className="totals-warn subtle">Add Hours cards to get an EDI / hour figure.</p>
      )}
      <button type="button" className="totals-toggle" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        {open ? 'Hide breakdown ▴' : `Breakdown ▾${totals.errors ? ' · ⚠ errors' : ''}`}
      </button>
    </footer>
  );
}
