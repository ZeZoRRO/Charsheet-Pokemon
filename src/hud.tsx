import OBR from '@owlbear-rodeo/sdk';
import { StrictMode, useCallback, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { InitiativeTurnStrip } from './components/InitiativeTurnStrip';
import './index.css';
import { InitiativeSyncState, SavedEncounter } from './types/pokemon5e';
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
  HudPlacement,
  HudPosition,
  loadSavedHudPosition,
  moveInitiativeHudPopover,
  openInitiativeHudPopover,
  resetInitiativeHudPopover,
  resizeInitiativeHudPopover,
  syncInitiativeToObr,
  syncPlayerInitiativeBackupToObr,
} from './utils/obrBridge';
import { useTheme } from './utils/theme';

const HUD_DISMISSED_SESSION_KEY = 'pokemon5e-hud-dismissed-session';

function computeNextEndTurnState(current: InitiativeSyncState): InitiativeSyncState {
  const now = new Date().toISOString();
  const count = current.entries.length;
  if (count === 0) return current;

  const updatedEntries = current.entries.map((entry, idx) =>
    idx === current.turnIndex ? { ...entry, hasActed: true, updatedAt: now } : entry
  );

  let nextIdx = -1;
  for (let offset = 1; offset <= count; offset += 1) {
    const candidateIdx = (current.turnIndex + offset) % count;
    if (!updatedEntries[candidateIdx].hasActed) {
      nextIdx = candidateIdx;
      break;
    }
  }

  if (nextIdx === -1) {
    return {
      entries: updatedEntries.map((entry) => ({
        ...entry,
        hasActed: false,
        updatedAt: now,
      })),
      turnIndex: 0,
      round: current.round + 1,
      updatedAt: now,
    };
  }

  const wrappedRound = nextIdx <= current.turnIndex;
  return {
    entries: wrappedRound
      ? updatedEntries.map((entry) => ({
          ...entry,
          hasActed: false,
          updatedAt: now,
        }))
      : updatedEntries,
    turnIndex: nextIdx,
    round: wrappedRound ? current.round + 1 : current.round,
    updatedAt: now,
  };
}

function FloatingHudApp() {
  useTheme();

  const urlParams =
    typeof window !== 'undefined'
      ? new URLSearchParams(window.location.search)
      : null;
  const initialPlacementParam = urlParams?.get('placement');
  const initialCollapsedParam = urlParams?.get('collapsed');
  const initialLeftParam = Number(urlParams?.get('left'));
  const initialTopParam = Number(urlParams?.get('top'));
  const initialPosition: HudPosition | null =
    Number.isFinite(initialLeftParam) &&
    Number.isFinite(initialTopParam) &&
    urlParams?.has('left') &&
    urlParams?.has('top')
      ? { left: initialLeftParam, top: initialTopParam }
      : loadSavedHudPosition();

  const [initState, setInitState] = useState<InitiativeSyncState>({
    entries: [],
    turnIndex: 0,
    round: 1,
    updatedAt: '',
  });
  const savedEncountersRef = useRef<SavedEncounter[]>([]);
  const initStateRef = useRef<InitiativeSyncState>(initState);
  initStateRef.current = initState;
  const hudPositionRef = useRef<HudPosition | null>(initialPosition);

  const [playerId, setPlayerId] = useState<string>('obr-player');
  const [playerRole, setPlayerRole] = useState<'GM' | 'PLAYER'>('PLAYER');
  const [collapsed, setCollapsed] = useState(initialCollapsedParam === '1');
  const [placement, setPlacement] = useState<HudPlacement>(
    initialPlacementParam === 'below-tabs' ? 'below-tabs' : 'right-of-tabs'
  );

  const acceptIfNewer = useCallback((candidate: InitiativeSyncState) => {
    setInitState((prev) => {
      if (prev.updatedAt && candidate.updatedAt === prev.updatedAt) {
        return prev;
      }
      const winner = pickNewerInitiativeState(prev, candidate);
      if (winner === 'local' && parseTimestampMs(prev.updatedAt) > parseTimestampMs(candidate.updatedAt)) {
        return prev;
      }
      if (winner === 'local' && prev.entries.length > 0 && candidate.entries.length === 0) {
        return prev;
      }
      return candidate;
    });
  }, []);

  useEffect(() => {
    let active = true;
    const localBackupPromise = loadLocalInitiativeBackup().then((backup) => {
      if (!active || !backup) return;
      savedEncountersRef.current = backup.savedEncounters;
      acceptIfNewer(backup.active);
    });

    const unsubCrossFrame = subscribeCrossFrameInitiative((payload) => {
      if (!active) return;
      savedEncountersRef.current = payload.savedEncounters;
      acceptIfNewer(payload.active);
    });

    if (!OBR.isAvailable) {
      return () => {
        active = false;
        unsubCrossFrame();
      };
    }

    let unsubMeta: (() => void) | undefined;
    let unsubPlayer: (() => void) | undefined;

    OBR.onReady(() => {
      void Promise.all([
        OBR.player.getId(),
        OBR.player.getRole(),
        OBR.room.getMetadata().catch(() => ({} as Record<string, unknown>)),
        OBR.player.getMetadata().catch(() => ({} as Record<string, unknown>)),
        localBackupPromise,
      ])
        .then(([id, role, roomMeta, playerMeta]) => {
          if (!active) return;
          setPlayerId(id);
          setPlayerRole(role);

          const playerBackup = extractPlayerInitiativeBackup(playerMeta);
          if (playerBackup) {
            if (playerBackup.savedEncounters.length > 0) {
              savedEncountersRef.current = playerBackup.savedEncounters;
            }
            acceptIfNewer(playerBackup.active);
          }

          const roomInit = extractRoomInitiative(roomMeta);
          if (roomInit) {
            acceptIfNewer(roomInit);
            const currentLatest = initStateRef.current;
            if (
              parseTimestampMs(roomInit.updatedAt) >=
              parseTimestampMs(currentLatest.updatedAt)
            ) {
              void saveLocalInitiativeBackup(
                {
                  active: roomInit,
                  savedEncounters: savedEncountersRef.current,
                },
                { skipBroadcast: true }
              );
            }
          }
        })
        .catch(() => {});

      unsubPlayer = OBR.player.onChange((player) => {
        setPlayerId(player.id);
        setPlayerRole(player.role);
      });

      unsubMeta = OBR.room.onMetadataChange((metadata) => {
        const extracted = extractRoomInitiative(metadata);
        if (extracted) {
          acceptIfNewer(extracted);
        }
      });
    });

    return () => {
      active = false;
      unsubCrossFrame();
      unsubMeta?.();
      unsubPlayer?.();
    };
  }, [acceptIfNewer]);

  const [isMobileViewport, setIsMobileViewport] = useState(false);

  useEffect(() => {
    if (!OBR.isAvailable || !OBR.isReady) return;
    let active = true;
    const syncSize = async () => {
      const vw = await OBR.viewport.getWidth().catch(() => 1280);
      if (active) {
        setIsMobileViewport(vw < 680);
        void resizeInitiativeHudPopover(
          initState.entries.length,
          collapsed,
          vw,
          placement
        );
      }
    };
    void syncSize();
    return () => {
      active = false;
    };
  }, [initState.entries.length, collapsed, placement]);

  const publishState = useCallback(async (next: InitiativeSyncState) => {
    setInitState(next);
    const payload = {
      active: next,
      savedEncounters: savedEncountersRef.current,
    };
    void saveLocalInitiativeBackup(payload);
    if (!OBR.isAvailable || !OBR.isReady) return;
    await Promise.all([
      syncInitiativeToObr(next),
      syncPlayerInitiativeBackupToObr(payload),
    ]);
  }, []);

  const handleEndTurn = () => {
    const next = computeNextEndTurnState(initState);
    void publishState(next);
  };

  const handleSelectTurn = (index: number) => {
    if (initState.entries.length === 0) return;
    const clamped = Math.max(0, Math.min(index, initState.entries.length - 1));
    const next: InitiativeSyncState = {
      ...initState,
      turnIndex: clamped,
      updatedAt: new Date().toISOString(),
    };
    void publishState(next);
  };

  const handleToggleCollapse = async () => {
    const nextCollapsed = !collapsed;
    setCollapsed(nextCollapsed);
    if (!OBR.isAvailable || !OBR.isReady) return;

    const vw = await OBR.viewport.getWidth().catch(() => 1280);
    setIsMobileViewport(vw < 680);
    if (vw < 680 && placement === 'right-of-tabs') {
      await openInitiativeHudPopover(
        placement,
        initState.entries.length,
        nextCollapsed
      );
    } else {
      await resizeInitiativeHudPopover(
        initState.entries.length,
        nextCollapsed,
        vw,
        placement
      );
    }
  };

  const handleTogglePlacement = () => {
    const nextPlacement: HudPlacement =
      placement === 'right-of-tabs' ? 'below-tabs' : 'right-of-tabs';
    setPlacement(nextPlacement);
    clearSavedHudPosition();
    hudPositionRef.current = null;
    void resetInitiativeHudPopover(initState.entries.length, collapsed, nextPlacement);
  };

  const handleMoveHud = async (deltaX: number, deltaY: number) => {
    const nextPos = await moveInitiativeHudPopover(
      deltaX,
      deltaY,
      initState.entries.length,
      collapsed,
      placement,
      hudPositionRef.current
    );
    if (nextPos) {
      hudPositionRef.current = nextPos;
    }
  };

  const handleResetHudPosition = async () => {
    clearSavedHudPosition();
    hudPositionRef.current = null;
    await resetInitiativeHudPopover(initState.entries.length, collapsed, placement);
  };

  const handleCloseHud = () => {
    try {
      sessionStorage.setItem(HUD_DISMISSED_SESSION_KEY, '1');
    } catch {
      // Ignore storage error
    }
    void closeInitiativeHudPopover();
  };

  const alignEnd =
    isMobileViewport &&
    placement === 'right-of-tabs' &&
    collapsed &&
    !loadSavedHudPosition();

  return (
    <div
      className={`w-full p-0.5 flex items-start bg-transparent ${
        alignEnd ? 'justify-end' : 'justify-start'
      }`}
    >
      <InitiativeTurnStrip
        entries={initState.entries}
        turnIndex={initState.turnIndex}
        round={initState.round}
        currentPlayerId={playerId}
        playerRole={playerRole}
        isObrConnected={OBR.isAvailable}
        floating
        collapsed={collapsed}
        placement={placement}
        onToggleCollapse={() => void handleToggleCollapse()}
        onEndTurn={handleEndTurn}
        onSelectTurn={handleSelectTurn}
        onTogglePlacement={handleTogglePlacement}
        onMoveHud={(dx, dy) => void handleMoveHud(dx, dy)}
        onResetHudPosition={() => void handleResetHudPosition()}
        onCloseHud={handleCloseHud}
      />
    </div>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <FloatingHudApp />
  </StrictMode>
);
