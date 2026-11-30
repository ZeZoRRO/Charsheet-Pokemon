import {
  ArrowLeftRight,
  BookmarkPlus,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Dices,
  Edit2,
  History,
  Lock,
  Minus,
  PanelTop,
  Play,
  Plus,
  RotateCcw,
  Shield,
  Trash2,
  User,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { selectActiveCharacter, useCharacterStore } from '../store/useCharacterStore';
import { InitiativeEntry } from '../types/pokemon5e';
import {
  clearSavedHudPosition,
  closeInitiativeHudPopover,
  HudPlacement,
  isInitiativeHudOpen,
  openInitiativeHudPopover,
} from '../utils/obrBridge';
import {
  STATUS_CONDITIONS,
  buildDeployedPokemonSummaries,
  formatSignedModifier,
  getAbilityModifier,
  getPokemonArtworkUrl,
  getProficiencyBonus,
  getStatusConditionMeta,
  isStatusConditionActive,
  normalizeStatusCondition,
} from '../utils/pokemon5eRules';
import { InitiativeTurnStrip } from './InitiativeTurnStrip';
import { PixelCursor, PokeballIcon } from './PokemonAccessories';

interface InitiativeTableProps {
  onSelectPokemonSheet?: (pokemonId: string) => void;
}

function parseHpRatio(
  hpText?: string
): { current: number; max: number; pct: number } | null {
  if (!hpText) return null;
  const match = hpText.match(/(-?\d+)\s*\/\s*(\d+)/);
  if (!match) return null;
  const current = parseInt(match[1], 10);
  const max = parseInt(match[2], 10);
  if (Number.isNaN(current) || Number.isNaN(max) || max <= 0) return null;
  const pct = Math.max(0, Math.min(100, (current / max) * 100));
  return { current, max, pct };
}

function TablePortrait({
  src,
  name,
  isTrainer,
  isFainted = false,
  size = 'md',
}: {
  src?: string;
  name: string;
  isTrainer: boolean;
  isFainted?: boolean;
  size?: 'sm' | 'md';
}) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  useEffect(() => {
    setFailedSrc(null);
  }, [src]);
  const showImg = Boolean(src) && failedSrc !== src;
  const boxClass = size === 'sm' ? 'w-7 h-7 rounded-md' : 'w-11 h-11 rounded-lg';
  const iconClass = size === 'sm' ? 'w-3.5 h-3.5' : 'w-5 h-5';

  if (showImg && src) {
    return (
      <div
        className={`${boxClass} border border-[#CBB59D] dark:border-[#3E342D] bg-[#F7F1E4] dark:bg-[#26211D] overflow-hidden shrink-0`}
      >
        <img
          src={src}
          alt={name}
          referrerPolicy="no-referrer"
          onError={() => setFailedSrc(src)}
          className={`w-full h-full object-cover object-top select-none transition-opacity ${
            isFainted ? 'grayscale opacity-50' : ''
          }`}
        />
      </div>
    );
  }

  return (
    <div
      className={`${boxClass} border border-[#CBB59D] dark:border-[#3E342D] bg-[#F7F1E4] dark:bg-[#26211D] flex items-center justify-center shrink-0`}
    >
      {isTrainer ? (
        <User className={`${iconClass} text-[#B45309] dark:text-amber-400`} />
      ) : (
        <PokeballIcon
          variant={isFainted ? 'fainted' : 'poke'}
          className={iconClass}
        />
      )}
    </div>
  );
}

export function InitiativeTable({ onSelectPokemonSheet }: InitiativeTableProps) {
  const activeChar = useCharacterStore(selectActiveCharacter);
  const party = useCharacterStore((s) => s.party);
  const obrState = useCharacterStore((s) => s.obrState);
  const initiativeList = useCharacterStore((s) => s.initiativeList);
  const initiativeTurnIndex = useCharacterStore((s) => s.initiativeTurnIndex);
  const initiativeRound = useCharacterStore((s) => s.initiativeRound);

  const performRoll = useCharacterStore((s) => s.performRoll);
  const addManualInitiative = useCharacterStore((s) => s.addManualInitiative);
  const updateInitiativeScore = useCharacterStore((s) => s.updateInitiativeScore);
  const updateInitiativeTempHp = useCharacterStore((s) => s.updateInitiativeTempHp);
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
  const [npcTempHp, setNpcTempHp] = useState('');
  const [npcAvatarUrl, setNpcAvatarUrl] = useState('');

  const [showSaveForm, setShowSaveForm] = useState(false);
  const [encounterTitleInput, setEncounterTitleInput] = useState('');
  const [editingEncounterId, setEditingEncounterId] = useState<string | null>(null);
  const [editingEncounterTitle, setEditingEncounterTitle] = useState('');
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const [showSavedEncounters, setShowSavedEncounters] = useState(false);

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
    const parsedTempHp = npcTempHp.trim() ? parseInt(npcTempHp, 10) : undefined;
    addManualInitiative({
      name: trimmed,
      initiative: Number.isNaN(parsedInit) ? 10 : parsedInit,
      ac: parsedAc !== undefined && !Number.isNaN(parsedAc) ? parsedAc : undefined,
      hpText: npcHp.trim() || undefined,
      tempHp:
        parsedTempHp !== undefined && !Number.isNaN(parsedTempHp)
          ? Math.max(0, parsedTempHp)
          : undefined,
      avatarUrl: npcAvatarUrl.trim() || undefined,
    });
    setNpcName('');
    setNpcAc('');
    setNpcHp('');
    setNpcTempHp('');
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
    clearSavedHudPosition();
    if (hudOpen && obrState.isAvailable) {
      await openInitiativeHudPopover(nextPlacement, initiativeList.length, undefined, null);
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
        const trainerTemp = Math.max(0, Math.floor(party.trainer.tempHp || 0));
        return {
          ...entry,
          hpText: `${party.trainer.hpCurrent}/${party.trainer.hpMax}`,
          tempHp: trainerTemp > 0 ? trainerTemp : undefined,
          ac: party.trainer.ac,
          avatarUrl: party.trainer.avatarUrl || entry.avatarUrl,
          profBonus: getProficiencyBonus(
            party.trainer.level,
            party.trainer.proficiencyOverride
          ),
          deployedPokemon: buildDeployedPokemonSummaries(party.pokemon),
        };
      }
      const mon = party.pokemon.find((p) => p.id === entry.characterId);
      if (mon) {
        const monTemp = Math.max(0, Math.floor(mon.tempHp || 0));
        return {
          ...entry,
          hpText: `${mon.hpCurrent}/${mon.hpMax}`,
          tempHp: monTemp > 0 ? monTemp : undefined,
          ac: mon.ac,
          statusCondition: mon.statusCondition,
          profBonus: getProficiencyBonus(mon.level, mon.proficiencyOverride),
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
  const canControlTurns = obrState.role === 'GM' || !obrState.isAvailable;
  const isOwnerOfActive = Boolean(
    activeTurnEntry &&
      (activeTurnEntry.ownerId === obrState.playerId ||
        activeTurnEntry.ownerId === 'local-player' ||
        !obrState.isAvailable)
  );
  const canEndCurrentTurn = Boolean(activeTurnEntry && canControlTurns);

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
        const targetScrollTop =
          tableScroll.scrollTop +
          (elRect.top - containerRect.top) -
          (tableScroll.clientHeight - elRect.height) / 2;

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
      className="flex-1 min-w-0 w-full overflow-y-auto overflow-x-hidden p-3 sm:p-4 lg:p-5 pb-20 lg:pb-6 space-y-3 gba-canvas-bg"
    >
      {/* Persistent 3-Portrait Turn Spotlight (DONE · TURN · NEXT) */}
      {liveEntries.length > 0 && (
        <InitiativeTurnStrip
          entries={liveEntries}
          turnIndex={initiativeTurnIndex}
          round={initiativeRound}
          currentPlayerId={obrState.playerId}
          playerRole={obrState.role}
          isObrConnected={obrState.isAvailable}
          spotlightOnly
          onEndTurn={endCurrentTurn}
          onSelectTurn={canControlTurns ? setInitiativeTurnIndex : undefined}
          onPrevTurn={canControlTurns ? prevInitiativeTurn : undefined}
          onNextTurn={canControlTurns ? nextInitiativeTurn : undefined}
        />
      )}

      {/* Header, Round Tracker & Turn Controls */}
      <section className="gba-panel p-3 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <h1 className="font-display text-base font-bold text-[#231B15] dark:text-[#F3ECE1]">
              Initiative
            </h1>
            {saveNotice && (
              <span className="text-xs font-medium text-[#15803D] dark:text-emerald-400 truncate">
                · {saveNotice}
              </span>
            )}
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
                      : 'bg-[#FFFDF9] dark:bg-[#26211D] hover:bg-[#EFE5D6] dark:hover:bg-[#322B26] text-[#231B15] dark:text-[#F3ECE1]'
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
                  className="gba-btn inline-flex items-center gap-1 px-2 py-1.5 text-[11px] font-medium bg-[#F7F1E4] dark:bg-[#26211D] hover:bg-[#EFE5D6] dark:hover:bg-[#322B26] text-[#6D5848] dark:text-[#A89786] cursor-pointer whitespace-nowrap"
                >
                  <ArrowLeftRight className="w-3 h-3" />
                  <span>{hudPlacement === 'right-of-tabs' ? 'Kanan' : 'Bawah'}</span>
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={handleRollActiveInitiative}
              className="gba-btn inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-[#231B15] dark:text-[#F3ECE1] bg-[#FFFDF9] dark:bg-[#26211D] hover:bg-[#EFE5D6] dark:hover:bg-[#322B26] cursor-pointer"
              title={`Roll Initiative for ${activeChar.name}`}
            >
              <Dices className="w-3.5 h-3.5 text-[#C62828] dark:text-red-400" />
              <span className="max-w-[105px] truncate">{activeChar.name}</span>
              <span className="font-mono text-[11px] font-bold text-[#B45309] dark:text-amber-400">
                {formatSignedModifier(activeDexMod)}
              </span>
            </button>

            {canControlTurns && (
              <button
                type="button"
                onClick={() => setShowAddForm((prev) => !prev)}
                className={`gba-btn inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold cursor-pointer ${
                  showAddForm
                    ? 'bg-[#C62828] border-[#991B1B] text-white'
                    : 'bg-[#FFFDF9] dark:bg-[#26211D] hover:bg-[#EFE5D6] dark:hover:bg-[#322B26] text-[#231B15] dark:text-[#F3ECE1]'
                }`}
              >
                <Plus className="w-3.5 h-3.5" />
                <span>NPC</span>
              </button>
            )}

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
                      : 'bg-[#FFFDF9] dark:bg-[#26211D] hover:bg-[#EFE5D6] dark:hover:bg-[#322B26] text-[#231B15] dark:text-[#F3ECE1]'
                  }`}
                >
                  <BookmarkPlus
                    className={`w-3.5 h-3.5 ${
                      showSaveForm ? 'text-white' : 'text-[#15803D] dark:text-emerald-400'
                    }`}
                  />
                  <span>Simpan</span>
                </button>

                {canControlTurns && (
                  <button
                    type="button"
                    onClick={() => {
                      clearInitiative();
                      setSaveNotice('Pertempuran diarsipkan ke Riwayat Encounter');
                    }}
                    title="Arsipkan & bersihkan arena initiative"
                    className="gba-btn inline-flex items-center gap-1 px-2 py-1.5 text-xs font-medium text-[#6D5848] dark:text-[#A89786] hover:text-[#B91C1C] dark:hover:text-red-400 bg-[#FFFDF9] dark:bg-[#26211D] hover:bg-rose-50 dark:hover:bg-rose-950/50 hover:border-rose-300 dark:hover:border-rose-700/60 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </>
            )}
          </div>
        </div>

        {/* Compact Round & Active Turn HUD */}
        <div className="gba-well p-2.5 flex flex-col gap-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            {/* Round Counter Controls */}
            <div className="flex items-center gap-1.5">
              <div className="flex items-center gap-1.5 bg-[#FFFDF9] dark:bg-[#1E1A17] border border-[#D5C2AE] dark:border-[#3E342D] rounded px-2 py-1">
                <span className="text-[11px] font-semibold text-[#6D5848] dark:text-[#A89786]">
                  Round
                </span>
                <span
                  className="font-mono tabular-nums text-sm font-bold text-[#92400E] dark:text-amber-300 leading-none"
                  aria-live="polite"
                >
                  {formattedRound}
                </span>
              </div>

              {canControlTurns && (
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setInitiativeRound(initiativeRound - 1)}
                    disabled={initiativeRound <= 1}
                    title="Decrease Round"
                    aria-label="Decrease Round"
                    className="gba-btn inline-flex items-center justify-center w-7 h-7 bg-[#FFFDF9] dark:bg-[#1E1A17] hover:bg-[#EFE5D6] dark:hover:bg-[#322B26] disabled:opacity-40 disabled:cursor-not-allowed text-[#231B15] dark:text-[#F3ECE1] cursor-pointer"
                  >
                    <Minus className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setInitiativeRound(initiativeRound + 1)}
                    title="Increase Round"
                    aria-label="Increase Round"
                    className="gba-btn inline-flex items-center justify-center w-7 h-7 bg-[#FFFDF9] dark:bg-[#1E1A17] hover:bg-[#EFE5D6] dark:hover:bg-[#322B26] text-[#231B15] dark:text-[#F3ECE1] cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={resetInitiativeRound}
                    disabled={initiativeRound === 1 && initiativeTurnIndex === 0}
                    title="Reset to Round 1, Turn 1"
                    className="gba-btn inline-flex items-center gap-1 px-2 h-7 text-[11px] font-mono text-[#4B3B2E] dark:text-[#CFC1B2] hover:text-[#231B15] dark:hover:text-[#F3ECE1] bg-[#FFFDF9] dark:bg-[#1E1A17] hover:bg-[#EFE5D6] dark:hover:bg-[#322B26] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>R1</span>
                  </button>
                </div>
              )}
            </div>

            {/* Active Turn Summary */}
            <div className="text-xs min-w-0">
              {activeTurnEntry ? (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-mono tabular-nums text-[10px] text-[#6D5848] dark:text-[#A89786]">
                    Turn {initiativeTurnIndex + 1}/{initiativeList.length}
                  </span>
                  <span className="font-display text-xs font-bold text-[#92400E] dark:text-amber-300 break-words">
                    ▶ {activeTurnEntry.characterName}
                  </span>
                  {isOwnerOfActive && obrState.isAvailable && obrState.role !== 'GM' && (
                    <span className="px-1.5 py-0.5 rounded bg-[#C62828] text-white font-mono text-[9px] font-bold leading-none">
                      GILIRANMU
                    </span>
                  )}
                </div>
              ) : (
                <span className="text-xs text-[#6D5848] dark:text-[#A89786]">
                  Belum ada combatant di arena
                </span>
              )}
            </div>
          </div>

          {initiativeList.length > 0 && (
            <div className="pt-2 border-t border-[#E6DAC8] dark:border-[#3E342D] flex flex-wrap items-center justify-end gap-1.5">
              {canControlTurns && (
                <button
                  type="button"
                  onClick={prevInitiativeTurn}
                  title="Previous Turn"
                  aria-label="Previous Turn"
                  className="gba-btn inline-flex items-center justify-center px-2.5 py-1.5 text-[#231B15] dark:text-[#F3ECE1] bg-[#FFFDF9] dark:bg-[#1E1A17] hover:bg-[#EFE5D6] dark:hover:bg-[#322B26] cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
              )}
              <button
                type="button"
                onClick={endCurrentTurn}
                disabled={!canEndCurrentTurn}
                title={
                  canEndCurrentTurn
                    ? 'Selesaikan action & tandai DONE, lalu lanjut giliran'
                    : 'Hanya DM yang dapat mengakhiri atau memajukan giliran'
                }
                className={`gba-btn flex-1 sm:flex-initial inline-flex items-center justify-center gap-1 px-3 py-1.5 text-xs font-bold whitespace-nowrap ${
                  canEndCurrentTurn
                    ? 'text-white bg-[#C62828] hover:bg-[#B71C1C] border-[#991B1B] cursor-pointer'
                    : 'bg-[#E6DAC8] dark:bg-[#2B241F] text-[#6D5848] dark:text-[#A89786] opacity-75 cursor-not-allowed'
                }`}
              >
                {canEndCurrentTurn ? (
                  <CheckCircle2 className="w-3.5 h-3.5" />
                ) : (
                  <Lock className="w-3.5 h-3.5" />
                )}
                <span>{canEndCurrentTurn ? 'End Turn' : 'Menunggu DM'}</span>
              </button>
              {canControlTurns && (
                <button
                  type="button"
                  onClick={nextInitiativeTurn}
                  className="gba-btn inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-bold text-[#92400E] dark:text-amber-200 bg-[#FEF3C7] dark:bg-amber-950/60 hover:bg-[#FDE68A] dark:hover:bg-amber-900/60 border-[#D97706]/60 dark:border-amber-600/60 cursor-pointer whitespace-nowrap"
                >
                  <span>Next</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          )}
        </div>

        {/* Active Turn Status Reminder */}
        {activeTurnEntry && isStatusConditionActive(activeTurnEntry.statusCondition) && (() => {
          const activeStatus = getStatusConditionMeta(activeTurnEntry.statusCondition);
          return (
            <div
              className={`px-3 py-2 rounded border text-xs flex flex-wrap items-center justify-between gap-2 ${activeStatus.badgeBg} ${activeStatus.badgeText} ${activeStatus.badgeBorder}`}
            >
              <div className="leading-snug">
                <span className="font-mono text-[10px] font-bold uppercase mr-1.5 px-1.5 py-0.5 rounded bg-white/75 dark:bg-black/30 border border-current/25">
                  {activeStatus.shortCode}
                </span>
                <strong className="font-bold">{activeTurnEntry.characterName}</strong>{' '}
                is <strong className="font-bold">{activeStatus.label}</strong>:{' '}
                <span>{activeStatus.ruleSummary}</span>
              </div>
            </div>
          );
        })()}

        {activeTurnEntry &&
          activeTurnEntry.characterId === 'trainer' &&
          activeTurnEntry.deployedPokemon &&
          activeTurnEntry.deployedPokemon.some((m) =>
            isStatusConditionActive(m.statusCondition)
          ) && (
            <div className="space-y-1.5">
              {activeTurnEntry.deployedPokemon
                .filter((m) => isStatusConditionActive(m.statusCondition))
                .map((mon) => {
                  const st = getStatusConditionMeta(mon.statusCondition);
                  return (
                    <div
                      key={mon.id}
                      className={`px-3 py-1.5 rounded border text-xs flex flex-wrap items-center gap-1.5 ${st.badgeBg} ${st.badgeText} ${st.badgeBorder}`}
                    >
                      <span className="font-mono text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-white/75 dark:bg-black/30 border border-current/25">
                        {st.shortCode}
                      </span>
                      <strong className="font-bold">{mon.name}</strong>
                      <span>({st.label}):</span>
                      <span className="leading-snug">{st.ruleSummary}</span>
                    </div>
                  );
                })}
            </div>
          )}

        {/* Collapsible Add NPC / Wild Pokémon Form */}
        {showAddForm && (
          <form
            onSubmit={handleAddNpc}
            className="pt-3 border-t border-[#E6DAC8] dark:border-[#3E342D] space-y-2.5"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-display text-xs font-bold text-[#231B15] dark:text-[#F3ECE1]">
                Tambah NPC / Wild Pokémon
              </span>
              <button
                type="button"
                onClick={() => setShowAddForm(false)}
                aria-label="Tutup form NPC"
                title="Tutup form NPC"
                className="w-7 h-7 rounded border border-[#D5C2AE] dark:border-[#3E342D] bg-[#FFFDF9] dark:bg-[#26211D] hover:bg-[#EFE5D6] dark:hover:bg-[#322B26] inline-flex items-center justify-center text-[#6D5848] dark:text-[#A89786] hover:text-[#231B15] dark:hover:text-[#F3ECE1] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#4B3B2E] dark:text-[#CFC1B2] mb-1">
                NPC / Wild Pokémon
              </label>
              <input
                type="text"
                required
                value={npcName}
                onChange={(e) => setNpcName(e.target.value)}
                placeholder="e.g. Wild Scyther"
                className="gba-well w-full px-2.5 py-1.5 text-xs text-[#231B15] dark:text-[#F3ECE1] placeholder:text-[#8C7664] dark:placeholder:text-[#8C7B6B] focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <div>
                <label className="block text-xs font-medium text-[#4B3B2E] dark:text-[#CFC1B2] mb-1">Init</label>
                <div className="flex items-center gap-1">
                  <input
                    type="number"
                    value={npcInit}
                    onChange={(e) => setNpcInit(e.target.value)}
                    className="gba-well w-full px-2 py-1.5 text-xs font-mono tabular-nums text-[#231B15] dark:text-[#F3ECE1] text-right"
                  />
                  <button
                    type="button"
                    onClick={handleRollNpcRandom}
                    title="Roll 1d20"
                    className="gba-btn p-1.5 bg-[#FFFDF9] dark:bg-[#26211D] hover:bg-[#EFE5D6] dark:hover:bg-[#322B26] text-[#B45309] dark:text-amber-400 cursor-pointer shrink-0"
                  >
                    <Dices className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#4B3B2E] dark:text-[#CFC1B2] mb-1">AC</label>
                <input
                  type="number"
                  value={npcAc}
                  onChange={(e) => setNpcAc(e.target.value)}
                  placeholder="14"
                  className="gba-well w-full px-2 py-1.5 text-xs font-mono tabular-nums text-[#231B15] dark:text-[#F3ECE1] placeholder:text-[#8C7664] dark:placeholder:text-[#8C7B6B] text-right"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#4B3B2E] dark:text-[#CFC1B2] mb-1">HP</label>
                <input
                  type="text"
                  value={npcHp}
                  onChange={(e) => setNpcHp(e.target.value)}
                  placeholder="45/45"
                  className="gba-well w-full px-2 py-1.5 text-xs font-mono tabular-nums text-[#231B15] dark:text-[#F3ECE1] placeholder:text-[#8C7664] dark:placeholder:text-[#8C7B6B] text-right"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-sky-700 dark:text-sky-300 mb-1">Temp HP</label>
                <input
                  type="number"
                  min={0}
                  value={npcTempHp}
                  onChange={(e) => setNpcTempHp(e.target.value)}
                  placeholder="0"
                  className="gba-well w-full px-2 py-1.5 text-xs font-mono tabular-nums text-sky-700 dark:text-sky-300 placeholder:text-[#8C7664] dark:placeholder:text-[#8C7B6B] text-right"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] text-[#6D5848] dark:text-[#A89786] mb-1">
                Portrait URL (opsional — otomatis mencari artwork Pokémon jika nama cocok)
              </label>
              <input
                type="url"
                value={npcAvatarUrl}
                onChange={(e) => setNpcAvatarUrl(e.target.value)}
                placeholder="https://..."
                className="gba-well w-full px-2.5 py-1.5 text-xs text-[#231B15] dark:text-[#F3ECE1] placeholder:text-[#8C7664] dark:placeholder:text-[#8C7B6B] focus:outline-none"
              />
            </div>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowAddForm(false)}
                className="gba-btn px-3.5 py-1.5 text-xs font-semibold text-[#231B15] dark:text-[#F3ECE1] bg-[#FFFDF9] dark:bg-[#26211D] hover:bg-[#EFE5D6] dark:hover:bg-[#322B26] cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                className="gba-btn px-4 py-1.5 text-xs font-semibold text-white bg-[#C62828] hover:bg-[#B71C1C] border-[#991B1B] cursor-pointer"
              >
                Add Combatant
              </button>
            </div>
          </form>
        )}

        {/* Collapsible Save Encounter Snapshot Form */}
        {showSaveForm && initiativeList.length > 0 && (
          <form
            onSubmit={handleSaveEncounterSubmit}
            className="pt-3 border-t border-[#E6DAC8] dark:border-[#3E342D] flex flex-wrap sm:flex-nowrap items-end gap-2"
          >
            <div className="flex-1 min-w-[180px]">
              <label className="block text-xs font-medium text-[#4B3B2E] dark:text-[#CFC1B2] mb-1">
                Nama Encounter (opsional)
              </label>
              <input
                type="text"
                value={encounterTitleInput}
                onChange={(e) => setEncounterTitleInput(e.target.value)}
                placeholder={`Contoh: Gym Battle · Round ${formattedRound}`}
                className="gba-well w-full px-2.5 py-1.5 text-xs text-[#231B15] dark:text-[#F3ECE1] placeholder:text-[#8C7664] dark:placeholder:text-[#8C7B6B] focus:outline-none"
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

      {/* Unified Vertical Combatant Stack (Mobile & Desktop) */}
      {liveEntries.length === 0 ? (
        <section className="gba-panel p-8 text-center flex flex-col items-center justify-center space-y-3">
          <PokeballIcon variant="great" className="w-10 h-10" />
          <div className="space-y-1 max-w-sm">
            <h2 className="font-display text-sm font-bold text-[#231B15] dark:text-[#F3ECE1]">
              Belum ada roll Initiative
            </h2>
            <p className="text-xs text-[#6D5848] dark:text-[#A89786] leading-relaxed">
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
            {canControlTurns && (
              <button
                type="button"
                onClick={() => setShowAddForm(true)}
                className="gba-btn inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#231B15] dark:text-[#F3ECE1] bg-[#FFFDF9] dark:bg-[#26211D] hover:bg-[#EFE5D6] dark:hover:bg-[#322B26] cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Tambah NPC / Wild Pokémon</span>
              </button>
            )}
          </div>
        </section>
      ) : (
        <section className="gba-panel overflow-hidden">
          <div
            ref={tableScrollRef}
            className="max-h-[58vh] min-h-0 overflow-y-auto divide-y divide-[#E6DAC8] dark:divide-[#3E342D]"
          >
            {liveEntries.map((entry, idx) => {
              const isTurn = idx === initiativeTurnIndex;
              const isDone = Boolean(entry.hasActed) && !isTurn;
              const statusId = normalizeStatusCondition(entry.statusCondition);
              const statusMeta = getStatusConditionMeta(entry.statusCondition);
              const hasStatus = isStatusConditionActive(entry.statusCondition);
              const hp = parseHpRatio(entry.hpText);
              const isFainted = Boolean(hp && hp.current <= 0);
              const hpColor = hp
                ? hp.pct > 50
                  ? 'bg-[#16A34A]'
                  : hp.pct > 20
                    ? 'bg-[#D97706]'
                    : 'bg-[#DC2626]'
                : 'bg-[#CBB59D] dark:bg-[#4E4239]';
              const canEditStatus =
                obrState.role === 'GM' ||
                !obrState.isAvailable ||
                entry.ownerId === obrState.playerId ||
                entry.ownerId === 'local-player';

              return (
                <div
                  key={entry.id}
                  data-initiative-item-index={idx}
                  className={`p-3 flex flex-col gap-2.5 transition-colors ${
                    isTurn
                      ? 'bg-[#FEF9E7] dark:bg-amber-950/35 border-l-4 border-l-[#C62828] dark:border-l-[#EF4444]'
                      : isDone
                        ? 'bg-[#F5EFE2] dark:bg-[#191512] opacity-85'
                        : 'bg-[#FFFDF9] dark:bg-[#1E1A17] hover:bg-[#FBF7EE] dark:hover:bg-[#26211D]'
                  }`}
                >
                  {/* Row 1: Turn Marker + Clean Square Portrait + Unclipped Identity */}
                  <div className="flex items-start justify-between gap-2.5">
                    <div className="flex items-start gap-2.5 min-w-0 flex-1">
                      <button
                        type="button"
                        disabled={!canControlTurns}
                        onClick={() => canControlTurns && setInitiativeTurnIndex(idx)}
                        title={
                          canControlTurns
                            ? isTurn
                              ? 'Active Turn'
                              : 'Set as Active Turn'
                            : 'Hanya DM yang dapat memindahkan giliran'
                        }
                        className={`gba-btn mt-1 inline-flex items-center justify-center w-8 h-8 text-xs font-mono tabular-nums shrink-0 ${
                          canControlTurns ? 'cursor-pointer' : 'cursor-default'
                        } ${
                          isTurn
                            ? 'bg-[#FEF3C7] dark:bg-amber-950/70 border-[#D97706] dark:border-amber-600/70 text-[#92400E] dark:text-amber-200 font-bold'
                            : 'bg-[#F7F1E4] dark:bg-[#26211D] text-[#6D5848] dark:text-[#A89786] hover:text-[#231B15] dark:hover:text-[#F3ECE1]'
                        }`}
                      >
                        {isTurn ? (
                          <PixelCursor className="w-3 h-3 text-[#92400E] dark:text-amber-300" />
                        ) : (
                          idx + 1
                        )}
                      </button>

                      <TablePortrait
                        src={entry.avatarUrl}
                        name={entry.characterName}
                        isTrainer={entry.characterId === 'trainer'}
                        isFainted={isFainted}
                        size="md"
                      />

                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {entry.visibility === 'hidden' && (
                            <Lock
                              className="w-3 h-3 text-[#6B21A8] dark:text-purple-300 shrink-0"
                              aria-label="Hidden GM Roll"
                            />
                          )}
                          <span
                            className={`font-display text-sm font-bold break-words leading-snug ${
                              isTurn
                                ? 'text-[#92400E] dark:text-amber-200'
                                : 'text-[#231B15] dark:text-[#F3ECE1]'
                            }`}
                          >
                            {entry.characterName}
                          </span>
                          {isTurn && (
                            <span className="px-1.5 py-0.5 rounded bg-[#C62828] text-white font-mono text-[9px] font-bold leading-none shrink-0">
                              TURN
                            </span>
                          )}
                          {isDone && (
                            <span className="px-1.5 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-400 dark:border-emerald-700/70 text-[#15803D] dark:text-emerald-300 font-mono text-[9px] font-bold leading-none shrink-0">
                              DONE
                            </span>
                          )}
                          {hasStatus && (
                            <span
                              title={statusMeta.ruleSummary}
                              className={`px-1.5 py-0.5 rounded border font-mono text-[10px] font-bold leading-none shrink-0 ${statusMeta.badgeBg} ${statusMeta.badgeText} ${statusMeta.badgeBorder}`}
                            >
                              {statusMeta.shortCode}
                            </span>
                          )}
                        </div>

                        <div className="text-xs text-[#4B3B2E] dark:text-[#CFC1B2] break-words">
                          <span>{entry.playerName}</span>
                          {entry.breakdown && (
                            <span className="text-[#6D5848] dark:text-[#A89786]"> · {entry.breakdown}</span>
                          )}
                        </div>
                      </div>
                    </div>

                    {canControlTurns && (
                      <button
                        type="button"
                        onClick={() => removeInitiativeEntry(entry.id)}
                        aria-label={`Remove ${entry.characterName} from initiative`}
                        className="w-8 h-8 inline-flex items-center justify-center text-[#8C7664] dark:text-[#8C7B6B] hover:text-[#B91C1C] dark:hover:text-red-400 shrink-0 cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    )}
                  </div>

                  {/* Row 2: HP Bar, Temp HP & AC Strip */}
                  {(entry.hpText || (entry.tempHp ?? 0) > 0 || entry.ac !== undefined) && (
                    <div className="flex flex-wrap items-center gap-2.5 bg-[#FBF7EE] dark:bg-[#151210] border border-[#E6DAC8] dark:border-[#3E342D] rounded-md px-2.5 py-1.5">
                      {entry.hpText ? (
                        <div className="flex items-center gap-2 flex-1 min-w-[140px]">
                          <span className="font-mono text-[10px] font-bold text-[#6D5848] dark:text-[#A89786] shrink-0">
                            HP
                          </span>
                          {hp && (
                            <div className="flex-1 h-2 rounded-full bg-[#E7DAC9] dark:bg-[#362D27] overflow-hidden">
                              <div
                                className={`h-full ${hpColor} transition-all duration-150`}
                                style={{ width: `${hp.pct}%` }}
                              />
                            </div>
                          )}
                          <span className="font-mono tabular-nums text-xs font-semibold text-[#15803D] dark:text-emerald-400 shrink-0">
                            {entry.hpText}
                          </span>
                        </div>
                      ) : (
                        <span className="font-mono text-xs text-[#8C7664] dark:text-[#8C7B6B] flex-1">
                          HP —
                        </span>
                      )}

                      {(entry.tempHp ?? 0) > 0 && (
                        <span
                          title={`Temporary HP: +${entry.tempHp}`}
                          className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-sky-50 dark:bg-sky-950/60 border border-sky-300 dark:border-sky-700/70 font-mono tabular-nums text-[10px] font-bold text-sky-700 dark:text-sky-300 leading-none shrink-0"
                        >
                          <Shield className="w-2.5 h-2.5 shrink-0" />
                          +{entry.tempHp} Temp
                        </span>
                      )}

                      {entry.ac !== undefined && (
                        <span className="font-mono tabular-nums text-xs font-semibold text-[#4B3B2E] dark:text-[#CFC1B2] shrink-0">
                          AC {entry.ac}
                        </span>
                      )}
                    </div>
                  )}

                  {/* Row 2b: Linked-Token Pokémon Mini-Portraits for Trainer */}
                  {entry.characterId === 'trainer' &&
                    entry.deployedPokemon &&
                    entry.deployedPokemon.length > 0 && (
                      <div className="bg-[#F7F1E4]/80 dark:bg-[#171310] border border-[#E6DAC8] dark:border-[#3E342D] rounded-md px-2.5 py-2 space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#6D5848] dark:text-[#A89786]">
                            Pokémon di Arena ({entry.deployedPokemon.length})
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {entry.deployedPokemon.map((mon) => {
                            const monHasStatus = isStatusConditionActive(mon.statusCondition);
                            const monStatusMeta = getStatusConditionMeta(mon.statusCondition);
                            const monFainted = mon.hpCurrent <= 0;
                            const monTempHp = Math.max(0, Math.floor(mon.tempHp || 0));
                            const isLocalTrainer =
                              !entry.isNpc &&
                              (entry.ownerId === obrState.playerId ||
                                entry.ownerId === 'local-player');
                            const canJumpToSheet = Boolean(
                              isLocalTrainer && onSelectPokemonSheet
                            );

                            const chipBody = (
                              <>
                                <TablePortrait
                                  src={mon.avatarUrl || getPokemonArtworkUrl(mon.species)}
                                  name={mon.name}
                                  isTrainer={false}
                                  isFainted={monFainted}
                                  size="sm"
                                />
                                <div className="min-w-0 flex flex-col items-start leading-tight">
                                  <span className="text-[11px] font-bold text-[#231B15] dark:text-[#F3ECE1] truncate max-w-[96px]">
                                    {mon.name}
                                  </span>
                                  <div className="flex items-center gap-1">
                                    <span className="font-mono tabular-nums text-[10px] text-[#6D5848] dark:text-[#A89786]">
                                      HP {mon.hpCurrent}/{mon.hpMax}
                                    </span>
                                    {monTempHp > 0 && (
                                      <span className="font-mono tabular-nums text-[10px] font-bold text-sky-700 dark:text-sky-300">
                                        +{monTempHp}
                                      </span>
                                    )}
                                  </div>
                                </div>
                                {monHasStatus && (
                                  <span
                                    title={monStatusMeta.ruleSummary}
                                    className={`px-1 py-0.5 rounded border font-mono text-[9px] font-bold leading-none shrink-0 ${monStatusMeta.badgeBg} ${monStatusMeta.badgeText} ${monStatusMeta.badgeBorder}`}
                                  >
                                    {monStatusMeta.shortCode}
                                  </span>
                                )}
                              </>
                            );

                            return canJumpToSheet ? (
                              <button
                                key={mon.id}
                                type="button"
                                onClick={() => onSelectPokemonSheet?.(mon.id)}
                                title={`Buka sheet ${mon.name} (${mon.species})${
                                  monTempHp > 0 ? ` · +${monTempHp} Temp HP` : ''
                                }${monHasStatus ? ` · ${monStatusMeta.label}` : ''}`}
                                className="inline-flex items-center gap-1.5 px-2 py-1 rounded border border-[#D5C2AE] dark:border-[#453A32] bg-[#FFFDF9] dark:bg-[#26211D] hover:border-[#B45309] dark:hover:border-amber-500 transition-colors cursor-pointer"
                              >
                                {chipBody}
                              </button>
                            ) : (
                              <div
                                key={mon.id}
                                title={`${mon.name} (${mon.species}) · HP ${mon.hpCurrent}/${mon.hpMax}${
                                  monTempHp > 0 ? ` (+${monTempHp} Temp HP)` : ''
                                }${monHasStatus ? ` · ${monStatusMeta.label}` : ''}`}
                                className="inline-flex items-center gap-1.5 px-2 py-1 rounded border border-[#D5C2AE] dark:border-[#453A32] bg-[#FFFDF9] dark:bg-[#26211D]"
                              >
                                {chipBody}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                  {/* Row 3: Status Condition, NPC Temp HP & Initiative Score Controls */}
                  <div className="pt-2 border-t border-[#EFE5D6] dark:border-[#362D27] flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      {entry.characterId === 'trainer' ? (
                        <span className="text-[11px] font-medium text-[#6D5848] dark:text-[#A89786]">
                          Trainer
                        </span>
                      ) : canEditStatus ? (
                        <select
                          aria-label={`Status condition for ${entry.characterName}`}
                          title={hasStatus ? statusMeta.ruleSummary : 'Set status condition'}
                          value={statusId}
                          onChange={(e) =>
                            updateInitiativeStatus(entry.id, e.target.value)
                          }
                          className={`rounded border px-2 py-1 text-[11px] font-sans font-medium cursor-pointer focus:outline-none ${
                            hasStatus
                              ? `${statusMeta.badgeBg} ${statusMeta.badgeText} ${statusMeta.badgeBorder}`
                              : 'bg-[#FFFDF9] dark:bg-[#26211D] border-[#D5C2AE] dark:border-[#3E342D] text-[#4B3B2E] dark:text-[#CFC1B2]'
                          }`}
                        >
                          {STATUS_CONDITIONS.map((st) => (
                            <option
                              key={st.id}
                              value={st.id}
                              className="bg-[#FFFDF9] dark:bg-[#1E1A17] text-[#231B15] dark:text-[#F3ECE1]"
                            >
                              {st.id === 'Healthy' ? 'No Status' : `${st.shortCode} · ${st.label}`}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <span className="text-[11px] text-[#6D5848] dark:text-[#A89786]">
                          {hasStatus ? `${statusMeta.shortCode} · ${statusMeta.label}` : 'Healthy'}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5 ml-auto">
                      {entry.isNpc && canControlTurns && (
                        <div className="flex items-center gap-1 shrink-0">
                          <span className="inline-flex items-center gap-0.5 text-[11px] text-sky-700 dark:text-sky-300 mr-0.5">
                            <Shield className="w-3 h-3" />
                            Temp
                          </span>
                          <button
                            type="button"
                            disabled={(entry.tempHp ?? 0) <= 0}
                            onClick={() =>
                              updateInitiativeTempHp(entry.id, (entry.tempHp ?? 0) - 1)
                            }
                            aria-label={`Decrease Temp HP for ${entry.characterName}`}
                            className="gba-btn w-7 h-7 bg-[#F7F1E4] dark:bg-[#26211D] hover:bg-[#EFE5D6] dark:hover:bg-[#322B26] disabled:opacity-40 disabled:cursor-not-allowed text-[#231B15] dark:text-[#F3ECE1] inline-flex items-center justify-center cursor-pointer"
                          >
                            <Minus className="w-3 h-3" />
                          </button>
                          <span className="min-w-[22px] text-center font-mono tabular-nums text-xs font-bold text-sky-700 dark:text-sky-300">
                            {entry.tempHp ?? 0}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              updateInitiativeTempHp(entry.id, (entry.tempHp ?? 0) + 1)
                            }
                            aria-label={`Increase Temp HP for ${entry.characterName}`}
                            className="gba-btn w-7 h-7 bg-[#F7F1E4] dark:bg-[#26211D] hover:bg-[#EFE5D6] dark:hover:bg-[#322B26] text-sky-700 dark:text-sky-300 inline-flex items-center justify-center cursor-pointer"
                          >
                            <Plus className="w-3 h-3" />
                          </button>
                        </div>
                      )}

                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className="text-[11px] text-[#6D5848] dark:text-[#A89786] mr-0.5">Init</span>
                        {canControlTurns && (
                          <button
                            type="button"
                            onClick={() =>
                              updateInitiativeScore(entry.id, entry.initiative - 1)
                            }
                            aria-label={`Decrease initiative for ${entry.characterName}`}
                            className="gba-btn w-8 h-8 bg-[#F7F1E4] dark:bg-[#26211D] hover:bg-[#EFE5D6] dark:hover:bg-[#322B26] text-[#231B15] dark:text-[#F3ECE1] inline-flex items-center justify-center cursor-pointer"
                          >
                            <Minus className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <span
                          className={`min-w-[28px] text-center font-mono tabular-nums text-sm font-bold ${
                            isTurn ? 'text-[#92400E] dark:text-amber-300' : 'text-[#231B15] dark:text-[#F3ECE1]'
                          }`}
                        >
                          {entry.initiative}
                        </span>
                        {canControlTurns && (
                          <button
                            type="button"
                            onClick={() =>
                              updateInitiativeScore(entry.id, entry.initiative + 1)
                            }
                            aria-label={`Increase initiative for ${entry.characterName}`}
                            className="gba-btn w-8 h-8 bg-[#F7F1E4] dark:bg-[#26211D] hover:bg-[#EFE5D6] dark:hover:bg-[#322B26] text-[#231B15] dark:text-[#F3ECE1] inline-flex items-center justify-center cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Collapsible Saved Encounters History */}
      <section className="gba-panel p-3 space-y-2.5">
        <button
          type="button"
          onClick={() => setShowSavedEncounters((prev) => !prev)}
          aria-expanded={showSavedEncounters}
          className="w-full flex items-center justify-between gap-2 text-left cursor-pointer"
        >
          <div className="flex items-center gap-2 min-w-0">
            <History className="w-4 h-4 text-[#B45309] dark:text-amber-400 shrink-0" />
            <h2 className="font-display text-sm font-bold text-[#231B15] dark:text-[#F3ECE1]">
              Riwayat Encounter ({savedEncounters.length})
            </h2>
          </div>
          <span className="inline-flex items-center gap-1 text-xs font-medium text-[#6D5848] dark:text-[#A89786] shrink-0">
            <span>{showSavedEncounters ? 'Tutup' : 'Lihat'}</span>
            {showSavedEncounters ? (
              <ChevronUp className="w-4 h-4" />
            ) : (
              <ChevronDown className="w-4 h-4" />
            )}
          </span>
        </button>

        {showSavedEncounters && (
          savedEncounters.length === 0 ? (
            <div className="gba-well p-3 text-xs text-[#6D5848] dark:text-[#A89786]">
              Belum ada riwayat encounter tersimpan.
            </div>
          ) : (
            <div className="rounded-lg divide-y divide-[#E6DAC8] dark:divide-[#3E342D] border border-[#D5C2AE] dark:border-[#3E342D] bg-[#FFFDF9] dark:bg-[#1E1A17] overflow-hidden">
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
                    className="p-3 flex flex-col gap-2 bg-[#FFFDF9] dark:bg-[#1E1A17] hover:bg-[#FBF7EE] dark:hover:bg-[#26211D] transition-colors"
                  >
                    <div className="min-w-0 space-y-1">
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
                            className="gba-well flex-1 min-w-0 px-2 py-1 text-xs text-[#231B15] dark:text-[#F3ECE1] focus:outline-none"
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
                            className="gba-btn p-1.5 bg-[#FFFDF9] dark:bg-[#26211D] hover:bg-[#EFE5D6] dark:hover:bg-[#322B26] text-[#6D5848] dark:text-[#A89786] cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : (
                        <div className="font-display text-xs font-bold text-[#231B15] dark:text-[#F3ECE1] break-words">
                          {enc.title}
                        </div>
                      )}

                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[#4B3B2E] dark:text-[#CFC1B2] font-mono tabular-nums">
                        <span className="text-[#92400E] dark:text-amber-300 font-bold">{roundLabel}</span>
                        <span aria-hidden="true">·</span>
                        <span>{enc.state.entries.length} combatant</span>
                        <span aria-hidden="true">·</span>
                        <span className="text-[#6D5848] dark:text-[#A89786]">
                          {enc.autoArchived ? 'Auto-arsip' : 'Snapshot'} · {timeLabel}
                        </span>
                      </div>
                    </div>

                    <div className="pt-2 border-t border-[#EFE5D6] dark:border-[#362D27] flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1 shrink-0">
                        {enc.state.entries.slice(0, 4).map((member) => (
                          <TablePortrait
                            key={member.id}
                            src={member.avatarUrl}
                            name={member.characterName}
                            isTrainer={member.characterId === 'trainer'}
                            size="sm"
                          />
                        ))}
                      </div>

                      <div className="flex items-center gap-1.5 ml-auto shrink-0">
                        <button
                          type="button"
                          disabled={!canControlTurns}
                          onClick={() =>
                            canControlTurns && handleRestoreEncounter(enc.id, enc.title)
                          }
                          title={
                            canControlTurns
                              ? 'Muat encounter ke arena aktif'
                              : 'Hanya DM yang dapat memuat encounter ke arena'
                          }
                          className="gba-btn inline-flex items-center justify-center gap-1 px-3 py-1.5 text-xs font-semibold text-[#92400E] dark:text-amber-200 bg-[#FEF3C7] dark:bg-amber-950/60 hover:bg-[#FDE68A] dark:hover:bg-amber-900/60 border-[#D97706]/50 dark:border-amber-600/60 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap"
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
                          className="gba-btn w-8 h-8 inline-flex items-center justify-center bg-[#FFFDF9] dark:bg-[#26211D] hover:bg-[#EFE5D6] dark:hover:bg-[#322B26] text-[#6D5848] dark:text-[#A89786] hover:text-[#231B15] dark:hover:text-[#F3ECE1] cursor-pointer"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteSavedEncounter(enc.id)}
                          title="Hapus encounter dari riwayat"
                          aria-label={`Hapus ${enc.title}`}
                          className="gba-btn w-8 h-8 inline-flex items-center justify-center bg-[#FFFDF9] dark:bg-[#26211D] hover:bg-rose-50 dark:hover:bg-rose-950/50 hover:border-rose-300 dark:hover:border-rose-700/60 text-[#6D5848] dark:text-[#A89786] hover:text-[#B91C1C] dark:hover:text-red-400 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )
        )}
      </section>
    </main>
  );
}
