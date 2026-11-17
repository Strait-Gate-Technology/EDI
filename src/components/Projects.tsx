import { useState, type FormEvent } from 'react';
import { liveProjects, projectNameTaken, useStore, type Project } from '../store';
import { signInWithGoogle, signOut, syncConfigured } from '../firebase';
import { openDialog, toast } from './Dialog';
import { Icon } from './ui';

/* ---------------- helpers ---------------- */
export function relTime(t: number | null | undefined): string {
  if (!t) return '';
  const s = Math.max(0, (Date.now() - t) / 1000);
  if (s < 45) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  if (s < 86400 * 7) return `${Math.round(s / 86400)} d ago`;
  return new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;
export const projectCounts = (p: Project) => `${plural(p.data.scenarios.length, 'scenario')} · ${plural(p.data.library.length, 'card')}`;

function nameError(projects: Project[], name: string, exceptId?: string): string | null {
  if (!name.trim()) return 'Give your project a name.';
  if (projectNameTaken(projects, name, exceptId)) return `You already have a project called “${name.trim()}”.`;
  return null;
}

/* ---------------- account (login / sync) ---------------- */
function GoogleMark() {
  return (
    <svg width="16" height="16" viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.9 1.2 8 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.9 1.2 8 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  );
}

export function AccountBlock() {
  const account = useStore((s) => s.account);
  const [busy, setBusy] = useState(false);
  const u = account.user;

  if (u) {
    const status =
      account.status === 'syncing' ? 'Syncing…'
      : account.status === 'synced' ? `Synced · ${relTime(account.lastSync)}`
      : account.status === 'offline' ? 'Offline · changes will sync when you’re back'
      : account.status === 'error' ? 'Couldn’t sync · will retry'
      : 'Signed in';
    return (
      <div className="account-block is-in">
        {u.avatar ? <img className="account-avatar" src={u.avatar} alt="" referrerPolicy="no-referrer" /> : <span className="account-avatar">{(u.name ?? u.email).charAt(0).toUpperCase()}</span>}
        <div className="account-who">
          <strong>{u.name ?? u.email}</strong>
          <small className={'account-status is-' + account.status} title={account.error}>
            <Icon name="cloud" size={12} /> {status}
          </small>
        </div>
        <button type="button" className="glass-btn small" onClick={() => signOut().catch((e) => toast(`Couldn’t sign out: ${e.message ?? e}`))}>
          Sign out
        </button>
      </div>
    );
  }

  return (
    <div className="account-block">
      <button
        type="button"
        className="glass-btn google-btn"
        disabled={!syncConfigured || busy}
        title={syncConfigured ? 'Sign in with your Google account' : 'Sync isn’t configured on this site'}
        onClick={async () => {
          setBusy(true);
          try {
            await signInWithGoogle(); // Google popup (or a redirect where popups are blocked)
          } catch (e) {
            toast(`Couldn’t log in with Google: ${e instanceof Error ? e.message : String(e)}`);
          } finally {
            setBusy(false);
          }
        }}
      >
        <GoogleMark /> {busy ? 'Opening Google…' : 'Login with Google'}
      </button>
      <p className="account-hint">Logging in keeps your work safe if this browser’s data is cleared, and syncs your projects across devices.</p>
    </div>
  );
}

/* ---------------- New project ---------------- */
function NewProjectForm({ close }: { close: (v?: string | null) => void }) {
  const projects = useStore((s) => s.projects);
  const [name, setName] = useState('');
  const [desc, setDesc] = useState('');
  const [touched, setTouched] = useState(false);
  const err = nameError(projects, name);
  const shownErr = err && (touched || name.trim() !== '') ? err : null;

  const submit = (e?: FormEvent) => {
    e?.preventDefault();
    setTouched(true);
    if (err) return;
    useStore.getState().createProject(name.trim(), desc.trim() || undefined);
    close('created');
    toast(`Created “${name.trim()}”`);
  };

  return (
    <form className="project-form" onSubmit={submit}>
      <label className="form-field">
        <span>Name</span>
        <input
          className={'text-input' + (shownErr ? ' is-invalid' : '')}
          value={name}
          maxLength={80}
          placeholder="e.g. Job offers 2027"
          data-autofocus="true"
          aria-invalid={!!shownErr}
          aria-describedby="np-err"
          onChange={(e) => setName(e.target.value)}
          onBlur={() => name && setTouched(true)}
        />
        <small id="np-err" className="form-error" role="alert">{shownErr ?? ''}</small>
      </label>
      <label className="form-field">
        <span>Description <em>(optional)</em></span>
        <textarea
          className="text-input"
          rows={3}
          maxLength={500}
          value={desc}
          placeholder="What are you comparing?"
          onChange={(e) => setDesc(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) submit();
          }}
        />
      </label>
      <div className="dialog-actions">
        <button type="button" className="glass-btn" onClick={() => close(null)}>Cancel</button>
        <button type="submit" className="glass-btn dialog-ok" disabled={!!err}>Create</button>
      </div>
      <AccountBlock />
    </form>
  );
}

export function openNewProject() {
  return openDialog({ title: 'New project', render: (close) => <NewProjectForm close={close} /> });
}

/* ---------------- Open project ---------------- */
function ProjectRow({ p, current, onOpen }: { p: Project; current: boolean; onOpen: () => void }) {
  const projects = useStore((s) => s.projects);
  const signedIn = useStore((s) => !!s.account.user);
  const [mode, setMode] = useState<'idle' | 'menu' | 'rename' | 'delete'>('idle');
  const [name, setName] = useState(p.name);
  const [desc, setDesc] = useState(p.description ?? '');
  const err = nameError(projects, name, p.id);

  if (mode === 'rename')
    return (
      <li className="project-row is-editing">
        <form
          className="project-form compact"
          onSubmit={(e) => {
            e.preventDefault();
            if (err) return;
            useStore.getState().updateProjectInfo(p.id, name, desc);
            setMode('idle');
          }}
        >
          <input className={'text-input' + (err ? ' is-invalid' : '')} value={name} maxLength={80} aria-label="Project name" data-autofocus="true" autoFocus onChange={(e) => setName(e.target.value)} />
          <small className="form-error" role="alert">{err ?? ''}</small>
          <textarea className="text-input" rows={2} maxLength={500} value={desc} placeholder="Description (optional)" aria-label="Description" onChange={(e) => setDesc(e.target.value)} />
          <div className="row-actions">
            <button type="button" className="glass-btn small" onClick={() => { setName(p.name); setDesc(p.description ?? ''); setMode('idle'); }}>Cancel</button>
            <button type="submit" className="glass-btn small dialog-ok" disabled={!!err}>Save</button>
          </div>
        </form>
      </li>
    );

  if (mode === 'delete')
    return (
      <li className="project-row is-confirm">
        <p>
          Delete <strong>“{p.name}”</strong> ({projectCounts(p)})?{' '}
          {signedIn ? 'It’s removed from all your devices.' : 'This can’t be undone.'}
        </p>
        <div className="row-actions">
          <button type="button" className="glass-btn small" autoFocus onClick={() => setMode('idle')}>Cancel</button>
          <button
            type="button"
            className="glass-btn small dialog-ok is-danger"
            onClick={() => {
              useStore.getState().deleteProject(p.id);
              toast(`Deleted “${p.name}”`);
            }}
          >
            Delete project
          </button>
        </div>
      </li>
    );

  return (
    <li className={'project-row' + (current ? ' is-current' : '')}>
      <button type="button" className="project-main" onClick={onOpen} title={current ? 'This project is open' : `Open “${p.name}”`}>
        <span className="project-name">
          {p.name}
          {current && <span className="badge">Open</span>}
        </span>
        {p.description && <span className="project-desc">{p.description}</span>}
        <span className="project-meta">{projectCounts(p)} · edited {relTime(p.updatedAt)}</span>
      </button>
      {mode === 'menu' ? (
        <div className="row-actions">
          <button type="button" className="glass-btn small" autoFocus onClick={() => setMode('rename')}>Rename</button>
          <button type="button" className="glass-btn small danger" onClick={() => setMode('delete')}>Delete</button>
          <button type="button" className="glass-btn icon-btn small-icon" aria-label="Close options" onClick={() => setMode('idle')}><Icon name="x" size={14} /></button>
        </div>
      ) : (
        <button type="button" className="glass-btn icon-btn small-icon" aria-label={`Options for ${p.name}`} title="Rename or delete" onClick={() => setMode('menu')}>
          <Icon name="more" size={16} />
        </button>
      )}
    </li>
  );
}

function OpenProjectList({ close }: { close: (v?: string | null) => void }) {
  const all = useStore((s) => s.projects);
  const currentId = useStore((s) => s.currentProjectId);
  const list = liveProjects(all);
  return (
    <div className="project-picker">
      <button
        type="button"
        className="glass-btn new-project-link"
        onClick={() => {
          close('new');
          void openNewProject();
        }}
      >
        <Icon name="plus" size={14} /> New project
      </button>
      <ul className="project-list" aria-label="Your projects">
        {list.map((p) => (
          <ProjectRow
            key={p.id}
            p={p}
            current={p.id === currentId}
            onOpen={() => {
              if (p.id !== currentId) {
                useStore.getState().openProject(p.id);
                toast(`Opened “${p.name}”`);
              }
              close('opened');
            }}
          />
        ))}
      </ul>
      <div className="dialog-actions">
        <button type="button" className="glass-btn" data-autofocus="true" onClick={() => close(null)}>Close</button>
      </div>
      <AccountBlock />
    </div>
  );
}

export function openProjects() {
  return openDialog({ title: 'Your projects', wide: true, render: (close) => <OpenProjectList close={close} /> });
}
