import {
  DeployedPokemonSummary,
  InitiativeBackupPayload,
  InitiativeEntry,
  InitiativeSyncState,
  SavedEncounter,
} from '../types/pokemon5e';

const BACKUP_STORAGE_KEY = 'pokemon5e-initiative-backup-v1';
const ZUSTAND_STORAGE_KEY = 'pokemon5e-obr-sheet-v1';
const IDB_NAME = 'pokemon5e-initiative-db';
const IDB_STORE = 'snapshots';
const IDB_KEY = 'current';
const BROADCAST_CHANNEL_NAME = 'pokemon5e-initiative-sync';
export const MAX_SAVED_ENCOUNTERS = 12;

export function parseTimestampMs(iso?: string | null): number {
  if (!iso || typeof iso !== 'string') return 0;
  const parsed = Date.parse(iso);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function nextMonotonicTimestamp(prevIso?: string | null): string {
  const prevMs = parseTimestampMs(prevIso);
  const nextMs = Math.max(Date.now(), prevMs + 1);
  return new Date(nextMs).toISOString();
}

export function normalizeRevision(rev?: number | null): number {
  if (typeof rev !== 'number' || !Number.isFinite(rev) || rev < 0) {
    return 0;
  }
  return Math.floor(rev);
}

export function nextRevision(prevRev?: number | null): number {
  return normalizeRevision(prevRev) + 1;
}

export function sanitizeDeployedPokemonList(
  raw: unknown
): DeployedPokemonSummary[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const cleaned = raw
    .filter(
      (item): item is DeployedPokemonSummary =>
        Boolean(
          item &&
            typeof item === 'object' &&
            typeof (item as DeployedPokemonSummary).id === 'string' &&
            typeof (item as DeployedPokemonSummary).name === 'string'
        )
    )
    .map((item) => {
      const cleanTempHp = Math.max(
        0,
        Math.floor(Number.isFinite(Number(item.tempHp)) ? Number(item.tempHp) : 0)
      );
      return {
        id: item.id,
        name: item.name,
        species: typeof item.species === 'string' ? item.species : item.name,
        avatarUrl: typeof item.avatarUrl === 'string' ? item.avatarUrl : undefined,
        hpCurrent: Math.max(
          0,
          Math.floor(Number.isFinite(Number(item.hpCurrent)) ? Number(item.hpCurrent) : 0)
        ),
        hpMax: Math.max(
          1,
          Math.floor(Number.isFinite(Number(item.hpMax)) ? Number(item.hpMax) : 1)
        ),
        ...(cleanTempHp > 0 ? { tempHp: cleanTempHp } : {}),
        statusCondition:
          typeof item.statusCondition === 'string' ? item.statusCondition : undefined,
        profBonus:
          typeof item.profBonus === 'number' && Number.isFinite(item.profBonus)
            ? item.profBonus
            : undefined,
        linkedTokenName:
          typeof item.linkedTokenName === 'string' ? item.linkedTokenName : undefined,
      };
    });
  return cleaned;
}

export function sanitizeInitiativeEntries(
  rawEntries: unknown,
  includeHidden = true
): InitiativeEntry[] {
  if (!Array.isArray(rawEntries)) return [];
  return rawEntries
    .filter(
      (item): item is InitiativeEntry =>
        Boolean(
          item &&
            typeof item === 'object' &&
            typeof (item as InitiativeEntry).id === 'string' &&
            typeof (item as InitiativeEntry).characterName === 'string' &&
            typeof (item as InitiativeEntry).initiative === 'number'
        )
    )
    .filter((item) => includeHidden || item.visibility === 'visible')
    .map((item) => {
      const cleanTempHp = Math.max(
        0,
        Math.floor(Number.isFinite(Number(item.tempHp)) ? Number(item.tempHp) : 0)
      );
      return {
        ...item,
        visibility: item.visibility === 'hidden' ? 'hidden' : 'visible',
        tempHp: cleanTempHp > 0 ? cleanTempHp : undefined,
        avatarUrl: typeof item.avatarUrl === 'string' ? item.avatarUrl : undefined,
        profBonus:
          typeof item.profBonus === 'number' && Number.isFinite(item.profBonus)
            ? item.profBonus
            : undefined,
        deployedPokemon: sanitizeDeployedPokemonList(item.deployedPokemon),
        hasActed: Boolean(item.hasActed),
        updatedAt:
          typeof item.updatedAt === 'string'
            ? item.updatedAt
            : new Date().toISOString(),
      };
    });
}

export function sanitizeInitiativeSyncState(
  raw: unknown,
  includeHidden = true
): InitiativeSyncState | null {
  if (!raw || typeof raw !== 'object') return null;
  const candidate = raw as Partial<InitiativeSyncState>;
  if (!Array.isArray(candidate.entries)) return null;

  const entries = sanitizeInitiativeEntries(candidate.entries, includeHidden);
  const rawRound =
    typeof candidate.round === 'number' && Number.isFinite(candidate.round)
      ? candidate.round
      : 1;
  const round = Math.max(1, Math.floor(rawRound));

  const rawTurnIndex =
    typeof candidate.turnIndex === 'number' && Number.isFinite(candidate.turnIndex)
      ? Math.floor(candidate.turnIndex)
      : 0;
  const turnIndex =
    entries.length > 0
      ? Math.max(0, Math.min(rawTurnIndex, entries.length - 1))
      : 0;

  const revision = normalizeRevision(candidate.revision);
  const authorRole =
    candidate.authorRole === 'GM' || candidate.authorRole === 'PLAYER'
      ? candidate.authorRole
      : undefined;
  const clearedAt =
    typeof candidate.clearedAt === 'string' && candidate.clearedAt.trim()
      ? candidate.clearedAt
      : undefined;

  return {
    entries,
    turnIndex,
    round,
    updatedAt: typeof candidate.updatedAt === 'string' ? candidate.updatedAt : '',
    revision,
    ...(authorRole ? { authorRole } : {}),
    ...(clearedAt ? { clearedAt } : {}),
  };
}

export function sanitizeSavedEncounters(raw: unknown): SavedEncounter[] {
  if (!Array.isArray(raw)) return [];
  const result: SavedEncounter[] = [];

  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const candidate = item as Partial<SavedEncounter>;
    if (typeof candidate.id !== 'string' || typeof candidate.title !== 'string') {
      continue;
    }
    const cleanState = sanitizeInitiativeSyncState(candidate.state, true);
    if (!cleanState) continue;

    const now = new Date().toISOString();
    result.push({
      id: candidate.id,
      title: candidate.title.trim() || 'Encounter',
      createdAt:
        typeof candidate.createdAt === 'string' ? candidate.createdAt : now,
      updatedAt:
        typeof candidate.updatedAt === 'string' ? candidate.updatedAt : now,
      autoArchived: Boolean(candidate.autoArchived),
      state: cleanState,
    });
  }

  return result
    .sort((a, b) => parseTimestampMs(b.updatedAt) - parseTimestampMs(a.updatedAt))
    .slice(0, MAX_SAVED_ENCOUNTERS);
}

export function sanitizeBackupPayload(
  raw: unknown,
  includeHidden = true
): InitiativeBackupPayload | null {
  if (!raw || typeof raw !== 'object') return null;
  const candidate = raw as Partial<InitiativeBackupPayload>;
  const active = sanitizeInitiativeSyncState(candidate.active, includeHidden);
  if (!active) return null;

  return {
    active,
    savedEncounters: sanitizeSavedEncounters(candidate.savedEncounters),
  };
}

export function mergeSavedEncounters(
  primary: SavedEncounter[],
  secondary: SavedEncounter[]
): SavedEncounter[] {
  const byId = new Map<string, SavedEncounter>();

  for (const item of [...secondary, ...primary]) {
    const existing = byId.get(item.id);
    if (!existing) {
      byId.set(item.id, item);
      continue;
    }
    if (parseTimestampMs(item.updatedAt) >= parseTimestampMs(existing.updatedAt)) {
      byId.set(item.id, item);
    }
  }

  return Array.from(byId.values())
    .sort((a, b) => parseTimestampMs(b.updatedAt) - parseTimestampMs(a.updatedAt))
    .slice(0, MAX_SAVED_ENCOUNTERS);
}

export function areInitiativeStatesEquivalent(
  a: InitiativeSyncState | null | undefined,
  b: InitiativeSyncState | null | undefined
): boolean {
  if (!a || !b) return false;
  if (a.round !== b.round || a.turnIndex !== b.turnIndex) return false;
  if ((a.clearedAt || '') !== (b.clearedAt || '')) return false;
  if (a.entries.length !== b.entries.length) return false;

  for (let i = 0; i < a.entries.length; i += 1) {
    const ea = a.entries[i];
    const eb = b.entries[i];
    if (
      ea.id !== eb.id ||
      ea.initiative !== eb.initiative ||
      ea.characterName !== eb.characterName ||
      Boolean(ea.hasActed) !== Boolean(eb.hasActed) ||
      ea.hpText !== eb.hpText ||
      (ea.tempHp ?? 0) !== (eb.tempHp ?? 0) ||
      ea.ac !== eb.ac ||
      ea.profBonus !== eb.profBonus ||
      ea.avatarUrl !== eb.avatarUrl ||
      (ea.statusCondition || 'Healthy') !== (eb.statusCondition || 'Healthy') ||
      JSON.stringify(ea.deployedPokemon ?? []) !== JSON.stringify(eb.deployedPokemon ?? [])
    ) {
      return false;
    }
  }

  return true;
}

export function pickNewerInitiativeState(
  local: InitiativeSyncState | null,
  remote: InitiativeSyncState | null,
  options?: { preferRemoteAuthoritative?: boolean }
): 'local' | 'remote' | 'equal' {
  if (!local && !remote) return 'equal';
  if (local && !remote) return 'local';
  if (!local && remote) return 'remote';
  if (!local || !remote) return 'equal';

  // Never let empty wipe non-empty unless it carries an explicit newer revision/timestamp or authoritative GM clear
  const localRev = normalizeRevision(local.revision);
  const remoteRev = normalizeRevision(remote.revision);
  const localMs = parseTimestampMs(local.updatedAt);
  const remoteMs = parseTimestampMs(remote.updatedAt);
  const localClearedMs = parseTimestampMs(local.clearedAt);
  const remoteClearedMs = parseTimestampMs(remote.clearedAt);

  // Authoritative GM clear ("Selesai & Arsipkan") overrides stale non-empty states when newer
  if (
    options?.preferRemoteAuthoritative &&
    remote.authorRole === 'GM' &&
    remote.entries.length === 0 &&
    remoteClearedMs > localClearedMs &&
    (remoteRev > localRev || local.authorRole !== 'GM' || remoteClearedMs > localMs)
  ) {
    return 'remote';
  }

  if (remoteRev !== localRev) {
    if (remoteRev > localRev) return 'remote';
    // Even if localRev is somehow higher, an explicit GM-authored remote update beats stale non-GM local state
    if (
      options?.preferRemoteAuthoritative &&
      remote.authorRole === 'GM' &&
      local.authorRole !== 'GM' &&
      (remoteMs >= localMs || remote.entries.length > 0 || remoteClearedMs > localMs)
    ) {
      return 'remote';
    }
    return 'local';
  }

  // Equal revision: authoritative GM update always beats non-GM local state if contents differ
  if (
    options?.preferRemoteAuthoritative &&
    remote.authorRole === 'GM' &&
    local.authorRole !== 'GM' &&
    !areInitiativeStatesEquivalent(local, remote)
  ) {
    return 'remote';
  }

  // Fallback for legacy states without revisions: compare timestamps
  if (localMs > remoteMs) {
    // When clocks are skewed across devices, an authoritative remote snapshot with different state wins if requested
    if (
      options?.preferRemoteAuthoritative &&
      remote.authorRole === 'GM' &&
      !areInitiativeStatesEquivalent(local, remote)
    ) {
      return 'remote';
    }
    return 'local';
  }
  if (remoteMs > localMs) return 'remote';

  // Tie-break when timestamps and revisions are identical: never let empty wipe non-empty
  if (local.entries.length > 0 && remote.entries.length === 0) return 'local';
  if (remote.entries.length > 0 && local.entries.length === 0) return 'remote';
  if (
    options?.preferRemoteAuthoritative &&
    !areInitiativeStatesEquivalent(local, remote)
  ) {
    return 'remote';
  }
  return 'equal';
}

function readLocalStorageBackup(): InitiativeBackupPayload | null {
  if (typeof window === 'undefined') return null;

  try {
    const raw = window.localStorage.getItem(BACKUP_STORAGE_KEY);
    if (raw) {
      const parsed = sanitizeBackupPayload(JSON.parse(raw), true);
      if (parsed) return parsed;
    }
  } catch {
    // Ignore storage parse error
  }

  // Fallback to Zustand's persisted key if backup key has not been written yet
  try {
    const rawZustand = window.localStorage.getItem(ZUSTAND_STORAGE_KEY);
    if (rawZustand) {
      const parsedWrapper = JSON.parse(rawZustand) as {
        state?: {
          initiativeList?: unknown;
          initiativeTurnIndex?: unknown;
          initiativeRound?: unknown;
          initiativeUpdatedAt?: unknown;
          initiativeRevision?: unknown;
          initiativeAuthorRole?: unknown;
          initiativeClearedAt?: unknown;
          savedEncounters?: unknown;
        };
      };
      const st = parsedWrapper?.state;
      if (st && Array.isArray(st.initiativeList)) {
        const active = sanitizeInitiativeSyncState(
          {
            entries: st.initiativeList,
            turnIndex: st.initiativeTurnIndex,
            round: st.initiativeRound,
            updatedAt: st.initiativeUpdatedAt,
            revision: st.initiativeRevision,
            authorRole: st.initiativeAuthorRole,
            clearedAt: st.initiativeClearedAt,
          },
          true
        );
        if (active) {
          return {
            active,
            savedEncounters: sanitizeSavedEncounters(st.savedEncounters),
          };
        }
      }
    }
  } catch {
    // Ignore zustand fallback error
  }

  return null;
}

function openBackupDb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || typeof window.indexedDB === 'undefined') {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const request = window.indexedDB.open(IDB_NAME, 1);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function readIndexedDbBackup(): Promise<InitiativeBackupPayload | null> {
  const db = await openBackupDb();
  if (!db) return null;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const store = tx.objectStore(IDB_STORE);
      const req = store.get(IDB_KEY);
      req.onsuccess = () => {
        resolve(sanitizeBackupPayload(req.result, true));
      };
      req.onerror = () => resolve(null);
      tx.oncomplete = () => db.close();
      tx.onerror = () => db.close();
    } catch {
      db.close();
      resolve(null);
    }
  });
}

async function writeIndexedDbBackup(payload: InitiativeBackupPayload): Promise<void> {
  const db = await openBackupDb();
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      const store = tx.objectStore(IDB_STORE);
      store.put(payload, IDB_KEY);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

function broadcastCrossFrame(payload: InitiativeBackupPayload): void {
  if (typeof window === 'undefined' || typeof BroadcastChannel === 'undefined') {
    return;
  }
  try {
    const channel = new BroadcastChannel(BROADCAST_CHANNEL_NAME);
    channel.postMessage(payload);
    channel.close();
  } catch {
    // Ignore broadcast failure in restricted environments
  }
}

export async function saveLocalInitiativeBackup(
  payload: InitiativeBackupPayload,
  options?: { skipBroadcast?: boolean }
): Promise<void> {
  const clean = sanitizeBackupPayload(payload, true);
  if (!clean) return;

  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(BACKUP_STORAGE_KEY, JSON.stringify(clean));
    } catch {
      // Ignore quota or third-party iframe storage restriction
    }
  }

  if (!options?.skipBroadcast) {
    broadcastCrossFrame(clean);
  }

  await writeIndexedDbBackup(clean);
}

export async function loadLocalInitiativeBackup(): Promise<InitiativeBackupPayload | null> {
  const lsBackup = readLocalStorageBackup();
  const idbBackup = await readIndexedDbBackup();

  if (!lsBackup && !idbBackup) return null;
  if (lsBackup && !idbBackup) return lsBackup;
  if (!lsBackup && idbBackup) return idbBackup;
  if (!lsBackup || !idbBackup) return null;

  const winner = pickNewerInitiativeState(lsBackup.active, idbBackup.active);
  const chosenActive = winner === 'remote' ? idbBackup.active : lsBackup.active;

  return {
    active: chosenActive,
    savedEncounters: mergeSavedEncounters(
      lsBackup.savedEncounters,
      idbBackup.savedEncounters
    ),
  };
}

export function subscribeCrossFrameInitiative(
  onUpdate: (payload: InitiativeBackupPayload) => void
): () => void {
  if (typeof window === 'undefined') return () => {};

  let channel: BroadcastChannel | null = null;
  if (typeof BroadcastChannel !== 'undefined') {
    try {
      channel = new BroadcastChannel(BROADCAST_CHANNEL_NAME);
      channel.onmessage = (event) => {
        const clean = sanitizeBackupPayload(event.data, true);
        if (clean) onUpdate(clean);
      };
    } catch {
      channel = null;
    }
  }

  const handleStorage = (event: StorageEvent) => {
    if (event.key !== BACKUP_STORAGE_KEY || !event.newValue) return;
    try {
      const clean = sanitizeBackupPayload(JSON.parse(event.newValue), true);
      if (clean) onUpdate(clean);
    } catch {
      // Ignore parse error
    }
  };

  window.addEventListener('storage', handleStorage);

  return () => {
    window.removeEventListener('storage', handleStorage);
    try {
      channel?.close();
    } catch {
      // Ignore
    }
  };
}

export function buildDefaultEncounterTitle(
  entries: InitiativeEntry[],
  round: number,
  autoArchived = false
): string {
  const roundTag = `R${String(Math.max(1, round)).padStart(2, '0')}`;
  if (entries.length === 0) {
    return autoArchived ? `Arsip ${roundTag}` : `Encounter ${roundTag}`;
  }
  const leadName = entries[0].characterName;
  const suffix =
    entries.length > 1 ? ` +${entries.length - 1} lainnya` : '';
  return `${autoArchived ? 'Arsip ' : ''}${roundTag} · ${leadName}${suffix}`;
}
