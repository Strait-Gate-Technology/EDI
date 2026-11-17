import { DEFAULT_PROJECT_NAME, liveProjects, uniqueProjectName, useStore, type Project } from './store';
import { getFirebase, syncConfigured, type Fb } from './firebase';

/**
 * Project sync with Firestore: users/{uid}/projects/{projectId}. Each project is one document; when two copies differ, the one
 * with the newer `updatedAt` wins (deletions are tombstones, so they sync too).
 *
 * `known` remembers, per project, the `updatedAt` last confirmed by the server. Anything
 * whose `updatedAt` differs from it is a local change still to push; it is kept in
 * localStorage so unsynced edits survive a reload or going offline.
 */
const KNOWN_KEY = 'edi-sync-known';
const BATCH = 400; // Firestore allows 500 writes per batch
const PUSH_DELAY = 1500;
const PULL_GAP = 10_000;

/** Stored document. `data` is JSON text: Firestore rejects nested arrays and `undefined`. */
interface Doc {
  name: string;
  description: string | null;
  data: string;
  createdAt: number;
  updatedAt: number;
  deleted: boolean;
}

type Known = Record<string, number>;

function readKnown(): Known {
  try {
    return JSON.parse(localStorage.getItem(KNOWN_KEY) ?? '{}') as Known;
  } catch {
    return {};
  }
}
function writeKnown(k: Known) {
  try {
    localStorage.setItem(KNOWN_KEY, JSON.stringify(k));
  } catch {
    /* storage full / blocked: we'll just push again */
  }
}

const toDoc = (p: Project): Doc => ({
  name: p.name,
  description: p.description ?? null,
  data: JSON.stringify(p.data),
  createdAt: Math.round(p.createdAt),
  updatedAt: Math.round(p.updatedAt),
  deleted: !!p.deleted,
});

const fromDoc = (id: string, d: Doc): Project => ({
  id,
  name: d.name,
  ...(d.description ? { description: d.description } : {}),
  createdAt: Number(d.createdAt),
  updatedAt: Number(d.updatedAt),
  ...(d.deleted ? { deleted: true } : {}),
  data: JSON.parse(d.data) as Project['data'],
});

const isUntouchedDefault = (p: Project) =>
  !p.deleted && p.name === DEFAULT_PROJECT_NAME && !p.description && p.data.library.length === 0 && p.data.scenarios.length === 0;

let fb: Fb | null = null;
let fs: typeof import('firebase/firestore') | null = null;
let userId: string | null = null;
let known: Known = readKnown();
let chain: Promise<void> = Promise.resolve();
let pushTimer: ReturnType<typeof setTimeout> | undefined;
let lastPull = 0;

const setStatus = (status: 'syncing' | 'synced' | 'offline' | 'error' | 'local', error?: string) =>
  useStore.getState().setAccount((a) => {
    a.status = status;
    if (status === 'synced') a.lastSync = Date.now();
    if (error) a.error = error;
    else delete a.error;
  });

/** Run sync jobs one at a time. */
function queue(job: () => Promise<void>) {
  chain = chain.then(job).catch((e: unknown) => {
    const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
    setStatus(offline ? 'offline' : 'error', e instanceof Error ? e.message : String(e));
  });
  return chain;
}

const dirty = () => useStore.getState().projects.filter((p) => known[p.id] !== p.updatedAt);

async function push() {
  if (!fb || !fs || !userId) return;
  const list = dirty();
  if (!list.length) return;
  setStatus('syncing');
  for (let i = 0; i < list.length; i += BATCH) {
    const batch = fs.writeBatch(fb.db);
    for (const p of list.slice(i, i + BATCH)) batch.set(fs.doc(fb.db, 'users', userId, 'projects', p.id), toDoc(p));
    await batch.commit();
  }
  for (const p of list) known[p.id] = p.updatedAt;
  writeKnown(known);
  setStatus(dirty().length ? 'syncing' : 'synced');
  if (dirty().length) schedulePush();
}

async function pull(firstLogin = false) {
  if (!fb || !fs || !userId) return;
  setStatus('syncing');
  lastPull = Date.now();
  const snap = await fs.getDocsFromServer(fs.collection(fb.db, 'users', userId, 'projects'));
  const remote = new Map<string, Project>();
  for (const d of snap.docs) {
    try {
      remote.set(d.id, fromDoc(d.id, d.data() as Doc));
    } catch {
      /* unreadable document: leave it alone */
    }
  }
  const local = useStore.getState().projects;
  const remoteHasLive = [...remote.values()].some((p) => !p.deleted);

  const merged: Project[] = [];
  let changed = false;
  for (const l of local) {
    const r = remote.get(l.id);
    remote.delete(l.id);
    if (!r) {
      // Local-only. On first login, a never-used blank project isn't worth adding to the account.
      if (firstLogin && remoteHasLive && isUntouchedDefault(l)) { changed = true; continue; }
      merged.push(l);
    } else if (r.updatedAt > l.updatedAt) {
      merged.push(r);
      known[r.id] = r.updatedAt;
      changed = true;
    } else {
      merged.push(l);
      if (r.updatedAt === l.updatedAt) known[l.id] = l.updatedAt;
    }
  }
  for (const r of remote.values()) {
    merged.push(r);
    known[r.id] = r.updatedAt;
    changed = true;
  }

  // Two different projects can't share a name: rename the one the server doesn't have yet.
  const seen: Project[] = [];
  for (let i = 0; i < merged.length; i++) {
    const p = merged[i];
    if (p.deleted) continue;
    if (seen.some((q) => q.name.trim().toLowerCase() === p.name.trim().toLowerCase()) && known[p.id] !== p.updatedAt) {
      merged[i] = { ...p, name: uniqueProjectName(liveProjects(merged), p.name), updatedAt: Date.now() };
      changed = true;
    }
    seen.push(merged[i]);
  }

  writeKnown(known);
  if (changed) useStore.getState().applyProjects(merged);
  await push();
  setStatus(dirty().length ? 'syncing' : 'synced');
}

function schedulePush() {
  clearTimeout(pushTimer);
  pushTimer = setTimeout(() => queue(push), PUSH_DELAY);
}

function onSignedIn(id: string, email: string, meta: Record<string, unknown>) {
  const first = userId !== id;
  if (first && userId) {
    // A different account on this device: start its merge from scratch.
    known = {};
    writeKnown(known);
  }
  userId = id;
  useStore.getState().setAccount((a) => {
    a.user = {
      id,
      email,
      name: (meta.full_name ?? meta.name) as string | undefined,
      avatar: (meta.avatar_url ?? meta.picture) as string | undefined,
    };
  });
  if (first) queue(() => pull(true));
}

function onSignedOut() {
  userId = null;
  clearTimeout(pushTimer);
  // Local projects stay on the device; the next login merges them again.
  known = {};
  writeKnown(known);
  useStore.getState().setAccount((a) => {
    a.user = null;
    a.status = 'local';
    a.lastSync = null;
    delete a.error;
  });
}

/** Start listening for auth changes and local edits. Safe to call once at startup. */
export async function initSync() {
  if (!syncConfigured) return;
  fb = await getFirebase();
  if (!fb) return;
  const [auth, firestore] = await Promise.all([import('firebase/auth'), import('firebase/firestore')]);
  fs = firestore;

  auth.onAuthStateChanged(fb.auth, (user) => {
    if (user) {
      onSignedIn(user.uid, user.email ?? '', { full_name: user.displayName ?? undefined, avatar_url: user.photoURL ?? undefined });
    } else if (userId) onSignedOut();
  });

  // Local edits → debounced push.
  useStore.subscribe((s, prev) => {
    if (userId && s.projects !== prev.projects && dirty().length) {
      setStatus('syncing');
      schedulePush();
    }
  });

  // Pick up other devices' edits when coming back to the tab.
  const refresh = () => {
    if (!userId || Date.now() - lastPull < PULL_GAP) return;
    queue(() => pull());
  };
  window.addEventListener('focus', refresh);
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && refresh());
  window.addEventListener('online', () => userId && queue(() => pull()));
  window.addEventListener('offline', () => userId && setStatus('offline'));
}
