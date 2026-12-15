import OBR from '@owlbear-rodeo/sdk';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import {
  ActiveCharacter,
  DeployedPokemonSummary,
  DiceIntegrationMode,
  InitiativeBackupPayload,
  InitiativeEntry,
  InitiativeSyncState,
  Move,
  ObrState,
  PartyWorkspace,
  PokemonExtraAbility,
  PokemonFeat,
  PokemonSheet,
  RollEntry,
  RollMode,
  RollVisibility,
  SavedEncounter,
  SavedTrainerProfile,
  TrainerItem,
  TrainerSheet,
} from '../types/pokemon5e';
import {
  executeRoll,
  RollRequest,
} from '../utils/diceEngine';
import {
  areInitiativeStatesEquivalent,
  buildDefaultEncounterTitle,
  MAX_SAVED_ENCOUNTERS,
  mergeSavedEncounters,
  nextMonotonicTimestamp,
  nextRevision,
  normalizeRevision,
  parseTimestampMs,
  pickNewerInitiativeState,
  saveLocalInitiativeBackup,
} from '../utils/initiativePersistence';
import {
  broadcastRollToObr,
  syncInitiativeToObr,
  syncPlayerInitiativeBackupToObr,
} from '../utils/obrBridge';
import {
  clearPokemonTokenOverlay,
  syncAllLinkedPokemonTokens,
  syncPokemonTokenOverlay,
} from '../utils/obrTokenSync';
import {
  addInventoryItemToPoke5e,
  fetchPoke5eTraitsByReadKey,
  findPoke5eCatalogItem,
  parsePoke5eAccessKey,
  pullTrainerBagFromPoke5e,
  removeInventoryItemFromPoke5e,
  updateInventoryItemInPoke5e,
  verifyPoke5eWriteKey,
} from '../utils/poke5eImporter';
import {
  advanceInitiativeTurnWithStatusEffects,
  applyDamageWithTempHp,
  buildDeployedPokemonSummaries,
  createEmptySaves,
  createEmptySkills,
  createId,
  createStarterParty,
  evaluateStatusRollEffect,
  formatEndTurnDamageSummary,
  getPokemonArtworkUrl,
  getProficiencyBonus,
  getTabSessionId,
  isRollVisibleToViewer,
  isStatusConditionActive,
  normalizeSpecialMove,
  normalizeTrainerItems,
  syncPokeballsFromItems,
} from '../utils/pokemon5eRules';

const pendingItemSyncTimers = new Map<string, ReturnType<typeof setTimeout>>();

function sortInitiativeEntries(entries: InitiativeEntry[]): InitiativeEntry[] {
  return [...entries].sort((a, b) => {
    if (b.initiative !== a.initiative) return b.initiative - a.initiative;
    if (b.dexMod !== a.dexMod) return b.dexMod - a.dexMod;
    return a.characterName.localeCompare(b.characterName);
  });
}

function getNextTurnIndexAfterReorder(
  prevList: InitiativeEntry[],
  prevIndex: number,
  nextList: InitiativeEntry[]
): number {
  if (nextList.length === 0) return 0;
  const currentActiveId = prevList[prevIndex]?.id;
  if (currentActiveId) {
    const relocated = nextList.findIndex((item) => item.id === currentActiveId);
    if (relocated >= 0) return relocated;
  }
  return Math.max(0, Math.min(prevIndex, nextList.length - 1));
}

function upsertInitiativeFromRoll(
  state: {
    party: PartyWorkspace;
    initiativeList: InitiativeEntry[];
    initiativeTurnIndex: number;
  },
  roll: RollEntry
): { initiativeList: InitiativeEntry[]; initiativeTurnIndex: number } | null {
  if (roll.category !== 'initiative') return null;

  const entryId = `${roll.ownerId || 'local-player'}::${roll.characterId || roll.characterName}`;
  const dexMod =
    typeof roll.dexMod === 'number'
      ? roll.dexMod
      : typeof roll.selectedDie === 'number'
        ? roll.total - roll.selectedDie
        : 0;

  let hpText: string | undefined;
  let tempHp: number | undefined;
  let ac: number | undefined;
  let statusCondition: string | undefined;
  let avatarUrl: string | undefined;
  let profBonus: number | undefined;
  let deployedPokemon: DeployedPokemonSummary[] | undefined;
  const existing = state.initiativeList.find((e) => e.id === entryId);
  const speciesFallback =
    roll.characterId !== 'trainer'
      ? getPokemonArtworkUrl(
          roll.characterName
            .replace(/^wild\s+/i, '')
            .replace(/\s+#?\d+$/, '')
            .trim()
        )
      : undefined;

  if (roll.source === 'local') {
    if (roll.characterId === 'trainer') {
      hpText = `${state.party.trainer.hpCurrent}/${state.party.trainer.hpMax}`;
      tempHp =
        state.party.trainer.tempHp > 0
          ? Math.floor(state.party.trainer.tempHp)
          : undefined;
      ac = state.party.trainer.ac;
      avatarUrl = state.party.trainer.avatarUrl || roll.avatarUrl || existing?.avatarUrl;
      profBonus = getProficiencyBonus(
        state.party.trainer.level,
        state.party.trainer.proficiencyOverride
      );
      deployedPokemon = buildDeployedPokemonSummaries(state.party.pokemon);
    } else {
      const mon = state.party.pokemon.find((p) => p.id === roll.characterId);
      if (mon) {
        hpText = `${mon.hpCurrent}/${mon.hpMax}`;
        tempHp = mon.tempHp > 0 ? Math.floor(mon.tempHp) : undefined;
        ac = mon.ac;
        statusCondition = mon.statusCondition;
        avatarUrl =
          mon.avatarUrl || roll.avatarUrl || existing?.avatarUrl || getPokemonArtworkUrl(mon.species);
        profBonus = getProficiencyBonus(mon.level, mon.proficiencyOverride);
      } else {
        avatarUrl = roll.avatarUrl || existing?.avatarUrl || speciesFallback;
      }
    }
  } else {
    hpText = roll.hpText ?? existing?.hpText;
    tempHp = roll.tempHp ?? existing?.tempHp;
    ac = roll.ac ?? existing?.ac;
    statusCondition = roll.statusCondition ?? existing?.statusCondition;
    avatarUrl = roll.avatarUrl || existing?.avatarUrl || speciesFallback;
    profBonus = roll.profBonus ?? existing?.profBonus;
    deployedPokemon = roll.deployedPokemon ?? existing?.deployedPokemon;
  }

  const nextEntry: InitiativeEntry = {
    id: entryId,
    characterId: roll.characterId,
    characterName: roll.characterName,
    playerName: roll.rollerName || 'Player',
    ownerId: roll.ownerId || 'local-player',
    initiative: roll.total,
    dexMod,
    breakdown: roll.breakdown,
    visibility: roll.visibility,
    hpText,
    ...(tempHp && tempHp > 0 ? { tempHp } : {}),
    ac,
    statusCondition,
    avatarUrl,
    profBonus,
    deployedPokemon,
    hasActed: existing?.hasActed ?? false,
    isNpc: false,
    updatedAt: roll.timestamp,
  };

  const withoutExisting = state.initiativeList.filter((e) => e.id !== entryId);
  const sorted = sortInitiativeEntries([...withoutExisting, nextEntry]);
  const nextIndex = getNextTurnIndexAfterReorder(
    state.initiativeList,
    state.initiativeTurnIndex,
    sorted
  );

  return {
    initiativeList: sorted,
    initiativeTurnIndex: nextIndex,
  };
}

function isRemoteInitiativeEquivalent(
  state: {
    initiativeList: InitiativeEntry[];
    initiativeTurnIndex: number;
    initiativeRound: number;
  },
  remote: InitiativeSyncState
): boolean {
  if (state.initiativeRound !== remote.round) return false;
  const visibleLocal = state.initiativeList.filter((e) => e.visibility === 'visible');
  if (visibleLocal.length !== remote.entries.length) return false;

  const localActiveId = state.initiativeList[state.initiativeTurnIndex]?.id;
  const remoteActiveId = remote.entries[remote.turnIndex]?.id;
  if (localActiveId && remoteActiveId && localActiveId !== remoteActiveId) {
    return false;
  }

  return areInitiativeStatesEquivalent(
    {
      entries: visibleLocal,
      turnIndex: 0,
      round: state.initiativeRound,
      updatedAt: '',
    },
    {
      entries: remote.entries,
      turnIndex: 0,
      round: remote.round,
      updatedAt: '',
    }
  );
}

function syncLocalPartyEntriesInInitiative(
  entries: InitiativeEntry[],
  party: PartyWorkspace,
  ownerId: string,
  now: string
): { entries: InitiativeEntry[]; changed: boolean } {
  if (entries.length === 0) return { entries, changed: false };
  let changed = false;
  const nextDeployed = buildDeployedPokemonSummaries(party.pokemon);
  const nextDeployedJson = JSON.stringify(nextDeployed);
  const trainerProf = getProficiencyBonus(
    party.trainer.level,
    party.trainer.proficiencyOverride
  );

  const nextEntries = entries.map((entry) => {
    const isLocalOwner =
      !entry.isNpc &&
      (entry.ownerId === ownerId || entry.ownerId === 'local-player');
    if (!isLocalOwner) return entry;

    if (entry.characterId === 'trainer') {
      const nextHpText = `${party.trainer.hpCurrent}/${party.trainer.hpMax}`;
      const nextTempHp = Math.max(0, Math.floor(party.trainer.tempHp || 0));
      const nextAvatar = party.trainer.avatarUrl || entry.avatarUrl;
      const sameDeployed =
        JSON.stringify(entry.deployedPokemon ?? []) === nextDeployedJson;
      if (
        entry.characterName === party.trainer.name &&
        entry.hpText === nextHpText &&
        (entry.tempHp ?? 0) === nextTempHp &&
        entry.ac === party.trainer.ac &&
        entry.avatarUrl === nextAvatar &&
        entry.profBonus === trainerProf &&
        sameDeployed
      ) {
        return entry;
      }
      changed = true;
      return {
        ...entry,
        characterName: party.trainer.name,
        hpText: nextHpText,
        tempHp: nextTempHp > 0 ? nextTempHp : undefined,
        ac: party.trainer.ac,
        avatarUrl: nextAvatar,
        profBonus: trainerProf,
        deployedPokemon: nextDeployed,
        updatedAt: now,
      };
    }

    const mon = party.pokemon.find((p) => p.id === entry.characterId);
    if (!mon) return entry;
    const nextHpText = `${mon.hpCurrent}/${mon.hpMax}`;
    const nextTempHp = Math.max(0, Math.floor(mon.tempHp || 0));
    const nextAvatar =
      mon.avatarUrl || entry.avatarUrl || getPokemonArtworkUrl(mon.species);
    const monProf = getProficiencyBonus(mon.level, mon.proficiencyOverride);
    if (
      entry.characterName === mon.name &&
      entry.hpText === nextHpText &&
      (entry.tempHp ?? 0) === nextTempHp &&
      entry.ac === mon.ac &&
      (entry.statusCondition || 'Healthy') === (mon.statusCondition || 'Healthy') &&
      entry.avatarUrl === nextAvatar &&
      entry.profBonus === monProf
    ) {
      return entry;
    }
    changed = true;
    return {
      ...entry,
      characterName: mon.name,
      hpText: nextHpText,
      tempHp: nextTempHp > 0 ? nextTempHp : undefined,
      ac: mon.ac,
      statusCondition: mon.statusCondition,
      avatarUrl: nextAvatar,
      profBonus: monProf,
      updatedAt: now,
    };
  });

  return { entries: nextEntries, changed };
}

function parseHpCurrentFromText(hpText?: string): number | null {
  if (!hpText) return null;
  const m = hpText.match(/(-?\d+)\s*\/\s*(\d+)/);
  if (!m) return null;
  const val = parseInt(m[1], 10);
  return Number.isNaN(val) ? null : val;
}

function reconcileRemoteHpToLocalParty(
  prevEntries: InitiativeEntry[],
  nextEntries: InitiativeEntry[],
  party: PartyWorkspace,
  ownerId: string
): {
  nextTrainer: TrainerSheet;
  trainerChanged: boolean;
  nextPokemon: PokemonSheet[];
  updatedPokemon: PokemonSheet[];
} {
  const prevById = new Map(prevEntries.map((e) => [e.id, e]));
  const vitalsPatchByMonId = new Map<
    string,
    { hpCurrent?: number; tempHp?: number }
  >();
  let trainerHpPatch: number | undefined;
  let trainerTempPatch: number | undefined;

  const setMonPatch = (
    monId: string,
    patch: { hpCurrent?: number; tempHp?: number }
  ) => {
    const existing = vitalsPatchByMonId.get(monId) ?? {};
    vitalsPatchByMonId.set(monId, { ...existing, ...patch });
  };

  for (const incoming of nextEntries) {
    const isLocalOwner =
      !incoming.isNpc &&
      (incoming.ownerId === ownerId || incoming.ownerId === 'local-player');
    if (!isLocalOwner) continue;

    const prev = prevById.get(incoming.id);
    if (incoming.characterId === 'trainer') {
      const prevTrainerHp = parseHpCurrentFromText(prev?.hpText);
      const nextTrainerHp = parseHpCurrentFromText(incoming.hpText);
      if (
        prevTrainerHp !== null &&
        nextTrainerHp !== null &&
        prevTrainerHp !== nextTrainerHp
      ) {
        trainerHpPatch = nextTrainerHp;
      }

      if (prev) {
        const prevTrainerTemp = Math.max(0, Math.floor(prev.tempHp || 0));
        const nextTrainerTemp = Math.max(0, Math.floor(incoming.tempHp || 0));
        if (prevTrainerTemp !== nextTrainerTemp) {
          trainerTempPatch = nextTrainerTemp;
        }
      }

      if (Array.isArray(incoming.deployedPokemon)) {
        const prevDeployedMap = new Map(
          (prev?.deployedPokemon ?? []).map((m) => [m.id, m])
        );
        for (const mon of incoming.deployedPokemon) {
          const prevMon = prevDeployedMap.get(mon.id);
          if (!prevMon) continue;
          if (prevMon.hpCurrent !== mon.hpCurrent) {
            setMonPatch(mon.id, { hpCurrent: mon.hpCurrent });
          }
          const prevMonTemp = Math.max(0, Math.floor(prevMon.tempHp || 0));
          const nextMonTemp = Math.max(0, Math.floor(mon.tempHp || 0));
          if (prevMonTemp !== nextMonTemp) {
            setMonPatch(mon.id, { tempHp: nextMonTemp });
          }
        }
      }
    } else {
      const prevHp = parseHpCurrentFromText(prev?.hpText);
      const nextHp = parseHpCurrentFromText(incoming.hpText);
      if (prevHp !== null && nextHp !== null && prevHp !== nextHp) {
        setMonPatch(incoming.characterId, { hpCurrent: nextHp });
      }
      if (prev) {
        const prevTemp = Math.max(0, Math.floor(prev.tempHp || 0));
        const nextTemp = Math.max(0, Math.floor(incoming.tempHp || 0));
        if (prevTemp !== nextTemp) {
          setMonPatch(incoming.characterId, { tempHp: nextTemp });
        }
      }
    }
  }

  let nextTrainer = party.trainer;
  let trainerChanged = false;
  const resolvedTrainerHp =
    typeof trainerHpPatch === 'number'
      ? Math.max(0, Math.min(party.trainer.hpMax, trainerHpPatch))
      : party.trainer.hpCurrent;
  const resolvedTrainerTemp =
    typeof trainerTempPatch === 'number'
      ? Math.max(0, trainerTempPatch)
      : Math.max(0, Math.floor(party.trainer.tempHp || 0));

  if (
    resolvedTrainerHp !== party.trainer.hpCurrent ||
    resolvedTrainerTemp !== Math.max(0, Math.floor(party.trainer.tempHp || 0))
  ) {
    nextTrainer = {
      ...party.trainer,
      hpCurrent: resolvedTrainerHp,
      tempHp: resolvedTrainerTemp,
    };
    trainerChanged = true;
  }

  if (vitalsPatchByMonId.size === 0) {
    return {
      nextTrainer,
      trainerChanged,
      nextPokemon: party.pokemon,
      updatedPokemon: [],
    };
  }

  const updatedPokemon: PokemonSheet[] = [];
  const nextPokemon = party.pokemon.map((p) => {
    const patch = vitalsPatchByMonId.get(p.id);
    if (!patch) return p;
    const nextHp =
      typeof patch.hpCurrent === 'number'
        ? Math.max(0, Math.min(p.hpMax, patch.hpCurrent))
        : p.hpCurrent;
    const nextTemp =
      typeof patch.tempHp === 'number'
        ? Math.max(0, patch.tempHp)
        : Math.max(0, Math.floor(p.tempHp || 0));
    if (
      nextHp === p.hpCurrent &&
      nextTemp === Math.max(0, Math.floor(p.tempHp || 0))
    ) {
      return p;
    }
    const updated = { ...p, hpCurrent: nextHp, tempHp: nextTemp };
    updatedPokemon.push(updated);
    return updated;
  });

  return { nextTrainer, trainerChanged, nextPokemon, updatedPokemon };
}

function resolveAuthorRole(obrState?: ObrState): 'GM' | 'PLAYER' {
  if (!obrState || !obrState.isAvailable || obrState.role === 'GM') {
    return 'GM';
  }
  return 'PLAYER';
}

function buildBackupPayloadFromState(state: {
  initiativeList: InitiativeEntry[];
  initiativeTurnIndex: number;
  initiativeRound: number;
  initiativeUpdatedAt?: string;
  initiativeRevision?: number;
  initiativeAuthorRole?: 'GM' | 'PLAYER';
  initiativeClearedAt?: string;
  obrState?: ObrState;
  savedEncounters: SavedEncounter[];
}): InitiativeBackupPayload {
  const ownRole = resolveAuthorRole(state.obrState);
  const authorRole =
    ownRole === 'PLAYER' ? 'PLAYER' : (state.initiativeAuthorRole ?? 'GM');
  return {
    active: {
      entries: state.initiativeList,
      turnIndex: state.initiativeTurnIndex,
      round: state.initiativeRound,
      updatedAt: state.initiativeUpdatedAt || '',
      revision: normalizeRevision(state.initiativeRevision),
      authorRole,
      ...(state.initiativeClearedAt ? { clearedAt: state.initiativeClearedAt } : {}),
    },
    savedEncounters: state.savedEncounters,
  };
}

function persistAllInitiativeLayers(
  state: {
    initiativeList: InitiativeEntry[];
    initiativeTurnIndex: number;
    initiativeRound: number;
    initiativeUpdatedAt?: string;
    initiativeRevision?: number;
    initiativeAuthorRole?: 'GM' | 'PLAYER';
    initiativeClearedAt?: string;
    obrState?: ObrState;
    savedEncounters: SavedEncounter[];
  },
  options?: { skipObrRoom?: boolean; skipBroadcast?: boolean; skipObrBroadcast?: boolean }
): void {
  const payload = buildBackupPayloadFromState(state);
  void saveLocalInitiativeBackup(payload, {
    skipBroadcast: options?.skipBroadcast,
  });
  if (!options?.skipObrRoom) {
    void syncInitiativeToObr(payload.active, {
      broadcast: !options?.skipObrBroadcast,
      senderId: state.obrState?.playerId,
      senderRole: resolveAuthorRole(state.obrState),
    });
  }
  void syncPlayerInitiativeBackupToObr(payload);
}

function cloneEntries(entries: InitiativeEntry[]): InitiativeEntry[] {
  return entries.map((entry) => ({
    ...entry,
    deployedPokemon: entry.deployedPokemon
      ? entry.deployedPokemon.map((m) => ({ ...m }))
      : undefined,
  }));
}

function upsertSavedTrainerProfile(
  history: SavedTrainerProfile[],
  workspace: PartyWorkspace,
  source: 'link' | 'file' | 'json'
): SavedTrainerProfile[] {
  const trainer: TrainerSheet = {
    ...workspace.trainer,
    id: 'trainer',
    kind: 'trainer',
  };
  const pokemon = workspace.pokemon.slice(0, 6);
  const readKey = trainer.poke5eMeta?.readKey?.trim() || undefined;
  const trainerId = trainer.poke5eMeta?.trainerId?.trim() || undefined;
  const id =
    readKey ||
    trainerId ||
    `local:${(trainer.name || 'trainer').trim().toLowerCase()}`;

  const profile: SavedTrainerProfile = {
    id,
    trainerName: trainer.name || 'Imported Trainer',
    trainerLevel: trainer.level,
    trainerClass: trainer.trainerClass || 'Pokémon Trainer',
    pokemonCount: pokemon.length,
    pokemonSummary: pokemon.map((p) => p.name).join(', '),
    source,
    readKey,
    accessKey: trainer.poke5eMeta?.accessKey,
    trainerId,
    lastImportedAt: new Date().toISOString(),
    workspace: { trainer, pokemon },
  };

  const remaining = history.filter(
    (item) =>
      item.id !== id &&
      !(readKey && item.readKey === readKey) &&
      !(trainerId && item.trainerId === trainerId)
  );
  return [profile, ...remaining].slice(0, 12);
}

interface CharacterStoreState {
  party: PartyWorkspace;
  activeCharacterId: 'trainer' | string;
  rollMode: RollMode;
  customRollModifier: number;
  rollVisibility: RollVisibility;
  diceIntegrationMode: DiceIntegrationMode;
  rollLog: RollEntry[];
  rollLogClearedAt?: string;
  obrState: ObrState;

  // Initiative Tracker & Saved Encounters
  initiativeList: InitiativeEntry[];
  initiativeTurnIndex: number;
  initiativeRound: number;
  initiativeUpdatedAt?: string;
  initiativeRevision: number;
  initiativeAuthorRole?: 'GM' | 'PLAYER';
  initiativeClearedAt?: string;
  savedEncounters: SavedEncounter[];

  // Selection & Controls
  setActiveCharacter: (id: 'trainer' | string) => void;
  setRollMode: (mode: RollMode) => void;
  setCustomRollModifier: (modifier: number) => void;
  setRollVisibility: (vis: RollVisibility) => void;
  setDiceIntegrationMode: (mode: DiceIntegrationMode) => void;
  setObrState: (obrState: ObrState) => void;

  // Trainer CRUD & poke5e.app Bag Sync
  bagSyncStatus: 'idle' | 'syncing' | 'synced' | 'error';
  bagSyncMessage: string | null;
  updateTrainer: (patch: Partial<TrainerSheet>) => void;
  resetTrainerToBlank: () => void;
  addTrainerItem: (item: Omit<TrainerItem, 'id'>) => void;
  updateTrainerItem: (itemId: string, patch: Partial<TrainerItem>) => void;
  adjustTrainerItemQty: (itemId: string, delta: number) => void;
  removeTrainerItem: (itemId: string) => void;
  pullBagFromPoke5e: () => Promise<boolean>;
  pushUnsyncedItemsToPoke5e: () => Promise<number>;
  connectPoke5eAccessKey: (rawInput: string) => Promise<{ ok: boolean; message: string }>;
  disconnectPoke5eAccessKey: () => void;

  // Pokémon CRUD (up to 6)
  addPokemon: (pokemon: Omit<PokemonSheet, 'id' | 'kind'> & { id?: string }) => boolean;
  updatePokemon: (id: string, patch: Partial<PokemonSheet>) => void;
  removePokemon: (id: string) => void;
  adjustHp: (characterId: 'trainer' | string, delta: number) => void;
  applyTempHp: (characterId: 'trainer' | string, amount: number) => void;
  setTempHp: (characterId: 'trainer' | string, value: number) => void;
  adjustTempHp: (characterId: 'trainer' | string, delta: number) => void;
  linkPokemonToken: (pokemonId: string, tokenId: string, tokenName: string) => void;
  unlinkPokemonToken: (pokemonId: string) => void;

  // Move CRUD
  addMove: (pokemonId: string, move: Omit<Move, 'id'>) => void;
  updateMove: (pokemonId: string, moveId: string, patch: Partial<Move>) => void;
  removeMove: (pokemonId: string, moveId: string) => void;
  adjustMovePp: (pokemonId: string, moveId: string, delta: number) => void;

  // Pokémon Feat & Extra Ability CRUD
  addPokemonFeat: (pokemonId: string, feat: Omit<PokemonFeat, 'id'>) => void;
  updatePokemonFeat: (
    pokemonId: string,
    featId: string,
    patch: Partial<PokemonFeat>
  ) => void;
  removePokemonFeat: (pokemonId: string, featId: string) => void;
  addPokemonExtraAbility: (
    pokemonId: string,
    ability: Omit<PokemonExtraAbility, 'id'>
  ) => void;
  updatePokemonExtraAbility: (
    pokemonId: string,
    abilityId: string,
    patch: Partial<PokemonExtraAbility>
  ) => void;
  removePokemonExtraAbility: (pokemonId: string, abilityId: string) => void;
  syncTraitsFromPoke5e: () => Promise<{
    ok: boolean;
    updatedPokemonCount: number;
    message: string;
  }>;

  // Rest & Utility
  importHistory: SavedTrainerProfile[];
  longRestParty: () => void;
  replaceParty: (
    workspace: PartyWorkspace,
    source?: 'link' | 'file' | 'json'
  ) => void;
  updatePartyFromImport: (
    workspace: PartyWorkspace,
    source?: 'link' | 'file' | 'json'
  ) => void;
  loadSavedTrainer: (profileId: string) => void;
  removeSavedTrainer: (profileId: string) => void;
  resetToStarterParty: () => void;

  // Rolling
  performRoll: (
    req: Omit<RollRequest, 'rollMode' | 'visibility' | 'rollerName' | 'ownerId'>
  ) => RollEntry;
  appendRemoteRoll: (roll: RollEntry) => void;
  mergeRoomRolls: (rolls: RollEntry[]) => void;
  clearRollLog: () => void;

  // Initiative Actions
  addManualInitiative: (input: {
    name: string;
    initiative: number;
    dexMod?: number;
    ac?: number;
    hpText?: string;
    tempHp?: number;
    avatarUrl?: string;
  }) => void;
  updateInitiativeScore: (id: string, initiative: number) => void;
  updateInitiativeTempHp: (id: string, tempHp: number) => void;
  updateInitiativeStatus: (id: string, statusCondition: string) => void;
  removeInitiativeEntry: (id: string) => void;
  setInitiativeTurnIndex: (index: number) => void;
  nextInitiativeTurn: () => void;
  endCurrentTurn: () => void;
  prevInitiativeTurn: () => void;
  setInitiativeRound: (round: number) => void;
  resetInitiativeRound: () => void;
  clearInitiative: () => void;
  syncRemoteInitiative: (remote: InitiativeSyncState) => void;
  saveCurrentEncounter: (title?: string, autoArchived?: boolean) => SavedEncounter | null;
  loadSavedEncounter: (id: string) => void;
  renameSavedEncounter: (id: string, title: string) => void;
  deleteSavedEncounter: (id: string) => void;
  hydrateInitiativeBackup: (
    backup: InitiativeBackupPayload,
    options?: { fromCrossFrame?: boolean }
  ) => void;
  republishInitiativeToRoomIfNeeded: (
    roomHasInitiative: boolean,
    role: 'GM' | 'PLAYER'
  ) => void;
  flushInitiativeBackup: () => void;
}

export const useCharacterStore = create<CharacterStoreState>()(
  persist(
    (set, get) => ({
      party: createStarterParty(),
      activeCharacterId: 'trainer',
      rollMode: 'normal',
      customRollModifier: 0,
      rollVisibility: 'visible',
      diceIntegrationMode: 'internal',
      rollLog: [],
      rollLogClearedAt: undefined,
      initiativeList: [],
      initiativeTurnIndex: 0,
      initiativeRound: 1,
      initiativeUpdatedAt: undefined,
      initiativeRevision: 0,
      initiativeAuthorRole: undefined,
      initiativeClearedAt: undefined,
      savedEncounters: [],
      importHistory: [],
      bagSyncStatus: 'idle',
      bagSyncMessage: null,
      obrState: {
        isAvailable: OBR.isAvailable,
        isReady: false,
        playerId: 'local-player',
        playerName: 'Local Trainer',
        role: OBR.isAvailable ? 'PLAYER' : 'GM',
        partyCount: 1,
      },

      setActiveCharacter: (id) => set({ activeCharacterId: id }),
      setRollMode: (rollMode) => set({ rollMode }),
      setCustomRollModifier: (modifier) =>
        set({
          customRollModifier: Math.max(-99, Math.min(99, Math.trunc(modifier) || 0)),
        }),
      setRollVisibility: (rollVisibility) => set({ rollVisibility }),
      setDiceIntegrationMode: (diceIntegrationMode) => set({ diceIntegrationMode }),
      setObrState: (obrState) =>
        set((state) => ({
          obrState,
          rollLog: state.rollLog.filter((roll) =>
            isRollVisibleToViewer(roll, obrState)
          ),
        })),

      updateTrainer: (patch) => {
        let syncedInitiative = false;
        set((state) => {
          const now = nextMonotonicTimestamp(state.initiativeUpdatedAt);
          const nextParty: PartyWorkspace = {
            ...state.party,
            trainer: {
              ...state.party.trainer,
              ...patch,
              id: 'trainer',
              kind: 'trainer',
            },
          };
          const synced = syncLocalPartyEntriesInInitiative(
            state.initiativeList,
            nextParty,
            state.obrState.playerId || 'local-player',
            now
          );
          syncedInitiative = synced.changed;
          return {
            party: nextParty,
            ...(synced.changed
              ? {
                  initiativeList: synced.entries,
                  initiativeUpdatedAt: now,
                  initiativeRevision: nextRevision(state.initiativeRevision),
                  initiativeAuthorRole: resolveAuthorRole(state.obrState),
                }
              : {}),
          };
        });
        if (syncedInitiative) {
          persistAllInitiativeLayers(get());
        }
      },

      resetTrainerToBlank: () =>
        set((state) => ({
          activeCharacterId: 'trainer',
          party: {
            ...state.party,
            trainer: {
              id: 'trainer',
              kind: 'trainer',
              name: 'New Trainer',
              level: 1,
              trainerClass: 'Pokémon Trainer',
              origin: '',
              hpCurrent: 20,
              hpMax: 20,
              tempHp: 0,
              ac: 12,
              speed: 30,
              hitDice: '1d8',
              abilities: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 },
              savingThrows: createEmptySaves(),
              skills: createEmptySkills(),
              pokeballs: { pokeBall: 5, greatBall: 0, ultraBall: 0, other: '' },
              items: [
                {
                  id: 'item-pokeball',
                  name: 'Poké Ball',
                  category: 'pokeballs',
                  quantity: 5,
                  description: 'Standard capture ball (+0 catch modifier).',
                },
                {
                  id: 'item-potion',
                  name: 'Potion',
                  category: 'medicine',
                  quantity: 1,
                  description: 'Restores 2d4 + 2 HP to a Pokémon.',
                },
              ],
              money: 500,
              badges: 0,
              trainerPaths: '',
              notes: '',
            },
          },
        })),

      addTrainerItem: (item) => {
        const newId = createId('item');
        const createdItem: TrainerItem = {
          ...item,
          id: newId,
          name: item.name.trim(),
          quantity: Math.max(0, Math.floor(item.quantity || 0)),
          description: item.description?.trim() || undefined,
        };

        let rankIndex = 0;
        set((state) => {
          const currentItems = normalizeTrainerItems(state.party.trainer);
          rankIndex = currentItems.length;
          const nextItems: TrainerItem[] = [...currentItems, createdItem];
          return {
            party: {
              ...state.party,
              trainer: {
                ...state.party.trainer,
                items: nextItems,
                pokeballs: syncPokeballsFromItems(
                  nextItems,
                  state.party.trainer.pokeballs
                ),
              },
            },
          };
        });

        const accessKey = get().party.trainer.poke5eMeta?.accessKey;
        if (accessKey) {
          set({ bagSyncStatus: 'syncing', bagSyncMessage: null });
          void addInventoryItemToPoke5e(accessKey, createdItem, rankIndex)
            .then(({ poke5eId, poke5eItemId }) => {
              const nowIso = new Date().toISOString();
              set((state) => {
                const items = normalizeTrainerItems(state.party.trainer).map((it) =>
                  it.id === newId
                    ? { ...it, poke5eId, poke5eItemId, poke5eRank: rankIndex }
                    : it
                );
                return {
                  bagSyncStatus: 'synced',
                  bagSyncMessage: null,
                  party: {
                    ...state.party,
                    trainer: {
                      ...state.party.trainer,
                      items,
                      poke5eMeta: state.party.trainer.poke5eMeta
                        ? { ...state.party.trainer.poke5eMeta, bagSyncedAt: nowIso }
                        : undefined,
                    },
                  },
                };
              });
            })
            .catch((err) => {
              set({
                bagSyncStatus: 'error',
                bagSyncMessage:
                  err instanceof Error
                    ? err.message
                    : 'Gagal menyimpan item ke poke5e.app.',
              });
            });
        }
      },

      updateTrainerItem: (itemId, patch) => {
        const prevTrainer = get().party.trainer;
        const prevItem = normalizeTrainerItems(prevTrainer).find((it) => it.id === itemId);

        let resolvedCatalogId = prevItem?.poke5eItemId;
        const nameChanged =
          patch.name !== undefined &&
          prevItem &&
          patch.name.trim().toLowerCase() !== prevItem.name.trim().toLowerCase();
        const descChanged =
          patch.description !== undefined &&
          prevItem &&
          (patch.description.trim() || undefined) !== prevItem.description;

        if (nameChanged || descChanged) {
          // Customizing name/notes switches away from fixed standard item_id so edits persist remotely
          resolvedCatalogId = null;
        }

        set((state) => {
          const currentItems = normalizeTrainerItems(state.party.trainer);
          const nextItems = currentItems.map((it) =>
            it.id === itemId
              ? {
                  ...it,
                  ...patch,
                  id: itemId,
                  poke5eItemId:
                    patch.poke5eItemId !== undefined
                      ? patch.poke5eItemId
                      : resolvedCatalogId,
                  quantity:
                    patch.quantity !== undefined
                      ? Math.max(0, Math.floor(patch.quantity || 0))
                      : it.quantity,
                }
              : it
          );
          return {
            party: {
              ...state.party,
              trainer: {
                ...state.party.trainer,
                items: nextItems,
                pokeballs: syncPokeballsFromItems(
                  nextItems,
                  state.party.trainer.pokeballs
                ),
              },
            },
          };
        });

        const accessKey = get().party.trainer.poke5eMeta?.accessKey;
        if (accessKey) {
          const items = normalizeTrainerItems(get().party.trainer);
          const idx = items.findIndex((it) => it.id === itemId);
          const target = items[idx];
          if (!target) return;

          set({ bagSyncStatus: 'syncing', bagSyncMessage: null });
          void (async () => {
            if (nameChanged && !descChanged) {
              const matched = await findPoke5eCatalogItem(target.name);
              if (matched) {
                target.poke5eItemId = matched.id;
              }
            }
            if (typeof target.poke5eId === 'number') {
              await updateInventoryItemInPoke5e(accessKey, target, idx);
            } else {
              const { poke5eId, poke5eItemId } = await addInventoryItemToPoke5e(
                accessKey,
                target,
                idx
              );
              set((state) => ({
                party: {
                  ...state.party,
                  trainer: {
                    ...state.party.trainer,
                    items: normalizeTrainerItems(state.party.trainer).map((it) =>
                      it.id === itemId ? { ...it, poke5eId, poke5eItemId } : it
                    ),
                  },
                },
              }));
            }
            const nowIso = new Date().toISOString();
            set((state) => ({
              bagSyncStatus: 'synced',
              bagSyncMessage: null,
              party: {
                ...state.party,
                trainer: {
                  ...state.party.trainer,
                  poke5eMeta: state.party.trainer.poke5eMeta
                    ? { ...state.party.trainer.poke5eMeta, bagSyncedAt: nowIso }
                    : undefined,
                },
              },
            }));
          })().catch((err) => {
            set({
              bagSyncStatus: 'error',
              bagSyncMessage:
                err instanceof Error
                  ? err.message
                  : 'Gagal memperbarui item di poke5e.app.',
            });
          });
        }
      },

      adjustTrainerItemQty: (itemId, delta) => {
        set((state) => {
          const currentItems = normalizeTrainerItems(state.party.trainer);
          const nextItems = currentItems.map((it) =>
            it.id === itemId
              ? { ...it, quantity: Math.max(0, it.quantity + delta) }
              : it
          );
          return {
            party: {
              ...state.party,
              trainer: {
                ...state.party.trainer,
                items: nextItems,
                pokeballs: syncPokeballsFromItems(
                  nextItems,
                  state.party.trainer.pokeballs
                ),
              },
            },
          };
        });

        const accessKey = get().party.trainer.poke5eMeta?.accessKey;
        if (!accessKey) return;

        const existingTimer = pendingItemSyncTimers.get(itemId);
        if (existingTimer) clearTimeout(existingTimer);

        set({ bagSyncStatus: 'syncing', bagSyncMessage: null });
        const timer = setTimeout(() => {
          pendingItemSyncTimers.delete(itemId);
          const currentState = get();
          const currentAccessKey = currentState.party.trainer.poke5eMeta?.accessKey;
          if (!currentAccessKey) return;

          const items = normalizeTrainerItems(currentState.party.trainer);
          const idx = items.findIndex((it) => it.id === itemId);
          const latestItem = items[idx];
          if (!latestItem) return;

          void (async () => {
            if (typeof latestItem.poke5eId === 'number') {
              await updateInventoryItemInPoke5e(currentAccessKey, latestItem, idx);
            } else {
              const { poke5eId, poke5eItemId } = await addInventoryItemToPoke5e(
                currentAccessKey,
                latestItem,
                idx
              );
              set((state) => ({
                party: {
                  ...state.party,
                  trainer: {
                    ...state.party.trainer,
                    items: normalizeTrainerItems(state.party.trainer).map((it) =>
                      it.id === itemId ? { ...it, poke5eId, poke5eItemId } : it
                    ),
                  },
                },
              }));
            }
            const nowIso = new Date().toISOString();
            set((state) => ({
              bagSyncStatus: 'synced',
              bagSyncMessage: null,
              party: {
                ...state.party,
                trainer: {
                  ...state.party.trainer,
                  poke5eMeta: state.party.trainer.poke5eMeta
                    ? { ...state.party.trainer.poke5eMeta, bagSyncedAt: nowIso }
                    : undefined,
                },
              },
            }));
          })().catch((err) => {
            set({
              bagSyncStatus: 'error',
              bagSyncMessage:
                err instanceof Error
                  ? err.message
                  : 'Gagal sync jumlah item ke poke5e.app.',
            });
          });
        }, 350);

        pendingItemSyncTimers.set(itemId, timer);
      },

      removeTrainerItem: (itemId) => {
        const pendingTimer = pendingItemSyncTimers.get(itemId);
        if (pendingTimer) {
          clearTimeout(pendingTimer);
          pendingItemSyncTimers.delete(itemId);
        }

        const prevTrainer = get().party.trainer;
        const targetItem = normalizeTrainerItems(prevTrainer).find((it) => it.id === itemId);
        const accessKey = prevTrainer.poke5eMeta?.accessKey;

        set((state) => {
          const currentItems = normalizeTrainerItems(state.party.trainer);
          const nextItems = currentItems.filter((it) => it.id !== itemId);
          return {
            party: {
              ...state.party,
              trainer: {
                ...state.party.trainer,
                items: nextItems,
                pokeballs: syncPokeballsFromItems(
                  nextItems,
                  state.party.trainer.pokeballs
                ),
              },
            },
          };
        });

        if (accessKey && typeof targetItem?.poke5eId === 'number') {
          set({ bagSyncStatus: 'syncing', bagSyncMessage: null });
          void removeInventoryItemFromPoke5e(accessKey, targetItem.poke5eId)
            .then(() => {
              const nowIso = new Date().toISOString();
              set((state) => ({
                bagSyncStatus: 'synced',
                bagSyncMessage: null,
                party: {
                  ...state.party,
                  trainer: {
                    ...state.party.trainer,
                    poke5eMeta: state.party.trainer.poke5eMeta
                      ? { ...state.party.trainer.poke5eMeta, bagSyncedAt: nowIso }
                      : undefined,
                  },
                },
              }));
            })
            .catch((err) => {
              set({
                bagSyncStatus: 'error',
                bagSyncMessage:
                  err instanceof Error
                    ? err.message
                    : 'Gagal menghapus item di poke5e.app.',
              });
            });
        }
      },

      pullBagFromPoke5e: async () => {
        const meta = get().party.trainer.poke5eMeta;
        const readKey = meta?.readKey;
        if (!readKey) {
          set({
            bagSyncStatus: 'error',
            bagSyncMessage: 'Trainer belum terhubung dengan link poke5e.app.',
          });
          return false;
        }

        set({ bagSyncStatus: 'syncing', bagSyncMessage: null });
        try {
          const pulled = await pullTrainerBagFromPoke5e(readKey);
          set((state) => {
            const nextTrainer: TrainerSheet = {
              ...state.party.trainer,
              items: pulled.items,
              pokeballs: pulled.pokeballs,
              money: pulled.money ?? state.party.trainer.money,
              poke5eMeta: {
                trainerId: pulled.trainerId,
                readKey: pulled.readKey,
                accessKey: state.party.trainer.poke5eMeta?.accessKey,
                importedAt:
                  state.party.trainer.poke5eMeta?.importedAt || pulled.syncedAt,
                bagSyncedAt: pulled.syncedAt,
              },
            };
            const nextWorkspace: PartyWorkspace = {
              trainer: nextTrainer,
              pokemon: state.party.pokemon,
            };
            return {
              bagSyncStatus: 'synced',
              bagSyncMessage: `Bag tersinkron (${pulled.items.length} item)`,
              party: nextWorkspace,
              importHistory: state.party.trainer.poke5eMeta
                ? upsertSavedTrainerProfile(state.importHistory, nextWorkspace, 'link')
                : state.importHistory,
            };
          });
          return true;
        } catch (err) {
          set({
            bagSyncStatus: 'error',
            bagSyncMessage:
              err instanceof Error
                ? err.message
                : 'Gagal mengambil Trainer Bag dari poke5e.app.',
          });
          return false;
        }
      },

      pushUnsyncedItemsToPoke5e: async () => {
        const trainer = get().party.trainer;
        const accessKey = trainer.poke5eMeta?.accessKey;
        if (!accessKey) return 0;

        const currentItems = normalizeTrainerItems(trainer);
        const unsynced = currentItems
          .map((item, idx) => ({ item, idx }))
          .filter(({ item }) => typeof item.poke5eId !== 'number');

        if (unsynced.length === 0) return 0;

        set({ bagSyncStatus: 'syncing', bagSyncMessage: null });
        let pushedCount = 0;
        try {
          const results = new Map<
            string,
            { poke5eId: number; poke5eItemId: string | null; rank: number }
          >();
          for (const { item, idx } of unsynced) {
            const res = await addInventoryItemToPoke5e(accessKey, item, idx);
            results.set(item.id, { ...res, rank: idx });
            pushedCount += 1;
          }

          const nowIso = new Date().toISOString();
          set((state) => {
            const updatedItems = normalizeTrainerItems(state.party.trainer).map((it) => {
              const res = results.get(it.id);
              return res
                ? {
                    ...it,
                    poke5eId: res.poke5eId,
                    poke5eItemId: res.poke5eItemId,
                    poke5eRank: res.rank,
                  }
                : it;
            });
            return {
              bagSyncStatus: 'synced',
              bagSyncMessage: `${pushedCount} item lokal dikirim ke poke5e.app`,
              party: {
                ...state.party,
                trainer: {
                  ...state.party.trainer,
                  items: updatedItems,
                  poke5eMeta: state.party.trainer.poke5eMeta
                    ? { ...state.party.trainer.poke5eMeta, bagSyncedAt: nowIso }
                    : undefined,
                },
              },
            };
          });
          return pushedCount;
        } catch (err) {
          set({
            bagSyncStatus: 'error',
            bagSyncMessage:
              err instanceof Error
                ? err.message
                : 'Gagal mengirim item lokal ke poke5e.app.',
          });
          return pushedCount;
        }
      },

      connectPoke5eAccessKey: async (rawInput) => {
        const parsedKey = parsePoke5eAccessKey(rawInput);
        if (!parsedKey) {
          return {
            ok: false,
            message:
              'Format Access Key tidak valid. Tempel link poke5e.app (?id=...&access_key=...) atau key aksesnya.',
          };
        }

        const meta = get().party.trainer.poke5eMeta;
        if (!meta?.trainerId) {
          return {
            ok: false,
            message: 'Import Trainer dari poke5e.app terlebih dahulu.',
          };
        }

        set({ bagSyncStatus: 'syncing', bagSyncMessage: null });
        try {
          const valid = await verifyPoke5eWriteKey(meta.trainerId, parsedKey);
          if (!valid) {
            set({
              bagSyncStatus: 'error',
              bagSyncMessage: 'Access Key tidak cocok untuk Trainer ini.',
            });
            return {
              ok: false,
              message: 'Access Key tidak cocok untuk Trainer ini di poke5e.app.',
            };
          }

          set((state) => {
            const nextTrainer: TrainerSheet = {
              ...state.party.trainer,
              poke5eMeta: state.party.trainer.poke5eMeta
                ? { ...state.party.trainer.poke5eMeta, accessKey: parsedKey }
                : undefined,
            };
            const nextWorkspace: PartyWorkspace = {
              trainer: nextTrainer,
              pokemon: state.party.pokemon,
            };
            return {
              bagSyncStatus: 'synced',
              bagSyncMessage: 'Write Sync 2-arah aktif',
              party: nextWorkspace,
              importHistory: upsertSavedTrainerProfile(
                state.importHistory,
                nextWorkspace,
                'link'
              ),
            };
          });

          return {
            ok: true,
            message: 'Write Sync aktif! Perubahan Bag otomatis tersimpan ke poke5e.app.',
          };
        } catch (err) {
          const message =
            err instanceof Error
              ? err.message
              : 'Gagal memverifikasi Access Key ke poke5e.app.';
          set({ bagSyncStatus: 'error', bagSyncMessage: message });
          return { ok: false, message };
        }
      },

      disconnectPoke5eAccessKey: () =>
        set((state) => {
          const nextTrainer: TrainerSheet = {
            ...state.party.trainer,
            poke5eMeta: state.party.trainer.poke5eMeta
              ? { ...state.party.trainer.poke5eMeta, accessKey: undefined }
              : undefined,
          };
          const nextWorkspace: PartyWorkspace = {
            trainer: nextTrainer,
            pokemon: state.party.pokemon,
          };
          return {
            bagSyncStatus: 'idle',
            bagSyncMessage: null,
            party: nextWorkspace,
            importHistory: state.party.trainer.poke5eMeta
              ? upsertSavedTrainerProfile(state.importHistory, nextWorkspace, 'link')
              : state.importHistory,
          };
        }),

      addPokemon: (pokemonInput) => {
        const current = get().party.pokemon;
        if (current.length >= 6) return false;
        const newId = pokemonInput.id || createId('poke');
        const created: PokemonSheet = {
          ...pokemonInput,
          id: newId,
          kind: 'pokemon',
        };
        set((state) => ({
          activeCharacterId: newId,
          party: {
            ...state.party,
            pokemon: [...state.party.pokemon, created],
          },
        }));
        return true;
      },

      updatePokemon: (id, patch) => {
        let syncedInitiative = false;
        set((state) => {
          const now = nextMonotonicTimestamp(state.initiativeUpdatedAt);
          const myOwnerId = state.obrState.playerId || 'local-player';
          const nextPokemon = state.party.pokemon.map((p) =>
            p.id === id ? { ...p, ...patch, id, kind: 'pokemon' as const } : p
          );
          const nextParty: PartyWorkspace = {
            ...state.party,
            pokemon: nextPokemon,
          };
          const synced = syncLocalPartyEntriesInInitiative(
            state.initiativeList,
            nextParty,
            myOwnerId,
            now
          );
          syncedInitiative = synced.changed;

          return {
            party: nextParty,
            ...(synced.changed
              ? {
                  initiativeList: synced.entries,
                  initiativeUpdatedAt: now,
                  initiativeRevision: nextRevision(state.initiativeRevision),
                  initiativeAuthorRole: resolveAuthorRole(state.obrState),
                }
              : {}),
          };
        });
        if (syncedInitiative) {
          persistAllInitiativeLayers(get());
        }
        if (
          patch.hpCurrent !== undefined ||
          patch.hpMax !== undefined ||
          patch.tempHp !== undefined ||
          patch.ac !== undefined ||
          patch.statusCondition !== undefined ||
          patch.name !== undefined ||
          patch.linkedTokenId !== undefined
        ) {
          const updatedMon = get().party.pokemon.find((p) => p.id === id);
          if (updatedMon?.linkedTokenId) {
            void syncPokemonTokenOverlay(updatedMon);
          }
        }
      },

      removePokemon: (id) => {
        const targetMon = get().party.pokemon.find((p) => p.id === id);
        let syncedInitiative = false;
        set((state) => {
          const now = nextMonotonicTimestamp(state.initiativeUpdatedAt);
          const remaining = state.party.pokemon.filter((p) => p.id !== id);
          const nextActive =
            state.activeCharacterId === id ? 'trainer' : state.activeCharacterId;
          const nextParty: PartyWorkspace = {
            ...state.party,
            pokemon: remaining,
          };
          const synced = syncLocalPartyEntriesInInitiative(
            state.initiativeList,
            nextParty,
            state.obrState.playerId || 'local-player',
            now
          );
          syncedInitiative = synced.changed;
          return {
            activeCharacterId: nextActive,
            party: nextParty,
            ...(synced.changed
              ? {
                  initiativeList: synced.entries,
                  initiativeUpdatedAt: now,
                  initiativeRevision: nextRevision(state.initiativeRevision),
                  initiativeAuthorRole: resolveAuthorRole(state.obrState),
                }
              : {}),
          };
        });
        if (syncedInitiative) {
          persistAllInitiativeLayers(get());
        }
        if (targetMon?.linkedTokenId) {
          void clearPokemonTokenOverlay(targetMon.linkedTokenId, id);
        }
      },

      adjustHp: (characterId, delta) => {
        const cleanDelta = Number.isFinite(delta) ? Math.trunc(delta) : 0;
        if (cleanDelta === 0) return;
        let syncedInitiative = false;
        set((state) => {
          const now = nextMonotonicTimestamp(state.initiativeUpdatedAt);
          let nextTrainer = state.party.trainer;
          let nextPokemon = state.party.pokemon;

          if (characterId === 'trainer') {
            const t = state.party.trainer;
            if (cleanDelta < 0) {
              const dmgRes = applyDamageWithTempHp(
                t.hpCurrent,
                t.hpMax,
                t.tempHp,
                Math.abs(cleanDelta)
              );
              nextTrainer = {
                ...t,
                hpCurrent: dmgRes.hpAfter,
                tempHp: dmgRes.tempHpAfter,
              };
            } else {
              const nextHp = Math.max(0, Math.min(t.hpMax, t.hpCurrent + cleanDelta));
              nextTrainer = { ...t, hpCurrent: nextHp };
            }
          } else {
            nextPokemon = state.party.pokemon.map((p) => {
              if (p.id !== characterId) return p;
              if (cleanDelta < 0) {
                const dmgRes = applyDamageWithTempHp(
                  p.hpCurrent,
                  p.hpMax,
                  p.tempHp,
                  Math.abs(cleanDelta)
                );
                return {
                  ...p,
                  hpCurrent: dmgRes.hpAfter,
                  tempHp: dmgRes.tempHpAfter,
                };
              }
              const nextHp = Math.max(0, Math.min(p.hpMax, p.hpCurrent + cleanDelta));
              return { ...p, hpCurrent: nextHp };
            });
          }

          const nextParty: PartyWorkspace = {
            trainer: nextTrainer,
            pokemon: nextPokemon,
          };
          const myOwnerId = state.obrState.playerId || 'local-player';
          const synced = syncLocalPartyEntriesInInitiative(
            state.initiativeList,
            nextParty,
            myOwnerId,
            now
          );
          syncedInitiative = synced.changed;

          return {
            party: nextParty,
            ...(synced.changed
              ? {
                  initiativeList: synced.entries,
                  initiativeUpdatedAt: now,
                  initiativeRevision: nextRevision(state.initiativeRevision),
                  initiativeAuthorRole: resolveAuthorRole(state.obrState),
                }
              : {}),
          };
        });

        if (syncedInitiative) {
          persistAllInitiativeLayers(get());
        }
        if (characterId !== 'trainer') {
          const updatedMon = get().party.pokemon.find((p) => p.id === characterId);
          if (updatedMon?.linkedTokenId) {
            void syncPokemonTokenOverlay(updatedMon);
          }
        }
      },

      applyTempHp: (characterId, amount) => {
        const cleanAmount = Math.max(0, Math.floor(Number.isFinite(amount) ? amount : 0));
        if (cleanAmount <= 0) return;
        let syncedInitiative = false;
        set((state) => {
          const now = nextMonotonicTimestamp(state.initiativeUpdatedAt);
          let nextTrainer = state.party.trainer;
          let nextPokemon = state.party.pokemon;

          if (characterId === 'trainer') {
            const currentTemp = Math.max(0, Math.floor(state.party.trainer.tempHp || 0));
            const nextTemp = Math.max(currentTemp, cleanAmount);
            if (nextTemp === currentTemp) return state;
            nextTrainer = { ...state.party.trainer, tempHp: nextTemp };
          } else {
            let changed = false;
            nextPokemon = state.party.pokemon.map((p) => {
              if (p.id !== characterId) return p;
              const currentTemp = Math.max(0, Math.floor(p.tempHp || 0));
              const nextTemp = Math.max(currentTemp, cleanAmount);
              if (nextTemp === currentTemp) return p;
              changed = true;
              return { ...p, tempHp: nextTemp };
            });
            if (!changed) return state;
          }

          const nextParty: PartyWorkspace = {
            trainer: nextTrainer,
            pokemon: nextPokemon,
          };
          const myOwnerId = state.obrState.playerId || 'local-player';
          const synced = syncLocalPartyEntriesInInitiative(
            state.initiativeList,
            nextParty,
            myOwnerId,
            now
          );
          syncedInitiative = synced.changed;

          return {
            party: nextParty,
            ...(synced.changed
              ? {
                  initiativeList: synced.entries,
                  initiativeUpdatedAt: now,
                  initiativeRevision: nextRevision(state.initiativeRevision),
                  initiativeAuthorRole: resolveAuthorRole(state.obrState),
                }
              : {}),
          };
        });

        if (syncedInitiative) {
          persistAllInitiativeLayers(get());
        }
        if (characterId !== 'trainer') {
          const updatedMon = get().party.pokemon.find((p) => p.id === characterId);
          if (updatedMon?.linkedTokenId) {
            void syncPokemonTokenOverlay(updatedMon);
          }
        }
      },

      setTempHp: (characterId, value) => {
        const cleanValue = Math.max(0, Math.floor(Number.isFinite(value) ? value : 0));
        let syncedInitiative = false;
        set((state) => {
          const now = nextMonotonicTimestamp(state.initiativeUpdatedAt);
          let nextTrainer = state.party.trainer;
          let nextPokemon = state.party.pokemon;

          if (characterId === 'trainer') {
            if (Math.max(0, Math.floor(state.party.trainer.tempHp || 0)) === cleanValue) {
              return state;
            }
            nextTrainer = { ...state.party.trainer, tempHp: cleanValue };
          } else {
            let changed = false;
            nextPokemon = state.party.pokemon.map((p) => {
              if (p.id !== characterId) return p;
              if (Math.max(0, Math.floor(p.tempHp || 0)) === cleanValue) return p;
              changed = true;
              return { ...p, tempHp: cleanValue };
            });
            if (!changed) return state;
          }

          const nextParty: PartyWorkspace = {
            trainer: nextTrainer,
            pokemon: nextPokemon,
          };
          const myOwnerId = state.obrState.playerId || 'local-player';
          const synced = syncLocalPartyEntriesInInitiative(
            state.initiativeList,
            nextParty,
            myOwnerId,
            now
          );
          syncedInitiative = synced.changed;

          return {
            party: nextParty,
            ...(synced.changed
              ? {
                  initiativeList: synced.entries,
                  initiativeUpdatedAt: now,
                  initiativeRevision: nextRevision(state.initiativeRevision),
                  initiativeAuthorRole: resolveAuthorRole(state.obrState),
                }
              : {}),
          };
        });

        if (syncedInitiative) {
          persistAllInitiativeLayers(get());
        }
        if (characterId !== 'trainer') {
          const updatedMon = get().party.pokemon.find((p) => p.id === characterId);
          if (updatedMon?.linkedTokenId) {
            void syncPokemonTokenOverlay(updatedMon);
          }
        }
      },

      adjustTempHp: (characterId, delta) => {
        const safeDelta = Number.isFinite(delta) ? Math.trunc(delta) : 0;
        if (safeDelta === 0) return;
        let syncedInitiative = false;
        set((state) => {
          const now = nextMonotonicTimestamp(state.initiativeUpdatedAt);
          let nextTrainer = state.party.trainer;
          let nextPokemon = state.party.pokemon;

          if (characterId === 'trainer') {
            const currentTemp = Math.max(0, Math.floor(state.party.trainer.tempHp || 0));
            const nextTemp = Math.max(0, currentTemp + safeDelta);
            if (nextTemp === currentTemp) return state;
            nextTrainer = { ...state.party.trainer, tempHp: nextTemp };
          } else {
            let changed = false;
            nextPokemon = state.party.pokemon.map((p) => {
              if (p.id !== characterId) return p;
              const currentTemp = Math.max(0, Math.floor(p.tempHp || 0));
              const nextTemp = Math.max(0, currentTemp + safeDelta);
              if (nextTemp === currentTemp) return p;
              changed = true;
              return { ...p, tempHp: nextTemp };
            });
            if (!changed) return state;
          }

          const nextParty: PartyWorkspace = {
            trainer: nextTrainer,
            pokemon: nextPokemon,
          };
          const myOwnerId = state.obrState.playerId || 'local-player';
          const synced = syncLocalPartyEntriesInInitiative(
            state.initiativeList,
            nextParty,
            myOwnerId,
            now
          );
          syncedInitiative = synced.changed;

          return {
            party: nextParty,
            ...(synced.changed
              ? {
                  initiativeList: synced.entries,
                  initiativeUpdatedAt: now,
                  initiativeRevision: nextRevision(state.initiativeRevision),
                  initiativeAuthorRole: resolveAuthorRole(state.obrState),
                }
              : {}),
          };
        });

        if (syncedInitiative) {
          persistAllInitiativeLayers(get());
        }
        if (characterId !== 'trainer') {
          const updatedMon = get().party.pokemon.find((p) => p.id === characterId);
          if (updatedMon?.linkedTokenId) {
            void syncPokemonTokenOverlay(updatedMon);
          }
        }
      },

      linkPokemonToken: (pokemonId, tokenId, tokenName) => {
        const prevPokemon = get().party.pokemon.find((p) => p.id === pokemonId);
        const oldTokenId = prevPokemon?.linkedTokenId;
        let syncedInitiative = false;

        set((state) => {
          const now = nextMonotonicTimestamp(state.initiativeUpdatedAt);
          const nextParty: PartyWorkspace = {
            ...state.party,
            pokemon: state.party.pokemon.map((p) => {
              if (p.id === pokemonId) {
                return {
                  ...p,
                  linkedTokenId: tokenId,
                  linkedTokenName: tokenName.trim() || 'Token',
                };
              }
              if (p.linkedTokenId === tokenId) {
                return {
                  ...p,
                  linkedTokenId: undefined,
                  linkedTokenName: undefined,
                };
              }
              return p;
            }),
          };
          const synced = syncLocalPartyEntriesInInitiative(
            state.initiativeList,
            nextParty,
            state.obrState.playerId || 'local-player',
            now
          );
          syncedInitiative = synced.changed;
          return {
            party: nextParty,
            ...(synced.changed
              ? {
                  initiativeList: synced.entries,
                  initiativeUpdatedAt: now,
                  initiativeRevision: nextRevision(state.initiativeRevision),
                  initiativeAuthorRole: resolveAuthorRole(state.obrState),
                }
              : {}),
          };
        });

        if (syncedInitiative) {
          persistAllInitiativeLayers(get());
        }
        if (oldTokenId && oldTokenId !== tokenId) {
          void clearPokemonTokenOverlay(oldTokenId, pokemonId);
        }
        const updatedMon = get().party.pokemon.find((p) => p.id === pokemonId);
        if (updatedMon?.linkedTokenId) {
          void syncPokemonTokenOverlay(updatedMon);
        }
      },

      unlinkPokemonToken: (pokemonId) => {
        const target = get().party.pokemon.find((p) => p.id === pokemonId);
        const oldTokenId = target?.linkedTokenId;
        let syncedInitiative = false;

        set((state) => {
          const now = nextMonotonicTimestamp(state.initiativeUpdatedAt);
          const nextParty: PartyWorkspace = {
            ...state.party,
            pokemon: state.party.pokemon.map((p) =>
              p.id === pokemonId
                ? {
                    ...p,
                    linkedTokenId: undefined,
                    linkedTokenName: undefined,
                  }
                : p
            ),
          };
          const synced = syncLocalPartyEntriesInInitiative(
            state.initiativeList,
            nextParty,
            state.obrState.playerId || 'local-player',
            now
          );
          syncedInitiative = synced.changed;
          return {
            party: nextParty,
            ...(synced.changed
              ? {
                  initiativeList: synced.entries,
                  initiativeUpdatedAt: now,
                  initiativeRevision: nextRevision(state.initiativeRevision),
                  initiativeAuthorRole: resolveAuthorRole(state.obrState),
                }
              : {}),
          };
        });

        if (syncedInitiative) {
          persistAllInitiativeLayers(get());
        }
        if (oldTokenId) {
          void clearPokemonTokenOverlay(oldTokenId, pokemonId);
        }
      },

      addMove: (pokemonId, move) =>
        set((state) => ({
          party: {
            ...state.party,
            pokemon: state.party.pokemon.map((p) =>
              p.id === pokemonId
                ? { ...p, moves: [...p.moves, { ...move, id: createId('mv') }] }
                : p
            ),
          },
        })),

      updateMove: (pokemonId, moveId, patch) =>
        set((state) => ({
          party: {
            ...state.party,
            pokemon: state.party.pokemon.map((p) =>
              p.id === pokemonId
                ? {
                    ...p,
                    moves: p.moves.map((m) =>
                      m.id === moveId ? { ...m, ...patch, id: moveId } : m
                    ),
                  }
                : p
            ),
          },
        })),

      removeMove: (pokemonId, moveId) =>
        set((state) => ({
          party: {
            ...state.party,
            pokemon: state.party.pokemon.map((p) =>
              p.id === pokemonId
                ? { ...p, moves: p.moves.filter((m) => m.id !== moveId) }
                : p
            ),
          },
        })),

      adjustMovePp: (pokemonId, moveId, delta) =>
        set((state) => ({
          party: {
            ...state.party,
            pokemon: state.party.pokemon.map((p) =>
              p.id === pokemonId
                ? {
                    ...p,
                    moves: p.moves.map((m) =>
                      m.id === moveId
                        ? {
                            ...m,
                            ppCurrent: Math.max(0, Math.min(m.ppMax, m.ppCurrent + delta)),
                          }
                        : m
                    ),
                  }
                : p
            ),
          },
        })),

      addPokemonFeat: (pokemonId, feat) =>
        set((state) => ({
          party: {
            ...state.party,
            pokemon: state.party.pokemon.map((p) =>
              p.id === pokemonId
                ? {
                    ...p,
                    feats: [
                      ...(p.feats ?? []),
                      {
                        ...feat,
                        id: createId('feat'),
                      },
                    ],
                  }
                : p
            ),
          },
        })),

      updatePokemonFeat: (pokemonId, featId, patch) =>
        set((state) => ({
          party: {
            ...state.party,
            pokemon: state.party.pokemon.map((p) =>
              p.id === pokemonId
                ? {
                    ...p,
                    feats: (p.feats ?? []).map((f) =>
                      f.id === featId ? { ...f, ...patch, id: featId } : f
                    ),
                  }
                : p
            ),
          },
        })),

      removePokemonFeat: (pokemonId, featId) =>
        set((state) => ({
          party: {
            ...state.party,
            pokemon: state.party.pokemon.map((p) =>
              p.id === pokemonId
                ? {
                    ...p,
                    feats: (p.feats ?? []).filter((f) => f.id !== featId),
                  }
                : p
            ),
          },
        })),

      addPokemonExtraAbility: (pokemonId, ability) =>
        set((state) => ({
          party: {
            ...state.party,
            pokemon: state.party.pokemon.map((p) =>
              p.id === pokemonId
                ? {
                    ...p,
                    extraAbilities: [
                      ...(p.extraAbilities ?? []),
                      {
                        ...ability,
                        id: createId('ab'),
                      },
                    ],
                  }
                : p
            ),
          },
        })),

      updatePokemonExtraAbility: (pokemonId, abilityId, patch) =>
        set((state) => ({
          party: {
            ...state.party,
            pokemon: state.party.pokemon.map((p) =>
              p.id === pokemonId
                ? {
                    ...p,
                    extraAbilities: (p.extraAbilities ?? []).map((ab) =>
                      ab.id === abilityId ? { ...ab, ...patch, id: abilityId } : ab
                    ),
                  }
                : p
            ),
          },
        })),

      removePokemonExtraAbility: (pokemonId, abilityId) =>
        set((state) => ({
          party: {
            ...state.party,
            pokemon: state.party.pokemon.map((p) =>
              p.id === pokemonId
                ? {
                    ...p,
                    extraAbilities: (p.extraAbilities ?? []).filter(
                      (ab) => ab.id !== abilityId
                    ),
                  }
                : p
            ),
          },
        })),

      syncTraitsFromPoke5e: async () => {
        const current = get();
        const readKey =
          current.party.trainer.poke5eMeta?.readKey?.trim() ||
          current.party.trainer.poke5eMeta?.trainerId?.trim();
        if (!readKey) {
          return {
            ok: false,
            updatedPokemonCount: 0,
            message: 'Trainer ini belum terhubung dengan link poke5e.app.',
          };
        }

        try {
          const remote = await fetchPoke5eTraitsByReadKey(readKey);
          let updatedPokemonCount = 0;

          set((state) => {
            const prevTrainerFeats = state.party.trainer.feats ?? [];
            const remoteTrainerNames = new Set(
              remote.trainerFeats.map((f) => f.name.trim().toLowerCase())
            );
            const localTrainerFeats = prevTrainerFeats.filter(
              (f) =>
                f.id.startsWith('feat_') &&
                !remoteTrainerNames.has(f.name.trim().toLowerCase())
            );

            const nextPokemon = state.party.pokemon.map((mon) => {
              const match =
                remote.pokemonTraits.find(
                  (t) => mon.id === `poke5e-${t.poke5eId}`
                ) ??
                remote.pokemonTraits.find(
                  (t) =>
                    t.species.toLowerCase() === mon.species.toLowerCase() &&
                    t.name.toLowerCase() === mon.name.toLowerCase()
                );

              if (!match) return mon;
              updatedPokemonCount += 1;

              const remoteFeatNames = new Set(
                match.feats.map((f) => f.name.trim().toLowerCase())
              );
              const localCustomFeats = (mon.feats ?? []).filter(
                (f) =>
                  f.id.startsWith('feat_') &&
                  !remoteFeatNames.has(f.name.trim().toLowerCase())
              );

              return {
                ...mon,
                ability: match.ability || mon.ability,
                abilityDescription:
                  match.abilityDescription.trim() || mon.abilityDescription,
                extraAbilities:
                  match.extraAbilities.length > 0
                    ? match.extraAbilities
                    : undefined,
                feats: [...match.feats, ...localCustomFeats],
              };
            });

            const nextParty: PartyWorkspace = {
              trainer: {
                ...state.party.trainer,
                feats: [...remote.trainerFeats, ...localTrainerFeats],
              },
              pokemon: nextPokemon,
            };

            return {
              party: nextParty,
              importHistory: state.importHistory.map((item) =>
                item.readKey === readKey || item.trainerId === remote.trainerId
                  ? { ...item, workspace: nextParty }
                  : item
              ),
            };
          });

          return {
            ok: true,
            updatedPokemonCount,
            message:
              updatedPokemonCount > 0
                ? `Ability & Feat ${updatedPokemonCount} Pokémon disinkronkan dari poke5e.app.`
                : 'Feat Trainer disinkronkan dari poke5e.app.',
          };
        } catch (err) {
          return {
            ok: false,
            updatedPokemonCount: 0,
            message:
              err instanceof Error
                ? err.message
                : 'Gagal membaca Feat dari poke5e.app.',
          };
        }
      },

      longRestParty: () => {
        let syncedInitiative = false;
        set((state) => {
          const now = nextMonotonicTimestamp(state.initiativeUpdatedAt);
          const myOwnerId = state.obrState.playerId || 'local-player';
          const nextTrainer = {
            ...state.party.trainer,
            hpCurrent: state.party.trainer.hpMax,
            tempHp: 0,
          };
          const nextPokemon = state.party.pokemon.map((p) => ({
            ...p,
            hpCurrent: p.hpMax,
            tempHp: 0,
            statusCondition: 'Healthy',
            moves: p.moves.map((m) => ({ ...m, ppCurrent: m.ppMax })),
          }));
          const nextParty: PartyWorkspace = {
            trainer: nextTrainer,
            pokemon: nextPokemon,
          };

          const synced = syncLocalPartyEntriesInInitiative(
            state.initiativeList,
            nextParty,
            myOwnerId,
            now
          );
          syncedInitiative = synced.changed;

          return {
            party: nextParty,
            ...(synced.changed
              ? {
                  initiativeList: synced.entries,
                  initiativeUpdatedAt: now,
                  initiativeRevision: nextRevision(state.initiativeRevision),
                  initiativeAuthorRole: resolveAuthorRole(state.obrState),
                }
              : {}),
          };
        });
        if (syncedInitiative) {
          persistAllInitiativeLayers(get());
        }
        void syncAllLinkedPokemonTokens(get().party.pokemon);
      },

      replaceParty: (workspace, source = 'json') => {
        let syncedInitiative = false;
        set((state) => {
          const now = nextMonotonicTimestamp(state.initiativeUpdatedAt);
          const cleanWorkspace: PartyWorkspace = {
            trainer: { ...workspace.trainer, id: 'trainer', kind: 'trainer' },
            pokemon: workspace.pokemon.slice(0, 6),
          };
          const synced = syncLocalPartyEntriesInInitiative(
            state.initiativeList,
            cleanWorkspace,
            state.obrState.playerId || 'local-player',
            now
          );
          syncedInitiative = synced.changed;
          return {
            party: cleanWorkspace,
            activeCharacterId: 'trainer',
            importHistory: upsertSavedTrainerProfile(
              state.importHistory,
              cleanWorkspace,
              source
            ),
            ...(synced.changed
              ? {
                  initiativeList: synced.entries,
                  initiativeUpdatedAt: now,
                  initiativeRevision: nextRevision(state.initiativeRevision),
                  initiativeAuthorRole: resolveAuthorRole(state.obrState),
                }
              : {}),
          };
        });
        if (syncedInitiative) {
          persistAllInitiativeLayers(get());
        }
      },

      updatePartyFromImport: (workspace, source = 'link') => {
        let syncedInitiative = false;
        set((state) => {
          const now = nextMonotonicTimestamp(state.initiativeUpdatedAt);
          const prevTrainer = state.party.trainer;
          const prevTrainerFeats = prevTrainer.feats ?? [];
          const incomingTrainerFeatNames = new Set(
            (workspace.trainer.feats ?? []).map((f) => f.name.trim().toLowerCase())
          );
          const preservedLocalTrainerFeats = prevTrainerFeats.filter(
            (f) =>
              f.id.startsWith('feat_') &&
              !incomingTrainerFeatNames.has(f.name.trim().toLowerCase())
          );

          const nextTrainer: TrainerSheet = {
            ...workspace.trainer,
            id: 'trainer',
            kind: 'trainer',
            feats:
              workspace.trainer.feats !== undefined
                ? [...workspace.trainer.feats, ...preservedLocalTrainerFeats]
                : prevTrainer.feats,
            badges:
              workspace.trainer.badges > 0
                ? workspace.trainer.badges
                : prevTrainer.badges,
            tempHp:
              workspace.trainer.tempHp > 0
                ? workspace.trainer.tempHp
                : prevTrainer.tempHp,
            proficiencyOverride:
              workspace.trainer.proficiencyOverride ?? prevTrainer.proficiencyOverride,
            notes: workspace.trainer.notes.trim()
              ? workspace.trainer.notes
              : prevTrainer.notes,
            avatarUrl: workspace.trainer.avatarUrl || prevTrainer.avatarUrl,
            poke5eMeta: workspace.trainer.poke5eMeta
              ? {
                  ...prevTrainer.poke5eMeta,
                  ...workspace.trainer.poke5eMeta,
                  accessKey:
                    workspace.trainer.poke5eMeta.accessKey ??
                    prevTrainer.poke5eMeta?.accessKey,
                  bagSyncedAt:
                    workspace.trainer.poke5eMeta.bagSyncedAt ??
                    prevTrainer.poke5eMeta?.bagSyncedAt,
                }
              : prevTrainer.poke5eMeta,
          };

          const nextPokemon: PokemonSheet[] = workspace.pokemon
            .slice(0, 6)
            .map((incoming) => {
              const existing =
                state.party.pokemon.find((p) => p.id === incoming.id) ??
                state.party.pokemon.find(
                  (p) =>
                    p.species.toLowerCase() === incoming.species.toLowerCase() &&
                    p.name.toLowerCase() === incoming.name.toLowerCase()
                );

              if (!existing) return incoming;
              const incomingFeatNames = new Set(
                (incoming.feats ?? []).map((f) => f.name.trim().toLowerCase())
              );
              const preservedCustomFeats = (existing.feats ?? []).filter(
                (f) =>
                  f.id.startsWith('feat_') &&
                  !incomingFeatNames.has(f.name.trim().toLowerCase())
              );
              const mergedFeats =
                incoming.feats !== undefined
                  ? [...incoming.feats, ...preservedCustomFeats]
                  : existing.feats;
              return {
                ...incoming,
                abilityDescription: incoming.abilityDescription.trim()
                  ? incoming.abilityDescription
                  : existing.abilityDescription,
                extraAbilities:
                  (incoming.extraAbilities?.length ?? 0) > 0
                    ? incoming.extraAbilities
                    : existing.extraAbilities,
                feats: mergedFeats,
                tempHp: incoming.tempHp > 0 ? incoming.tempHp : existing.tempHp,
                stabOverride: incoming.stabOverride ?? existing.stabOverride,
                proficiencyOverride:
                  incoming.proficiencyOverride ?? existing.proficiencyOverride,
                notes: incoming.notes.trim() ? incoming.notes : existing.notes,
                avatarUrl: incoming.avatarUrl || existing.avatarUrl,
                linkedTokenId: incoming.linkedTokenId ?? existing.linkedTokenId,
                linkedTokenName: incoming.linkedTokenName ?? existing.linkedTokenName,
              };
            });

          const stillHasActive =
            state.activeCharacterId === 'trainer' ||
            nextPokemon.some((p) => p.id === state.activeCharacterId);

          const mergedWorkspace: PartyWorkspace = {
            trainer: nextTrainer,
            pokemon: nextPokemon,
          };
          const synced = syncLocalPartyEntriesInInitiative(
            state.initiativeList,
            mergedWorkspace,
            state.obrState.playerId || 'local-player',
            now
          );
          syncedInitiative = synced.changed;

          return {
            party: mergedWorkspace,
            activeCharacterId: stillHasActive ? state.activeCharacterId : 'trainer',
            importHistory: upsertSavedTrainerProfile(
              state.importHistory,
              mergedWorkspace,
              source
            ),
            ...(synced.changed
              ? {
                  initiativeList: synced.entries,
                  initiativeUpdatedAt: now,
                  initiativeRevision: nextRevision(state.initiativeRevision),
                  initiativeAuthorRole: resolveAuthorRole(state.obrState),
                }
              : {}),
          };
        });
        if (syncedInitiative) {
          persistAllInitiativeLayers(get());
        }
        void syncAllLinkedPokemonTokens(get().party.pokemon);
      },

      loadSavedTrainer: (profileId) => {
        let syncedInitiative = false;
        set((state) => {
          const now = nextMonotonicTimestamp(state.initiativeUpdatedAt);
          const found = state.importHistory.find((item) => item.id === profileId);
          if (!found) return state;
          const nextParty: PartyWorkspace = {
            trainer: { ...found.workspace.trainer, id: 'trainer', kind: 'trainer' },
            pokemon: found.workspace.pokemon.slice(0, 6),
          };
          const synced = syncLocalPartyEntriesInInitiative(
            state.initiativeList,
            nextParty,
            state.obrState.playerId || 'local-player',
            now
          );
          syncedInitiative = synced.changed;
          return {
            party: nextParty,
            activeCharacterId: 'trainer',
            ...(synced.changed
              ? {
                  initiativeList: synced.entries,
                  initiativeUpdatedAt: now,
                  initiativeRevision: nextRevision(state.initiativeRevision),
                  initiativeAuthorRole: resolveAuthorRole(state.obrState),
                }
              : {}),
          };
        });
        if (syncedInitiative) {
          persistAllInitiativeLayers(get());
        }
      },

      removeSavedTrainer: (profileId) =>
        set((state) => ({
          importHistory: state.importHistory.filter((item) => item.id !== profileId),
        })),

      resetToStarterParty: () =>
        set({
          party: createStarterParty(),
          activeCharacterId: 'trainer',
        }),

      performRoll: (req) => {
        const {
          rollMode,
          customRollModifier,
          rollVisibility,
          obrState,
          diceIntegrationMode,
          party,
        } = get();
        const shouldApplyCustomMod = customRollModifier !== 0;

        const rollingMon =
          req.characterId !== 'trainer'
            ? party.pokemon.find((p) => p.id === req.characterId)
            : undefined;
        const statusEval = evaluateStatusRollEffect(
          rollingMon?.statusCondition,
          req.category,
          req.abilityKey,
          rollMode
        );

        const combinedNote = [statusEval.statusReason, req.extraNote]
          .filter(Boolean)
          .join(' · ');

        const rawEntry = executeRoll({
          ...req,
          rollMode: statusEval.effectiveRollMode,
          rollDamageTwiceTakeLower: statusEval.rollDamageTwiceTakeLower,
          statusNote: combinedNote || undefined,
          customModifier: shouldApplyCustomMod ? customRollModifier : undefined,
          visibility: rollVisibility,
          rollerName: obrState.playerName || 'Local Trainer',
          ownerId: obrState.playerId || 'local-player',
        });

        const ownerRole = resolveAuthorRole(obrState);
        let entry: RollEntry = {
          ...rawEntry,
          ownerRole,
          tabSessionId: getTabSessionId(),
        };
        if (rollingMon && isStatusConditionActive(rollingMon.statusCondition)) {
          entry = {
            ...entry,
            statusCondition: rollingMon.statusCondition,
          };
        }

        if (rawEntry.category === 'initiative') {
          if (rawEntry.characterId === 'trainer') {
            const trainerTemp = Math.max(0, Math.floor(party.trainer.tempHp || 0));
            entry = {
              ...entry,
              avatarUrl: party.trainer.avatarUrl,
              hpText: `${party.trainer.hpCurrent}/${party.trainer.hpMax}`,
              ...(trainerTemp > 0 ? { tempHp: trainerTemp } : {}),
              ac: party.trainer.ac,
              profBonus: getProficiencyBonus(
                party.trainer.level,
                party.trainer.proficiencyOverride
              ),
              deployedPokemon: buildDeployedPokemonSummaries(party.pokemon),
            };
          } else {
            const mon = party.pokemon.find((p) => p.id === rawEntry.characterId);
            if (mon) {
              const monTemp = Math.max(0, Math.floor(mon.tempHp || 0));
              entry = {
                ...entry,
                avatarUrl: mon.avatarUrl || getPokemonArtworkUrl(mon.species),
                hpText: `${mon.hpCurrent}/${mon.hpMax}`,
                ...(monTemp > 0 ? { tempHp: monTemp } : {}),
                ac: mon.ac,
                statusCondition: mon.statusCondition,
                profBonus: getProficiencyBonus(mon.level, mon.proficiencyOverride),
              };
            } else {
              entry = {
                ...entry,
                avatarUrl: getPokemonArtworkUrl(rawEntry.characterName),
              };
            }
          }
        }

        const didConsumeCustomMod = shouldApplyCustomMod && entry.diceRolls.length > 0;
        set((state) => {
          const now = nextMonotonicTimestamp(state.initiativeUpdatedAt);
          const initiativePatch = upsertInitiativeFromRoll(state, entry);
          return {
            rollLog: [entry, ...state.rollLog].slice(0, 120),
            ...(didConsumeCustomMod ? { customRollModifier: 0 } : {}),
            ...(initiativePatch ?? {}),
            ...(initiativePatch && initiativePatch.initiativeList.length > 0
              ? { initiativeClearedAt: undefined }
              : {}),
            ...(initiativePatch && entry.visibility === 'visible'
              ? {
                  initiativeUpdatedAt: now,
                  initiativeRevision: nextRevision(state.initiativeRevision),
                  initiativeAuthorRole: resolveAuthorRole(state.obrState),
                }
              : {}),
          };
        });

        if (entry.category === 'initiative') {
          persistAllInitiativeLayers(get(), {
            skipObrRoom: entry.visibility !== 'visible',
            skipBroadcast: entry.visibility !== 'visible',
          });
        }

        void broadcastRollToObr(
          entry,
          diceIntegrationMode === 'obr-dice-plus',
          ownerRole
        );
        return entry;
      },

      appendRemoteRoll: (roll) => {
        let shouldPersist = false;
        let shouldRepublishRoom = false;
        set((state) => {
          if (state.rollLog.some((r) => r.id === roll.id)) return state;
          if (
            roll.visibility === 'hidden' &&
            state.obrState.isAvailable &&
            (!state.obrState.isReady ||
              state.obrState.role !== 'GM' ||
              roll.ownerRole === 'GM')
          ) {
            return state;
          }
          const initiativePatch = upsertInitiativeFromRoll(state, roll);
          if (initiativePatch) {
            shouldPersist = true;
            if (state.obrState.role === 'GM' && roll.visibility === 'visible') {
              shouldRepublishRoom = true;
            }
          }
          const nextNow = nextMonotonicTimestamp(state.initiativeUpdatedAt);
          return {
            rollLog: [roll, ...state.rollLog].slice(0, 120),
            ...(initiativePatch ?? {}),
            ...(initiativePatch
              ? {
                  initiativeClearedAt:
                    initiativePatch.initiativeList.length > 0
                      ? undefined
                      : state.initiativeClearedAt,
                  initiativeUpdatedAt: nextNow,
                  initiativeRevision: nextRevision(state.initiativeRevision),
                  ...(state.obrState.role === 'GM'
                    ? { initiativeAuthorRole: 'GM' as const }
                    : {}),
                }
              : {}),
          };
        });
        if (shouldPersist) {
          persistAllInitiativeLayers(get(), {
            skipObrRoom: !shouldRepublishRoom,
          });
        }
      },

      mergeRoomRolls: (incomingRolls) => {
        let shouldPersist = false;
        set((state) => {
          if (incomingRolls.length === 0) return state;
          const existingIds = new Set(state.rollLog.map((r) => r.id));
          const clearedMs = state.rollLogClearedAt
            ? Date.parse(state.rollLogClearedAt)
            : 0;

          const unseen = incomingRolls.filter((r) => {
            if (existingIds.has(r.id)) return false;
            if (r.visibility !== 'visible') return false;
            if (clearedMs > 0 && Date.parse(r.timestamp) <= clearedMs) return false;
            return true;
          });

          if (unseen.length === 0) return state;

          const combinedLog = [...unseen, ...state.rollLog]
            .sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp))
            .slice(0, 120);

          // Only reconstruct initiative from historical rolls if no authoritative initiative state exists yet
          if (state.initiativeList.length > 0 || state.initiativeUpdatedAt || state.initiativeClearedAt) {
            return { rollLog: combinedLog };
          }

          let nextInitState = {
            party: state.party,
            initiativeList: state.initiativeList,
            initiativeTurnIndex: state.initiativeTurnIndex,
          };

          const sortedAsc = [...unseen].sort(
            (a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp)
          );
          let latestInitTimestamp = state.initiativeUpdatedAt;
          for (const roll of sortedAsc) {
            const patch = upsertInitiativeFromRoll(nextInitState, roll);
            if (patch) {
              nextInitState = {
                ...nextInitState,
                ...patch,
              };
              latestInitTimestamp = roll.timestamp;
              shouldPersist = true;
            }
          }

          return {
            rollLog: combinedLog,
            initiativeList: nextInitState.initiativeList,
            initiativeTurnIndex: nextInitState.initiativeTurnIndex,
            ...(latestInitTimestamp ? { initiativeUpdatedAt: latestInitTimestamp } : {}),
          };
        });
        if (shouldPersist) {
          persistAllInitiativeLayers(get(), { skipObrRoom: true });
        }
      },

      clearRollLog: () =>
        set({
          rollLog: [],
          rollLogClearedAt: new Date().toISOString(),
        }),

      addManualInitiative: ({ name, initiative, dexMod = 0, ac, hpText, tempHp, avatarUrl }) => {
        const trimmed = name.trim();
        if (!trimmed) return;
        const currentObr = get().obrState;
        if (currentObr.isAvailable && currentObr.role !== 'GM') return;
        const cleanTempHp = Math.max(
          0,
          Math.floor(Number.isFinite(Number(tempHp)) ? Number(tempHp) : 0)
        );

        set((state) => {
          const now = nextMonotonicTimestamp(state.initiativeUpdatedAt);
          const id = createId('npc-init');
          const resolvedAvatar =
            avatarUrl?.trim() || getPokemonArtworkUrl(trimmed.replace(/^wild\s+/i, ''));
          const entry: InitiativeEntry = {
            id,
            characterId: id,
            characterName: trimmed,
            playerName: state.obrState.role === 'GM' ? 'GM / NPC' : state.obrState.playerName,
            ownerId: state.obrState.playerId || 'local-player',
            initiative,
            dexMod,
            breakdown: 'Manual entry',
            visibility: 'visible',
            ac,
            hpText: hpText?.trim() || undefined,
            ...(cleanTempHp > 0 ? { tempHp: cleanTempHp } : {}),
            avatarUrl: resolvedAvatar,
            hasActed: false,
            isNpc: true,
            updatedAt: now,
          };
          const sorted = sortInitiativeEntries([...state.initiativeList, entry]);
          const nextIndex = getNextTurnIndexAfterReorder(
            state.initiativeList,
            state.initiativeTurnIndex,
            sorted
          );
          return {
            initiativeList: sorted,
            initiativeTurnIndex: nextIndex,
            initiativeUpdatedAt: now,
            initiativeRevision: nextRevision(state.initiativeRevision),
            initiativeAuthorRole: resolveAuthorRole(state.obrState),
            initiativeClearedAt: undefined,
          };
        });
        persistAllInitiativeLayers(get());
      },

      updateInitiativeScore: (id, initiative) => {
        const currentObr = get().obrState;
        if (currentObr.isAvailable && currentObr.role !== 'GM') return;

        set((state) => {
          const now = nextMonotonicTimestamp(state.initiativeUpdatedAt);
          const updated = state.initiativeList.map((entry) =>
            entry.id === id
              ? { ...entry, initiative, updatedAt: now }
              : entry
          );
          const sorted = sortInitiativeEntries(updated);
          const nextIndex = getNextTurnIndexAfterReorder(
            state.initiativeList,
            state.initiativeTurnIndex,
            sorted
          );
          return {
            initiativeList: sorted,
            initiativeTurnIndex: nextIndex,
            initiativeUpdatedAt: now,
            initiativeRevision: nextRevision(state.initiativeRevision),
            initiativeAuthorRole: resolveAuthorRole(state.obrState),
          };
        });
        persistAllInitiativeLayers(get());
      },

      updateInitiativeTempHp: (id, tempHp) => {
        const currentObr = get().obrState;
        if (currentObr.isAvailable && currentObr.role !== 'GM') return;
        const cleanTempHp = Math.max(
          0,
          Math.floor(Number.isFinite(tempHp) ? tempHp : 0)
        );
        let didChange = false;
        set((state) => {
          const now = nextMonotonicTimestamp(state.initiativeUpdatedAt);
          const nextList = state.initiativeList.map((entry) => {
            if (entry.id !== id) return entry;
            if ((entry.tempHp ?? 0) === cleanTempHp) return entry;
            didChange = true;
            return {
              ...entry,
              tempHp: cleanTempHp > 0 ? cleanTempHp : undefined,
              updatedAt: now,
            };
          });
          if (!didChange) return state;
          return {
            initiativeList: nextList,
            initiativeUpdatedAt: now,
            initiativeRevision: nextRevision(state.initiativeRevision),
            initiativeAuthorRole: resolveAuthorRole(state.obrState),
          };
        });
        if (didChange) {
          persistAllInitiativeLayers(get());
        }
      },

      updateInitiativeStatus: (id, statusCondition) => {
        let didUpdate = false;
        set((state) => {
          const now = nextMonotonicTimestamp(state.initiativeUpdatedAt);
          const myOwnerId = state.obrState.playerId || 'local-player';
          const targetEntry = state.initiativeList.find((e) => e.id === id);
          if (!targetEntry) return state;

          const canEdit =
            !state.obrState.isAvailable ||
            state.obrState.role === 'GM' ||
            targetEntry.ownerId === myOwnerId ||
            targetEntry.ownerId === 'local-player';
          if (!canEdit) return state;

          didUpdate = true;
          let targetCharacterId: string | null = null;
          let targetOwnerId: string | null = null;

          const baseUpdated = state.initiativeList.map((entry) => {
            if (entry.id !== id) return entry;
            if (
              !entry.isNpc &&
              entry.characterId !== 'trainer' &&
              (entry.ownerId === myOwnerId || entry.ownerId === 'local-player')
            ) {
              targetCharacterId = entry.characterId;
              targetOwnerId = entry.ownerId;
            }
            return { ...entry, statusCondition, updatedAt: now };
          });

          const updatedInit = targetCharacterId
            ? baseUpdated.map((entry) => {
                if (
                  entry.characterId === 'trainer' &&
                  entry.ownerId === targetOwnerId &&
                  Array.isArray(entry.deployedPokemon)
                ) {
                  return {
                    ...entry,
                    deployedPokemon: entry.deployedPokemon.map((mon) =>
                      mon.id === targetCharacterId ? { ...mon, statusCondition } : mon
                    ),
                    updatedAt: now,
                  };
                }
                return entry;
              })
            : baseUpdated;

          const updatedPokemon = targetCharacterId
            ? state.party.pokemon.map((p) =>
                p.id === targetCharacterId ? { ...p, statusCondition } : p
              )
            : state.party.pokemon;

          return {
            initiativeList: updatedInit,
            initiativeUpdatedAt: now,
            initiativeRevision: nextRevision(state.initiativeRevision),
            initiativeAuthorRole: resolveAuthorRole(state.obrState),
            ...(targetCharacterId
              ? { party: { ...state.party, pokemon: updatedPokemon } }
              : {}),
          };
        });
        if (!didUpdate) return;
        persistAllInitiativeLayers(get());
        const syncedPokemon = get().party.pokemon.find((p) => {
          const entry = get().initiativeList.find((e) => e.id === id);
          return entry && !entry.isNpc && p.id === entry.characterId;
        });
        if (syncedPokemon?.linkedTokenId) {
          void syncPokemonTokenOverlay(syncedPokemon);
        }
      },

      removeInitiativeEntry: (id) => {
        const currentObr = get().obrState;
        if (currentObr.isAvailable && currentObr.role !== 'GM') return;

        set((state) => {
          const now = nextMonotonicTimestamp(state.initiativeUpdatedAt);
          const filtered = state.initiativeList.filter((entry) => entry.id !== id);
          const nextIndex = getNextTurnIndexAfterReorder(
            state.initiativeList,
            state.initiativeTurnIndex,
            filtered
          );
          return {
            initiativeList: filtered,
            initiativeTurnIndex: nextIndex,
            initiativeRound: filtered.length === 0 ? 1 : state.initiativeRound,
            initiativeUpdatedAt: now,
            initiativeRevision: nextRevision(state.initiativeRevision),
            initiativeAuthorRole: resolveAuthorRole(state.obrState),
            initiativeClearedAt:
              filtered.length === 0
                ? now
                : undefined,
          };
        });
        persistAllInitiativeLayers(get());
      },

      setInitiativeTurnIndex: (index) => {
        const currentObr = get().obrState;
        if (currentObr.isAvailable && currentObr.role !== 'GM') return;

        set((state) => {
          const now = nextMonotonicTimestamp(state.initiativeUpdatedAt);
          const nextRev = nextRevision(state.initiativeRevision);
          const authorRole = resolveAuthorRole(state.obrState);
          if (state.initiativeList.length === 0) {
            return {
              initiativeTurnIndex: 0,
              initiativeUpdatedAt: now,
              initiativeRevision: nextRev,
              initiativeAuthorRole: authorRole,
            };
          }
          const clamped = Math.max(0, Math.min(index, state.initiativeList.length - 1));
          return {
            initiativeTurnIndex: clamped,
            initiativeUpdatedAt: now,
            initiativeRevision: nextRev,
            initiativeAuthorRole: authorRole,
          };
        });
        persistAllInitiativeLayers(get());
      },

      nextInitiativeTurn: () => {
        const currentObr = get().obrState;
        if (currentObr.isAvailable && currentObr.role !== 'GM') return;

        set((state) => {
          const count = state.initiativeList.length;
          if (count === 0) return state;
          const now = nextMonotonicTimestamp(state.initiativeUpdatedAt);
          const nextRev = nextRevision(state.initiativeRevision);
          const authorRole = resolveAuthorRole(state.obrState);
          if (state.initiativeTurnIndex + 1 >= count) {
            return {
              initiativeList: state.initiativeList.map((e) => ({
                ...e,
                hasActed: false,
                updatedAt: now,
              })),
              initiativeTurnIndex: 0,
              initiativeRound: state.initiativeRound + 1,
              initiativeUpdatedAt: now,
              initiativeRevision: nextRev,
              initiativeAuthorRole: authorRole,
            };
          }
          const nextIdx = state.initiativeTurnIndex + 1;
          return {
            initiativeList: state.initiativeList.map((e, i) =>
              i === state.initiativeTurnIndex
                ? { ...e, hasActed: true, updatedAt: now }
                : e
            ),
            initiativeTurnIndex: nextIdx,
            initiativeUpdatedAt: now,
            initiativeRevision: nextRev,
            initiativeAuthorRole: authorRole,
          };
        });
        if (get().initiativeList.length > 0) {
          persistAllInitiativeLayers(get());
        }
      },

      endCurrentTurn: () => {
        const currentObr = get().obrState;
        if (currentObr.isAvailable && currentObr.role !== 'GM') return;

        const tokensToSync: PokemonSheet[] = [];
        const emittedLogs: RollEntry[] = [];
        const notificationMessages: string[] = [];

        set((state) => {
          if (state.initiativeList.length === 0) return state;

          const authorRole = resolveAuthorRole(state.obrState);
          const { nextState, damageEvents } = advanceInitiativeTurnWithStatusEffects(
            {
              entries: state.initiativeList,
              turnIndex: state.initiativeTurnIndex,
              round: state.initiativeRound,
              updatedAt: state.initiativeUpdatedAt || '',
              revision: state.initiativeRevision,
              authorRole,
            },
            authorRole
          );

          const myOwnerId = state.obrState.playerId || 'local-player';
          let nextTrainer = state.party.trainer;
          let nextPokemon = state.party.pokemon;

          if (damageEvents.length > 0) {
            const localDamageById = new Map<
              string,
              { hpAfter: number; tempHpAfter: number }
            >();
            for (const ev of damageEvents) {
              if (ev.ownerId === myOwnerId || ev.ownerId === 'local-player') {
                localDamageById.set(ev.characterId, {
                  hpAfter: ev.hpAfter,
                  tempHpAfter: ev.tempHpAfter,
                });
              }

              const nowTs = new Date().toISOString();
              const breakdownDetail =
                ev.absorbedTempHp > 0 && ev.hpAfter === ev.hpBefore
                  ? `${ev.statusShortCode}: -${ev.amount} ${ev.damageType} (Temp HP ${ev.tempHpBefore} → ${ev.tempHpAfter}, HP ${ev.hpAfter}/${ev.hpMax})`
                  : ev.absorbedTempHp > 0
                    ? `${ev.statusShortCode}: -${ev.amount} ${ev.damageType} (Temp HP ${ev.tempHpBefore} → 0, HP ${ev.hpBefore} → ${ev.hpAfter}/${ev.hpMax})`
                    : `${ev.statusShortCode}: -${ev.amount} ${ev.damageType} HP (${ev.hpBefore} → ${ev.hpAfter}/${ev.hpMax})`;

              emittedLogs.push({
                id: createId('status'),
                timestamp: nowTs,
                rollerName: state.obrState.playerName || 'Status Effect',
                ownerId: ev.ownerId,
                characterId: ev.characterId,
                characterName: ev.characterName,
                label: `${ev.statusLabel} (End of Turn)`,
                category: 'damage',
                rollMode: 'normal',
                visibility: state.rollVisibility,
                formula: `${ev.amount} ${ev.damageType}`,
                diceRolls: [],
                total: ev.amount,
                breakdown: breakdownDetail,
                isCrit: false,
                isFumble: ev.hpAfter <= 0,
                statusCondition: ev.statusLabel,
                statusNote: `End Turn · ${ev.statusShortCode} -${ev.amount} Dmg`,
                ownerRole: authorRole,
                tabSessionId: getTabSessionId(),
                source: 'local',
              });

              notificationMessages.push(formatEndTurnDamageSummary(ev));
            }

            const trainerVitals = localDamageById.get('trainer');
            if (
              trainerVitals &&
              (trainerVitals.hpAfter !== state.party.trainer.hpCurrent ||
                trainerVitals.tempHpAfter !==
                  Math.max(0, Math.floor(state.party.trainer.tempHp || 0)))
            ) {
              nextTrainer = {
                ...state.party.trainer,
                hpCurrent: trainerVitals.hpAfter,
                tempHp: trainerVitals.tempHpAfter,
              };
            }

            if (localDamageById.size > 0) {
              nextPokemon = state.party.pokemon.map((p) => {
                const updatedVitals = localDamageById.get(p.id);
                if (!updatedVitals) return p;
                const currentTemp = Math.max(0, Math.floor(p.tempHp || 0));
                if (
                  updatedVitals.hpAfter === p.hpCurrent &&
                  updatedVitals.tempHpAfter === currentTemp
                ) {
                  return p;
                }
                const updated = {
                  ...p,
                  hpCurrent: updatedVitals.hpAfter,
                  tempHp: updatedVitals.tempHpAfter,
                };
                if (updated.linkedTokenId) {
                  tokensToSync.push(updated);
                }
                return updated;
              });
            }
          }

          const partyChanged =
            nextTrainer !== state.party.trainer || nextPokemon !== state.party.pokemon;

          return {
            initiativeList: nextState.entries,
            initiativeTurnIndex: nextState.turnIndex,
            initiativeRound: nextState.round,
            initiativeUpdatedAt: nextState.updatedAt,
            initiativeRevision: normalizeRevision(nextState.revision),
            initiativeAuthorRole: nextState.authorRole ?? authorRole,
            ...(partyChanged
              ? { party: { trainer: nextTrainer, pokemon: nextPokemon } }
              : {}),
            ...(emittedLogs.length > 0
              ? { rollLog: [...emittedLogs, ...state.rollLog].slice(0, 120) }
              : {}),
          };
        });

        if (get().initiativeList.length > 0) {
          persistAllInitiativeLayers(get());
        }
        for (const mon of tokensToSync) {
          void syncPokemonTokenOverlay(mon);
        }
        if (notificationMessages.length > 0 && OBR.isAvailable && OBR.isReady) {
          void OBR.notification.show(notificationMessages.join(' · '), 'INFO').catch(() => {});
        }
      },

      prevInitiativeTurn: () => {
        const currentObr = get().obrState;
        if (currentObr.isAvailable && currentObr.role !== 'GM') return;

        set((state) => {
          const count = state.initiativeList.length;
          if (count === 0) return state;
          const now = nextMonotonicTimestamp(state.initiativeUpdatedAt);
          const nextRev = nextRevision(state.initiativeRevision);
          const authorRole = resolveAuthorRole(state.obrState);
          if (state.initiativeTurnIndex === 0) {
            if (state.initiativeRound > 1) {
              const targetIdx = count - 1;
              return {
                initiativeList: state.initiativeList.map((e, i) =>
                  i === targetIdx ? { ...e, hasActed: false, updatedAt: now } : e
                ),
                initiativeTurnIndex: targetIdx,
                initiativeRound: state.initiativeRound - 1,
                initiativeUpdatedAt: now,
                initiativeRevision: nextRev,
                initiativeAuthorRole: authorRole,
              };
            }
            return state;
          }
          const targetIdx = state.initiativeTurnIndex - 1;
          return {
            initiativeList: state.initiativeList.map((e, i) =>
              i === targetIdx ? { ...e, hasActed: false, updatedAt: now } : e
            ),
            initiativeTurnIndex: targetIdx,
            initiativeUpdatedAt: now,
            initiativeRevision: nextRev,
            initiativeAuthorRole: authorRole,
          };
        });
        if (get().initiativeList.length > 0) {
          persistAllInitiativeLayers(get());
        }
      },

      setInitiativeRound: (round) => {
        const currentObr = get().obrState;
        if (currentObr.isAvailable && currentObr.role !== 'GM') return;

        const clamped = Math.max(1, Math.floor(round));
        set((state) => ({
          initiativeRound: clamped,
          initiativeUpdatedAt: nextMonotonicTimestamp(state.initiativeUpdatedAt),
          initiativeRevision: nextRevision(state.initiativeRevision),
          initiativeAuthorRole: resolveAuthorRole(state.obrState),
        }));
        persistAllInitiativeLayers(get());
      },

      resetInitiativeRound: () => {
        const currentObr = get().obrState;
        if (currentObr.isAvailable && currentObr.role !== 'GM') return;

        set((state) => {
          const now = nextMonotonicTimestamp(state.initiativeUpdatedAt);
          return {
            initiativeList: state.initiativeList.map((e) => ({
              ...e,
              hasActed: false,
              updatedAt: now,
            })),
            initiativeRound: 1,
            initiativeTurnIndex: 0,
            initiativeUpdatedAt: now,
            initiativeRevision: nextRevision(state.initiativeRevision),
            initiativeAuthorRole: resolveAuthorRole(state.obrState),
          };
        });
        persistAllInitiativeLayers(get());
      },

      clearInitiative: () => {
        const currentObr = get().obrState;
        if (currentObr.isAvailable && currentObr.role !== 'GM') return;

        set((state) => {
          const now = nextMonotonicTimestamp(state.initiativeUpdatedAt);
          let nextHistory = state.savedEncounters;
          if (state.initiativeList.length > 0) {
            const archiveSnapshot: SavedEncounter = {
              id: createId('enc'),
              title: buildDefaultEncounterTitle(
                state.initiativeList,
                state.initiativeRound,
                true
              ),
              createdAt: now,
              updatedAt: now,
              autoArchived: true,
              state: {
                entries: cloneEntries(state.initiativeList),
                turnIndex: state.initiativeTurnIndex,
                round: state.initiativeRound,
                updatedAt: state.initiativeUpdatedAt || now,
                revision: normalizeRevision(state.initiativeRevision),
              },
            };
            const alreadyArchived =
              state.savedEncounters[0]?.autoArchived &&
              state.savedEncounters[0]?.state.updatedAt ===
                archiveSnapshot.state.updatedAt &&
              state.savedEncounters[0]?.state.entries.length ===
                archiveSnapshot.state.entries.length;
            if (!alreadyArchived) {
              nextHistory = [archiveSnapshot, ...state.savedEncounters].slice(
                0,
                MAX_SAVED_ENCOUNTERS
              );
            }
          }
          return {
            initiativeList: [],
            initiativeTurnIndex: 0,
            initiativeRound: 1,
            initiativeUpdatedAt: now,
            initiativeRevision: nextRevision(state.initiativeRevision),
            initiativeAuthorRole: resolveAuthorRole(state.obrState),
            initiativeClearedAt: now,
            savedEncounters: nextHistory,
          };
        });
        persistAllInitiativeLayers(get());
      },

      saveCurrentEncounter: (title, autoArchived = false) => {
        const state = get();
        if (state.initiativeList.length === 0) return null;
        const now = new Date().toISOString();
        const cleanTitle =
          title?.trim() ||
          buildDefaultEncounterTitle(
            state.initiativeList,
            state.initiativeRound,
            autoArchived
          );

        const created: SavedEncounter = {
          id: createId('enc'),
          title: cleanTitle,
          createdAt: now,
          updatedAt: now,
          autoArchived,
          state: {
            entries: cloneEntries(state.initiativeList),
            turnIndex: state.initiativeTurnIndex,
            round: state.initiativeRound,
            updatedAt: state.initiativeUpdatedAt || now,
            revision: normalizeRevision(state.initiativeRevision),
          },
        };

        set((prev) => ({
          savedEncounters: [created, ...prev.savedEncounters].slice(
            0,
            MAX_SAVED_ENCOUNTERS
          ),
        }));
        persistAllInitiativeLayers(get(), { skipObrRoom: true });
        return created;
      },

      loadSavedEncounter: (id) => {
        const currentObr = get().obrState;
        if (currentObr.isAvailable && currentObr.role !== 'GM') return;

        let loaded = false;
        set((state) => {
          const now = nextMonotonicTimestamp(state.initiativeUpdatedAt);
          const target = state.savedEncounters.find((item) => item.id === id);
          if (!target) return state;

          loaded = true;
          let nextHistory = state.savedEncounters;
          if (state.initiativeList.length > 0) {
            const archiveSnapshot: SavedEncounter = {
              id: createId('enc'),
              title: buildDefaultEncounterTitle(
                state.initiativeList,
                state.initiativeRound,
                true
              ),
              createdAt: now,
              updatedAt: now,
              autoArchived: true,
              state: {
                entries: cloneEntries(state.initiativeList),
                turnIndex: state.initiativeTurnIndex,
                round: state.initiativeRound,
                updatedAt: state.initiativeUpdatedAt || now,
                revision: normalizeRevision(state.initiativeRevision),
              },
            };
            nextHistory = [archiveSnapshot, ...state.savedEncounters].slice(
              0,
              MAX_SAVED_ENCOUNTERS
            );
          }

          const entries = cloneEntries(target.state.entries).map((entry) => ({
            ...entry,
            updatedAt: now,
          }));
          const clampedTurn =
            entries.length > 0
              ? Math.max(0, Math.min(target.state.turnIndex, entries.length - 1))
              : 0;

          return {
            initiativeList: entries,
            initiativeTurnIndex: clampedTurn,
            initiativeRound: Math.max(1, Math.floor(target.state.round || 1)),
            initiativeUpdatedAt: now,
            initiativeRevision: nextRevision(state.initiativeRevision),
            initiativeAuthorRole: resolveAuthorRole(state.obrState),
            initiativeClearedAt: entries.length === 0 ? now : undefined,
            savedEncounters: nextHistory.map((item) =>
              item.id === id ? { ...item, updatedAt: now } : item
            ),
          };
        });
        if (loaded) {
          persistAllInitiativeLayers(get());
        }
      },

      renameSavedEncounter: (id, title) => {
        const trimmed = title.trim();
        if (!trimmed) return;
        const now = new Date().toISOString();
        set((state) => ({
          savedEncounters: state.savedEncounters.map((item) =>
            item.id === id ? { ...item, title: trimmed, updatedAt: now } : item
          ),
        }));
        persistAllInitiativeLayers(get(), { skipObrRoom: true });
      },

      deleteSavedEncounter: (id) => {
        set((state) => ({
          savedEncounters: state.savedEncounters.filter((item) => item.id !== id),
        }));
        persistAllInitiativeLayers(get(), { skipObrRoom: true });
      },

      hydrateInitiativeBackup: (backup, options) => {
        let changedActive = false;
        const tokensToSync: PokemonSheet[] = [];
        set((state) => {
          const mergedEncounters = mergeSavedEncounters(
            state.savedEncounters,
            backup.savedEncounters
          );

          const localActive: InitiativeSyncState = {
            entries: state.initiativeList,
            turnIndex: state.initiativeTurnIndex,
            round: state.initiativeRound,
            updatedAt: state.initiativeUpdatedAt || '',
            revision: normalizeRevision(state.initiativeRevision),
            authorRole: state.initiativeAuthorRole,
            ...(state.initiativeClearedAt ? { clearedAt: state.initiativeClearedAt } : {}),
          };

          const isPlayerStartupBackup =
            !options?.fromCrossFrame &&
            state.obrState.isAvailable &&
            state.obrState.role !== 'GM';
          const normalizedIncomingActive: InitiativeSyncState = isPlayerStartupBackup
            ? { ...backup.active, authorRole: 'PLAYER' }
            : backup.active;

          const winner = pickNewerInitiativeState(localActive, normalizedIncomingActive, {
            preferRemoteAuthoritative: true,
          });
          if (winner === 'remote') {
            changedActive = true;
            const nextEntries = cloneEntries(normalizedIncomingActive.entries);
            const reconciled = reconcileRemoteHpToLocalParty(
              state.initiativeList,
              nextEntries,
              state.party,
              state.obrState.playerId || 'local-player'
            );
            for (const mon of reconciled.updatedPokemon) {
              if (mon.linkedTokenId) tokensToSync.push(mon);
            }
            return {
              initiativeList: nextEntries,
              initiativeTurnIndex: normalizedIncomingActive.turnIndex,
              initiativeRound: Math.max(1, Math.floor(normalizedIncomingActive.round || 1)),
              initiativeUpdatedAt:
                normalizedIncomingActive.updatedAt || state.initiativeUpdatedAt,
              initiativeRevision: Math.max(
                normalizeRevision(state.initiativeRevision),
                normalizeRevision(normalizedIncomingActive.revision)
              ),
              initiativeAuthorRole:
                normalizedIncomingActive.authorRole ?? state.initiativeAuthorRole,
              initiativeClearedAt:
                nextEntries.length === 0
                  ? normalizedIncomingActive.clearedAt
                  : undefined,
              savedEncounters: mergedEncounters,
              ...(reconciled.trainerChanged || reconciled.updatedPokemon.length > 0
                ? {
                    party: {
                      trainer: reconciled.nextTrainer,
                      pokemon: reconciled.nextPokemon,
                    },
                  }
                : {}),
            };
          }

          return {
            savedEncounters: mergedEncounters,
          };
        });

        for (const mon of tokensToSync) {
          void syncPokemonTokenOverlay(mon);
        }
        if (changedActive && !options?.fromCrossFrame) {
          persistAllInitiativeLayers(get(), { skipObrRoom: true, skipBroadcast: true });
        }
      },

      republishInitiativeToRoomIfNeeded: (roomHasInitiative, role) => {
        const current = get();
        if (current.initiativeList.length === 0 && !current.initiativeClearedAt) return;

        // Only GM republishes empty room metadata after a refresh; players should adopt GM/room state
        if (!roomHasInitiative && role === 'GM') {
          void syncInitiativeToObr(
            {
              entries: current.initiativeList,
              turnIndex: current.initiativeTurnIndex,
              round: current.initiativeRound,
              updatedAt: current.initiativeUpdatedAt || new Date().toISOString(),
              revision: normalizeRevision(current.initiativeRevision),
              authorRole: 'GM',
              ...(current.initiativeClearedAt
                ? { clearedAt: current.initiativeClearedAt }
                : {}),
            },
            {
              senderId: current.obrState.playerId,
              senderRole: 'GM',
            }
          );
        }
        void syncPlayerInitiativeBackupToObr(buildBackupPayloadFromState(current));
      },

      flushInitiativeBackup: () => {
        const current = get();
        void saveLocalInitiativeBackup(buildBackupPayloadFromState(current), {
          skipBroadcast: true,
        });
      },

      syncRemoteInitiative: (remote) => {
        let accepted = false;
        let shouldRepublishAsGm = false;
        const tokensToSync: PokemonSheet[] = [];
        set((state) => {
          const isLocalGm = !state.obrState.isAvailable || state.obrState.role === 'GM';

          // If GM receives a PLAYER-authored party/roll update while combat is active,
          // merge the player's own non-NPC character stats without letting the player move GM's turn/round.
          if (
            isLocalGm &&
            remote.authorRole === 'PLAYER' &&
            state.initiativeList.length > 0
          ) {
            const remotePlayerEntries = remote.entries.filter(
              (e) => !e.isNpc && e.ownerId !== 'local-player'
            );
            if (remotePlayerEntries.length === 0) return state;

            const localById = new Map(state.initiativeList.map((e) => [e.id, e]));
            let mergedAny = false;
            const nextList = state.initiativeList.map((localEntry) => {
              const incoming = remotePlayerEntries.find((r) => r.id === localEntry.id);
              if (!incoming) return localEntry;
              const statsChanged =
                localEntry.characterName !== incoming.characterName ||
                localEntry.hpText !== incoming.hpText ||
                (localEntry.tempHp ?? 0) !== (incoming.tempHp ?? 0) ||
                localEntry.ac !== incoming.ac ||
                localEntry.avatarUrl !== incoming.avatarUrl ||
                localEntry.profBonus !== incoming.profBonus ||
                (localEntry.statusCondition || 'Healthy') !==
                  (incoming.statusCondition || 'Healthy') ||
                JSON.stringify(localEntry.deployedPokemon ?? []) !==
                  JSON.stringify(incoming.deployedPokemon ?? []);
              if (!statsChanged) return localEntry;
              mergedAny = true;
              return {
                ...localEntry,
                characterName: incoming.characterName,
                hpText: incoming.hpText ?? localEntry.hpText,
                tempHp: incoming.tempHp,
                ac: incoming.ac ?? localEntry.ac,
                avatarUrl: incoming.avatarUrl || localEntry.avatarUrl,
                profBonus: incoming.profBonus ?? localEntry.profBonus,
                statusCondition: incoming.statusCondition ?? localEntry.statusCondition,
                deployedPokemon: incoming.deployedPokemon ?? localEntry.deployedPokemon,
                updatedAt: nextMonotonicTimestamp(localEntry.updatedAt),
              };
            });

            // Also append any brand-new player roll entries not yet present in GM's list
            const newEntries = remotePlayerEntries.filter((r) => !localById.has(r.id));
            if (!mergedAny && newEntries.length === 0) {
              return state;
            }

            accepted = true;
            shouldRepublishAsGm = true;
            const combined = sortInitiativeEntries([...nextList, ...newEntries]);
            const nextTurnIdx = getNextTurnIndexAfterReorder(
              state.initiativeList,
              state.initiativeTurnIndex,
              combined
            );
            return {
              initiativeList: combined,
              initiativeTurnIndex: nextTurnIdx,
              initiativeUpdatedAt: nextMonotonicTimestamp(state.initiativeUpdatedAt),
              initiativeRevision: nextRevision(state.initiativeRevision),
              initiativeAuthorRole: 'GM',
              initiativeClearedAt: undefined,
            };
          }

          if (
            isRemoteInitiativeEquivalent(state, remote) &&
            (remote.clearedAt || '') === (state.initiativeClearedAt || '') &&
            normalizeRevision(remote.revision) <= normalizeRevision(state.initiativeRevision)
          ) {
            return state;
          }

          const localActive: InitiativeSyncState = {
            entries: state.initiativeList,
            turnIndex: state.initiativeTurnIndex,
            round: state.initiativeRound,
            updatedAt: state.initiativeUpdatedAt || '',
            revision: normalizeRevision(state.initiativeRevision),
            authorRole: state.initiativeAuthorRole,
            ...(state.initiativeClearedAt ? { clearedAt: state.initiativeClearedAt } : {}),
          };

          // Authoritative GM / Room updates win by revision (and never get dropped by OS clock skew)
          const winner = pickNewerInitiativeState(localActive, remote, {
            preferRemoteAuthoritative: !isLocalGm || remote.authorRole !== 'PLAYER',
          });
          if (winner === 'local') {
            return state;
          }

          accepted = true;
          const isExplicitRemoteClear =
            remote.entries.length === 0 &&
            (Boolean(remote.clearedAt) ||
              normalizeRevision(remote.revision) > 0 ||
              parseTimestampMs(remote.updatedAt) > 0);
          const localHidden = isExplicitRemoteClear
            ? []
            : state.initiativeList.filter((e) => e.visibility === 'hidden');

          const prevById = new Map(state.initiativeList.map((e) => [e.id, e]));
          const normalizedRemote = remote.entries.map((entry) => {
            const prev = prevById.get(entry.id);
            const speciesFallback =
              entry.characterId !== 'trainer'
                ? getPokemonArtworkUrl(
                    entry.characterName
                      .replace(/^wild\s+/i, '')
                      .replace(/\s+#?\d+$/, '')
                      .trim()
                  )
                : undefined;
            return {
              ...entry,
              avatarUrl: entry.avatarUrl || prev?.avatarUrl || speciesFallback,
              hpText: entry.hpText ?? prev?.hpText,
              tempHp: entry.tempHp,
              ac: entry.ac ?? prev?.ac,
              statusCondition: entry.statusCondition ?? prev?.statusCondition,
              profBonus: entry.profBonus ?? prev?.profBonus,
              deployedPokemon: entry.deployedPokemon ?? prev?.deployedPokemon,
            };
          });

          const merged = sortInitiativeEntries([...normalizedRemote, ...localHidden]);
          const remoteActiveId = normalizedRemote[remote.turnIndex]?.id;

          let nextTurnIndex = 0;
          if (merged.length > 0) {
            if (remoteActiveId) {
              const idx = merged.findIndex((item) => item.id === remoteActiveId);
              nextTurnIndex = idx >= 0 ? idx : Math.min(remote.turnIndex, merged.length - 1);
            } else {
              nextTurnIndex = Math.max(0, Math.min(remote.turnIndex, merged.length - 1));
            }
          }

          const reconciled = reconcileRemoteHpToLocalParty(
            state.initiativeList,
            merged,
            state.party,
            state.obrState.playerId || 'local-player'
          );
          for (const mon of reconciled.updatedPokemon) {
            if (mon.linkedTokenId) tokensToSync.push(mon);
          }

          const resolvedUpdatedAt =
            remote.updatedAt || nextMonotonicTimestamp(state.initiativeUpdatedAt);

          return {
            initiativeList: merged,
            initiativeTurnIndex: nextTurnIndex,
            initiativeRound: Math.max(1, Math.floor(remote.round)),
            initiativeUpdatedAt: resolvedUpdatedAt,
            initiativeRevision: Math.max(
              normalizeRevision(state.initiativeRevision),
              normalizeRevision(remote.revision)
            ),
            initiativeAuthorRole: remote.authorRole ?? 'GM',
            initiativeClearedAt:
              merged.length === 0
                ? remote.clearedAt ??
                  (isExplicitRemoteClear ? resolvedUpdatedAt : state.initiativeClearedAt)
                : undefined,
            ...(reconciled.trainerChanged || reconciled.updatedPokemon.length > 0
              ? {
                  party: {
                    trainer: reconciled.nextTrainer,
                    pokemon: reconciled.nextPokemon,
                  },
                }
              : {}),
          };
        });

        for (const mon of tokensToSync) {
          void syncPokemonTokenOverlay(mon);
        }
        if (accepted) {
          persistAllInitiativeLayers(get(), {
            skipObrRoom: !shouldRepublishAsGm,
          });
        }
      },
    }),
    {
      name: 'pokemon5e-obr-sheet-v1',
      merge: (persistedState, currentState) => {
        const persisted = (persistedState || {}) as Partial<CharacterStoreState>;
        const mergedParty = persisted.party
          ? {
              ...persisted.party,
              trainer: {
                ...persisted.party.trainer,
                items: normalizeTrainerItems(persisted.party.trainer),
              },
              pokemon: Array.isArray(persisted.party.pokemon)
                ? persisted.party.pokemon.map((mon) => ({
                    ...mon,
                    moves: Array.isArray(mon.moves)
                      ? mon.moves.map((mv) => normalizeSpecialMove(mv))
                      : [],
                  }))
                : currentState.party.pokemon,
            }
          : currentState.party;

        return {
          ...currentState,
          ...persisted,
          party: mergedParty,
          initiativeRevision: normalizeRevision(persisted.initiativeRevision),
          savedEncounters: Array.isArray(persisted.savedEncounters)
            ? persisted.savedEncounters.slice(0, MAX_SAVED_ENCOUNTERS)
            : currentState.savedEncounters,
        };
      },
      partialize: (state) => ({
        party: state.party,
        activeCharacterId: state.activeCharacterId,
        rollMode: state.rollMode,
        rollVisibility: state.rollVisibility,
        diceIntegrationMode: state.diceIntegrationMode,
        rollLog: state.rollLog.slice(0, 60),
        rollLogClearedAt: state.rollLogClearedAt,
        initiativeList: state.initiativeList,
        initiativeTurnIndex: state.initiativeTurnIndex,
        initiativeRound: state.initiativeRound,
        initiativeUpdatedAt: state.initiativeUpdatedAt,
        initiativeRevision: state.initiativeRevision,
        initiativeAuthorRole: state.initiativeAuthorRole,
        initiativeClearedAt: state.initiativeClearedAt,
        savedEncounters: state.savedEncounters.slice(0, MAX_SAVED_ENCOUNTERS),
        importHistory: state.importHistory.slice(0, 12),
      }),
    }
  )
);

export function selectActiveCharacter(state: CharacterStoreState): ActiveCharacter {
  if (state.activeCharacterId === 'trainer') {
    return state.party.trainer;
  }
  return (
    state.party.pokemon.find((p) => p.id === state.activeCharacterId) ??
    state.party.trainer
  );
}
