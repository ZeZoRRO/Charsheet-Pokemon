import OBR from '@owlbear-rodeo/sdk';
import { StrictMode, useCallback, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { InitiativeTurnStrip } from './components/InitiativeTurnStrip';
import './index.css';
import { InitiativeSyncState, SavedEncounter } from './types/pokemon5e';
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
  HudPlacement,
  HudPosition,
  loadSavedHudPosition,
  moveInitiativeHudPopover,
  openInitiativeHudPopover,
  requestInitiativeSyncFromObr,
  resetInitiativeHudPopover,
  resizeInitiativeHudPopover,
  subscribeInitiativeBroadcast,
  syncInitiativeToObr,
  syncPlayerInitiativeBackupToObr,
} from './utils/obrBridge';
import { advanceInitiativeTurnWithStatusEffects } from './utils/pokemon5eRules';
import { useTheme } from './utils/theme';

const HUD_DISMISSED_SESSION_KEY = 'pokemon5e-hud-dismissed-session';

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
    revision: 0,
  });
  const savedEncountersRef = useRef<SavedEncounter[]>([]);
  const initStateRef = useRef<InitiativeSyncState>(initState);
  initStateRef.current = initState;
  const hudPositionRef = useRef<HudPosition | null>(initialPosition);

  const [playerId, setPlayerId] = useState<string>('obr-player');
  const [playerRole, setPlayerRole] = useState<'GM' | 'PLAYER'>('PLAYER');
  const playerIdRef = useRef<string>(playerId);
  playerIdRef.current = playerId;
  const playerRoleRef = useRef<'GM' | 'PLAYER'>(playerRole);
  playerRoleRef.current = playerRole;
  const [collapsed, setCollapsed] = useState(initialCollapsedParam === '1');
  const [placement, setPlacement] = useState<HudPlacement>(
    initialPlacementParam === 'below-tabs' ? 'below-tabs' : 'right-of-tabs'
  );

  const acceptIfNewer = useCallback(
    (
      candidate: InitiativeSyncState,
      options?: { mirrorToLocal?: boolean; skipCrossFrameBroadcast?: boolean }
    ) => {
      let acceptedState: InitiativeSyncState | null = null;
      setInitState((prev) => {
        if (
          areInitiativeStatesEquivalent(prev, candidate) &&
          normalizeRevision(candidate.revision) <= normalizeRevision(prev.revision)
        ) {
          return prev;
        }
        const winner = pickNewerInitiativeState(prev, candidate, {
          preferRemoteAuthoritative:
            playerRoleRef.current !== 'GM' || candidate.authorRole !== 'PLAYER',
        });
        if (winner === 'local') {
          return prev;
        }
        const resolved: InitiativeSyncState = {
          ...candidate,
          revision: Math.max(
            normalizeRevision(prev.revision),
            normalizeRevision(candidate.revision)
          ),
        };
        acceptedState = resolved;
        initStateRef.current = resolved;
        return resolved;
      });

      if (acceptedState && options?.mirrorToLocal) {
        void saveLocalInitiativeBackup(
          {
            active: acceptedState,
            savedEncounters: savedEncountersRef.current,
          },
          { skipBroadcast: options.skipCrossFrameBroadcast }
        );
      }
    },
    []
  );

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
    let unsubInitBroadcast: (() => void) | undefined;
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
          playerIdRef.current = id;
          playerRoleRef.current = role;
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
            acceptIfNewer(roomInit, {
              mirrorToLocal: true,
              skipCrossFrameBroadcast: true,
            });
          } else if (role === 'PLAYER') {
            void requestInitiativeSyncFromObr(id);
          }
        })
        .catch(() => {});

      unsubPlayer = OBR.player.onChange((player) => {
        playerIdRef.current = player.id;
        playerRoleRef.current = player.role;
        setPlayerId(player.id);
        setPlayerRole(player.role);
      });

      unsubMeta = OBR.room.onMetadataChange((metadata) => {
        const extracted = extractRoomInitiative(metadata);
        if (extracted) {
          acceptIfNewer(extracted, { mirrorToLocal: true });
        }
      });

      unsubInitBroadcast = subscribeInitiativeBroadcast({
        onState: (incomingState, senderId) => {
          if (senderId && senderId === playerIdRef.current) return;
          if (
            playerRoleRef.current === 'GM' &&
            incomingState.authorRole === 'PLAYER' &&
            initStateRef.current.entries.length > 0
          ) {
            return;
          }
          acceptIfNewer(incomingState, { mirrorToLocal: true });
        },
        onRequestSync: () => {
          if (playerRoleRef.current !== 'GM') return;
          if (initStateRef.current.entries.length > 0) {
            void broadcastInitiativeToObr(initStateRef.current, {
              senderId: playerIdRef.current,
              senderRole: 'GM',
            });
          }
        },
      });
    });

    return () => {
      active = false;
      unsubCrossFrame();
      unsubMeta?.();
      unsubInitBroadcast?.();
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
    initStateRef.current = next;
    setInitState(next);
    const payload = {
      active: next,
      savedEncounters: savedEncountersRef.current,
    };
    void saveLocalInitiativeBackup(payload);
    if (!OBR.isAvailable || !OBR.isReady) return;
    await Promise.all([
      syncInitiativeToObr(next, {
        senderId: playerIdRef.current,
        senderRole: playerRoleRef.current,
      }),
      syncPlayerInitiativeBackupToObr(payload),
    ]);
  }, []);

  const handleEndTurn = () => {
    if (OBR.isAvailable && playerRoleRef.current !== 'GM') return;
    const current = initStateRef.current;
    const authorRole = OBR.isAvailable ? playerRoleRef.current : 'GM';
    const { nextState, damageEvents } = advanceInitiativeTurnWithStatusEffects(
      current,
      authorRole
    );
    void publishState(nextState);
    if (damageEvents.length > 0 && OBR.isAvailable && OBR.isReady) {
      const summary = damageEvents
        .map(
          (ev) =>
            `${ev.characterName} -${ev.amount} HP (${ev.statusShortCode} ${ev.damageType}: ${ev.hpBefore}→${ev.hpAfter})`
        )
        .join(' · ');
      void OBR.notification.show(`Status End Turn: ${summary}`, 'INFO');
    }
  };

  const handleSelectTurn = (index: number) => {
    if (OBR.isAvailable && playerRoleRef.current !== 'GM') return;
    const current = initStateRef.current;
    if (current.entries.length === 0) return;
    const clamped = Math.max(0, Math.min(index, current.entries.length - 1));
    const next: InitiativeSyncState = {
      ...current,
      turnIndex: clamped,
      updatedAt: nextMonotonicTimestamp(current.updatedAt),
      revision: nextRevision(current.revision),
      authorRole: OBR.isAvailable ? playerRoleRef.current : 'GM',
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
