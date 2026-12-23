import OBR from '@owlbear-rodeo/sdk';
import { CheckCircle2, Grid3x3, History, ListOrdered, ScrollText, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { AddPokemonModal } from './components/AddPokemonModal';
import { CharacterSheet } from './components/CharacterSheet';
import { ImportPoke5eModal } from './components/ImportPoke5eModal';
import { InitiativeTable } from './components/InitiativeTable';
import { PartySidebar } from './components/PartySidebar';
import { PixelCursor } from './components/PokemonAccessories';
import { RollLogPanel } from './components/RollLogPanel';
import { TopBar } from './components/TopBar';
import { TypeEffectivenessModal } from './components/TypeEffectivenessModal';
import { PokemonType } from './types/pokemon5e';
import { useCharacterStore } from './store/useCharacterStore';
import {
  loadLocalInitiativeBackup,
  subscribeCrossFrameInitiative,
} from './utils/initiativePersistence';
import { initObrBridge } from './utils/obrBridge';
import { syncAllLinkedPokemonTokens } from './utils/obrTokenSync';
import {
  formatCompactRollDetail,
  getRollCategoryLabel,
  isRollVisibleToViewer,
} from './utils/pokemon5eRules';

export default function App() {
  const party = useCharacterStore((s) => s.party);
  const rollLog = useCharacterStore((s) => s.rollLog);
  const initiativeList = useCharacterStore((s) => s.initiativeList);
  const initiativeTurnIndex = useCharacterStore((s) => s.initiativeTurnIndex);
  const initiativeRound = useCharacterStore((s) => s.initiativeRound);
  const obrState = useCharacterStore((s) => s.obrState);
  const endCurrentTurn = useCharacterStore((s) => s.endCurrentTurn);
  const setObrState = useCharacterStore((s) => s.setObrState);
  const appendRemoteRoll = useCharacterStore((s) => s.appendRemoteRoll);
  const mergeRoomRolls = useCharacterStore((s) => s.mergeRoomRolls);
  const syncRemoteInitiative = useCharacterStore((s) => s.syncRemoteInitiative);
  const hydrateInitiativeBackup = useCharacterStore((s) => s.hydrateInitiativeBackup);
  const republishInitiativeToRoomIfNeeded = useCharacterStore(
    (s) => s.republishInitiativeToRoomIfNeeded
  );
  const flushInitiativeBackup = useCharacterStore((s) => s.flushInitiativeBackup);

  const [activeTab, setActiveTab] = useState<'sheet' | 'initiative' | 'history'>('sheet');
  const [showImportModal, setShowImportModal] = useState(false);
  const [showAddPokemonModal, setShowAddPokemonModal] = useState(false);
  const [typeChartState, setTypeChartState] = useState<{
    open: boolean;
    attackType?: PokemonType;
    defenderTypes?: PokemonType[];
  }>({ open: false });
  const [unreadCount, setUnreadCount] = useState(0);
  const [dismissedRollId, setDismissedRollId] = useState<string | null>(null);

  const visibleRollLog = useMemo(
    () => rollLog.filter((roll) => isRollVisibleToViewer(roll, obrState)),
    [rollLog, obrState]
  );

  const latestRollId = visibleRollLog[0]?.id;
  const prevLatestIdRef = useRef<string | undefined>(latestRollId);

  // Hydrate IndexedDB / localStorage backup & initialize Owlbear Rodeo SDK bridge
  useEffect(() => {
    let cancelled = false;
    const backupPromise = loadLocalInitiativeBackup().then((backup) => {
      if (!cancelled && backup) {
        hydrateInitiativeBackup(backup);
      }
    });

    const cleanupObr = initObrBridge({
      onObrStateChange: setObrState,
      onRemoteRoll: appendRemoteRoll,
      onSyncRoomRolls: mergeRoomRolls,
      onSyncInitiative: syncRemoteInitiative,
      onSyncPlayerBackup: (backup) => hydrateInitiativeBackup(backup),
      onRoomHydrated: (roomHasInitiative, role) => {
        void backupPromise.finally(() => {
          if (!cancelled) {
            republishInitiativeToRoomIfNeeded(roomHasInitiative, role);
          }
        });
      },
      getCurrentInitiativeState: () => {
        const s = useCharacterStore.getState();
        return {
          entries: s.initiativeList,
          turnIndex: s.initiativeTurnIndex,
          round: s.initiativeRound,
          updatedAt: s.initiativeUpdatedAt || '',
          revision: s.initiativeRevision,
          authorRole: s.initiativeAuthorRole ?? (s.obrState.role === 'GM' ? 'GM' : 'PLAYER'),
          ...(s.initiativeClearedAt ? { clearedAt: s.initiativeClearedAt } : {}),
        };
      },
    });

    const unsubCrossFrame = subscribeCrossFrameInitiative((payload) => {
      if (!cancelled) {
        hydrateInitiativeBackup(payload, { fromCrossFrame: true });
      }
    });

    const handlePageFlush = () => {
      flushInitiativeBackup();
    };
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        flushInitiativeBackup();
      }
    };

    window.addEventListener('pagehide', handlePageFlush);
    window.addEventListener('beforeunload', handlePageFlush);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      cancelled = true;
      cleanupObr();
      unsubCrossFrame();
      window.removeEventListener('pagehide', handlePageFlush);
      window.removeEventListener('beforeunload', handlePageFlush);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [
    setObrState,
    appendRemoteRoll,
    mergeRoomRolls,
    syncRemoteInitiative,
    hydrateInitiativeBackup,
    republishInitiativeToRoomIfNeeded,
    flushInitiativeBackup,
  ]);

  // Sync linked Pokémon token overlays when Owlbear scene is ready or changes
  useEffect(() => {
    if (!obrState.isAvailable || !obrState.isReady) return;
    let cancelled = false;

    const syncWhenReady = async () => {
      try {
        const ready = await OBR.scene.isReady();
        if (!cancelled && ready) {
          await syncAllLinkedPokemonTokens(
            useCharacterStore.getState().party.pokemon
          );
        }
      } catch {
        // Ignore if scene API is temporarily unavailable
      }
    };

    void syncWhenReady();
    const unsubscribe = OBR.scene.onReadyChange((ready) => {
      if (!cancelled && ready) {
        void syncAllLinkedPokemonTokens(
          useCharacterStore.getState().party.pokemon
        );
      }
    });

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [obrState.isAvailable, obrState.isReady]);

  // Track unread rolls when History tab is not currently open on < xl viewports
  useEffect(() => {
    if (
      latestRollId &&
      latestRollId !== prevLatestIdRef.current &&
      activeTab !== 'history'
    ) {
      setUnreadCount((c) => c + 1);
    }
    prevLatestIdRef.current = latestRollId;
  }, [latestRollId, activeTab]);

  const handleSelectTab = (tab: 'sheet' | 'initiative' | 'history') => {
    setActiveTab(tab);
    if (tab === 'history') {
      setUnreadCount(0);
    }
  };

  const handleOpenHistoryFromTopBar = () => {
    handleSelectTab(activeTab === 'history' ? 'sheet' : 'history');
  };

  const handleExportJson = () => {
    const payload = JSON.stringify(party, null, 2);
    const blob = new Blob([payload], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const safeName = (party.trainer.name || 'trainer')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-');
    a.href = url;
    a.download = `pokemon5e-${safeName}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const latestRoll = visibleRollLog[0];
  const currentTurn = initiativeList[initiativeTurnIndex];
  const canQuickEndTurn = Boolean(
    currentTurn && (obrState.role === 'GM' || !obrState.isAvailable)
  );

  return (
    <div className="h-screen w-full bg-[#FBF7EE] dark:bg-[#151210] text-[#231B15] dark:text-[#F3ECE1] flex flex-col overflow-hidden overflow-x-hidden">
      <TopBar
        onOpenImport={() => setShowImportModal(true)}
        onOpenTypeChart={() => setTypeChartState({ open: true })}
        onExportJson={handleExportJson}
        onToggleMobileLog={handleOpenHistoryFromTopBar}
        unreadLogCount={unreadCount}
      />

      {/* Desktop/Tablet Mode Switcher: Sheet | Initiative | History (lg+) */}
      <div className="hidden lg:flex bg-[#F4ECE0] dark:bg-[#1A1613] border-b border-[#D5C2AE] dark:border-[#3E342D] px-4 lg:px-6 items-center justify-between gap-2 shrink-0">
        <div
          className="flex items-center gap-1.5 py-1.5 overflow-x-auto min-w-0"
          role="tablist"
          aria-label="Workspace View"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'sheet'}
            onClick={() => handleSelectTab('sheet')}
            className={`gba-btn inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'sheet'
                ? 'bg-[#FFFDF9] dark:bg-[#26211D] text-[#B91C1C] dark:text-red-400 border-[#9E7352] dark:border-[#6B5A4D]'
                : 'bg-transparent border-transparent text-[#6D5848] dark:text-[#A89786] hover:text-[#231B15] dark:hover:text-[#F3ECE1] hover:bg-[#FFFDF9]/60 dark:hover:bg-[#26211D]/70'
            }`}
          >
            {activeTab === 'sheet' ? (
              <PixelCursor className="w-2.5 h-2.5 text-[#C62828] dark:text-red-400" />
            ) : (
              <ScrollText className="w-3.5 h-3.5" />
            )}
            <span>Sheet</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'initiative'}
            onClick={() => handleSelectTab('initiative')}
            className={`gba-btn inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'initiative'
                ? 'bg-[#FFFDF9] dark:bg-[#26211D] text-[#9A3412] dark:text-amber-400 border-[#9E7352] dark:border-[#6B5A4D]'
                : 'bg-transparent border-transparent text-[#6D5848] dark:text-[#A89786] hover:text-[#231B15] dark:hover:text-[#F3ECE1] hover:bg-[#FFFDF9]/60 dark:hover:bg-[#26211D]/70'
            }`}
          >
            {activeTab === 'initiative' ? (
              <PixelCursor className="w-2.5 h-2.5 text-[#D97706] dark:text-amber-400" />
            ) : (
              <ListOrdered className="w-3.5 h-3.5" />
            )}
            <span>Initiative</span>
            <span className="font-mono tabular-nums text-[11px] text-[#6D5848] dark:text-[#A89786]">
              ({initiativeList.length})
            </span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'history'}
            onClick={() => handleSelectTab('history')}
            className={`gba-btn inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'history'
                ? 'bg-[#FFFDF9] dark:bg-[#26211D] text-[#15803D] dark:text-emerald-400 border-[#9E7352] dark:border-[#6B5A4D]'
                : 'bg-transparent border-transparent text-[#6D5848] dark:text-[#A89786] hover:text-[#231B15] dark:hover:text-[#F3ECE1] hover:bg-[#FFFDF9]/60 dark:hover:bg-[#26211D]/70'
            }`}
          >
            {activeTab === 'history' ? (
              <PixelCursor className="w-2.5 h-2.5 text-[#16A34A] dark:text-emerald-400" />
            ) : (
              <History className="w-3.5 h-3.5" />
            )}
            <span>History</span>
            <span className="font-mono tabular-nums text-[11px] text-[#6D5848] dark:text-[#A89786]">
              ({visibleRollLog.length})
            </span>
            {unreadCount > 0 && (
              <span className="font-mono tabular-nums text-[10px] font-bold bg-[#FEF3C7] dark:bg-amber-950/70 border border-[#D97706] dark:border-amber-700 text-[#92400E] dark:text-amber-300 px-1.5 py-0.5 rounded leading-none">
                +{unreadCount}
              </span>
            )}
          </button>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setTypeChartState({ open: true })}
            title="Open Pokémon 5e Type Effectiveness Reference & Calculator"
            className="gba-btn inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold bg-[#FFFDF9] dark:bg-[#26211D] hover:bg-[#F7F1E4] dark:hover:bg-[#322B26] text-[#231B15] dark:text-[#F3ECE1] cursor-pointer whitespace-nowrap shrink-0"
          >
            <Grid3x3 className="w-3.5 h-3.5 text-[#0284C7] dark:text-sky-400" />
            <span>Type Chart</span>
          </button>

          <button
            type="button"
            onClick={() => handleSelectTab('initiative')}
            title={
              currentTurn
                ? `Round ${initiativeRound} · Active Turn: ${currentTurn.characterName}`
                : `Round ${initiativeRound} · Open Initiative Tracker`
            }
            className="gba-btn inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs bg-[#FFFDF9] dark:bg-[#26211D] hover:bg-[#F7F1E4] dark:hover:bg-[#322B26] text-[#231B15] dark:text-[#F3ECE1] max-w-[220px] cursor-pointer shrink-0"
          >
            <span className="font-mono tabular-nums font-bold text-[#92400E] dark:text-amber-300 bg-[#FEF3C7] dark:bg-amber-950/70 border border-[#D97706]/40 dark:border-amber-700/60 px-1.5 py-0.5 rounded leading-none">
              R{initiativeRound}
            </span>
            {currentTurn ? (
              <span className="truncate text-[#231B15] dark:text-[#F3ECE1] font-medium">
                ▶ {currentTurn.characterName}
              </span>
            ) : (
              <span className="text-[#6D5848] dark:text-[#A89786]">Round {initiativeRound}</span>
            )}
          </button>

          {canQuickEndTurn && (
            <button
              type="button"
              onClick={endCurrentTurn}
              title={`End Turn (${currentTurn?.characterName})`}
              className="gba-btn inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-bold text-white bg-[#C62828] hover:bg-[#B71C1C] border-[#991B1B] cursor-pointer whitespace-nowrap shrink-0"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>End Turn</span>
            </button>
          )}
        </div>
      </div>

      {/* Main Layout: Left Party Sidebar + Center Sheet/Initiative/History + Right Docked Log */}
      <div className="flex-1 flex flex-col lg:flex-row min-h-0 overflow-hidden relative">
        <PartySidebar
          onOpenAddPokemon={() => setShowAddPokemonModal(true)}
          showMobileStrip={activeTab === 'sheet'}
        />

        {activeTab === 'sheet' && (
          <CharacterSheet
            onOpenImport={() => setShowImportModal(true)}
            onOpenTypeChart={(ctx) =>
              setTypeChartState({
                open: true,
                attackType: ctx?.attackType,
                defenderTypes: ctx?.defenderTypes,
              })
            }
          />
        )}
        {activeTab === 'initiative' && (
          <InitiativeTable
            onSelectPokemonSheet={(pokemonId) => {
              useCharacterStore.getState().setActiveCharacter(pokemonId);
              handleSelectTab('sheet');
            }}
          />
        )}
        {activeTab === 'history' && <RollLogPanel isFullWidth />}

        {/* Desktop Docked Roll Log (hidden when dedicated full History tab is open) */}
        {activeTab !== 'history' && (
          <div className="hidden xl:flex h-full">
            <RollLogPanel onExpandTab={() => handleSelectTab('history')} />
          </div>
        )}

        {/* Minimalist Bottom Roll Toast (< xl, matching reference screenshot) */}
        {latestRoll &&
          activeTab !== 'history' &&
          dismissedRollId !== latestRoll.id &&
          (() => {
            const rollDetail = formatCompactRollDetail(latestRoll);
            const rollHeader =
              latestRoll.category === 'initiative'
                ? latestRoll.label && latestRoll.label.toLowerCase() !== 'initiative'
                  ? latestRoll.label
                  : 'Initiative'
                : `${getRollCategoryLabel(latestRoll.category)}: ${latestRoll.label}`;

            return (
              <div
                className={`xl:hidden fixed bottom-[62px] lg:bottom-4 left-3 right-3 sm:left-auto sm:right-4 sm:w-[372px] z-30 rounded-lg border px-3.5 py-2.5 flex items-center justify-between gap-3 shadow-[0_6px_18px_rgba(35,27,21,0.12)] dark:shadow-[0_6px_22px_rgba(0,0,0,0.45)] ${
                  latestRoll.visibility === 'hidden'
                    ? 'bg-[#F5F0FA] dark:bg-[#241B30] border-[#7E22CE] dark:border-purple-600/70'
                    : 'bg-[#FFFDF9] dark:bg-[#1E1A17] border-[#8E5B37] dark:border-[#5C4C40]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => handleSelectTab('history')}
                  className="flex-1 min-w-0 text-left cursor-pointer"
                >
                  <div className="text-xs text-[#231B15] dark:text-[#F3ECE1] font-semibold truncate leading-snug">
                    {latestRoll.visibility === 'hidden' ? '[GM] ' : ''}
                    {latestRoll.characterName} ·{' '}
                    <span className="font-medium text-[#6D5848] dark:text-[#A89786]">{rollHeader}</span>
                  </div>
                  <div className="mt-1 flex items-center gap-1.5 min-w-0 font-mono tabular-nums text-xs leading-tight">
                    {rollDetail.modeTag && (
                      <span
                        className={`px-1 py-[1px] rounded text-[10px] font-bold uppercase leading-none shrink-0 ${
                          rollDetail.modeTag === 'ADV'
                            ? 'bg-emerald-100 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-700/70'
                            : 'bg-amber-100 dark:bg-amber-950/70 text-amber-900 dark:text-amber-300 border border-amber-300 dark:border-amber-700/70'
                        }`}
                      >
                        {rollDetail.modeTag}
                      </span>
                    )}
                    <span className="truncate text-[#4B3B2E] dark:text-[#CFC1B2]">{rollDetail.diceBody}</span>
                    <span
                      className={`font-bold shrink-0 ${
                        latestRoll.isCrit
                          ? 'text-[#15803D] dark:text-emerald-400'
                          : latestRoll.isFumble
                            ? 'text-[#C62828] dark:text-red-400'
                            : 'text-[#231B15] dark:text-[#F3ECE1]'
                      }`}
                    >
                      → {latestRoll.total}
                      {rollDetail.critTag ? ` · ${rollDetail.critTag}` : ''}
                    </span>
                  </div>
                  {latestRoll.statusNote && (
                    <div className="mt-0.5 font-mono text-[10px] font-semibold text-[#92400E] dark:text-amber-300 truncate">
                      {latestRoll.statusNote}
                    </div>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setDismissedRollId(latestRoll.id)}
                  aria-label="Close roll notification"
                  className="px-2 py-1 text-xs font-medium text-[#6D5848] dark:text-[#A89786] hover:text-[#231B15] dark:hover:text-[#F3ECE1] shrink-0 cursor-pointer inline-flex items-center gap-1"
                >
                  <span className="hidden sm:inline">Close</span>
                  <X className="w-3.5 h-3.5 sm:hidden" />
                </button>
              </div>
            );
          })()}
      </div>

      {/* Fixed Mobile Bottom Tab Bar (< lg) */}
      <nav
        aria-label="Mobile Workspace Navigation"
        className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-[#FFFDF9]/95 dark:bg-[#1E1A17]/95 backdrop-blur-sm border-t border-[#CBB59D] dark:border-[#3E342D] pb-safe"
      >
        <div className="grid grid-cols-3 h-14">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'sheet'}
            onClick={() => handleSelectTab('sheet')}
            className={`relative flex flex-col items-center justify-center gap-0.5 min-h-[44px] text-[11px] font-semibold cursor-pointer transition-colors ${
              activeTab === 'sheet'
                ? 'text-[#B91C1C] dark:text-red-400 bg-[#FBF7EE] dark:bg-[#26211D]'
                : 'text-[#6D5848] dark:text-[#A89786] hover:text-[#231B15] dark:hover:text-[#F3ECE1]'
            }`}
          >
            {activeTab === 'sheet' && (
              <span
                aria-hidden="true"
                className="absolute top-0 inset-x-4 h-0.5 bg-[#C62828] dark:bg-red-400 rounded-full"
              />
            )}
            <ScrollText
              className={`w-4 h-4 ${
                activeTab === 'sheet' ? 'text-[#C62828] dark:text-red-400' : 'text-[#6D5848] dark:text-[#A89786]'
              }`}
            />
            <span className="whitespace-nowrap">Sheet</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'initiative'}
            onClick={() => handleSelectTab('initiative')}
            className={`relative flex flex-col items-center justify-center gap-0.5 min-h-[44px] text-[11px] font-semibold cursor-pointer transition-colors ${
              activeTab === 'initiative'
                ? 'text-[#9A3412] dark:text-amber-400 bg-[#FBF7EE] dark:bg-[#26211D]'
                : 'text-[#6D5848] dark:text-[#A89786] hover:text-[#231B15] dark:hover:text-[#F3ECE1]'
            }`}
          >
            {activeTab === 'initiative' && (
              <span
                aria-hidden="true"
                className="absolute top-0 inset-x-4 h-0.5 bg-[#D97706] dark:bg-amber-400 rounded-full"
              />
            )}
            <div className="relative inline-flex items-center">
              <ListOrdered
                className={`w-4 h-4 ${
                  activeTab === 'initiative' ? 'text-[#D97706] dark:text-amber-400' : 'text-[#6D5848] dark:text-[#A89786]'
                }`}
              />
              {initiativeList.length > 0 && (
                <span className="ml-1 font-mono tabular-nums text-[10px] font-bold px-1 rounded bg-[#FEF3C7] dark:bg-amber-950/70 border border-[#D97706]/40 dark:border-amber-700/60 text-[#92400E] dark:text-amber-300">
                  {initiativeList.length}
                </span>
              )}
            </div>
            <span className="whitespace-nowrap">
              Initiative{initiativeList.length > 0 ? ` · R${initiativeRound}` : ''}
            </span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'history'}
            onClick={() => handleSelectTab('history')}
            className={`relative flex flex-col items-center justify-center gap-0.5 min-h-[44px] text-[11px] font-semibold cursor-pointer transition-colors ${
              activeTab === 'history'
                ? 'text-[#15803D] dark:text-emerald-400 bg-[#FBF7EE] dark:bg-[#26211D]'
                : 'text-[#6D5848] dark:text-[#A89786] hover:text-[#231B15] dark:hover:text-[#F3ECE1]'
            }`}
          >
            {activeTab === 'history' && (
              <span
                aria-hidden="true"
                className="absolute top-0 inset-x-4 h-0.5 bg-[#16A34A] dark:bg-emerald-400 rounded-full"
              />
            )}
            <div className="relative inline-flex items-center">
              <History
                className={`w-4 h-4 ${
                  activeTab === 'history' ? 'text-[#16A34A] dark:text-emerald-400' : 'text-[#6D5848] dark:text-[#A89786]'
                }`}
              />
              {unreadCount > 0 ? (
                <span className="ml-1 font-mono tabular-nums text-[10px] font-bold px-1 rounded bg-[#FEF3C7] dark:bg-amber-950/70 border border-[#D97706]/40 dark:border-amber-700/60 text-[#92400E] dark:text-amber-300">
                  +{unreadCount}
                </span>
              ) : (
                visibleRollLog.length > 0 && (
                  <span className="ml-1 font-mono tabular-nums text-[10px] text-[#6D5848] dark:text-[#A89786]">
                    {visibleRollLog.length}
                  </span>
                )
              )}
            </div>
            <span className="whitespace-nowrap">History</span>
          </button>
        </div>
      </nav>

      {showImportModal && (
        <ImportPoke5eModal onClose={() => setShowImportModal(false)} />
      )}

      {showAddPokemonModal && (
        <AddPokemonModal onClose={() => setShowAddPokemonModal(false)} />
      )}

      {typeChartState.open && (
        <TypeEffectivenessModal
          onClose={() => setTypeChartState({ open: false })}
          initialAttackType={typeChartState.attackType}
          initialDefenderTypes={typeChartState.defenderTypes}
        />
      )}
    </div>
  );
}
