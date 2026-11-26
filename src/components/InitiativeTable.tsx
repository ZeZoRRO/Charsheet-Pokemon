import {
  ArrowLeftRight,
  BookmarkPlus,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Dices,
  Edit2,
  History,
  Lock,
  Minus,
  PanelTop,
  Play,
  Plus,
  RotateCcw,
  Trash2,
  User,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { selectActiveCharacter, useCharacterStore } from '../store/useCharacterStore';
import { InitiativeEntry } from '../types/pokemon5e';
import {
  closeInitiativeHudPopover,
  HudPlacement,
  isInitiativeHudOpen,
  openInitiativeHudPopover,
} from '../utils/obrBridge';
import {
  STATUS_CONDITIONS,
  formatSignedModifier,
  getAbilityModifier,
  getPokemonArtworkUrl,
  getStatusConditionMeta,
  isStatusConditionActive,
  normalizeStatusCondition,
} from '../utils/pokemon5eRules';
import { InitiativeTurnStrip } from './InitiativeTurnStrip';
import { PixelCursor, PokeballIcon } from './PokemonAccessories';

function TablePortrait({
  src,
  name,
  isTrainer,
}: {
  src?: string;
  name: string;
  isTrainer: boolean;
}) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  useEffect(() => {
    setFailedSrc(null);
  }, [src]);
  const showImg = Boolean(src) && failedSrc !== src;

  if (showImg && src) {
    return (
      <img
        src={src}
        alt={name}
        referrerPolicy="no-referrer"
        onError={() => setFailedSrc(src)}
        className="w-8 h-8 object-cover object-top rounded border border-[#CBB59D] bg-[#F7F1E4] shrink-0"
      />
    );
  }

  return (
    <div className="w-8 h-8 rounded border border-[#CBB59D] bg-[#F7F1E4] flex items-center justify-center shrink-0">
      {isTrainer ? (
        <User className="w-4 h-4 text-[#B45309]" />
      ) : (
        <PokeballIcon variant="poke" className="w-4 h-4" />
      )}
    </div>
  );
}

export function InitiativeTable() {
  const activeChar = useCharacterStore(selectActiveCharacter);
  const party = useCharacterStore((s) => s.party);
  const obrState = useCharacterStore((s) => s.obrState);
  const initiativeList = useCharacterStore((s) => s.initiativeList);
  const initiativeTurnIndex = useCharacterStore((s) => s.initiativeTurnIndex);
  const initiativeRound = useCharacterStore((s) => s.initiativeRound);

  const performRoll = useCharacterStore((s) => s.performRoll);
  const addManualInitiative = useCharacterStore((s) => s.addManualInitiative);
  const updateInitiativeScore = useCharacterStore((s) => s.updateInitiativeScore);
  const updateInitiativeStatus = useCharacterStore((s) => s.updateInitiativeStatus);
  const removeInitiativeEntry = useCharacterStore((s) => s.removeInitiativeEntry);
  const setInitiativeTurnIndex = useCharacterStore((s) => s.setInitiativeTurnIndex);
  const nextInitiativeTurn = useCharacterStore((s) => s.nextInitiativeTurn);
  const endCurrentTurn = useCharacterStore((s) => s.endCurrentTurn);
  const prevInitiativeTurn = useCharacterStore((s) => s.prevInitiativeTurn);
  const setInitiativeRound = useCharacterStore((s) => s.setInitiativeRound);
  const resetInitiativeRound = useCharacterStore((s) => s.resetInitiativeRound);
  const clearInitiative = useCharacterStore((s) => s.clearInitiative);
  const savedEncounters = useCharacterStore((s) => s.savedEncounters);
  const saveCurrentEncounter = useCharacterStore((s) => s.saveCurrentEncounter);
  const loadSavedEncounter = useCharacterStore((s) => s.loadSavedEncounter);
  const renameSavedEncounter = useCharacterStore((s) => s.renameSavedEncounter);
  const deleteSavedEncounter = useCharacterStore((s) => s.deleteSavedEncounter);

  const [showAddForm, setShowAddForm] = useState(false);
  const [npcName, setNpcName] = useState('');
  const [npcInit, setNpcInit] = useState('12');
  const [npcAc, setNpcAc] = useState('');
  const [npcHp, setNpcHp] = useState('');
  const [npcAvatarUrl, setNpcAvatarUrl] = useState('');

  const [showSaveForm, setShowSaveForm] = useState(false);
  const [encounterTitleInput, setEncounterTitleInput] = useState('');
  const [editingEncounterId, setEditingEncounterId] = useState<string | null>(null);
  const [editingEncounterTitle, setEditingEncounterTitle] = useState('');
  const [saveNotice, setSaveNotice] = useState<string | null>(null);

  const [hudOpen, setHudOpen] = useState(false);
  const [hudPlacement, setHudPlacement] = useState<HudPlacement>('right-of-tabs');
  const mainScrollRef = useRef<HTMLElement>(null);
  const tableScrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!saveNotice) return;
    const timer = setTimeout(() => setSaveNotice(null), 2600);
    return () => clearTimeout(timer);
  }, [saveNotice]);

  useEffect(() => {
    if (!obrState.isAvailable || !obrState.isReady) return;
    let active = true;
    void isInitiativeHudOpen().then((open) => {
      if (active) setHudOpen(open);
    });
    return () => {
      active = false;
    };
  }, [obrState.isAvailable, obrState.isReady, initiativeList.length]);

  const activeDexMod = getAbilityModifier(activeChar.abilities.dex);

  const handleRollActiveInitiative = () => {
    performRoll({
      characterId: activeChar.id,
      characterName: activeChar.name,
      label: 'Initiative',
      category: 'initiative',
      modifier: activeDexMod,
      modifierParts: [`DEX(${formatSignedModifier(activeDexMod)})`],
    });
  };

  const handleRollNpcRandom = () => {
    const roll = Math.floor(Math.random() * 20) + 1;
    setNpcInit(String(roll));
  };

  const handleAddNpc = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = npcName.trim();
    if (!trimmed) return;
    const parsedInit = parseInt(npcInit, 10);
    const parsedAc = npcAc.trim() ? parseInt(npcAc, 10) : undefined;
    addManualInitiative({
      name: trimmed,
      initiative: Number.isNaN(parsedInit) ? 10 : parsedInit,
      ac: parsedAc !== undefined && !Number.isNaN(parsedAc) ? parsedAc : undefined,
      hpText: npcHp.trim() || undefined,
      avatarUrl: npcAvatarUrl.trim() || undefined,
    });
    setNpcName('');
    setNpcAc('');
    setNpcHp('');
    setNpcAvatarUrl('');
    setShowAddForm(false);
  };

  const handleToggleMapHud = async () => {
    if (!obrState.isAvailable) return;
    if (hudOpen) {
      try {
        sessionStorage.setItem('pokemon5e-hud-dismissed-session', '1');
      } catch {
        // Ignore storage error
      }
      await closeInitiativeHudPopover();
      setHudOpen(false);
    } else {
      try {
        sessionStorage.removeItem('pokemon5e-hud-dismissed-session');
      } catch {
        // Ignore storage error
      }
      const opened = await openInitiativeHudPopover(
        hudPlacement,
        initiativeList.length
      );
      setHudOpen(opened);
    }
  };

  const handleSaveEncounterSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const saved = saveCurrentEncounter(encounterTitleInput);
    if (saved) {
      setSaveNotice(`Disimpan: ${saved.title}`);
      setEncounterTitleInput('');
      setShowSaveForm(false);
    }
  };

  const handleRestoreEncounter = (id: string, title: string) => {
    loadSavedEncounter(id);
    setSaveNotice(`Dimuat: ${title}`);
    if (obrState.isAvailable) {
      try {
        sessionStorage.removeItem('pokemon5e-hud-dismissed-session');
      } catch {
        // Ignore storage error
      }
      const target = savedEncounters.find((item) => item.id === id);
      if (target) {
        void openInitiativeHudPopover(hudPlacement, target.state.entries.length).then(
          (opened) => setHudOpen(opened)
        );
      }
    }
  };

  const handleCommitRename = (id: string) => {
    if (editingEncounterTitle.trim()) {
      renameSavedEncounter(id, editingEncounterTitle);
    }
    setEditingEncounterId(null);
    setEditingEncounterTitle('');
  };

  const handleCycleHudPlacement = async () => {
    const nextPlacement: HudPlacement =
      hudPlacement === 'right-of-tabs' ? 'below-tabs' : 'right-of-tabs';
    setHudPlacement(nextPlacement);
    if (hudOpen && obrState.isAvailable) {
      await openInitiativeHudPopover(nextPlacement, initiativeList.length);
    }
  };

  const resolveLiveEntry = (
    entry: InitiativeEntry
  ): InitiativeEntry => {
    const isLocalOwner =
      !entry.isNpc &&
      (entry.ownerId === obrState.playerId || entry.ownerId === 'local-player');

    if (isLocalOwner) {
      if (entry.characterId === 'trainer') {
        return {
          ...entry,
          hpText: `${party.trainer.hpCurrent}/${party.trainer.hpMax}`,
          ac: party.trainer.ac,
          avatarUrl: party.trainer.avatarUrl || entry.avatarUrl,
        };
      }
      const mon = party.pokemon.find((p) => p.id === entry.characterId);
      if (mon) {
        return {
          ...entry,
          hpText: `${mon.hpCurrent}/${mon.hpMax}`,
          ac: mon.ac,
          statusCondition: mon.statusCondition,
          avatarUrl:
            mon.avatarUrl || entry.avatarUrl || getPokemonArtworkUrl(mon.species),
        };
      }
    }

    if (!entry.avatarUrl && entry.characterId !== 'trainer') {
      const cleanedName = entry.characterName
        .replace(/^wild\s+/i, '')
        .replace(/\s+#?\d+$/, '')
        .trim();
      return {
        ...entry,
        avatarUrl: cleanedName ? getPokemonArtworkUrl(cleanedName) : undefined,
      };
    }

    return entry;
  };

  const liveEntries = initiativeList.map(resolveLiveEntry);
  const activeTurnEntry = liveEntries[initiativeTurnIndex];
  const activeTurnId = activeTurnEntry?.id ?? null;
  const formattedRound = String(initiativeRound).padStart(2, '0');
  const isOwnerOfActive = Boolean(
    activeTurnEntry &&
      (activeTurnEntry.ownerId === obrState.playerId ||
        activeTurnEntry.ownerId === 'local-player' ||
        !obrState.isAvailable)
  );
  const canEndCurrentTurn = Boolean(
    activeTurnEntry && (obrState.role === 'GM' || isOwnerOfActive)
  );

  useEffect(() => {
    if (liveEntries.length === 0) return;

    const rafId = window.requestAnimationFrame(() => {
      const tableScroll = tableScrollRef.current;
      if (!tableScroll) return;

      const candidates = tableScroll.querySelectorAll<HTMLElement>(
        `[data-initiative-item-index="${initiativeTurnIndex}"]`
      );
      const activeEl = Array.from(candidates).find(
        (el) => el.getClientRects().length > 0
      );
      if (!activeEl) return;

      const containerRect = tableScroll.getBoundingClientRect();
      const elRect = activeEl.getBoundingClientRect();

      if (tableScroll.scrollHeight > tableScroll.clientHeight) {
        const stickyHeader = tableScroll.querySelector<HTMLElement>('thead');
        const headerHeight =
          stickyHeader && stickyHeader.getClientRects().length > 0
            ? stickyHeader.getBoundingClientRect().height
            : 0;
        const visibleHeight = Math.max(0, tableScroll.clientHeight - headerHeight);
        const targetScrollTop =
          tableScroll.scrollTop +
          (elRect.top - containerRect.top - headerHeight) -
          (visibleHeight - elRect.height) / 2;

        tableScroll.scrollTo({
          top: Math.max(0, targetScrollTop),
          behavior: 'smooth',
        });
      }

      const mainEl = mainScrollRef.current;
      if (mainEl && mainEl.scrollHeight > mainEl.clientHeight) {
        const mainRect = mainEl.getBoundingClientRect();
        const isContainerOverflowing =
          tableScroll.scrollHeight > tableScroll.clientHeight;
        const checkRect = isContainerOverflowing ? containerRect : elRect;
        const isOutOfView =
          checkRect.top < mainRect.top + 8 ||
          checkRect.bottom > mainRect.bottom - 8;

        if (isOutOfView) {
          const targetMainTop =
            mainEl.scrollTop +
            (elRect.top - mainRect.top) -
            (mainEl.clientHeight - elRect.height) / 2;
          mainEl.scrollTo({
            top: Math.max(0, targetMainTop),
            behavior: 'smooth',
          });
        }
      }
    });

    return () => window.cancelAnimationFrame(rafId);
  }, [initiativeTurnIndex, activeTurnId, liveEntries.length]);

  return (
    <main
      ref={mainScrollRef}
      className="flex-1 min-w-0 w-full overflow-y-auto overflow-x-hidden p-3 sm:p-4 lg:p-6 pb-20 lg:pb-6 space-y-4 gba-canvas-bg"
    >
      {/* Header, Round Tracker & Turn Controls */}
      <section className="gba-panel p-3.5 sm:p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div>
            <h1 className="font-display text-base sm:text-lg font-bold text-[#231B15]">
              Initiative &amp; Round Tracker
            </h1>
            <p className="text-xs text-[#6D5848] mt-0.5">
              Tersimpan otomatis di browser &amp; Owlbear Room (aman saat refresh){saveNotice ? ` · ${saveNotice}` : '.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {obrState.isAvailable && (
              <div className="inline-flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => void handleToggleMapHud()}
                  title="Tampilkan / Sembunyikan Initiative HUD di kanan tab extension Owlbear"
                  className={`gba-btn inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold cursor-pointer whitespace-nowrap ${
                    hudOpen
                      ? 'bg-[#15803D] hover:bg-[#166534] border-[#14532D] text-white'
                      : 'bg-[#FFFDF9] hover:bg-[#EFE5D6] text-[#231B15]'
                  }`}
                >
                  <PanelTop className="w-3.5 h-3.5" />
                  <span>{hudOpen ? 'HUD Aktif' : 'Map HUD'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleCycleHudPlacement()}
                  title={
                    hudPlacement === 'right-of-tabs'
                      ? 'Posisi HUD: Kanan Tab (klik untuk pindah ke bawah tab)'
                      : 'Posisi HUD: Bawah Tab (klik untuk pindah ke kanan tab)'
                  }
                  className="gba-btn inline-flex items-center gap-1 px-2 py-1.5 text-[11px] font-medium bg-[#F7F1E4] hover:bg-[#EFE5D6] text-[#6D5848] cursor-pointer whitespace-nowrap"
                >
                  <ArrowLeftRight className="w-3 h-3" />
                  <span>{hudPlacement === 'right-of-tabs' ? 'Kanan' : 'Bawah'}</span>
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={handleRollActiveInitiative}
              className="gba-btn inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-[#231B15] bg-[#FFFDF9] hover:bg-[#EFE5D6] cursor-pointer"
              title={`Roll Initiative for ${activeChar.name}`}
            >
              <Dices className="w-3.5 h-3.5 text-[#C62828]" />
              <span className="max-w-[105px] truncate">{activeChar.name}</span>
              <span className="font-mono text-[11px] font-bold text-[#B45309]">
                {formatSignedModifier(activeDexMod)}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setShowAddForm((prev) => !prev)}
              className={`gba-btn inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold cursor-pointer ${
                showAddForm
                  ? 'bg-[#C62828] border-[#991B1B] text-white'
                  : 'bg-[#FFFDF9] hover:bg-[#EFE5D6] text-[#231B15]'
              }`}
            >
              <Plus className="w-3.5 h-3.5" />
              <span>NPC</span>
            </button>

            {initiativeList.length > 0 && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setShowSaveForm((prev) => !prev);
                    setShowAddForm(false);
                  }}
                  title="Simpan snapshot encounter saat ini ke riwayat"
                  className={`gba-btn inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold cursor-pointer whitespace-nowrap ${
                    showSaveForm
                      ? 'bg-[#15803D] border-[#14532D] text-white'
                      : 'bg-[#FFFDF9] hover:bg-[#EFE5D6] text-[#231B15]'
                  }`}
                >
                  <BookmarkPlus
                    className={`w-3.5 h-3.5 ${
                      showSaveForm ? 'text-white' : 'text-[#15803D]'
                    }`}
                  />
                  <span>Simpan</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    clearInitiative();
                    setSaveNotice('Pertempuran diarsipkan ke Riwayat Encounter');
                  }}
                  title="Arsipkan & bersihkan arena initiative"
                  className="gba-btn inline-flex items-center gap-1 px-2 py-1.5 text-xs font-medium text-[#6D5848] hover:text-[#B91C1C] bg-[#FFFDF9] hover:bg-rose-50 hover:border-rose-300 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </>
            )}
          </div>
        </div>

        {/* Dedicated Round & Active Turn HUD */}
        <div className="gba-well p-2.5 flex flex-wrap items-center justify-between gap-2.5">
          {/* Round Counter Controls */}
          <div className="flex items-center gap-2">
            <div className="flex items-center gap-2 bg-[#FFFDF9] border border-[#D5C2AE] rounded px-2.5 py-1">
              <span className="font-display text-[10px] font-bold uppercase tracking-wider text-[#6D5848]">
                Round
              </span>
              <span
                className="font-mono tabular-nums text-sm sm:text-base font-bold text-[#92400E] bg-[#FEF3C7] border border-[#D97706]/50 rounded px-2 py-0.5 leading-none"
                aria-live="polite"
              >
                {formattedRound}
              </span>
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setInitiativeRound(initiativeRound - 1)}
                disabled={initiativeRound <= 1}
                title="Decrease Round"
                aria-label="Decrease Round"
                className="gba-btn inline-flex items-center justify-center w-7 h-7 bg-[#FFFDF9] hover:bg-[#EFE5D6] disabled:opacity-40 disabled:cursor-not-allowed text-[#231B15] cursor-pointer"
              >
                <Minus className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setInitiativeRound(initiativeRound + 1)}
                title="Increase Round"
                aria-label="Increase Round"
                className="gba-btn inline-flex items-center justify-center w-7 h-7 bg-[#FFFDF9] hover:bg-[#EFE5D6] text-[#231B15] cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={resetInitiativeRound}
                disabled={initiativeRound === 1 && initiativeTurnIndex === 0}
                title="Reset to Round 1, Turn 1"
                className="gba-btn inline-flex items-center gap-1 px-2 h-7 text-[11px] font-mono text-[#4B3B2E] hover:text-[#231B15] bg-[#FFFDF9] hover:bg-[#EFE5D6] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                <span>R1</span>
              </button>
            </div>
          </div>

          {/* Active Turn Status & Turn Stepper */}
          <div className="flex flex-wrap items-center gap-2 ml-auto">
            {activeTurnEntry ? (
              <div className="text-xs text-right mr-1">
                <div className="font-mono tabular-nums text-[10px] text-[#6D5848]">
                  Turn {initiativeTurnIndex + 1}/{initiativeList.length}
                </div>
                <div className="font-display text-xs font-bold text-[#92400E] truncate max-w-[165px]">
                  ▶ {activeTurnEntry.characterName}
                </div>
              </div>
            ) : (
              <span className="text-xs text-[#6D5848]">
                Belum ada combatant di arena
              </span>
            )}

            {initiativeList.length > 0 && (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={prevInitiativeTurn}
                  title="Previous Turn"
                  aria-label="Previous Turn"
                  className="gba-btn inline-flex items-center justify-center p-1.5 text-[#231B15] bg-[#FFFDF9] hover:bg-[#EFE5D6] cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={endCurrentTurn}
                  disabled={!canEndCurrentTurn}
                  title={
                    canEndCurrentTurn
                      ? 'Selesaikan action & tandai DONE, lalu lanjut giliran'
                      : `Menunggu ${activeTurnEntry?.playerName || 'player'} menyelesaikan giliran`
                  }
                  className="gba-btn inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-bold text-white bg-[#C62828] hover:bg-[#B71C1C] border-[#991B1B] disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>End Turn</span>
                </button>
                <button
                  type="button"
                  onClick={nextInitiativeTurn}
                  className="gba-btn inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-bold text-[#92400E] bg-[#FEF3C7] hover:bg-[#FDE68A] border-[#D97706]/60 cursor-pointer whitespace-nowrap"
                >
                  <span>Next</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Active Turn Status Reminder */}
        {activeTurnEntry && isStatusConditionActive(activeTurnEntry.statusCondition) && (() => {
          const activeStatus = getStatusConditionMeta(activeTurnEntry.statusCondition);
          return (
            <div
              className={`px-3 py-2 rounded border text-xs flex flex-wrap items-center justify-between gap-2 ${activeStatus.badgeBg} ${activeStatus.badgeText} ${activeStatus.badgeBorder}`}
            >
              <div className="leading-snug">
                <span className="font-mono text-[10px] font-bold uppercase mr-1.5 px-1.5 py-0.5 rounded bg-white/75 border border-current/25">
                  {activeStatus.shortCode}
                </span>
                <strong className="font-bold">{activeTurnEntry.characterName}</strong>{' '}
                is <strong className="font-bold">{activeStatus.label}</strong>:{' '}
                <span>{activeStatus.ruleSummary}</span>
              </div>
            </div>
          );
        })()}

        {/* Collapsible Add NPC / Wild Pokémon Form */}
        {showAddForm && (
          <form
            onSubmit={handleAddNpc}
            className="pt-3 border-t border-[#E6DAC8] grid grid-cols-12 gap-2 items-end"
          >
            <div className="col-span-12 sm:col-span-4">
              <label className="block text-xs font-medium text-[#4B3B2E] mb-1">
                NPC / Wild Pokémon
              </label>
              <input
                type="text"
                required
                value={npcName}
                onChange={(e) => setNpcName(e.target.value)}
                placeholder="e.g. Wild Scyther"
                className="gba-well w-full px-2.5 py-1.5 text-xs text-[#231B15] placeholder:text-[#8C7664] focus:outline-none"
              />
            </div>

            <div className="col-span-4 sm:col-span-2">
              <label className="block text-xs font-medium text-[#4B3B2E] mb-1">Init</label>
              <div className="flex items-center gap-1">
                <input
                  type="number"
                  value={npcInit}
                  onChange={(e) => setNpcInit(e.target.value)}
                  className="gba-well w-full px-2 py-1.5 text-xs font-mono tabular-nums text-[#231B15] text-right"
                />
                <button
                  type="button"
                  onClick={handleRollNpcRandom}
                  title="Roll 1d20"
                  className="gba-btn p-1.5 bg-[#FFFDF9] hover:bg-[#EFE5D6] text-[#B45309] cursor-pointer shrink-0"
                >
                  <Dices className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div className="col-span-4 sm:col-span-2">
              <label className="block text-xs font-medium text-[#4B3B2E] mb-1">AC</label>
              <input
                type="number"
                value={npcAc}
                onChange={(e) => setNpcAc(e.target.value)}
                placeholder="14"
                className="gba-well w-full px-2 py-1.5 text-xs font-mono tabular-nums text-[#231B15] placeholder:text-[#8C7664] text-right"
              />
            </div>

            <div className="col-span-4 sm:col-span-4 flex items-end gap-1.5">
              <div className="flex-1">
                <label className="block text-xs font-medium text-[#4B3B2E] mb-1">HP</label>
                <input
                  type="text"
                  value={npcHp}
                  onChange={(e) => setNpcHp(e.target.value)}
                  placeholder="45/45"
                  className="gba-well w-full px-2 py-1.5 text-xs font-mono tabular-nums text-[#231B15] placeholder:text-[#8C7664] text-right"
                />
              </div>
              <button
                type="submit"
                className="gba-btn px-3 py-1.5 text-xs font-semibold text-white bg-[#C62828] hover:bg-[#B71C1C] border-[#991B1B] cursor-pointer shrink-0"
              >
                Add
              </button>
            </div>

            <div className="col-span-12">
              <label className="block text-[11px] text-[#6D5848] mb-1">
                Portrait URL (opsional — otomatis mencari artwork Pokémon jika nama cocok)
              </label>
              <input
                type="url"
                value={npcAvatarUrl}
                onChange={(e) => setNpcAvatarUrl(e.target.value)}
                placeholder="https://..."
                className="gba-well w-full px-2.5 py-1 text-xs text-[#231B15] placeholder:text-[#8C7664] focus:outline-none"
              />
            </div>
          </form>
        )}

        {/* Collapsible Save Encounter Snapshot Form */}
        {showSaveForm && initiativeList.length > 0 && (
          <form
            onSubmit={handleSaveEncounterSubmit}
            className="pt-3 border-t border-[#E6DAC8] flex flex-wrap sm:flex-nowrap items-end gap-2"
          >
            <div className="flex-1 min-w-[180px]">
              <label className="block text-xs font-medium text-[#4B3B2E] mb-1">
                Nama Encounter (opsional)
              </label>
              <input
                type="text"
                value={encounterTitleInput}
                onChange={(e) => setEncounterTitleInput(e.target.value)}
                placeholder={`Contoh: Gym Battle · Round ${formattedRound}`}
                className="gba-well w-full px-2.5 py-1.5 text-xs text-[#231B15] placeholder:text-[#8C7664] focus:outline-none"
              />
            </div>
            <button
              type="submit"
              className="gba-btn px-3 py-1.5 text-xs font-semibold text-white bg-[#15803D] hover:bg-[#166534] border-[#14532D] cursor-pointer whitespace-nowrap shrink-0"
            >
              Simpan Snapshot
            </button>
          </form>
        )}
      </section>

      {/* Slanted Turn Order Portrait Strip (matches Map HUD preview) */}
      {liveEntries.length > 0 && (
        <section className="space-y-1.5">
          <div className="flex items-center justify-between px-0.5">
            <span className="font-display text-[10px] font-bold uppercase tracking-wider text-[#6D5848]">
              Visual Turn Strip (Portrait &amp; DONE Tracker)
            </span>
            <span className="text-[11px] text-[#6D5848]">
              Klik <strong className="text-[#231B15]">End Turn</strong> setelah action selesai
            </span>
          </div>
          <InitiativeTurnStrip
            entries={liveEntries}
            turnIndex={initiativeTurnIndex}
            round={initiativeRound}
            currentPlayerId={obrState.playerId}
            playerRole={obrState.role}
            isObrConnected={obrState.isAvailable}
            onEndTurn={endCurrentTurn}
            onSelectTurn={setInitiativeTurnIndex}
            onPrevTurn={prevInitiativeTurn}
            onNextTurn={nextInitiativeTurn}
          />
        </section>
      )}

      {/* Initiative Table */}
      {liveEntries.length === 0 ? (
        <section className="gba-panel p-8 text-center flex flex-col items-center justify-center space-y-3">
          <PokeballIcon variant="great" className="w-10 h-10" />
          <div className="space-y-1 max-w-sm">
            <h2 className="font-display text-sm font-bold text-[#231B15]">
              Belum ada roll Initiative
            </h2>
            <p className="text-xs text-[#6D5848] leading-relaxed">
              Setiap player yang menekan tombol Initiative pada Trainer atau Pokémon
              akan otomatis masuk, membawa foto sheet dari poke5e.app, dan diurutkan
              dari skor tertinggi ke terendah.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
            <button
              type="button"
              onClick={handleRollActiveInitiative}
              className="gba-btn inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#C62828] hover:bg-[#B71C1C] border-[#991B1B] cursor-pointer"
            >
              <Dices className="w-3.5 h-3.5" />
              <span>
                Roll {activeChar.name} ({formatSignedModifier(activeDexMod)})
              </span>
            </button>
            <button
              type="button"
              onClick={() => setShowAddForm(true)}
              className="gba-btn inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#231B15] bg-[#FFFDF9] hover:bg-[#EFE5D6] cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Tambah NPC / Wild Pokémon</span>
            </button>
          </div>
        </section>
      ) : (
        <section className="gba-panel overflow-hidden">
          <div
            ref={tableScrollRef}
            className="max-h-[50vh] min-h-0 overflow-y-auto overflow-x-auto"
          >
            {/* Mobile Vertical Card Stack (< md) */}
            <div className="md:hidden divide-y divide-[#E6DAC8]">
              {liveEntries.map((entry, idx) => {
                const isTurn = idx === initiativeTurnIndex;
                const isDone = Boolean(entry.hasActed) && !isTurn;
                const statusId = normalizeStatusCondition(entry.statusCondition);
                const statusMeta = getStatusConditionMeta(entry.statusCondition);
                const hasStatus = isStatusConditionActive(entry.statusCondition);
                const canEditStatus =
                  obrState.role === 'GM' ||
                  !obrState.isAvailable ||
                  entry.ownerId === obrState.playerId ||
                  entry.ownerId === 'local-player';

                return (
                  <div
                    key={entry.id}
                    data-initiative-item-index={idx}
                    className={`p-3 space-y-2.5 transition-colors ${
                    isTurn
                      ? 'bg-[#FEF9E7]'
                      : isDone
                        ? 'bg-[#F5EFE2] opacity-80'
                        : 'bg-[#FFFDF9]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2.5">
                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                      <button
                        type="button"
                        onClick={() => setInitiativeTurnIndex(idx)}
                        title={isTurn ? 'Active Turn' : 'Set as Active Turn'}
                        className={`gba-btn inline-flex items-center justify-center w-9 h-9 text-xs font-mono tabular-nums shrink-0 cursor-pointer ${
                          isTurn
                            ? 'bg-[#FEF3C7] border-[#D97706] text-[#92400E] font-bold'
                            : 'bg-[#F7F1E4] text-[#6D5848] hover:text-[#231B15]'
                        }`}
                      >
                        {isTurn ? (
                          <PixelCursor className="w-3 h-3 text-[#92400E]" />
                        ) : (
                          idx + 1
                        )}
                      </button>

                      <TablePortrait
                        src={entry.avatarUrl}
                        name={entry.characterName}
                        isTrainer={entry.characterId === 'trainer'}
                      />

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                          {entry.visibility === 'hidden' && (
                            <Lock
                              className="w-3 h-3 text-[#6B21A8] shrink-0"
                              aria-label="Hidden GM Roll"
                            />
                          )}
                          <span
                            className={`font-display text-sm font-bold truncate ${
                              isTurn ? 'text-[#92400E]' : 'text-[#231B15]'
                            }`}
                          >
                            {entry.characterName}
                          </span>
                          {hasStatus && (
                            <span
                              title={statusMeta.ruleSummary}
                              className={`px-1.5 py-0.5 rounded border font-mono text-[10px] font-bold leading-none shrink-0 ${statusMeta.badgeBg} ${statusMeta.badgeText} ${statusMeta.badgeBorder}`}
                            >
                              {statusMeta.shortCode}
                            </span>
                          )}
                          {isDone && (
                            <span className="text-[11px] font-mono font-bold text-[#15803D] shrink-0">
                              · DONE
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-[#4B3B2E] truncate mt-0.5">
                          <span>{entry.playerName}</span>
                          {entry.breakdown && (
                            <span className="text-[#6D5848]"> · {entry.breakdown}</span>
                          )}
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => removeInitiativeEntry(entry.id)}
                      aria-label={`Remove ${entry.characterName} from initiative`}
                      className="w-9 h-9 inline-flex items-center justify-center text-[#8C7664] hover:text-[#B91C1C] shrink-0 cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#EFE5D6]">
                    <div className="flex items-center gap-2 font-mono tabular-nums text-xs">
                      {entry.hpText ? (
                        <span className="text-[#15803D] font-semibold">
                          {entry.hpText} HP
                        </span>
                      ) : (
                        <span className="text-[#8C7664]">HP —</span>
                      )}
                      {entry.ac !== undefined && (
                        <span className="text-[#4B3B2E]">· AC {entry.ac}</span>
                      )}
                      {entry.characterId !== 'trainer' && canEditStatus && (
                        <select
                          aria-label={`Status condition for ${entry.characterName}`}
                          value={statusId}
                          onChange={(e) =>
                            updateInitiativeStatus(entry.id, e.target.value)
                          }
                          className={`ml-1 rounded border px-1.5 py-1 text-[11px] font-sans font-medium cursor-pointer focus:outline-none ${
                            hasStatus
                              ? `${statusMeta.badgeBg} ${statusMeta.badgeText} ${statusMeta.badgeBorder}`
                              : 'bg-[#FFFDF9] border-[#D5C2AE] text-[#4B3B2E]'
                          }`}
                        >
                          {STATUS_CONDITIONS.map((st) => (
                            <option
                              key={st.id}
                              value={st.id}
                              className="bg-[#FFFDF9] text-[#231B15]"
                            >
                              {st.id === 'Healthy' ? 'No Status' : st.label}
                            </option>
                          ))}
                        </select>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0 ml-auto">
                      <span className="text-[11px] text-[#6D5848] mr-0.5">Init</span>
                      <button
                        type="button"
                        onClick={() =>
                          updateInitiativeScore(entry.id, entry.initiative - 1)
                        }
                        aria-label={`Decrease initiative for ${entry.characterName}`}
                        className="gba-btn w-9 h-9 bg-[#F7F1E4] hover:bg-[#EFE5D6] text-[#231B15] inline-flex items-center justify-center cursor-pointer"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <span
                        className={`min-w-[28px] text-center font-mono tabular-nums text-sm font-bold ${
                          isTurn ? 'text-[#92400E]' : 'text-[#231B15]'
                        }`}
                      >
                        {entry.initiative}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          updateInitiativeScore(entry.id, entry.initiative + 1)
                        }
                        aria-label={`Increase initiative for ${entry.characterName}`}
                        className="gba-btn w-9 h-9 bg-[#F7F1E4] hover:bg-[#EFE5D6] text-[#231B15] inline-flex items-center justify-center cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Desktop & Tablet Table (md+) */}
          <div className="hidden md:block">
            <table className="w-full border-collapse text-left">
              <thead className="sticky top-0 z-10 bg-[#F4ECE0] shadow-[0_1px_0_#D5C2AE]">
                <tr className="border-b border-[#D5C2AE] bg-[#F4ECE0] font-display text-[10px] font-bold uppercase tracking-wider text-[#6D5848]">
                  <th className="py-2.5 pl-3 pr-2 w-10 text-center">Turn</th>
                  <th className="py-2.5 px-2">Player &amp; Combatant</th>
                  <th className="py-2.5 px-2 text-center whitespace-nowrap">Status</th>
                  <th className="py-2.5 px-2 text-right whitespace-nowrap">AC / HP</th>
                  <th className="py-2.5 px-2 text-right whitespace-nowrap">Init</th>
                  <th className="py-2.5 pl-1 pr-3 w-8 text-right">
                    <span className="sr-only">Remove</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E6DAC8]">
                {liveEntries.map((entry, idx) => {
                  const isTurn = idx === initiativeTurnIndex;
                  const isDone = Boolean(entry.hasActed) && !isTurn;
                  const statusId = normalizeStatusCondition(entry.statusCondition);
                  const statusMeta = getStatusConditionMeta(entry.statusCondition);
                  const hasStatus = isStatusConditionActive(entry.statusCondition);
                  const canEditStatus =
                    obrState.role === 'GM' ||
                    !obrState.isAvailable ||
                    entry.ownerId === obrState.playerId ||
                    entry.ownerId === 'local-player';

                  return (
                    <tr
                      key={entry.id}
                      data-initiative-item-index={idx}
                      className={`transition-colors ${
                        isTurn
                          ? 'bg-[#FEF9E7]'
                          : isDone
                            ? 'bg-[#F5EFE2] opacity-80'
                            : 'bg-[#FFFDF9] hover:bg-[#FBF7EE]'
                      }`}
                    >
                      {/* Turn Marker / Rank */}
                      <td className="py-2.5 pl-3 pr-2 text-center align-middle">
                        <button
                          type="button"
                          onClick={() => setInitiativeTurnIndex(idx)}
                          title={isTurn ? 'Active Turn' : 'Set as Active Turn'}
                          className={`gba-btn inline-flex items-center justify-center w-6 h-6 text-[11px] font-mono tabular-nums cursor-pointer ${
                            isTurn
                              ? 'bg-[#FEF3C7] border-[#D97706] text-[#92400E] font-bold'
                              : 'bg-[#F7F1E4] text-[#6D5848] hover:text-[#231B15]'
                          }`}
                        >
                          {isTurn ? (
                            <PixelCursor className="w-2.5 h-2.5 text-[#92400E]" />
                          ) : (
                            idx + 1
                          )}
                        </button>
                      </td>

                      {/* Combatant & Player + Portrait */}
                      <td className="py-2.5 px-2 align-middle min-w-[165px]">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <TablePortrait
                            src={entry.avatarUrl}
                            name={entry.characterName}
                            isTrainer={entry.characterId === 'trainer'}
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5 min-w-0">
                              {entry.visibility === 'hidden' && (
                                <Lock
                                  className="w-3 h-3 text-[#6B21A8] shrink-0"
                                  aria-label="Hidden GM Roll"
                                />
                              )}
                              <span
                                className={`font-display text-xs font-bold truncate ${
                                  isTurn ? 'text-[#92400E]' : 'text-[#231B15]'
                                }`}
                              >
                                {entry.characterName}
                              </span>
                              {isDone && (
                                <span className="rounded bg-emerald-50 border border-emerald-400 text-[#15803D] font-mono text-[9px] font-bold px-1 py-0.5 leading-none shrink-0">
                                  DONE
                                </span>
                              )}
                            </div>
                            <div className="text-xs text-[#4B3B2E] truncate mt-0.5">
                              <span>{entry.playerName}</span>
                              <span className="text-[#6D5848]"> · {entry.breakdown}</span>
                            </div>
                          </div>
                        </div>
                      </td>

                      {/* Status Condition Badge / Selector */}
                      <td className="py-2.5 px-2 text-center align-middle whitespace-nowrap">
                        {entry.characterId === 'trainer' ? (
                          <span className="text-[#8C7664] text-xs">—</span>
                        ) : canEditStatus ? (
                          <select
                            aria-label={`Status condition for ${entry.characterName}`}
                            title={hasStatus ? statusMeta.ruleSummary : 'Set status condition'}
                            value={statusId}
                            onChange={(e) =>
                              updateInitiativeStatus(entry.id, e.target.value)
                            }
                            className={`rounded border px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase cursor-pointer focus:outline-none ${
                              hasStatus
                                ? `${statusMeta.badgeBg} ${statusMeta.badgeText} ${statusMeta.badgeBorder}`
                                : 'bg-[#FFFDF9] border-[#D5C2AE] text-[#6D5848] hover:text-[#231B15]'
                            }`}
                          >
                            {STATUS_CONDITIONS.map((st) => (
                              <option
                                key={st.id}
                                value={st.id}
                                className="bg-[#FFFDF9] text-[#231B15] font-sans normal-case"
                              >
                                {st.id === 'Healthy' ? '— Healthy' : `${st.shortCode} · ${st.label}`}
                              </option>
                            ))}
                          </select>
                        ) : hasStatus ? (
                          <span
                            title={statusMeta.ruleSummary}
                            className={`inline-flex items-center px-1.5 py-0.5 rounded border font-mono text-[10px] font-bold leading-none ${statusMeta.badgeBg} ${statusMeta.badgeText} ${statusMeta.badgeBorder}`}
                          >
                            {statusMeta.shortCode}
                          </span>
                        ) : (
                          <span className="text-[#8C7664] text-xs">—</span>
                        )}
                      </td>

                      {/* AC / HP */}
                      <td className="py-2.5 px-2 text-right align-middle font-mono tabular-nums text-[11px] text-[#231B15] whitespace-nowrap">
                        {entry.hpText || entry.ac !== undefined ? (
                          <div className="inline-flex flex-col items-end leading-tight">
                            {entry.hpText && (
                              <span className="text-[#15803D] font-semibold">{entry.hpText} HP</span>
                            )}
                            {entry.ac !== undefined && (
                              <span className="text-[10px] text-[#6D5848]">
                                AC {entry.ac}
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="text-[#8C7664]">—</span>
                        )}
                      </td>

                      {/* Initiative Score with +/- tie-break adjuster */}
                      <td className="py-2.5 px-2 text-right align-middle whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() =>
                              updateInitiativeScore(entry.id, entry.initiative - 1)
                            }
                            aria-label={`Decrease initiative for ${entry.characterName}`}
                            className="gba-btn w-5 h-5 bg-[#F7F1E4] hover:bg-[#EFE5D6] text-[#231B15] text-xs leading-none cursor-pointer"
                          >
                            -
                          </button>
                          <span
                            className={`w-7 text-center font-mono tabular-nums text-xs font-bold ${
                              isTurn ? 'text-[#92400E]' : 'text-[#231B15]'
                            }`}
                          >
                            {entry.initiative}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              updateInitiativeScore(entry.id, entry.initiative + 1)
                            }
                            aria-label={`Increase initiative for ${entry.characterName}`}
                            className="gba-btn w-5 h-5 bg-[#F7F1E4] hover:bg-[#EFE5D6] text-[#231B15] text-xs leading-none cursor-pointer"
                          >
                            +
                          </button>
                        </div>
                      </td>

                      {/* Remove */}
                      <td className="py-2.5 pl-1 pr-3 text-right align-middle">
                        <button
                          type="button"
                          onClick={() => removeInitiativeEntry(entry.id)}
                          aria-label={`Remove ${entry.characterName} from initiative`}
                          className="p-1 text-[#8C7664] hover:text-[#B91C1C] cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          </div>
        </section>
      )}

      {/* Saved Encounters History (Auto-archived on Clear + Manual Snapshots) */}
      <section className="gba-panel p-3.5 sm:p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <History className="w-4 h-4 text-[#B45309] shrink-0" />
            <h2 className="font-display text-sm font-bold text-[#231B15]">
              Riwayat Encounter ({savedEncounters.length})
            </h2>
          </div>
          <span className="text-[11px] text-[#6D5848]">
            Arsip otomatis saat Clear atau simpan snapshot kapan saja
          </span>
        </div>

        {savedEncounters.length === 0 ? (
          <div className="gba-well p-3 text-xs text-[#6D5848]">
            Belum ada riwayat encounter tersimpan. Tekan <strong className="text-[#231B15]">Simpan</strong> saat combat berjalan, atau arsip akan dibuat otomatis saat menekan tombol Clear.
          </div>
        ) : (
          <div className="rounded-lg divide-y divide-[#E6DAC8] border border-[#D5C2AE] bg-[#FFFDF9] overflow-hidden">
            {savedEncounters.map((enc) => {
              const isRenaming = editingEncounterId === enc.id;
              const roundLabel = `R${String(Math.max(1, enc.state.round)).padStart(2, '0')}`;
              const timeLabel = new Date(enc.updatedAt).toLocaleTimeString([], {
                hour: '2-digit',
                minute: '2-digit',
              });

              return (
                <div
                  key={enc.id}
                  className="p-2.5 sm:p-3 flex flex-wrap sm:flex-nowrap items-center justify-between gap-2.5 bg-[#FFFDF9] hover:bg-[#FBF7EE] transition-colors"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    {isRenaming ? (
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          value={editingEncounterTitle}
                          onChange={(e) => setEditingEncounterTitle(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              handleCommitRename(enc.id);
                            } else if (e.key === 'Escape') {
                              setEditingEncounterId(null);
                            }
                          }}
                          className="gba-well flex-1 min-w-0 px-2 py-1 text-xs text-[#231B15] focus:outline-none"
                          autoFocus
                        />
                        <button
                          type="button"
                          onClick={() => handleCommitRename(enc.id)}
                          aria-label="Simpan nama encounter"
                          className="gba-btn p-1.5 bg-[#15803D] hover:bg-[#166534] border-[#14532D] text-white cursor-pointer"
                        >
                          <Check className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingEncounterId(null)}
                          aria-label="Batal ubah nama"
                          className="gba-btn p-1.5 bg-[#FFFDF9] hover:bg-[#EFE5D6] text-[#6D5848] cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ) : (
                      <div className="font-display text-xs font-bold text-[#231B15] truncate">
                        {enc.title}
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[#4B3B2E] font-mono tabular-nums">
                      <span className="text-[#92400E] font-bold">{roundLabel}</span>
                      <span aria-hidden="true">·</span>
                      <span>{enc.state.entries.length} combatant</span>
                      <span aria-hidden="true">·</span>
                      <span className="text-[#6D5848]">
                        {enc.autoArchived ? 'Auto-arsip' : 'Snapshot'} · {timeLabel}
                      </span>
                    </div>
                  </div>

                  {/* Mini participant portraits */}
                  <div className="hidden md:flex items-center -space-x-1 shrink-0">
                    {enc.state.entries.slice(0, 4).map((member) => (
                      <TablePortrait
                        key={member.id}
                        src={member.avatarUrl}
                        name={member.characterName}
                        isTrainer={member.characterId === 'trainer'}
                      />
                    ))}
                  </div>

                  <div className="flex items-center justify-end gap-1.5 w-full sm:w-auto shrink-0">
                    <button
                      type="button"
                      onClick={() => handleRestoreEncounter(enc.id, enc.title)}
                      className="gba-btn flex-1 sm:flex-initial inline-flex items-center justify-center gap-1 px-3 min-h-[40px] sm:min-h-[32px] text-xs font-semibold text-[#92400E] bg-[#FEF3C7] hover:bg-[#FDE68A] border-[#D97706]/50 cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <Play className="w-3 h-3" />
                      <span>Muat</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingEncounterId(enc.id);
                        setEditingEncounterTitle(enc.title);
                      }}
                      title="Ubah nama encounter"
                      aria-label={`Ubah nama ${enc.title}`}
                      className="gba-btn w-10 h-10 sm:w-8 sm:h-8 inline-flex items-center justify-center bg-[#FFFDF9] hover:bg-[#EFE5D6] text-[#6D5848] hover:text-[#231B15] cursor-pointer"
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteSavedEncounter(enc.id)}
                      title="Hapus encounter dari riwayat"
                      aria-label={`Hapus ${enc.title}`}
                      className="gba-btn w-10 h-10 sm:w-8 sm:h-8 inline-flex items-center justify-center bg-[#FFFDF9] hover:bg-rose-50 hover:border-rose-300 text-[#6D5848] hover:text-[#B91C1C] cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </main>
  );
}
