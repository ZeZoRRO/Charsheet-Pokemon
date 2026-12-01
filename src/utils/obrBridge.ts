import OBR from '@owlbear-rodeo/sdk';
import {
  InitiativeBackupPayload,
  InitiativeSyncState,
  ObrState,
  RollEntry,
} from '../types/pokemon5e';
import {
  normalizeRevision,
  sanitizeBackupPayload,
  sanitizeInitiativeSyncState,
} from './initiativePersistence';
import {
  formatRollNotificationMessage,
  getRollCategoryLabel,
} from './pokemon5eRules';

const ROLL_CHANNEL = 'com.pokemon5e.character-sheet/rolls';
export const INITIATIVE_CHANNEL = 'com.pokemon5e.character-sheet/initiative';
const DICE_PLUS_CHANNEL = 'dice-plus/roll-request';
const ROOM_ROLLS_METADATA_KEY = 'com.pokemon5e.character-sheet/shared-rolls';
export const ROOM_INITIATIVE_METADATA_KEY =
  'com.pokemon5e.character-sheet/initiative-state';
export const PLAYER_INITIATIVE_BACKUP_KEY =
  'com.pokemon5e.character-sheet/initiative-backup';
export const HUD_POPOVER_ID = 'com.pokemon5e.character-sheet/initiative-hud';
export const HUD_CONTROL_CHANNEL = 'pokemon5e-hud-control';
const HUD_POSITION_STORAGE_KEY = 'pokemon5e-hud-position';
const MAX_ROOM_SHARED_ROLLS = 20;

export type HudPlacement = 'right-of-tabs' | 'below-tabs';
export interface HudPosition {
  left: number;
  top: number;
}
export type HudControlMessage =
  | {
      type: 'MOVE_HUD';
      left: number;
      top: number;
      entryCount: number;
      collapsed: boolean;
      placement: HudPlacement;
    }
  | {
      type: 'RESET_HUD';
      entryCount: number;
      collapsed: boolean;
      placement: HudPlacement;
    }
  | {
      type: 'HUD_ACK';
    };

export type InitiativeBroadcastMessage =
  | {
      type: 'INITIATIVE_STATE';
      state: InitiativeSyncState;
      senderId?: string;
      senderRole?: 'GM' | 'PLAYER';
    }
  | {
      type: 'REQUEST_INITIATIVE_SYNC';
      senderId?: string;
    };

export interface ObrBridgeCallbacks {
  onObrStateChange: (state: ObrState) => void;
  onRemoteRoll: (roll: RollEntry) => void;
  onSyncRoomRolls: (rolls: RollEntry[]) => void;
  onSyncInitiative: (state: InitiativeSyncState) => void;
  onSyncPlayerBackup?: (backup: InitiativeBackupPayload) => void;
  onRoomHydrated?: (roomHasInitiative: boolean, role: 'GM' | 'PLAYER') => void;
  getCurrentInitiativeState?: () => InitiativeSyncState | null;
}

function compactRollForRoomMetadata(roll: RollEntry): RollEntry {
  const safeAvatar =
    typeof roll.avatarUrl === 'string' &&
    roll.avatarUrl.length <= 240 &&
    !roll.avatarUrl.startsWith('data:')
      ? roll.avatarUrl
      : undefined;

  return {
    id: roll.id,
    timestamp: roll.timestamp,
    rollerName: roll.rollerName,
    ownerId: roll.ownerId,
    characterId: roll.characterId,
    characterName: roll.characterName,
    label: roll.label,
    category: roll.category,
    ...(roll.abilityKey ? { abilityKey: roll.abilityKey } : {}),
    rollMode: roll.rollMode,
    visibility: roll.visibility,
    formula: roll.formula,
    diceRolls: Array.isArray(roll.diceRolls) ? roll.diceRolls.slice(0, 12) : [],
    ...(typeof roll.selectedDie === 'number' ? { selectedDie: roll.selectedDie } : {}),
    total: roll.total,
    breakdown:
      typeof roll.breakdown === 'string' ? roll.breakdown.slice(0, 180) : '',
    isCrit: Boolean(roll.isCrit),
    isFumble: Boolean(roll.isFumble),
    ...(roll.moveType ? { moveType: roll.moveType } : {}),
    ...(typeof roll.dexMod === 'number' ? { dexMod: roll.dexMod } : {}),
    ...(safeAvatar ? { avatarUrl: safeAvatar } : {}),
    ...(roll.hpText ? { hpText: roll.hpText } : {}),
    ...(typeof roll.tempHp === 'number' && roll.tempHp > 0
      ? { tempHp: Math.floor(roll.tempHp) }
      : {}),
    ...(typeof roll.ac === 'number' ? { ac: roll.ac } : {}),
    ...(roll.statusCondition ? { statusCondition: roll.statusCondition } : {}),
    ...(roll.statusNote ? { statusNote: roll.statusNote.slice(0, 100) } : {}),
    ...(typeof roll.profBonus === 'number' ? { profBonus: roll.profBonus } : {}),
    source: roll.source,
  };
}

function extractRoomRolls(metadata: Record<string, unknown>, localPlayerId: string): RollEntry[] {
  const raw = metadata[ROOM_ROLLS_METADATA_KEY];
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(
      (item): item is RollEntry =>
        Boolean(item && typeof item === 'object' && typeof (item as RollEntry).id === 'string')
    )
    .filter((item) => item.visibility === 'visible')
    .map((item) => ({
      ...item,
      source: item.ownerId === localPlayerId ? ('local' as const) : ('obr-remote' as const),
    }));
}

export function extractRoomInitiative(
  metadata: Record<string, unknown>
): InitiativeSyncState | null {
  return sanitizeInitiativeSyncState(metadata[ROOM_INITIATIVE_METADATA_KEY], false);
}

export function extractPlayerInitiativeBackup(
  metadata: Record<string, unknown>
): InitiativeBackupPayload | null {
  return sanitizeBackupPayload(metadata[PLAYER_INITIATIVE_BACKUP_KEY], true);
}

export function buildVisibleInitiativePayload(
  state: InitiativeSyncState,
  fallbackRole?: 'GM' | 'PLAYER'
): InitiativeSyncState {
  const visibleEntries = state.entries.filter((entry) => entry.visibility === 'visible');
  const activeEntryId = state.entries[state.turnIndex]?.id;
  const matchedVisibleIndex = activeEntryId
    ? visibleEntries.findIndex((entry) => entry.id === activeEntryId)
    : -1;
  const visibleTurnIndex =
    visibleEntries.length === 0
      ? 0
      : matchedVisibleIndex >= 0
        ? matchedVisibleIndex
        : Math.max(0, Math.min(state.turnIndex, visibleEntries.length - 1));

  const resolvedRole = state.authorRole ?? fallbackRole;
  return {
    entries: visibleEntries,
    turnIndex: visibleTurnIndex,
    round: Math.max(1, Math.floor(state.round || 1)),
    updatedAt: state.updatedAt || new Date().toISOString(),
    revision: normalizeRevision(state.revision),
    ...(resolvedRole ? { authorRole: resolvedRole } : {}),
    ...(state.clearedAt ? { clearedAt: state.clearedAt } : {}),
  };
}

export async function broadcastInitiativeToObr(
  state: InitiativeSyncState,
  options?: { senderId?: string; senderRole?: 'GM' | 'PLAYER' }
): Promise<void> {
  if (!OBR.isAvailable || !OBR.isReady) return;
  const payload = buildVisibleInitiativePayload(state, options?.senderRole);
  const message: InitiativeBroadcastMessage = {
    type: 'INITIATIVE_STATE',
    state: payload,
    ...(options?.senderId ? { senderId: options.senderId } : {}),
    ...(options?.senderRole ? { senderRole: options.senderRole } : {}),
  };
  try {
    await OBR.broadcast.sendMessage(INITIATIVE_CHANNEL, message, {
      destination: 'REMOTE',
    });
  } catch {
    // Ignore broadcast failure if disconnected
  }
}

export async function requestInitiativeSyncFromObr(senderId?: string): Promise<void> {
  if (!OBR.isAvailable || !OBR.isReady) return;
  const message: InitiativeBroadcastMessage = {
    type: 'REQUEST_INITIATIVE_SYNC',
    ...(senderId ? { senderId } : {}),
  };
  try {
    await OBR.broadcast.sendMessage(INITIATIVE_CHANNEL, message, {
      destination: 'REMOTE',
    });
  } catch {
    // Ignore broadcast failure if disconnected
  }
}

export function subscribeInitiativeBroadcast(handlers: {
  onState: (state: InitiativeSyncState, senderId?: string, senderRole?: 'GM' | 'PLAYER') => void;
  onRequestSync?: (senderId?: string) => void;
}): () => void {
  if (!OBR.isAvailable) return () => {};

  return OBR.broadcast.onMessage(INITIATIVE_CHANNEL, (event) => {
    const raw = event.data as InitiativeBroadcastMessage | undefined;
    if (!raw || typeof raw !== 'object') return;

    if (raw.type === 'REQUEST_INITIATIVE_SYNC') {
      handlers.onRequestSync?.(typeof raw.senderId === 'string' ? raw.senderId : undefined);
      return;
    }

    if (raw.type === 'INITIATIVE_STATE') {
      const cleaned = sanitizeInitiativeSyncState(raw.state, false);
      if (!cleaned) return;
      const role =
        cleaned.authorRole ??
        (raw.senderRole === 'GM' || raw.senderRole === 'PLAYER' ? raw.senderRole : undefined);
      handlers.onState(
        {
          ...cleaned,
          ...(role ? { authorRole: role } : {}),
        },
        typeof raw.senderId === 'string' ? raw.senderId : undefined,
        role
      );
    }
  });
}

export function initObrBridge(callbacks: ObrBridgeCallbacks): () => void {
  if (!OBR.isAvailable) {
    callbacks.onObrStateChange({
      isAvailable: false,
      isReady: false,
      playerId: 'local-player',
      playerName: 'Local Trainer',
      role: 'GM',
      partyCount: 1,
    });
    return () => {};
  }

  let unsubPlayer: (() => void) | undefined;
  let unsubParty: (() => void) | undefined;
  let unsubBroadcast: (() => void) | undefined;
  let unsubInitBroadcast: (() => void) | undefined;
  let unsubRoomMeta: (() => void) | undefined;

  let currentState: ObrState = {
    isAvailable: true,
    isReady: false,
    playerId: 'obr-player',
    playerName: 'Player',
    role: 'PLAYER',
    partyCount: 1,
  };

  let lastRoomInitSnapshot = '';

  const syncPlayerAndRoom = async () => {
    try {
      const [id, name, role, party, roomMeta, playerMeta] = await Promise.all([
        OBR.player.getId(),
        OBR.player.getName(),
        OBR.player.getRole(),
        OBR.party.getPlayers(),
        OBR.room.getMetadata().catch(() => ({} as Record<string, unknown>)),
        OBR.player.getMetadata().catch(() => ({} as Record<string, unknown>)),
      ]);
      currentState = {
        isAvailable: true,
        isReady: true,
        playerId: id,
        playerName: name,
        role,
        partyCount: party.length + 1,
      };
      callbacks.onObrStateChange(currentState);
      const playerBackup = extractPlayerInitiativeBackup(playerMeta);
      if (playerBackup) {
        const normalizedBackup: InitiativeBackupPayload =
          role !== 'GM'
            ? {
                ...playerBackup,
                active: { ...playerBackup.active, authorRole: 'PLAYER' },
              }
            : playerBackup;
        callbacks.onSyncPlayerBackup?.(normalizedBackup);
      }
      const roomRolls = extractRoomRolls(roomMeta, id);
      if (roomRolls.length > 0) {
        callbacks.onSyncRoomRolls(roomRolls);
      }
      const roomInitiative = extractRoomInitiative(roomMeta);
      if (roomInitiative) {
        lastRoomInitSnapshot = JSON.stringify(roomInitiative);
        callbacks.onSyncInitiative(roomInitiative);
      }
      callbacks.onRoomHydrated?.(Boolean(roomInitiative && roomInitiative.entries.length > 0), role);

      if (role === 'PLAYER' && (!roomInitiative || roomInitiative.entries.length === 0)) {
        void requestInitiativeSyncFromObr(id);
      }
    } catch {
      // Ignore transient OBR readiness issues
    }
  };

  OBR.onReady(() => {
    void syncPlayerAndRoom();
    void OBR.action.setWidth(420);
    void OBR.action.setHeight(600);
    void OBR.action.setBadgeText(undefined).catch(() => {});

    unsubPlayer = OBR.player.onChange((player) => {
      currentState = {
        ...currentState,
        isReady: true,
        playerId: player.id,
        playerName: player.name,
        role: player.role,
      };
      callbacks.onObrStateChange(currentState);
    });

    unsubParty = OBR.party.onChange((players) => {
      currentState = {
        ...currentState,
        partyCount: players.length + 1,
      };
      callbacks.onObrStateChange(currentState);
    });

    unsubRoomMeta = OBR.room.onMetadataChange((metadata) => {
      const roomRolls = extractRoomRolls(metadata, currentState.playerId);
      if (roomRolls.length > 0) {
        callbacks.onSyncRoomRolls(roomRolls);
      }
      const roomInitiative = extractRoomInitiative(metadata);
      if (roomInitiative) {
        const serialized = JSON.stringify(roomInitiative);
        if (serialized !== lastRoomInitSnapshot) {
          lastRoomInitSnapshot = serialized;
          callbacks.onSyncInitiative(roomInitiative);
        }
      }
    });

    unsubInitBroadcast = subscribeInitiativeBroadcast({
      onState: (incomingState, senderId) => {
        if (senderId && senderId === currentState.playerId) return;
        callbacks.onSyncInitiative(incomingState);
      },
      onRequestSync: () => {
        if (currentState.role !== 'GM') return;
        const latest = callbacks.getCurrentInitiativeState?.();
        if (
          latest &&
          (latest.entries.length > 0 ||
            Boolean(latest.clearedAt) ||
            normalizeRevision(latest.revision) > 0 ||
            Boolean(latest.updatedAt))
        ) {
          void broadcastInitiativeToObr(latest, {
            senderId: currentState.playerId,
            senderRole: 'GM',
          });
        }
      },
    });

    unsubBroadcast = OBR.broadcast.onMessage(ROLL_CHANNEL, (event) => {
      const payload = event.data as RollEntry | undefined;
      if (!payload || typeof payload !== 'object' || !payload.id) {
        return;
      }

      // Enforce strict hidden roll privacy:
      // Remote hidden rolls are only visible to a verified GM, and GM hidden rolls are never broadcast remotely.
      if (payload.visibility === 'hidden') {
        if (!currentState.isReady || currentState.role !== 'GM') {
          return;
        }
        if (payload.ownerRole === 'GM') {
          return;
        }
      }

      callbacks.onRemoteRoll({
        ...payload,
        source: 'obr-remote',
      });
    });
  });

  return () => {
    unsubPlayer?.();
    unsubParty?.();
    unsubRoomMeta?.();
    unsubInitBroadcast?.();
    unsubBroadcast?.();
  };
}

export async function syncInitiativeToObr(
  state: InitiativeSyncState,
  options?: {
    broadcast?: boolean;
    skipRoomMetadata?: boolean;
    senderId?: string;
    senderRole?: 'GM' | 'PLAYER';
  }
): Promise<void> {
  if (!OBR.isAvailable || !OBR.isReady) {
    return;
  }

  const payload = buildVisibleInitiativePayload(state, options?.senderRole);
  const shouldBroadcast = options?.broadcast !== false;

  if (shouldBroadcast) {
    await broadcastInitiativeToObr(payload, {
      senderId: options?.senderId,
      senderRole: payload.authorRole ?? options?.senderRole,
    });
  }

  if (options?.skipRoomMetadata) {
    return;
  }

  try {
    await OBR.room.setMetadata({
      [ROOM_INITIATIVE_METADATA_KEY]: payload,
    });
  } catch {
    // If room metadata write fails due to legacy shared-rolls quota bloat, trim rolls and retry
    try {
      const meta = await OBR.room.getMetadata().catch(() => ({} as Record<string, unknown>));
      const existingRolls = Array.isArray(meta[ROOM_ROLLS_METADATA_KEY])
        ? (meta[ROOM_ROLLS_METADATA_KEY] as RollEntry[])
            .filter((r) => r && typeof r === 'object' && r.id && r.visibility === 'visible')
            .slice(0, 10)
            .map(compactRollForRoomMetadata)
        : [];
      await OBR.room.setMetadata({
        [ROOM_ROLLS_METADATA_KEY]: existingRolls,
        [ROOM_INITIATIVE_METADATA_KEY]: payload,
      });
    } catch {
      // Ignore room metadata write error if disconnected or player write is restricted
    }
  }
}

export async function syncPlayerInitiativeBackupToObr(
  payload: InitiativeBackupPayload
): Promise<void> {
  if (!OBR.isAvailable || !OBR.isReady) {
    return;
  }

  const clean = sanitizeBackupPayload(payload, true);
  if (!clean) return;

  try {
    await OBR.player.setMetadata({
      [PLAYER_INITIATIVE_BACKUP_KEY]: {
        active: clean.active,
        savedEncounters: clean.savedEncounters.slice(0, 8),
      },
    });
  } catch {
    // Ignore player metadata write error
  }
}

export async function broadcastRollToObr(
  roll: RollEntry,
  syncDicePlus: boolean,
  senderRole?: 'GM' | 'PLAYER'
): Promise<void> {
  if (!OBR.isAvailable || !OBR.isReady) {
    return;
  }

  const checkType = getRollCategoryLabel(roll.category);
  const who =
    roll.rollerName && roll.rollerName !== roll.characterName
      ? `${roll.rollerName} (${roll.characterName})`
      : roll.characterName;
  const resolvedRole = roll.ownerRole ?? senderRole;
  const isHiddenGmRoll = roll.visibility === 'hidden' && resolvedRole === 'GM';

  try {
    // 1. Real-time broadcast to remote peers:
    //    - Visible rolls go to everyone.
    //    - Player hidden rolls go remotely so GM receives them (other players reject them).
    //    - GM hidden rolls stay strictly local to the GM and are NEVER sent over the network.
    if (!isHiddenGmRoll) {
      const { tabSessionId: _omitTab, ...wireRoll } = roll;
      await OBR.broadcast.sendMessage(
        ROLL_CHANNEL,
        {
          ...wireRoll,
          ...(resolvedRole ? { ownerRole: resolvedRole } : {}),
        },
        {
          destination: 'REMOTE',
        }
      );
    }

    // 2. Persist compact visible rolls in Owlbear Room Metadata so late-opening players/GM still get History
    if (roll.visibility === 'visible') {
      try {
        const meta = await OBR.room.getMetadata();
        const existing = Array.isArray(meta[ROOM_ROLLS_METADATA_KEY])
          ? (meta[ROOM_ROLLS_METADATA_KEY] as RollEntry[])
              .filter(
                (r) => r && typeof r === 'object' && r.id && r.id !== roll.id
              )
              .map(compactRollForRoomMetadata)
          : [];
        const updated = [compactRollForRoomMetadata(roll), ...existing].slice(
          0,
          MAX_ROOM_SHARED_ROLLS
        );
        await OBR.room.setMetadata({
          [ROOM_ROLLS_METADATA_KEY]: updated,
        });
      } catch {
        // Ignore room metadata write error if disconnected
      }
    }

    // 3. Optional integration path for Dice+ / OBR Dice listeners
    if (syncDicePlus && roll.visibility === 'visible') {
      await OBR.broadcast.sendMessage(
        DICE_PLUS_CHANNEL,
        {
          notation: roll.formula,
          label: `${who} · ${checkType}: ${roll.label}`,
          senderName: roll.rollerName,
          result: roll.total,
        },
        { destination: 'ALL' }
      );
    }

    // 4. Local confirmation toast for the rolling player/GM
    await OBR.notification.show(
      formatRollNotificationMessage(roll),
      roll.isCrit ? 'SUCCESS' : roll.isFumble ? 'ERROR' : 'INFO'
    );
  } catch {
    // Graceful fallback if broadcast or notification is unavailable
  }
}

export async function setObrPopoverSize(
  width: number,
  height: number
): Promise<void> {
  if (!OBR.isAvailable || !OBR.isReady) return;
  try {
    await Promise.all([OBR.action.setWidth(width), OBR.action.setHeight(height)]);
  } catch {
    // Ignore if action resize is unsupported
  }
}

const DESKTOP_TABS_RIGHT_ANCHOR_X = 264;

export function loadSavedHudPosition(): HudPosition | null {
  try {
    const raw = localStorage.getItem(HUD_POSITION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<HudPosition>;
    if (
      typeof parsed.left === 'number' &&
      Number.isFinite(parsed.left) &&
      typeof parsed.top === 'number' &&
      Number.isFinite(parsed.top)
    ) {
      return { left: Math.round(parsed.left), top: Math.round(parsed.top) };
    }
    return null;
  } catch {
    return null;
  }
}

export function saveHudPosition(pos: HudPosition): void {
  try {
    localStorage.setItem(
      HUD_POSITION_STORAGE_KEY,
      JSON.stringify({ left: Math.round(pos.left), top: Math.round(pos.top) })
    );
  } catch {
    // Ignore storage quota / iframe restrictions
  }
}

export function clearSavedHudPosition(): void {
  try {
    localStorage.removeItem(HUD_POSITION_STORAGE_KEY);
  } catch {
    // Ignore storage restrictions
  }
}

export function getHudDimensions(
  entryCount: number,
  collapsed = false,
  viewportWidth = 1280,
  placement: HudPlacement = 'right-of-tabs'
): { width: number; height: number } {
  const safeViewport = Math.max(280, Math.floor(viewportWidth || 1280));
  const isMobile = safeViewport < 680;

  if (collapsed) {
    if (isMobile) {
      const availableTopGap = Math.max(132, safeViewport - 246);
      return {
        width: Math.min(224, availableTopGap),
        height: 46,
      };
    }
    return { width: 232, height: 48 };
  }

  if (entryCount === 0) {
    return {
      width: isMobile ? Math.min(256, safeViewport - 20) : 268,
      height: 48,
    };
  }

  // Strictly size floating HUD for at most 3 portraits (Prev/Done · Active · Next)
  const visibleSlots = Math.min(3, Math.max(1, entryCount));

  if (isMobile) {
    const maxMobileWidth = Math.max(248, safeViewport - 20);
    const idealWidth = 138 + visibleSlots * 64;
    return {
      width: Math.min(maxMobileWidth, Math.max(248, idealWidth)),
      height: 124,
    };
  }

  const rightUiReserve = safeViewport < 960 ? 180 : 220;
  const maxDesktopWidth =
    placement === 'right-of-tabs'
      ? Math.min(410, Math.max(264, safeViewport - DESKTOP_TABS_RIGHT_ANCHOR_X - rightUiReserve))
      : Math.min(420, Math.max(280, safeViewport - 32));
  const idealDesktopWidth = 162 + visibleSlots * 70;
  return {
    width: Math.min(maxDesktopWidth, Math.max(264, idealDesktopWidth)),
    height: 130,
  };
}

export function computeDefaultHudAnchor(
  placement: HudPlacement,
  width: number,
  viewportWidth: number,
  targetCollapsed: boolean
): { anchorPosition: HudPosition; useMobileTopRightGap: boolean } {
  const isMobile = viewportWidth < 680;
  const useMobileTopRightGap =
    isMobile && placement === 'right-of-tabs' && targetCollapsed;

  const anchorPosition =
    placement === 'right-of-tabs'
      ? isMobile
        ? targetCollapsed
          ? { left: Math.max(width + 12, viewportWidth - 62), top: 10 }
          : { left: 10, top: 58 }
        : {
            left: Math.min(
              DESKTOP_TABS_RIGHT_ANCHOR_X,
              Math.max(210, viewportWidth - width - 200)
            ),
            top: 12,
          }
      : isMobile
        ? { left: 10, top: 58 }
        : { left: 16, top: 68 };

  return { anchorPosition, useMobileTopRightGap };
}

function clampHudPosition(
  pos: HudPosition,
  width: number,
  height: number,
  viewportWidth: number,
  viewportHeight: number
): HudPosition {
  const minMargin = 8;
  const maxLeft = Math.max(minMargin, viewportWidth - width - minMargin);
  const maxTop = Math.max(minMargin, viewportHeight - height - minMargin);
  return {
    left: Math.round(Math.max(minMargin, Math.min(pos.left, maxLeft))),
    top: Math.round(Math.max(minMargin, Math.min(pos.top, maxTop))),
  };
}

export async function isInitiativeHudOpen(): Promise<boolean> {
  if (!OBR.isAvailable || !OBR.isReady) return false;
  try {
    const width = await OBR.popover.getWidth(HUD_POPOVER_ID);
    return typeof width === 'number' && width > 0;
  } catch {
    return false;
  }
}

export async function resizeInitiativeHudPopover(
  entryCount: number,
  collapsed: boolean,
  viewportWidth?: number,
  placement: HudPlacement = 'right-of-tabs'
): Promise<void> {
  if (!OBR.isAvailable || !OBR.isReady) return;
  const resolvedViewport =
    typeof viewportWidth === 'number' && viewportWidth > 0
      ? viewportWidth
      : await OBR.viewport.getWidth().catch(() => 1280);
  const { width, height } = getHudDimensions(
    entryCount,
    collapsed,
    resolvedViewport,
    placement
  );
  try {
    await Promise.all([
      OBR.popover.setWidth(HUD_POPOVER_ID, width),
      OBR.popover.setHeight(HUD_POPOVER_ID, height),
    ]);
  } catch {
    // Ignore if popover was already closed
  }
}

export async function openInitiativeHudPopover(
  placement: HudPlacement = 'right-of-tabs',
  entryCount = 3,
  collapsedOverride?: boolean,
  positionOverride?: HudPosition | null
): Promise<boolean> {
  if (!OBR.isAvailable || !OBR.isReady) return false;
  try {
    const [viewportWidth, viewportHeight] = await Promise.all([
      OBR.viewport.getWidth().catch(() => 1280),
      OBR.viewport.getHeight().catch(() => 720),
    ]);
    const targetCollapsed =
      typeof collapsedOverride === 'boolean' ? collapsedOverride : false;

    const { width, height } = getHudDimensions(
      entryCount,
      targetCollapsed,
      viewportWidth,
      placement
    );

    const savedCustomPos =
      positionOverride !== undefined ? positionOverride : loadSavedHudPosition();
    const defaultDock = computeDefaultHudAnchor(
      placement,
      width,
      viewportWidth,
      targetCollapsed
    );

    const hasCustomPos = Boolean(savedCustomPos);
    const anchorPosition = savedCustomPos
      ? clampHudPosition(savedCustomPos, width, height, viewportWidth, viewportHeight)
      : defaultDock.anchorPosition;
    const useMobileTopRightGap = !hasCustomPos && defaultDock.useMobileTopRightGap;

    await OBR.popover.open({
      id: HUD_POPOVER_ID,
      url: `/hud.html?placement=${placement}&collapsed=${targetCollapsed ? '1' : '0'}&left=${anchorPosition.left}&top=${anchorPosition.top}`,
      width,
      height,
      anchorReference: 'POSITION',
      anchorPosition,
      anchorOrigin: { horizontal: 'LEFT', vertical: 'TOP' },
      transformOrigin: useMobileTopRightGap
        ? { horizontal: 'RIGHT', vertical: 'TOP' }
        : { horizontal: 'LEFT', vertical: 'TOP' },
      hidePaper: true,
      disableClickAway: true,
    });
    return true;
  } catch {
    return false;
  }
}

export async function repositionInitiativeHudPopover(
  pos: HudPosition,
  entryCount: number,
  collapsed: boolean,
  placement: HudPlacement = 'right-of-tabs'
): Promise<boolean> {
  if (!OBR.isAvailable || !OBR.isReady) return false;
  try {
    const [viewportWidth, viewportHeight] = await Promise.all([
      OBR.viewport.getWidth().catch(() => 1280),
      OBR.viewport.getHeight().catch(() => 720),
    ]);
    const { width, height } = getHudDimensions(
      entryCount,
      collapsed,
      viewportWidth,
      placement
    );
    const clamped = clampHudPosition(
      pos,
      width,
      height,
      viewportWidth,
      viewportHeight
    );
    saveHudPosition(clamped);
    await OBR.popover.close(HUD_POPOVER_ID).catch(() => {});
    return await openInitiativeHudPopover(placement, entryCount, collapsed, clamped);
  } catch {
    return false;
  }
}

function sendHudControlWithFallback(
  message: Extract<HudControlMessage, { type: 'MOVE_HUD' | 'RESET_HUD' }>,
  fallback: () => Promise<void>
): Promise<void> {
  return new Promise((resolve) => {
    if (typeof BroadcastChannel === 'undefined') {
      void fallback().finally(resolve);
      return;
    }

    let settled = false;
    const channel = new BroadcastChannel(HUD_CONTROL_CHANNEL);
    const timer = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      channel.close();
      void fallback().finally(resolve);
    }, 180);

    channel.onmessage = (event: MessageEvent<HudControlMessage>) => {
      if (event.data?.type === 'HUD_ACK' && !settled) {
        settled = true;
        window.clearTimeout(timer);
        channel.close();
        resolve();
      }
    };

    channel.postMessage(message);
  });
}

export async function moveInitiativeHudPopover(
  deltaX: number,
  deltaY: number,
  entryCount: number,
  collapsed: boolean,
  placement: HudPlacement = 'right-of-tabs',
  currentAnchor?: HudPosition | null
): Promise<HudPosition | null> {
  if (!OBR.isAvailable || !OBR.isReady) return null;
  try {
    const [viewportWidth, viewportHeight] = await Promise.all([
      OBR.viewport.getWidth().catch(() => 1280),
      OBR.viewport.getHeight().catch(() => 720),
    ]);
    const { width, height } = getHudDimensions(
      entryCount,
      collapsed,
      viewportWidth,
      placement
    );
    const basePos =
      loadSavedHudPosition() ||
      currentAnchor ||
      computeDefaultHudAnchor(placement, width, viewportWidth, collapsed)
        .anchorPosition;

    const nextPos = clampHudPosition(
      {
        left: basePos.left + deltaX,
        top: basePos.top + deltaY,
      },
      width,
      height,
      viewportWidth,
      viewportHeight
    );

    saveHudPosition(nextPos);
    await sendHudControlWithFallback(
      {
        type: 'MOVE_HUD',
        left: nextPos.left,
        top: nextPos.top,
        entryCount,
        collapsed,
        placement,
      },
      async () => {
        await OBR.popover.close(HUD_POPOVER_ID).catch(() => {});
        await openInitiativeHudPopover(placement, entryCount, collapsed, nextPos);
      }
    );
    return nextPos;
  } catch {
    return null;
  }
}

export async function resetInitiativeHudPopover(
  entryCount: number,
  collapsed: boolean,
  placement: HudPlacement = 'right-of-tabs'
): Promise<void> {
  clearSavedHudPosition();
  if (!OBR.isAvailable || !OBR.isReady) return;
  await sendHudControlWithFallback(
    {
      type: 'RESET_HUD',
      entryCount,
      collapsed,
      placement,
    },
    async () => {
      await OBR.popover.close(HUD_POPOVER_ID).catch(() => {});
      await openInitiativeHudPopover(placement, entryCount, collapsed, null);
    }
  );
}

export async function closeInitiativeHudPopover(): Promise<void> {
  if (!OBR.isAvailable || !OBR.isReady) return;
  try {
    await OBR.popover.close(HUD_POPOVER_ID);
  } catch {
    // Ignore if already closed
  }
}
