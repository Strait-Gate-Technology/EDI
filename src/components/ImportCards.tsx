import { useState } from 'react';
import { liveProjects, useStore, type Project } from '../store';
import { FREQUENCIES, KINDS, KIND_META, type CardDef, type Kind } from '../types';
import { openDialog, toast } from './Dialog';
import { projectCounts, relTime } from './Projects';
import { Icon } from './ui';

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;

function cardSummary(c: CardDef): string {
  const freq = FREQUENCIES.find((f) => f.id === c.frequency)?.label ?? c.frequency;
  const v = c.value.trim();
  let val: string;
  if (v.startsWith('=')) val = 'Formula';
  else {
    const n = Number(v.replace(/[,$\s]/g, ''));
    if (!v || !Number.isFinite(n)) val = v || '—';
    else if (KIND_META[c.kind].unit === 'h') val = `${n.toLocaleString(undefined, { maximumFractionDigits: 2 })} h`;
    else val = n.toLocaleString(undefined, { style: 'currency', currency: 'USD', maximumFractionDigits: 2 });
  }
  return `${val} · ${freq}`;
}

function PickProject({ onPick }: { onPick: (p: Project) => void }) {
  const projects = useStore((s) => s.projects);
  const currentId = useStore((s) => s.currentProjectId);
  const others = liveProjects(projects).filter((p) => p.id !== currentId);
  if (!others.length)
    return <p className="import-empty">You have no other projects yet. Cards can be imported from any other project you create or open.</p>;
  return (
    <>
      <p className="import-lead">Choose a project to copy library cards from.</p>
      <ul className="project-list" aria-label="Projects to import from">
        {others.map((p) => {
          const n = p.data.library.length;
          return (
            <li key={p.id} className={'project-row' + (n ? '' : ' is-empty')}>
              <button type="button" className="project-main" disabled={!n} onClick={() => onPick(p)}>
                <span className="project-name">{p.name}</span>
                {p.description && <span className="project-desc">{p.description}</span>}
                <span className="project-meta">{n ? projectCounts(p) : 'No cards'} · edited {relTime(p.updatedAt)}</span>
              </button>
              {n > 0 && <Icon name="arrow" size={16} />}
            </li>
          );
        })}
      </ul>
    </>
  );
}

function PickCards({ from, first, onBack, close }: { from: Project; first?: Kind; onBack: () => void; close: (v?: string | null) => void }) {
  const [sel, setSel] = useState<Set<string>>(() => new Set());
  const kinds = first ? [first, ...KINDS.filter((k) => k !== first)] : KINDS;
  const toggle = (id: string) =>
    setSel((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  return (
    <>
      <div className="import-from">
        <button type="button" className="glass-btn small" onClick={onBack}>
          <Icon name="back" size={13} /> Projects
        </button>
        <span>
          From <strong>“{from.name}”</strong>
        </span>
      </div>
      <div className="import-groups">
        {kinds.map((kind) => {
          const cards = from.data.library.filter((c) => c.kind === kind);
          if (!cards.length) return null;
          const picked = cards.filter((c) => sel.has(c.id)).length;
          return (
            <section key={kind} className={`import-group lib-section--${kind}`} aria-label={KIND_META[kind].plural}>
              <h3>
                <span className={`kind-dot kind-dot--${kind}`} />
                {KIND_META[kind].plural}
                <span className={'import-count' + (picked ? ' is-on' : '')} aria-label={`${picked} of ${cards.length} selected`}>
                  {picked}/{cards.length}
                </span>
              </h3>
              <ul>
                {cards.map((c) => {
                  const on = sel.has(c.id);
                  return (
                    <li key={c.id}>
                      <button
                        type="button"
                        role="checkbox"
                        aria-checked={on}
                        className={'import-row' + (on ? ' is-on' : '')}
                        onClick={() => toggle(c.id)}
                      >
                        <span className={`kind-dot kind-dot--${kind}`} />
                        <span className="import-text">
                          <span className="import-name">{c.name || 'Untitled'}</span>
                          <small>{cardSummary(c)}</small>
                        </span>
                        <span className="check-circle" aria-hidden="true">{on && <Icon name="check" size={13} />}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })}
      </div>
      <div className="dialog-actions">
        <button type="button" className="glass-btn" onClick={() => close(null)}>Cancel</button>
        <button
          type="button"
          className="glass-btn dialog-ok"
          disabled={!sel.size}
          onClick={() => {
            const n = useStore.getState().importCards(from.id, [...sel]);
            close('imported');
            toast(`Imported ${plural(n, 'card')} from “${from.name}”`);
          }}
        >
          Import {sel.size ? plural(sel.size, 'card') : 'cards'}
        </button>
      </div>
    </>
  );
}

function ImportCards({ first, close }: { first?: Kind; close: (v?: string | null) => void }) {
  const [fromId, setFromId] = useState<string | null>(null);
  const from = useStore((s) => s.projects.find((p) => p.id === fromId && !p.deleted));
  return (
    <div className="import-cards">
      {from ? (
        <PickCards key={from.id} from={from} first={first} onBack={() => setFromId(null)} close={close} />
      ) : (
        <>
          <PickProject onPick={(p) => setFromId(p.id)} />
          <div className="dialog-actions">
            <button type="button" className="glass-btn" data-autofocus="true" onClick={() => close(null)}>Cancel</button>
          </div>
        </>
      )}
    </div>
  );
}

/** Library only: copy cards from another project into the open one's library. */
export function openImportCards(first?: Kind) {
  return openDialog({ title: 'Import cards', wide: true, render: (close) => <ImportCards first={first} close={close} /> });
}
