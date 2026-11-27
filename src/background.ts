import OBR from '@owlbear-rodeo/sdk';
import { InitiativeSyncState, RollEntry } from './types/pokemon5e';
import {
  loadLocalInitiativeBackup,
  parseTimestampMs,
  pickNewerInitiativeState,
  saveLocalInitiativeBackup,
  subscribeCrossFrameInitiative,
} from './utils/initiativePersistence';
import {
  clearSavedHudPosition,
  closeInitiativeHudPopover,
  extractPlayerInitiativeBackup,
  extractRoomInitiative,
  HUD_CONTROL_CHANNEL,
  HudControlMessage,
  isInitiativeHudOpen,
  openInitiativeHudPopover,
  repositionInitiativeHudPopover,
  syncInitiativeToObr,
} from './utils/obrBridge';
import { formatRollNotificationMessage } from './utils/pokemon5eRules';

const ROLL_CHANNEL = 'com.pokemon5e.character-sheet/rolls';
const HUD_DISMISSED_SESSION_KEY = 'pokemon5e-hud-dismissed-session';

function isHudDismissedThisSession(): boolean {
  try {
    return sessionStorage.getItem(HUD_DISMISSED_SESSION_KEY) === '1';
  } catch {
    return false;
  }
}

function clearHudDismissedThisSession(): void {
  try {
    sessionStorage.removeItem(HUD_DISMISSED_SESSION_KEY);
  } catch {
    // Ignore storage error
  }
}

if (OBR.isAvailable) {
  let playerId = 'obr-player';
  let role: 'GM' | 'PLAYER' = 'PLAYER';
  let isActionOpen = false;
  let lastSeenRound = 1;
  let lastSeenEntryCount = 0;
  let lastSeenInitUpdatedAt = '';

  OBR.onReady(() => {
    if (typeof BroadcastChannel !== 'undefined') {
      const hudControlChannel = new BroadcastChannel(HUD_CONTROL_CHANNEL);
      hudControlChannel.onmessage = (event: MessageEvent<HudControlMessage>) => {
        const msg = event.data;
        if (!msg || typeof msg !== 'object') return;
        if (msg.type === 'MOVE_HUD') {
          hudControlChannel.postMessage({ type: 'HUD_ACK' } satisfies HudControlMessage);
          void repositionInitiativeHudPopover(
            { left: msg.left, top: msg.top },
            msg.entryCount,
            msg.collapsed,
            msg.placement
          );
        } else if (msg.type === 'RESET_HUD') {
          hudControlChannel.postMessage({ type: 'HUD_ACK' } satisfies HudControlMessage);
          clearSavedHudPosition();
          void closeInitiativeHudPopover().then(() =>
            openInitiativeHudPopover(msg.placement, msg.entryCount, msg.collapsed, null)
          );
        }
      };
    }

    void Promise.all([
      OBR.player.getId(),
      OBR.player.getRole(),
      OBR.action.isOpen(),
      OBR.room.getMetadata().catch(() => ({} as Record<string, unknown>)),
      OBR.player.getMetadata().catch(() => ({} as Record<string, unknown>)),
      loadLocalInitiativeBackup(),
    ])
      .then(async ([id, r, open, roomMeta, playerMeta, localBackup]) => {
        playerId = id;
        role = r;
        isActionOpen = open;
        if (open) {
          void OBR.action.setBadgeText(undefined);
        }

        const roomInit = extractRoomInitiative(roomMeta);
        const playerBackup = extractPlayerInitiativeBackup(playerMeta);

        // Pick newest authoritative initiative across Room Metadata, Player Metadata, and Local Backup
        let bestState: InitiativeSyncState | null = roomInit;
        let bestSource: 'room' | 'backup' = 'room';

        const backupCandidate =
          localBackup && playerBackup
            ? pickNewerInitiativeState(localBackup.active, playerBackup.active) === 'remote'
              ? playerBackup.active
              : localBackup.active
            : localBackup?.active || playerBackup?.active || null;

        if (backupCandidate) {
          const winner = pickNewerInitiativeState(backupCandidate, bestState);
          if (winner === 'local') {
            bestState = backupCandidate;
            bestSource = 'backup';
          }
        }

        if (bestState) {
          lastSeenRound = bestState.round;
          lastSeenEntryCount = bestState.entries.length;
          lastSeenInitUpdatedAt = bestState.updatedAt;

          // If room metadata was wiped or older after refresh, republish visible state so HUD & party restore
          if (
            bestSource === 'backup' &&
            bestState.entries.length > 0 &&
            (r === 'GM' || !roomInit || roomInit.entries.length === 0)
          ) {
            void syncInitiativeToObr(bestState);
          }

          if (bestState.entries.length > 0 && !isHudDismissedThisSession()) {
            const alreadyOpen = await isInitiativeHudOpen();
            if (!alreadyOpen) {
              void openInitiativeHudPopover('right-of-tabs', bestState.entries.length);
            }
          }
        }
      })
      .catch(() => {});

    subscribeCrossFrameInitiative((payload) => {
      const nextCount = payload.active.entries.length;
      if (lastSeenEntryCount === 0 && nextCount > 0) {
        clearHudDismissedThisSession();
        void openInitiativeHudPopover('right-of-tabs', nextCount);
      } else if (lastSeenEntryCount > 0 && nextCount === 0) {
        clearHudDismissedThisSession();
        void closeInitiativeHudPopover();
      }
      lastSeenEntryCount = nextCount;
      lastSeenRound = payload.active.round;
      if (payload.active.updatedAt) {
        lastSeenInitUpdatedAt = payload.active.updatedAt;
      }
    });

    OBR.player.onChange((player) => {
      playerId = player.id;
      role = player.role;
    });

    OBR.action.onOpenChange((open) => {
      isActionOpen = open;
      if (open) {
        void OBR.action.setBadgeText(undefined);
      }
    });

    OBR.room.onMetadataChange((metadata) => {
      const initState = extractRoomInitiative(metadata);
      if (!initState) {
        return;
      }

      if (initState.updatedAt && initState.updatedAt === lastSeenInitUpdatedAt) {
        return;
      }

      if (
        lastSeenInitUpdatedAt &&
        parseTimestampMs(initState.updatedAt) < parseTimestampMs(lastSeenInitUpdatedAt)
      ) {
        return;
      }

      lastSeenInitUpdatedAt = initState.updatedAt;

      // Mirror remote room changes into local backup so HUD/sheet refreshes keep latest room state
      void loadLocalInitiativeBackup().then((existing) => {
        const winner = pickNewerInitiativeState(existing?.active || null, initState);
        if (winner === 'remote') {
          void saveLocalInitiativeBackup(
            {
              active: initState,
              savedEncounters: existing?.savedEncounters || [],
            },
            { skipBroadcast: true }
          );
        }
      });

      const prevCount = lastSeenEntryCount;
      const nextCount = initState.entries.length;
      lastSeenEntryCount = nextCount;

      if (prevCount === 0 && nextCount > 0) {
        clearHudDismissedThisSession();
        void openInitiativeHudPopover('right-of-tabs', nextCount);
      } else if (prevCount > 0 && nextCount === 0) {
        clearHudDismissedThisSession();
        void closeInitiativeHudPopover();
      }

      if (initState.round > lastSeenRound && !isActionOpen) {
        const activeName = initState.entries[initState.turnIndex]?.characterName;
        const msg = activeName
          ? `Round ${initState.round} started · Turn: ${activeName}`
          : `Round ${initState.round} started`;
        void OBR.notification.show(msg, 'INFO');
      }
      lastSeenRound = initState.round;
    });

    OBR.broadcast.onMessage(ROLL_CHANNEL, (event) => {
      const roll = event.data as RollEntry | undefined;
      if (!roll || typeof roll !== 'object' || !roll.id) {
        return;
      }

      // Enforce hidden roll privacy: only GM or the roller sees hidden rolls
      if (
        roll.visibility === 'hidden' &&
        role !== 'GM' &&
        roll.ownerId !== playerId
      ) {
        return;
      }

      void OBR.notification.show(
        formatRollNotificationMessage(roll),
        roll.isCrit ? 'SUCCESS' : roll.isFumble ? 'ERROR' : 'INFO'
      );

      if (!isActionOpen) {
        const badgeColor = roll.isCrit
          ? '#267347'
          : roll.isFumble
            ? '#D62839'
            : '#D97706';
        void OBR.action.setBadgeBackgroundColor(badgeColor);
        void OBR.action.setBadgeText(String(roll.total));
      }
    });
  });
}
