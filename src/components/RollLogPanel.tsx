import {
  ChevronDown,
  ChevronUp,
  Dices,
  Eye,
  EyeOff,
  Filter,
  Lock,
  Maximize2,
  RotateCcw,
  Search,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { selectActiveCharacter, useCharacterStore } from '../store/useCharacterStore';
import { DieChip, RollCategory, RollEntry } from '../types/pokemon5e';
import { parseDiceExpression } from '../utils/diceEngine';
import {
  TYPE_STYLES,
  getRollCategoryLabel,
  isRollVisibleToViewer,
} from '../utils/pokemon5eRules';
import { CustomModifierControl } from './CustomModifierControl';
import { PokeballIcon } from './PokemonAccessories';
import { RollModeToggle } from './RollModeToggle';

interface RollLogPanelProps {
  onCloseMobile?: () => void;
  onExpandTab?: () => void;
  isFullWidth?: boolean;
}

const QUICK_DICE = [
  { label: 'd4', expr: '1d4' },
  { label: 'd6', expr: '1d6' },
  { label: 'd8', expr: '1d8' },
  { label: 'd10', expr: '1d10' },
  { label: 'd12', expr: '1d12' },
  { label: 'd20', expr: '1d20' },
  { label: 'd%', expr: '1d100' },
] as const;

const CATEGORY_FILTER_OPTIONS: Array<{ id: 'all' | RollCategory; label: string }> = [
  { id: 'all', label: 'Semua Cek' },
  { id: 'initiative', label: 'Initiative' },
  { id: 'attack', label: 'Attack' },
  { id: 'damage', label: 'Damage' },
  { id: 'skill', label: 'Skill' },
  { id: 'save', label: 'Save' },
  { id: 'ability', label: 'Ability' },
  { id: 'custom', label: 'Custom' },
];

function DieChipsRow({ roll }: { roll: RollEntry }) {
  const chips: DieChip[] = useMemo(() => {
    if (roll.dieChips && roll.dieChips.length > 0) {
      return roll.dieChips;
    }
    if (roll.diceRolls.length === 0) return [];
    const inferredSides =
      roll.category === 'damage' || roll.category === 'custom'
        ? (() => {
            const m = roll.formula.match(/d(\d+)/i);
            return m ? parseInt(m[1], 10) : 6;
          })()
        : 20;
    return roll.diceRolls.map((val, idx) => ({
      sides: inferredSides,
      value: val,
      kept:
        typeof roll.selectedDie === 'number' && roll.diceRolls.length > 1
          ? val === roll.selectedDie &&
            roll.diceRolls.findIndex((x) => x === roll.selectedDie) === idx
          : true,
    }));
  }, [roll]);

  if (chips.length === 0) return null;

  return (
    <div className="flex flex-wrap items-center gap-1.5 mt-2">
      {chips.map((chip, idx) => {
        const isMax = chip.value === chip.sides && chip.kept;
        const isMin = chip.value === 1 && chip.kept;
        return (
          <span
            key={idx}
            title={
              chip.rerolled && chip.originalValue !== undefined
                ? `d${chip.sides}: rerolled from ${chip.originalValue}`
                : `d${chip.sides}${chip.exploded ? ' (exploded)' : ''}${!chip.kept ? ' (dropped)' : ''}`
            }
            className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded border font-mono text-[11px] leading-none ${
              !chip.kept
                ? 'bg-[#F5EFE2] dark:bg-[#1A1613] border-[#D5C2AE] dark:border-[#3E342D] text-[#8C7664] dark:text-[#8C7B6B] line-through opacity-65'
                : chip.exploded
                  ? 'bg-[#FEF3C7] dark:bg-amber-950/60 border-[#D97706] dark:border-amber-700/60 text-[#92400E] dark:text-amber-300 font-bold'
                  : isMax
                    ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-400 dark:border-emerald-700/60 text-[#15803D] dark:text-emerald-300 font-bold'
                    : isMin
                      ? 'bg-rose-50 dark:bg-rose-950/60 border-rose-400 dark:border-rose-700/60 text-[#C62828] dark:text-red-300 font-bold'
                      : 'bg-[#F7F1E4] dark:bg-[#26211D] border-[#CBB59D] dark:border-[#3E342D] text-[#231B15] dark:text-[#F3ECE1] font-bold'
            }`}
          >
            <span className="text-[9px] text-[#6D5848] dark:text-[#A89786] font-normal">d{chip.sides}:</span>
            <span>{chip.value}</span>
            {chip.exploded && <span className="text-[#B45309] dark:text-amber-400">!</span>}
            {chip.rerolled && <span className="text-[#0284C7] dark:text-sky-400">↻</span>}
          </span>
        );
      })}
    </div>
  );
}

export function RollLogPanel({
  onCloseMobile,
  onExpandTab,
  isFullWidth = false,
}: RollLogPanelProps) {
  const rollMode = useCharacterStore((s) => s.rollMode);
  const customRollModifier = useCharacterStore((s) => s.customRollModifier);
  const rollVisibility = useCharacterStore((s) => s.rollVisibility);
  const diceIntegrationMode = useCharacterStore((s) => s.diceIntegrationMode);
  const rollLog = useCharacterStore((s) => s.rollLog);
  const obrState = useCharacterStore((s) => s.obrState);
  const activeChar = useCharacterStore(selectActiveCharacter);

  const setRollMode = useCharacterStore((s) => s.setRollMode);
  const setCustomRollModifier = useCharacterStore((s) => s.setCustomRollModifier);
  const setRollVisibility = useCharacterStore((s) => s.setRollVisibility);
  const setDiceIntegrationMode = useCharacterStore((s) => s.setDiceIntegrationMode);
  const performRoll = useCharacterStore((s) => s.performRoll);
  const clearRollLog = useCharacterStore((s) => s.clearRollLog);

  const [customExpr, setCustomExpr] = useState('1d20 + 5');
  const [customLabel, setCustomLabel] = useState('');
  const [customError, setCustomError] = useState<string | null>(null);
  const [showControlsInFull, setShowControlsInFull] = useState(true);

  // Full-tab filters so DM & players can inspect all player rolls clearly
  const [selectedPlayer, setSelectedPlayer] = useState<string>('all');
  const [selectedCategory, setSelectedCategory] = useState<'all' | RollCategory>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const visibleRollLog = useMemo(
    () => rollLog.filter((roll) => isRollVisibleToViewer(roll, obrState)),
    [rollLog, obrState]
  );

  const playerFilters = useMemo(() => {
    const counts = new Map<string, number>();
    for (const entry of visibleRollLog) {
      const name = entry.rollerName || 'Player';
      counts.set(name, (counts.get(name) ?? 0) + 1);
    }
    return Array.from(counts.entries()).map(([name, count]) => ({ name, count }));
  }, [visibleRollLog]);

  const filteredRolls = useMemo(() => {
    if (!isFullWidth) return visibleRollLog;
    const q = searchQuery.trim().toLowerCase();
    return visibleRollLog.filter((roll) => {
      if (selectedPlayer !== 'all' && (roll.rollerName || 'Player') !== selectedPlayer) {
        return false;
      }
      if (selectedCategory !== 'all' && roll.category !== selectedCategory) {
        return false;
      }
      if (q) {
        const hay = `${roll.characterName} ${roll.rollerName} ${roll.label} ${roll.formula} ${roll.breakdown}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [isFullWidth, visibleRollLog, selectedPlayer, selectedCategory, searchQuery]);

  const handleCustomRoll = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = customExpr.trim();
    if (!trimmed) return;
    const parsed = parseDiceExpression(trimmed);
    if (!parsed.isValid) {
      setCustomError(
        `Format tidak valid (${parsed.error ?? 'contoh: 1d20 + 5, 4d6kh3, 2d6!, 2d8r1'})`
      );
      return;
    }
    setCustomError(null);
    const reason = customLabel.trim();
    performRoll({
      characterId: activeChar.id,
      characterName: activeChar.name,
      label: reason ? `${reason} (${trimmed})` : trimmed,
      category: 'custom',
      diceExpression: trimmed,
    });
  };

  const handleQuickDieRoll = (expr: string, dieLabel: string) => {
    setCustomError(null);
    const reason = customLabel.trim();
    performRoll({
      characterId: activeChar.id,
      characterName: activeChar.name,
      label: reason ? `${reason} (${dieLabel})` : `Quick Roll ${dieLabel}`,
      category: 'custom',
      diceExpression: expr,
    });
  };

  const handleRerollEntry = (roll: RollEntry) => {
    if (
      roll.category !== 'custom' &&
      roll.category !== 'damage' &&
      typeof roll.selectedDie === 'number'
    ) {
      const mod = roll.total - roll.selectedDie;
      performRoll({
        characterId: roll.characterId,
        characterName: roll.characterName,
        label: roll.label,
        category: roll.category,
        abilityKey: roll.abilityKey,
        modifier: mod,
        moveType: roll.moveType,
      });
      return;
    }

    const cleanLabel = roll.label.replace(/ \(CRIT 2×\)$/, '');
    performRoll({
      characterId: roll.characterId,
      characterName: roll.characterName,
      label: cleanLabel,
      category: roll.category,
      diceExpression: roll.formula,
      moveType: roll.moveType,
    });
  };

  const renderRollCard = (roll: RollEntry) => {
    const typeStyle = roll.moveType ? TYPE_STYLES[roll.moveType] : null;
    const categoryLabel = getRollCategoryLabel(roll.category);
    const timeStr = new Date(roll.timestamp).toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
    });

    return (
      <div
        key={roll.id}
        className={`p-2.5 rounded-lg border flex flex-col justify-between ${
          roll.visibility === 'hidden'
            ? 'bg-[#F5F0FA] dark:bg-[#241B30] border-[#7E22CE]/60 dark:border-purple-500/50'
            : 'gba-panel'
        }`}
      >
        <div>
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap">
                {roll.visibility === 'hidden' && (
                  <Lock
                    className="w-3 h-3 text-[#6B21A8] dark:text-purple-400 shrink-0"
                    aria-label="Hidden GM Roll"
                  />
                )}
                <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#F7F1E4] dark:bg-[#26211D] border border-[#D5C2AE] dark:border-[#3E342D] text-[#0369A1] dark:text-sky-400 truncate max-w-[140px]">
                  {roll.rollerName || 'Player'}
                </span>
                <span className="font-display text-[11px] font-bold text-[#231B15] dark:text-[#F3ECE1] truncate">
                  {roll.characterName}
                </span>
                <span className="font-mono text-[10px] text-[#6D5848] dark:text-[#A89786] shrink-0">
                  · {timeStr}
                </span>
              </div>

              {/* Explicit Check Purpose & Specific Roll Label */}
              <div className="flex items-center gap-1.5 mt-1.5 flex-wrap">
                {typeStyle && (
                  <span
                    className="w-2.5 h-2.5 rounded-sm border border-[#231B15]/30 dark:border-white/25 shrink-0"
                    style={{ backgroundColor: typeStyle.hex }}
                  />
                )}
                <span className="font-mono text-[10px] font-bold text-[#92400E] dark:text-amber-300 uppercase">
                  [{categoryLabel}]
                </span>
                <span className="text-xs font-semibold text-[#231B15] dark:text-[#F3ECE1] break-words">
                  {roll.label}
                </span>
                {roll.rollMode !== 'normal' && (
                  <span
                    className={`font-mono text-[10px] font-bold uppercase ${
                      roll.rollMode === 'advantage'
                        ? 'text-[#15803D] dark:text-emerald-400'
                        : 'text-[#B45309] dark:text-amber-400'
                    }`}
                  >
                    ({roll.rollMode === 'advantage' ? 'ADV' : 'DIS'})
                  </span>
                )}
              </div>

              {roll.statusNote && (
                <div className="mt-1 inline-flex items-center px-1.5 py-0.5 rounded border border-[#D97706]/50 dark:border-amber-600/60 bg-amber-50 dark:bg-amber-950/55 font-mono text-[10px] font-semibold text-[#92400E] dark:text-amber-300 leading-tight">
                  {roll.statusNote}
                </div>
              )}
            </div>

            <div
              className={`font-mono text-lg font-bold px-2.5 py-0.5 rounded border shrink-0 ${
                roll.isCrit
                  ? 'text-white bg-[#15803D] border-[#14532D]'
                  : roll.isFumble
                    ? 'text-white bg-[#C62828] border-[#991B1B]'
                    : 'text-[#231B15] dark:text-[#F3ECE1] bg-[#F7F1E4] dark:bg-[#26211D] border-[#CBB59D] dark:border-[#3E342D]'
              }`}
            >
              {roll.total}
            </div>
          </div>

          {/* WitchDice-style individual die chips */}
          <DieChipsRow roll={roll} />
        </div>

        <div className="mt-2.5 pt-2 border-t border-[#E6DAC8] dark:border-[#3E342D] flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-[#4B3B2E] dark:text-[#CFC1B2]">
          <span className="break-words leading-snug min-w-0 flex-1">
            {roll.breakdown}
          </span>
          <div className="flex items-center gap-1.5 shrink-0 ml-auto">
            {roll.isCrit && <span className="text-[#15803D] dark:text-emerald-400 font-bold">CRIT</span>}
            {roll.isFumble && <span className="text-[#C62828] dark:text-red-400 font-bold">NAT1</span>}
            <span className="text-[10px] text-[#6D5848] dark:text-[#A89786]">
              {roll.visibility === 'hidden' ? 'GM' : 'ALL'}
            </span>
            <button
              type="button"
              onClick={() => handleRerollEntry(roll)}
              title="Re-roll formula ini"
              aria-label={`Re-roll ${roll.label}`}
              className="gba-btn min-h-[36px] min-w-[36px] sm:min-h-[26px] sm:min-w-[26px] inline-flex items-center justify-center bg-[#F7F1E4] dark:bg-[#26211D] hover:bg-[#EFE5D6] dark:hover:bg-[#322B26] text-[#6D5848] dark:text-[#A89786] hover:text-[#231B15] dark:hover:text-[#F3ECE1] cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5 sm:w-3 sm:h-3" />
            </button>
          </div>
        </div>
      </div>
    );
  };

  /* ------------------------------------------------------------------ */
  /* DEDICATED FULL-TAB HISTORY WORKSPACE (spacious, scrollable, filtered) */
  /* ------------------------------------------------------------------ */
  if (isFullWidth) {
    return (
      <main className="flex-1 min-w-0 w-full overflow-y-auto overflow-x-hidden p-3 sm:p-4 lg:p-5 pb-20 lg:pb-6 space-y-3 gba-canvas-bg">
        {/* Top Compact Dice Tray & Controls */}
        <section className="gba-panel p-3 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <h1 className="font-display text-base font-bold text-[#231B15] dark:text-[#F3ECE1]">
                History ({visibleRollLog.length})
              </h1>
              <span className="font-mono tabular-nums text-[11px] text-[#6D5848] dark:text-[#A89786]">
                ·{' '}
                {obrState.isAvailable
                  ? `Room ${obrState.partyCount}P`
                  : 'Local'}
              </span>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setShowControlsInFull((v) => !v)}
                className="gba-btn inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-[#231B15] dark:text-[#F3ECE1] bg-[#FFFDF9] dark:bg-[#26211D] hover:bg-[#EFE5D6] dark:hover:bg-[#322B26] cursor-pointer"
              >
                <Dices className="w-3.5 h-3.5 text-[#C62828] dark:text-red-400" />
                <span>Dice Tray</span>
                {showControlsInFull ? (
                  <ChevronUp className="w-3.5 h-3.5" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" />
                )}
              </button>

              {visibleRollLog.length > 0 && (
                <button
                  type="button"
                  onClick={clearRollLog}
                  className="gba-btn inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-[#6D5848] dark:text-[#A89786] hover:text-[#B91C1C] dark:hover:text-red-400 bg-[#FFFDF9] dark:bg-[#26211D] hover:bg-rose-50 dark:hover:bg-rose-950/50 hover:border-rose-300 dark:hover:border-rose-700/60 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Clear</span>
                </button>
              )}
            </div>
          </div>

          {showControlsInFull && (
            <div className="pt-2 border-t border-[#E6DAC8] dark:border-[#3E342D] space-y-2">
              {/* Row 1: Single-row Dis/N/Adv + Mod +/- + Visibility + Engine */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 shrink-0 flex-nowrap">
                  <RollModeToggle value={rollMode} onChange={setRollMode} size="sm" />
                  <CustomModifierControl
                    value={customRollModifier}
                    onChange={setCustomRollModifier}
                    compact
                  />
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <div className="inline-flex items-center gap-0.5 p-0.5 rounded-lg border border-[#CBB59D] dark:border-[#3E342D] bg-[#FFFDF9] dark:bg-[#26211D] shrink-0">
                    <button
                      type="button"
                      onClick={() => setRollVisibility('visible')}
                      className={`inline-flex items-center gap-1 h-7 px-2.5 rounded text-xs font-semibold cursor-pointer whitespace-nowrap ${
                        rollVisibility === 'visible'
                          ? 'bg-[#15803D] text-white'
                          : 'text-[#6D5848] dark:text-[#A89786] hover:text-[#231B15] dark:hover:text-[#F3ECE1]'
                      }`}
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>All</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setRollVisibility('hidden')}
                      className={`inline-flex items-center gap-1 h-7 px-2.5 rounded text-xs font-semibold cursor-pointer whitespace-nowrap ${
                        rollVisibility === 'hidden'
                          ? 'bg-[#6B21A8] text-white'
                          : 'text-[#6D5848] dark:text-[#A89786] hover:text-[#231B15] dark:hover:text-[#F3ECE1]'
                      }`}
                    >
                      <EyeOff className="w-3.5 h-3.5" />
                      <span>GM</span>
                    </button>
                  </div>

                  <select
                    value={diceIntegrationMode}
                    onChange={(e) =>
                      setDiceIntegrationMode(e.target.value as 'internal' | 'obr-dice-plus')
                    }
                    aria-label="Dice Integration Mode"
                    className="gba-well h-8 px-2 text-[#231B15] dark:text-[#F3ECE1] text-xs w-auto"
                  >
                    <option
                      value="internal"
                      className="bg-[#FFFDF9] dark:bg-[#1E1A17] text-[#231B15] dark:text-[#F3ECE1]"
                    >
                      WitchDice + OBR
                    </option>
                    <option
                      value="obr-dice-plus"
                      className="bg-[#FFFDF9] dark:bg-[#1E1A17] text-[#231B15] dark:text-[#F3ECE1]"
                    >
                      WitchDice + Dice+
                    </option>
                  </select>
                </div>
              </div>

              {/* Row 2: Quick Die Tray + Custom Formula */}
              <div className="flex flex-col lg:flex-row lg:items-center gap-2">
                <div className="flex flex-wrap items-center gap-1 shrink-0">
                  {QUICK_DICE.map((die) => (
                    <button
                      key={die.label}
                      type="button"
                      onClick={() => handleQuickDieRoll(die.expr, die.label)}
                      className="gba-btn h-8 px-2.5 font-mono text-xs font-bold text-[#92400E] dark:text-amber-300 bg-[#FFFDF9] dark:bg-[#26211D] hover:bg-[#EFE5D6] dark:hover:bg-[#322B26] cursor-pointer"
                      title={`Roll ${die.expr}`}
                    >
                      {die.label}
                    </button>
                  ))}
                </div>

                <form
                  onSubmit={handleCustomRoll}
                  className="flex-1 flex flex-wrap sm:flex-nowrap items-center gap-1.5 min-w-0"
                >
                  <input
                    type="text"
                    value={customLabel}
                    onChange={(e) => setCustomLabel(e.target.value)}
                    placeholder="Keterangan cek..."
                    aria-label="Roll check description"
                    className="gba-well flex-1 min-w-[120px] h-8 px-2.5 text-xs text-[#231B15] dark:text-[#F3ECE1] placeholder:text-[#8C7664] dark:placeholder:text-[#8C7B6B] focus:outline-none"
                  />
                  <input
                    type="text"
                    value={customExpr}
                    onChange={(e) => {
                      setCustomExpr(e.target.value);
                      if (customError) setCustomError(null);
                    }}
                    placeholder="1d20 + 5"
                    aria-label="Custom dice formula"
                    className="gba-well w-28 sm:w-32 h-8 px-2.5 text-xs font-mono text-[#231B15] dark:text-[#F3ECE1] placeholder:text-[#8C7664] dark:placeholder:text-[#8C7B6B] focus:outline-none"
                  />
                  <button
                    type="submit"
                    className="gba-btn h-8 inline-flex items-center gap-1 px-3 text-xs font-semibold text-white bg-[#C62828] hover:bg-[#B71C1C] border-[#991B1B] cursor-pointer shrink-0"
                  >
                    <Dices className="w-3.5 h-3.5" />
                    <span>Roll</span>
                  </button>
                </form>
              </div>
              {customError && (
                <p className="text-xs font-medium text-[#B91C1C] dark:text-red-400">{customError}</p>
              )}
            </div>
          )}
        </section>

        {/* Player & Category Filters */}
        <section className="gba-panel p-3 space-y-2.5">
          <div className="flex flex-wrap items-center gap-2 justify-between">
            {/* Player Filter Pills */}
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#4B3B2E] dark:text-[#CFC1B2] mr-1">
                <Users className="w-3.5 h-3.5 text-[#0284C7] dark:text-sky-400" />
                Player:
              </span>
              <button
                type="button"
                onClick={() => setSelectedPlayer('all')}
                className={`gba-btn px-2 py-0.5 text-[11px] font-mono cursor-pointer ${
                  selectedPlayer === 'all'
                    ? 'bg-[#FEF3C7] dark:bg-amber-950/60 border-[#D97706] dark:border-amber-700/60 text-[#92400E] dark:text-amber-300 font-bold'
                    : 'bg-[#FFFDF9] dark:bg-[#26211D] text-[#6D5848] dark:text-[#A89786] hover:text-[#231B15] dark:hover:text-[#F3ECE1]'
                }`}
              >
                Semua ({visibleRollLog.length})
              </button>
              {playerFilters.map((pf) => (
                <button
                  key={pf.name}
                  type="button"
                  onClick={() => setSelectedPlayer(pf.name)}
                  className={`gba-btn px-2 py-0.5 text-[11px] font-mono cursor-pointer ${
                    selectedPlayer === pf.name
                      ? 'bg-[#0369A1] border-[#0C4A6E] text-white font-bold'
                      : 'bg-[#FFFDF9] dark:bg-[#26211D] text-[#6D5848] dark:text-[#A89786] hover:text-[#231B15] dark:hover:text-[#F3ECE1]'
                  }`}
                >
                  {pf.name} ({pf.count})
                </button>
              ))}
            </div>

            {/* Category + Search */}
            <div className="flex flex-wrap items-center gap-1.5 w-full sm:w-auto">
              <div className="relative flex items-center">
                <Filter className="w-3 h-3 text-[#8C7664] dark:text-[#8C7B6B] absolute left-2 pointer-events-none" />
                <select
                  value={selectedCategory}
                  onChange={(e) =>
                    setSelectedCategory(e.target.value as 'all' | RollCategory)
                  }
                  aria-label="Filter roll category"
                  className="gba-well pl-6 pr-2 py-1 text-xs text-[#231B15] dark:text-[#F3ECE1]"
                >
                  {CATEGORY_FILTER_OPTIONS.map((opt) => (
                    <option
                      key={opt.id}
                      value={opt.id}
                      className="bg-[#FFFDF9] dark:bg-[#1E1A17] text-[#231B15] dark:text-[#F3ECE1]"
                    >
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="relative flex-1 sm:w-44">
                <Search className="w-3 h-3 text-[#8C7664] dark:text-[#8C7B6B] absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cari nama / cek..."
                  aria-label="Search roll history"
                  className="gba-well w-full pl-6 pr-2 py-1 text-xs text-[#231B15] dark:text-[#F3ECE1] placeholder:text-[#8C7664] dark:placeholder:text-[#8C7B6B] focus:outline-none"
                />
              </div>
            </div>
          </div>
        </section>

        {/* Full-Width Roll History Grid */}
        {filteredRolls.length === 0 ? (
          <section className="gba-panel p-8 text-center space-y-2 flex flex-col items-center">
            <PokeballIcon variant="poke" className="w-9 h-9" />
            <p className="font-display text-xs font-bold text-[#231B15] dark:text-[#F3ECE1] uppercase">
              {visibleRollLog.length === 0
                ? 'Belum ada History Roll'
                : 'Tidak ada roll yang cocok dengan filter'}
            </p>
            <p className="text-xs text-[#6D5848] dark:text-[#A89786] max-w-md">
              {visibleRollLog.length === 0
                ? 'Semua roll dari Anda, player lain, dan GM akan tampil lengkap di sini beserta dadu individual dan keterangan ceknya.'
                : 'Coba ubah filter Player, Kategori, atau kata kunci pencarian.'}
            </p>
          </section>
        ) : (
          <section className="grid grid-cols-1 md:grid-cols-2 2xl:grid-cols-3 gap-3">
            {filteredRolls.map((roll) => renderRollCard(roll))}
          </section>
        )}
      </main>
    );
  }

  /* ------------------------------------------------------------------ */
  /* DOCKED RIGHT SIDEBAR MODE (xl+ when viewing Sheet or Initiative)   */
  /* ------------------------------------------------------------------ */
  return (
    <aside className="w-full xl:w-[340px] border-l border-[#D5C2AE] dark:border-[#3E342D] shrink-0 bg-[#F5EFE2] dark:bg-[#1A1613] flex flex-col h-full min-h-0">
      {/* Header & Roll Controls */}
      <div className="p-3 border-b border-[#D5C2AE] dark:border-[#3E342D] space-y-2 shrink-0">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-sm font-bold text-[#231B15] dark:text-[#F3ECE1] truncate">
            Roll Log ({visibleRollLog.length})
          </h2>
          <div className="flex items-center gap-1.5 shrink-0">
            {onExpandTab && (
              <button
                type="button"
                onClick={onExpandTab}
                title="Buka Tab History Penuh"
                className="gba-btn inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold text-[#92400E] dark:text-amber-300 bg-[#FFFDF9] dark:bg-[#26211D] hover:bg-[#EFE5D6] dark:hover:bg-[#322B26] cursor-pointer"
              >
                <Maximize2 className="w-3 h-3" />
                <span>Full Tab</span>
              </button>
            )}
            {visibleRollLog.length > 0 && (
              <button
                type="button"
                onClick={clearRollLog}
                className="inline-flex items-center gap-1 text-xs text-[#6D5848] dark:text-[#A89786] hover:text-[#B91C1C] dark:hover:text-red-400 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Clear</span>
              </button>
            )}
            {onCloseMobile && (
              <button
                type="button"
                onClick={onCloseMobile}
                aria-label="Close Roll Log"
                className="xl:hidden p-1 text-[#6D5848] dark:text-[#A89786] hover:text-[#231B15] dark:hover:text-[#F3ECE1] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* Single-Row Dis / N / Adv + Custom Modifier + Visibility */}
        <div className="flex items-center justify-between gap-1.5 flex-nowrap">
          <div className="flex items-center gap-1.5 shrink-0 flex-nowrap">
            <RollModeToggle value={rollMode} onChange={setRollMode} size="xs" />
            <CustomModifierControl
              value={customRollModifier}
              onChange={setCustomRollModifier}
              compact
            />
          </div>

          <button
            type="button"
            onClick={() =>
              setRollVisibility(rollVisibility === 'visible' ? 'hidden' : 'visible')
            }
            title="Toggle Visible vs Hidden (GM + Roller only)"
            className={`gba-btn h-7 inline-flex items-center gap-1 px-2 text-xs font-semibold cursor-pointer shrink-0 whitespace-nowrap ${
              rollVisibility === 'hidden'
                ? 'bg-[#6B21A8] border-[#581C87] text-white'
                : 'bg-[#FFFDF9] dark:bg-[#26211D] text-[#231B15] dark:text-[#F3ECE1] hover:bg-[#F5EFE2] dark:hover:bg-[#322B26]'
            }`}
          >
            {rollVisibility === 'hidden' ? (
              <>
                <EyeOff className="w-3.5 h-3.5" />
                <span>GM</span>
              </>
            ) : (
              <>
                <Eye className="w-3.5 h-3.5 text-[#15803D] dark:text-emerald-400" />
                <span>All</span>
              </>
            )}
          </button>
        </div>

        {/* Compact Quick Die Strip */}
        <div className="flex items-center justify-between gap-1">
          {QUICK_DICE.map((die) => (
            <button
              key={die.label}
              type="button"
              onClick={() => handleQuickDieRoll(die.expr, die.label)}
              className="gba-btn flex-1 py-1 font-mono text-[10px] font-bold text-[#92400E] dark:text-amber-300 bg-[#FFFDF9] dark:bg-[#26211D] hover:bg-[#EFE5D6] dark:hover:bg-[#322B26] cursor-pointer"
              title={`Roll ${die.expr}`}
            >
              {die.label}
            </button>
          ))}
        </div>

        {/* Custom Dice Expression + Purpose Label */}
        <form onSubmit={handleCustomRoll} className="space-y-1.5">
          <input
            type="text"
            value={customLabel}
            onChange={(e) => setCustomLabel(e.target.value)}
            placeholder="Untuk cek apa? (misal: Cek Jebakan)"
            aria-label="Roll check description"
            className="gba-well bg-[#FFFDF9] dark:bg-[#1E1A17] w-full px-2.5 py-1.5 text-xs text-[#231B15] dark:text-[#F3ECE1] placeholder:text-[#8C7664] dark:placeholder:text-[#8C7B6B] focus:outline-none"
          />
          <div className="flex items-center gap-1.5">
            <input
              type="text"
              value={customExpr}
              onChange={(e) => {
                setCustomExpr(e.target.value);
                if (customError) setCustomError(null);
              }}
              placeholder="1d20+5 / 4d6kh3 / 2d6!"
              aria-label="Custom dice formula"
              className="gba-well bg-[#FFFDF9] dark:bg-[#1E1A17] flex-1 px-2.5 py-1.5 text-xs font-mono text-[#231B15] dark:text-[#F3ECE1] placeholder:text-[#8C7664] dark:placeholder:text-[#8C7B6B] focus:outline-none"
            />
            <button
              type="submit"
              className="gba-btn inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-[#C62828] hover:bg-[#B71C1C] border-[#991B1B] cursor-pointer shrink-0"
            >
              <Dices className="w-3.5 h-3.5" />
              <span>Roll</span>
            </button>
          </div>
          {customError && <p className="text-xs font-medium text-[#B91C1C] dark:text-red-400">{customError}</p>}
        </form>
      </div>

      {/* Roll Log List */}
      <div className="flex-1 overflow-y-auto p-3 space-y-2.5 gba-canvas-bg">
        {visibleRollLog.length === 0 ? (
          <div className="gba-panel p-6 text-center space-y-2 flex flex-col items-center">
            <PokeballIcon variant="poke" className="w-8 h-8" />
            <p className="font-display text-xs font-bold text-[#231B15] dark:text-[#F3ECE1]">BELUM ADA HISTORY ROLL</p>
            <p className="text-xs text-[#6D5848] dark:text-[#A89786]">
              Setiap roll Ability, Save, Skill, Move, atau Initiative akan muncul di sini.
            </p>
          </div>
        ) : (
          visibleRollLog.map((roll) => renderRollCard(roll))
        )}
      </div>

      {/* OBR Context Footer */}
      <div className="px-4 py-2 border-t border-[#D5C2AE] dark:border-[#3E342D] bg-[#EFE5D6] dark:bg-[#1E1A17] text-xs text-[#4B3B2E] dark:text-[#CFC1B2] flex items-center justify-between">
        <span>
          {obrState.isAvailable
            ? `Owlbear Room (${obrState.partyCount})`
            : 'Browser Preview'}
        </span>
        <span className="font-mono text-[10px] font-bold text-[#92400E] dark:text-amber-300">{obrState.role}</span>
      </div>
    </aside>
  );
}
