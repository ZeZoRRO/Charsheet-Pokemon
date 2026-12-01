import OBR from '@owlbear-rodeo/sdk';
import { InitiativeSyncState, RollEntry } from './types/pokemon5e';
import {
  areInitiativeStatesEquivalent,
  loadLocalInitiativeBackup,
  nextMonotonicTimestamp,
  nextRevision,
  normalizeRevision,
  pickNewerInitiativeState,
  saveLocalInitiativeBackup,
  subscribeCrossFrameInitiative,
} from './utils/initiativePersistence';
import {
  broadcastInitiativeToObr,
  clearSavedHudPosition,
  closeInitiativeHudPopover,
  extractPlayerInitiativeBackup,
  extractRoomInitiative,
  HUD_CONTROL_CHANNEL,
  HudControlMessage,
  isInitiativeHudOpen,
  openInitiativeHudPopover,
  repositionInitiativeHudPopover,
  requestInitiativeSyncFromObr,
  subscribeInitiativeBroadcast,
  syncInitiativeToObr,
  syncPlayerInitiativeBackupToObr,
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
  let isRoleReady = false;
  let isActionOpen = false;
  let lastSeenRound = 1;
  let lastSeenEntryCount = 0;
  let lastSeenState: InitiativeSyncState | null = null;
  let lastNotifiedClearedAt = '';
  let lastRoomInitSnapshot = '';

  const applyIncomingState = (
    incoming: InitiativeSyncState,
    source: 'room' | 'broadcast'
  ) => {
    if (
      role === 'GM' &&
      source === 'broadcast' &&
      incoming.authorRole === 'PLAYER' &&
      lastSeenState &&
      lastSeenState.entries.length > 0
    ) {
      // Player updated their own stats/roll: mirror only their non-NPC entries while preserving DM's turn & round
      const remotePlayerEntries = incoming.entries.filter(
        (e) => !e.isNpc && e.ownerId !== 'local-player'
      );
      if (remotePlayerEntries.length === 0) return;

      const existingIds = new Set(lastSeenState.entries.map((e) => e.id));
      let changed = false;
      const updatedEntries = lastSeenState.entries.map((entry) => {
        const match = remotePlayerEntries.find((r) => r.id === entry.id);
        if (!match) return entry;
        if (
          entry.characterName === match.characterName &&
          entry.hpText === match.hpText &&
          (entry.tempHp ?? 0) === (match.tempHp ?? 0) &&
          entry.ac === match.ac &&
          entry.avatarUrl === match.avatarUrl &&
          entry.profBonus === match.profBonus &&
          (entry.statusCondition || 'Healthy') === (match.statusCondition || 'Healthy') &&
          JSON.stringify(entry.deployedPokemon ?? []) ===
            JSON.stringify(match.deployedPokemon ?? [])
        ) {
          return entry;
        }
        changed = true;
        return {
          ...entry,
          characterName: match.characterName,
          hpText: match.hpText ?? entry.hpText,
          tempHp: match.tempHp,
          ac: match.ac ?? entry.ac,
          avatarUrl: match.avatarUrl || entry.avatarUrl,
          profBonus: match.profBonus ?? entry.profBonus,
          statusCondition: match.statusCondition ?? entry.statusCondition,
          deployedPokemon: match.deployedPokemon ?? entry.deployedPokemon,
          updatedAt: nextMonotonicTimestamp(entry.updatedAt),
        };
      });
      const added = remotePlayerEntries.filter((r) => !existingIds.has(r.id));
      if (!changed && added.length === 0) return;

      const nextList = [...updatedEntries, ...added].sort((a, b) => {
        if (b.initiative !== a.initiative) return b.initiative - a.initiative;
        if (b.dexMod !== a.dexMod) return b.dexMod - a.dexMod;
        return a.characterName.localeCompare(b.characterName);
      });
      const activeId = lastSeenState.entries[lastSeenState.turnIndex]?.id;
      const nextTurnIdx = activeId
        ? Math.max(0, nextList.findIndex((e) => e.id === activeId))
        : Math.max(0, Math.min(lastSeenState.turnIndex, nextList.length - 1));

      const mergedGmState: InitiativeSyncState = {
        entries: nextList,
        turnIndex: nextTurnIdx,
        round: lastSeenState.round,
        updatedAt: nextMonotonicTimestamp(lastSeenState.updatedAt),
        revision: nextRevision(lastSeenState.revision),
        authorRole: 'GM',
      };
      lastSeenState = mergedGmState;
      lastSeenEntryCount = mergedGmState.entries.length;
      lastSeenRound = mergedGmState.round;
      void loadLocalInitiativeBackup().then((existing) => {
        void saveLocalInitiativeBackup({
          active: mergedGmState,
          savedEncounters: existing?.savedEncounters || [],
        });
      });
      void syncInitiativeToObr(mergedGmState, {
        senderId: playerId,
        senderRole: 'GM',
      });
      return;
    }

    if (
      lastSeenState &&
      areInitiativeStatesEquivalent(lastSeenState, incoming) &&
      (incoming.clearedAt || '') === (lastSeenState.clearedAt || '') &&
      normalizeRevision(incoming.revision) <= normalizeRevision(lastSeenState.revision)
    ) {
      return;
    }

    const winner = pickNewerInitiativeState(lastSeenState, incoming, {
      preferRemoteAuthoritative: role !== 'GM' || incoming.authorRole !== 'PLAYER',
    });
    if (winner === 'local') {
      return;
    }

    const resolvedState: InitiativeSyncState = {
      ...incoming,
      revision: Math.max(
        normalizeRevision(lastSeenState?.revision),
        normalizeRevision(incoming.revision)
      ),
      authorRole: incoming.authorRole ?? 'GM',
    };

    lastSeenState = resolvedState;

    const backupActiveState: InitiativeSyncState =
      role === 'GM'
        ? resolvedState
        : { ...resolvedState, authorRole: 'PLAYER' };

    // Mirror remote changes into local backup, player metadata, and broadcast across local frames
    void loadLocalInitiativeBackup().then((existing) => {
      const existingWinner = pickNewerInitiativeState(
        existing?.active || null,
        resolvedState,
        { preferRemoteAuthoritative: true }
      );
      if (
        existingWinner === 'remote' ||
        !areInitiativeStatesEquivalent(existing?.active, resolvedState)
      ) {
        const backupPayload = {
          active: backupActiveState,
          savedEncounters: existing?.savedEncounters || [],
        };
        void saveLocalInitiativeBackup(backupPayload);
        if (role !== 'GM') {
          void syncPlayerInitiativeBackupToObr(backupPayload);
        }
      }
    });

    const prevCount = lastSeenEntryCount;
    const nextCount = resolvedState.entries.length;
    lastSeenEntryCount = nextCount;

    if (prevCount === 0 && nextCount > 0) {
      clearHudDismissedThisSession();
      void openInitiativeHudPopover('right-of-tabs', nextCount);
    } else if (nextCount === 0 && (prevCount > 0 || Boolean(resolvedState.clearedAt))) {
      clearHudDismissedThisSession();
      void closeInitiativeHudPopover();
      const clearKey = resolvedState.clearedAt || resolvedState.updatedAt || `rev:${resolvedState.revision ?? 0}`;
      if (
        role !== 'GM' &&
        (prevCount > 0 || source === 'broadcast') &&
        clearKey !== lastNotifiedClearedAt
      ) {
        lastNotifiedClearedAt = clearKey;
        void OBR.notification.show(
          'Initiative selesai · Arena dibersihkan oleh DM.',
          'INFO'
        );
      }
    }

    if (resolvedState.round > lastSeenRound && !isActionOpen) {
      const activeName = resolvedState.entries[resolvedState.turnIndex]?.characterName;
      const msg = activeName
        ? `Round ${resolvedState.round} started · Turn: ${activeName}`
        : `Round ${resolvedState.round} started`;
      void OBR.notification.show(msg, 'INFO');
    }
    lastSeenRound = resolvedState.round;
  };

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
        isRoleReady = true;
        isActionOpen = open;
        if (open) {
          void OBR.action.setBadgeText(undefined);
        }

        const roomInit = extractRoomInitiative(roomMeta);
        if (roomInit) {
          lastRoomInitSnapshot = JSON.stringify(roomInit);
        }
        const rawPlayerBackup = extractPlayerInitiativeBackup(playerMeta);
        const normalizedLocalActive =
          localBackup?.active
            ? r !== 'GM'
              ? { ...localBackup.active, authorRole: 'PLAYER' as const }
              : localBackup.active
            : null;
        const normalizedPlayerActive =
          rawPlayerBackup?.active
            ? r !== 'GM'
              ? { ...rawPlayerBackup.active, authorRole: 'PLAYER' as const }
              : rawPlayerBackup.active
            : null;

        let bestState: InitiativeSyncState | null = roomInit;
        let bestSource: 'room' | 'backup' = 'room';

        const backupCandidate =
          normalizedLocalActive && normalizedPlayerActive
            ? pickNewerInitiativeState(normalizedLocalActive, normalizedPlayerActive) === 'remote'
              ? normalizedPlayerActive
              : normalizedLocalActive
            : normalizedLocalActive || normalizedPlayerActive || null;

        if (backupCandidate) {
          const winner = pickNewerInitiativeState(backupCandidate, bestState, {
            preferRemoteAuthoritative: r !== 'GM',
          });
          if (winner === 'local') {
            bestState = backupCandidate;
            bestSource = 'backup';
          }
        }

        if (bestState) {
          lastSeenState = bestState;
          lastSeenRound = bestState.round;
          lastSeenEntryCount = bestState.entries.length;
          if (bestState.entries.length === 0 && bestState.clearedAt) {
            lastNotifiedClearedAt = bestState.clearedAt;
          }

          // Only GM republishes missing/older room state after refresh
          if (
            bestSource === 'backup' &&
            r === 'GM' &&
            (bestState.entries.length > 0 || Boolean(bestState.clearedAt))
          ) {
            void syncInitiativeToObr(bestState, {
              senderId: id,
              senderRole: 'GM',
            });
          }

          if (bestState.entries.length > 0 && !isHudDismissedThisSession()) {
            const alreadyOpen = await isInitiativeHudOpen();
            if (!alreadyOpen) {
              void openInitiativeHudPopover('right-of-tabs', bestState.entries.length);
            }
          } else if (bestState.entries.length === 0) {
            const alreadyOpen = await isInitiativeHudOpen();
            if (alreadyOpen) {
              void closeInitiativeHudPopover();
            }
          }
        } else if (r === 'PLAYER') {
          void requestInitiativeSyncFromObr(id);
        }
      })
      .catch(() => {});

    subscribeCrossFrameInitiative((payload) => {
      const nextCount = payload.active.entries.length;
      if (lastSeenEntryCount === 0 && nextCount > 0) {
        clearHudDismissedThisSession();
        void openInitiativeHudPopover('right-of-tabs', nextCount);
      } else if (nextCount === 0 && (lastSeenEntryCount > 0 || Boolean(payload.active.clearedAt))) {
        clearHudDismissedThisSession();
        void closeInitiativeHudPopover();
      }
      lastSeenEntryCount = nextCount;
      lastSeenRound = payload.active.round;
      lastSeenState = payload.active;
    });

    OBR.player.onChange((player) => {
      playerId = player.id;
      role = player.role;
      isRoleReady = true;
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
      const serialized = JSON.stringify(initState);
      if (serialized === lastRoomInitSnapshot) {
        return;
      }
      lastRoomInitSnapshot = serialized;
      applyIncomingState(initState, 'room');
    });

    subscribeInitiativeBroadcast({
      onState: (incomingState, senderId) => {
        if (senderId && senderId === playerId) return;
        applyIncomingState(incomingState, 'broadcast');
      },
      onRequestSync: () => {
        if (role !== 'GM') return;
        if (
          lastSeenState &&
          (lastSeenState.entries.length > 0 ||
            Boolean(lastSeenState.clearedAt) ||
            normalizeRevision(lastSeenState.revision) > 0 ||
            Boolean(lastSeenState.updatedAt))
        ) {
          void broadcastInitiativeToObr(lastSeenState, {
            senderId: playerId,
            senderRole: 'GM',
          });
        }
      },
    });

    OBR.broadcast.onMessage(ROLL_CHANNEL, (event) => {
      const roll = event.data as RollEntry | undefined;
      if (!roll || typeof roll !== 'object' || !roll.id) {
        return;
      }

      // Enforce strict hidden roll privacy:
      // Only a verified GM receives remote hidden rolls from players; non-GMs and GM-authored hidden rolls are dropped.
      if (roll.visibility === 'hidden') {
        if (!isRoleReady || role !== 'GM') {
          return;
        }
        if (roll.ownerRole === 'GM') {
          return;
        }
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
