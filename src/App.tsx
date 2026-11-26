import OBR from '@owlbear-rodeo/sdk';
import { CheckCircle2, History, ListOrdered, ScrollText, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { AddPokemonModal } from './components/AddPokemonModal';
import { CharacterSheet } from './components/CharacterSheet';
import { ImportPoke5eModal } from './components/ImportPoke5eModal';
import { InitiativeTable } from './components/InitiativeTable';
import { PartySidebar } from './components/PartySidebar';
import { PixelCursor } from './components/PokemonAccessories';
import { RollLogPanel } from './components/RollLogPanel';
import { TopBar } from './components/TopBar';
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
  const [unreadCount, setUnreadCount] = useState(0);
  const [dismissedRollId, setDismissedRollId] = useState<string | null>(null);

  const latestRollId = rollLog[0]?.id;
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

  const latestRoll = rollLog[0];
  const currentTurn = initiativeList[initiativeTurnIndex];
  const canQuickEndTurn = Boolean(
    currentTurn &&
      (obrState.role === 'GM' ||
        !obrState.isAvailable ||
        currentTurn.ownerId === obrState.playerId ||
        currentTurn.ownerId === 'local-player')
  );

  return (
    <div className="h-screen w-full bg-[#141A21] text-[#EDF2F7] flex flex-col overflow-hidden overflow-x-hidden">
      <TopBar
        onOpenImport={() => setShowImportModal(true)}
        onExportJson={handleExportJson}
        onToggleMobileLog={handleOpenHistoryFromTopBar}
        unreadLogCount={unreadCount}
      />

      {/* Desktop/Tablet Mode Switcher: Sheet | Initiative | History (lg+) */}
      <div className="hidden lg:flex bg-[#18212B] border-b border-[#2B3949] px-4 lg:px-6 items-center justify-between gap-2 shrink-0">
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
                ? 'bg-[#283747] text-white'
                : 'bg-[#131A22] text-slate-400 hover:text-slate-100'
            }`}
          >
            {activeTab === 'sheet' ? (
              <PixelCursor className="w-2.5 h-2.5 text-[#E63946]" />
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
                ? 'bg-[#283747] text-[#F6C445]'
                : 'bg-[#131A22] text-slate-400 hover:text-slate-100'
            }`}
          >
            {activeTab === 'initiative' ? (
              <PixelCursor className="w-2.5 h-2.5 text-[#F6C445]" />
            ) : (
              <ListOrdered className="w-3.5 h-3.5" />
            )}
            <span>Initiative</span>
            <span className="font-mono tabular-nums text-[11px] text-slate-300">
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
                ? 'bg-[#283747] text-[#38D46A]'
                : 'bg-[#131A22] text-slate-400 hover:text-slate-100'
            }`}
          >
            {activeTab === 'history' ? (
              <PixelCursor className="w-2.5 h-2.5 text-[#38D46A]" />
            ) : (
              <History className="w-3.5 h-3.5" />
            )}
            <span>History</span>
            <span className="font-mono tabular-nums text-[11px] text-slate-300">
              ({rollLog.length})
            </span>
            {unreadCount > 0 && (
              <span className="font-mono tabular-nums text-[10px] font-bold bg-[#F6C445] text-[#090D12] px-1.5 py-0.5 rounded leading-none">
                +{unreadCount}
              </span>
            )}
          </button>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => handleSelectTab('initiative')}
            title={
              currentTurn
                ? `Round ${initiativeRound} · Active Turn: ${currentTurn.characterName}`
                : `Round ${initiativeRound} · Open Initiative Tracker`
            }
            className="gba-btn inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs bg-[#131A22] hover:bg-[#232F3E] text-[#F6C445] max-w-[220px] cursor-pointer shrink-0"
          >
            <span className="font-mono tabular-nums font-bold text-[#090D12] bg-[#F6C445] px-1.5 py-0.5 rounded leading-none">
              R{initiativeRound}
            </span>
            {currentTurn ? (
              <span className="truncate text-slate-100 font-medium">
                ▶ {currentTurn.characterName}
              </span>
            ) : (
              <span className="text-slate-300">Round {initiativeRound}</span>
            )}
          </button>

          {canQuickEndTurn && (
            <button
              type="button"
              onClick={endCurrentTurn}
              title={`End Turn (${currentTurn?.characterName})`}
              className="gba-btn inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-bold text-white bg-[#D62839] hover:bg-[#E63946] cursor-pointer whitespace-nowrap shrink-0"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>End Turn</span>
            </button>
          )}
        </div>
      </div>

      {/* Dismissible Latest Roll Banner (< xl) */}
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
              className={`xl:hidden px-3 sm:px-4 py-1.5 border-b border-[#2B3949] flex items-center justify-between gap-2 text-xs shrink-0 ${
                latestRoll.visibility === 'hidden' ? 'bg-[#2A1D3D]' : 'bg-[#1C2530]'
              }`}
            >
              <button
                type="button"
                onClick={() => handleSelectTab('history')}
                className="flex-1 min-w-0 flex items-center justify-between gap-2.5 text-left cursor-pointer"
              >
                <div className="min-w-0 flex-1">
                  <div className="truncate text-slate-200 leading-tight">
                    {latestRoll.visibility === 'hidden' ? '[GM] ' : ''}
                    <strong className="text-white">{latestRoll.characterName}</strong> —{' '}
                    <span className="text-[#F6C445]">{rollHeader}</span>
                  </div>
                  <div className="mt-0.5 flex items-center gap-1.5 min-w-0 text-[11px] font-mono tabular-nums text-slate-300 truncate leading-tight">
                    {rollDetail.modeTag && (
                      <span
                        className={`px-1 py-[1px] rounded text-[9px] font-bold uppercase leading-none shrink-0 ${
                          rollDetail.modeTag === 'ADV'
                            ? 'bg-[#267347] text-white'
                            : 'bg-[#A66316] text-white'
                        }`}
                      >
                        {rollDetail.modeTag}
                      </span>
                    )}
                    <span className="truncate">{rollDetail.diceBody}</span>
                  </div>
                </div>
                <span
                  className={`font-mono tabular-nums font-bold shrink-0 text-xs whitespace-nowrap ${
                    latestRoll.isCrit
                      ? 'text-[#38D46A]'
                      : latestRoll.isFumble
                        ? 'text-[#F04848]'
                        : 'text-[#F6C445]'
                  }`}
                >
                  → {latestRoll.total}
                  {rollDetail.critTag ? ` · ${rollDetail.critTag}` : ''}
                </span>
              </button>
              <button
                type="button"
                onClick={() => setDismissedRollId(latestRoll.id)}
                aria-label="Dismiss roll notification"
                className="p-1 text-slate-400 hover:text-white shrink-0 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          );
        })()}

      {/* Main Layout: Left Party Sidebar + Center Sheet/Initiative/History + Right Docked Log */}
      <div className="flex-1 flex flex-col lg:flex-row min-h-0 overflow-hidden relative">
        <PartySidebar
          onOpenAddPokemon={() => setShowAddPokemonModal(true)}
          showMobileStrip={activeTab === 'sheet'}
        />

        {activeTab === 'sheet' && (
          <CharacterSheet onOpenImport={() => setShowImportModal(true)} />
        )}
        {activeTab === 'initiative' && <InitiativeTable />}
        {activeTab === 'history' && <RollLogPanel isFullWidth />}

        {/* Desktop Docked Roll Log (hidden when dedicated full History tab is open) */}
        {activeTab !== 'history' && (
          <div className="hidden xl:flex h-full">
            <RollLogPanel onExpandTab={() => handleSelectTab('history')} />
          </div>
        )}
      </div>

      {/* Fixed Mobile Bottom Tab Bar (< lg) */}
      <nav
        aria-label="Mobile Workspace Navigation"
        className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-[#18212B]/95 backdrop-blur-md border-t border-[#2B3949] pb-safe shadow-[0_-4px_20px_rgba(0,0,0,0.45)]"
      >
        <div className="grid grid-cols-3 h-14">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'sheet'}
            onClick={() => handleSelectTab('sheet')}
            className={`relative flex flex-col items-center justify-center gap-0.5 min-h-[44px] text-[11px] font-semibold cursor-pointer transition-colors ${
              activeTab === 'sheet'
                ? 'text-white bg-[#222E3C]'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            {activeTab === 'sheet' && (
              <span
                aria-hidden="true"
                className="absolute top-0 inset-x-4 h-0.5 bg-[#E63946] rounded-full"
              />
            )}
            <ScrollText
              className={`w-4 h-4 ${
                activeTab === 'sheet' ? 'text-[#E63946]' : 'text-slate-400'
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
                ? 'text-[#F6C445] bg-[#222E3C]'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            {activeTab === 'initiative' && (
              <span
                aria-hidden="true"
                className="absolute top-0 inset-x-4 h-0.5 bg-[#F6C445] rounded-full"
              />
            )}
            <div className="relative inline-flex items-center">
              <ListOrdered
                className={`w-4 h-4 ${
                  activeTab === 'initiative' ? 'text-[#F6C445]' : 'text-slate-400'
                }`}
              />
              {initiativeList.length > 0 && (
                <span className="ml-1 font-mono tabular-nums text-[10px] font-bold px-1 rounded bg-[#10161D] text-[#F6C445]">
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
                ? 'text-[#38D46A] bg-[#222E3C]'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            {activeTab === 'history' && (
              <span
                aria-hidden="true"
                className="absolute top-0 inset-x-4 h-0.5 bg-[#38D46A] rounded-full"
              />
            )}
            <div className="relative inline-flex items-center">
              <History
                className={`w-4 h-4 ${
                  activeTab === 'history' ? 'text-[#38D46A]' : 'text-slate-400'
                }`}
              />
              {unreadCount > 0 ? (
                <span className="ml-1 font-mono tabular-nums text-[10px] font-bold px-1 rounded bg-[#F6C445] text-[#090D12]">
                  +{unreadCount}
                </span>
              ) : (
                rollLog.length > 0 && (
                  <span className="ml-1 font-mono tabular-nums text-[10px] text-slate-400">
                    {rollLog.length}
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
    </div>
  );
}
