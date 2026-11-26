import OBR from '@owlbear-rodeo/sdk';
import {
  InitiativeBackupPayload,
  InitiativeEntry,
  InitiativeSyncState,
  ObrState,
  RollEntry,
} from '../types/pokemon5e';
import { sanitizeBackupPayload } from './initiativePersistence';
import {
  formatRollNotificationMessage,
  getRollCategoryLabel,
} from './pokemon5eRules';

const ROLL_CHANNEL = 'com.pokemon5e.character-sheet/rolls';
const DICE_PLUS_CHANNEL = 'dice-plus/roll-request';
const ROOM_ROLLS_METADATA_KEY = 'com.pokemon5e.character-sheet/shared-rolls';
export const ROOM_INITIATIVE_METADATA_KEY =
  'com.pokemon5e.character-sheet/initiative-state';
export const PLAYER_INITIATIVE_BACKUP_KEY =
  'com.pokemon5e.character-sheet/initiative-backup';
export const HUD_POPOVER_ID = 'com.pokemon5e.character-sheet/initiative-hud';
export type HudPlacement = 'right-of-tabs' | 'below-tabs';

export interface ObrBridgeCallbacks {
  onObrStateChange: (state: ObrState) => void;
  onRemoteRoll: (roll: RollEntry) => void;
  onSyncRoomRolls: (rolls: RollEntry[]) => void;
  onSyncInitiative: (state: InitiativeSyncState) => void;
  onSyncPlayerBackup?: (backup: InitiativeBackupPayload) => void;
  onRoomHydrated?: (roomHasInitiative: boolean, role: 'GM' | 'PLAYER') => void;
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
  const raw = metadata[ROOM_INITIATIVE_METADATA_KEY];
  if (!raw || typeof raw !== 'object') return null;

  const candidate = raw as Partial<InitiativeSyncState>;
  if (!Array.isArray(candidate.entries) || typeof candidate.updatedAt !== 'string') {
    return null;
  }

  const visibleEntries = candidate.entries.filter(
    (item): item is InitiativeEntry =>
      Boolean(
        item &&
          typeof item === 'object' &&
          typeof item.id === 'string' &&
          typeof item.characterName === 'string' &&
          typeof item.initiative === 'number' &&
          item.visibility === 'visible'
      )
  ).map((item) => ({
    ...item,
    avatarUrl: typeof item.avatarUrl === 'string' ? item.avatarUrl : undefined,
    hasActed: Boolean(item.hasActed),
  }));

  const rawRound = typeof candidate.round === 'number' && Number.isFinite(candidate.round)
    ? candidate.round
    : 1;
  const round = Math.max(1, Math.floor(rawRound));

  const rawTurnIndex =
    typeof candidate.turnIndex === 'number' && Number.isFinite(candidate.turnIndex)
      ? Math.floor(candidate.turnIndex)
      : 0;
  const turnIndex =
    visibleEntries.length > 0
      ? Math.max(0, Math.min(rawTurnIndex, visibleEntries.length - 1))
      : 0;

  return {
    entries: visibleEntries,
    turnIndex,
    round,
    updatedAt: candidate.updatedAt,
  };
}

export function extractPlayerInitiativeBackup(
  metadata: Record<string, unknown>
): InitiativeBackupPayload | null {
  return sanitizeBackupPayload(metadata[PLAYER_INITIATIVE_BACKUP_KEY], true);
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
  let unsubRoomMeta: (() => void) | undefined;

  let currentState: ObrState = {
    isAvailable: true,
    isReady: false,
    playerId: 'obr-player',
    playerName: 'Player',
    role: 'PLAYER',
    partyCount: 1,
  };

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
        callbacks.onSyncPlayerBackup?.(playerBackup);
      }
      const roomRolls = extractRoomRolls(roomMeta, id);
      if (roomRolls.length > 0) {
        callbacks.onSyncRoomRolls(roomRolls);
      }
      const roomInitiative = extractRoomInitiative(roomMeta);
      if (roomInitiative) {
        callbacks.onSyncInitiative(roomInitiative);
      }
      callbacks.onRoomHydrated?.(Boolean(roomInitiative && roomInitiative.entries.length > 0), role);
    } catch {
      // Ignore transient OBR readiness issues
    }
  };

  OBR.onReady(() => {
    void syncPlayerAndRoom();
    void OBR.action.setWidth(540);
    void OBR.action.setHeight(640);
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
        callbacks.onSyncInitiative(roomInitiative);
      }
    });

    unsubBroadcast = OBR.broadcast.onMessage(ROLL_CHANNEL, (event) => {
      const payload = event.data as RollEntry | undefined;
      if (!payload || typeof payload !== 'object' || !payload.id) {
        return;
      }

      // Enforce hidden roll privacy:
      // Hidden rolls are only visible to the GM and the rolling player.
      if (
        payload.visibility === 'hidden' &&
        currentState.role !== 'GM' &&
        payload.ownerId !== currentState.playerId
      ) {
        return;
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
    unsubBroadcast?.();
  };
}

export async function syncInitiativeToObr(state: InitiativeSyncState): Promise<void> {
  if (!OBR.isAvailable || !OBR.isReady) {
    return;
  }

  // Never leak hidden GM initiative entries into shared room metadata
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

  const payload: InitiativeSyncState = {
    entries: visibleEntries,
    turnIndex: visibleTurnIndex,
    round: Math.max(1, Math.floor(state.round)),
    updatedAt: state.updatedAt || new Date().toISOString(),
  };

  try {
    await OBR.room.setMetadata({
      [ROOM_INITIATIVE_METADATA_KEY]: payload,
    });
  } catch {
    // Ignore room metadata write error if disconnected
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
        savedEncounters: clean.savedEncounters.slice(0, 12),
      },
    });
  } catch {
    // Ignore player metadata write error
  }
}

export async function broadcastRollToObr(
  roll: RollEntry,
  syncDicePlus: boolean
): Promise<void> {
  if (!OBR.isAvailable || !OBR.isReady) {
    return;
  }

  const checkType = getRollCategoryLabel(roll.category);
  const who =
    roll.rollerName && roll.rollerName !== roll.characterName
      ? `${roll.rollerName} (${roll.characterName})`
      : roll.characterName;

  try {
    // 1. Real-time broadcast to all other players and GM (triggers background.ts notification)
    await OBR.broadcast.sendMessage(ROLL_CHANNEL, roll, {
      destination: 'REMOTE',
    });

    // 2. Persist visible rolls in Owlbear Room Metadata so late-opening players/GM still get History & Initiative
    if (roll.visibility === 'visible') {
      try {
        const meta = await OBR.room.getMetadata();
        const existing = Array.isArray(meta[ROOM_ROLLS_METADATA_KEY])
          ? (meta[ROOM_ROLLS_METADATA_KEY] as RollEntry[]).filter(
              (r) => r && typeof r === 'object' && r.id && r.id !== roll.id
            )
          : [];
        const updated = [roll, ...existing].slice(0, 60);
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

    // 4. Local confirmation toast for the rolling player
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
      // Fit cleanly between the left extension dock (~190px) and top-right chevron (~58px)
      const availableTopGap = Math.max(124, safeViewport - 254);
      return {
        width: Math.min(204, availableTopGap),
        height: 46,
      };
    }
    return { width: 214, height: 48 };
  }

  if (entryCount === 0) {
    return {
      width: isMobile ? Math.min(250, safeViewport - 20) : 260,
      height: 48,
    };
  }

  if (isMobile) {
    const maxMobileWidth = Math.max(240, safeViewport - 20);
    const visibleSlots = Math.min(5, Math.max(1, entryCount));
    const idealWidth = 136 + visibleSlots * 52;
    return {
      width: Math.min(maxMobileWidth, Math.max(248, idealWidth)),
      height: 92,
    };
  }

  const rightUiReserve = safeViewport < 960 ? 200 : 256;
  const maxDesktopWidth =
    placement === 'right-of-tabs'
      ? Math.min(580, Math.max(264, safeViewport - DESKTOP_TABS_RIGHT_ANCHOR_X - rightUiReserve))
      : Math.min(640, Math.max(300, safeViewport - 32));
  const visibleSlots = Math.min(7, Math.max(1, entryCount));
  const idealDesktopWidth = 166 + visibleSlots * 62;
  return {
    width: Math.min(maxDesktopWidth, Math.max(260, idealDesktopWidth)),
    height: 96,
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
  entryCount = 4,
  collapsedOverride?: boolean
): Promise<boolean> {
  if (!OBR.isAvailable || !OBR.isReady) return false;
  try {
    const viewportWidth = await OBR.viewport.getWidth().catch(() => 1280);
    const isMobile = viewportWidth < 680;
    const targetCollapsed =
      typeof collapsedOverride === 'boolean'
        ? collapsedOverride
        : placement === 'right-of-tabs';

    const { width, height } = getHudDimensions(
      entryCount,
      targetCollapsed,
      viewportWidth,
      placement
    );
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

    await OBR.popover.open({
      id: HUD_POPOVER_ID,
      url: `/hud.html?placement=${placement}&collapsed=${targetCollapsed ? '1' : '0'}`,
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

export async function closeInitiativeHudPopover(): Promise<void> {
  if (!OBR.isAvailable || !OBR.isReady) return;
  try {
    await OBR.popover.close(HUD_POPOVER_ID);
  } catch {
    // Ignore if already closed
  }
}
