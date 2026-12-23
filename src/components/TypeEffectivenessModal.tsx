import { ArrowRightLeft, BookOpen, Calculator, Grid3x3, Shield, Swords, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { selectActiveCharacter, useCharacterStore } from '../store/useCharacterStore';
import { PokemonType } from '../types/pokemon5e';
import { isRollVisibleToViewer, POKEMON_TYPES, TYPE_STYLES } from '../utils/pokemon5eRules';
import {
  calculateTypeDamage,
  evaluateMatchup,
  formatMultiplier,
  getAttackerProfile,
  getDefenderProfile,
  getSingleTypeMultiplier,
  TYPE_SHORT_LABELS,
  TypeMultiplier,
  TypeRuleMode,
} from '../utils/typeEffectiveness';

interface TypeEffectivenessModalProps {
  onClose: () => void;
  initialAttackType?: PokemonType;
  initialDefenderTypes?: PokemonType[];
}

type ModalTab = 'calculator' | 'chart' | 'rules';

function getResultSurfaceClasses(mult: TypeMultiplier): string {
  switch (mult) {
    case 0:
      return 'bg-stone-100 dark:bg-stone-900/75 border-stone-400 dark:border-stone-600 text-stone-800 dark:text-stone-200';
    case 0.25:
    case 0.5:
      return 'bg-sky-50 dark:bg-sky-950/55 border-sky-400 dark:border-sky-700 text-sky-900 dark:text-sky-200';
    case 2:
    case 4:
      return 'bg-rose-50 dark:bg-rose-950/55 border-rose-400 dark:border-rose-700 text-rose-900 dark:text-rose-200';
    default:
      return 'bg-[#F7F1E4] dark:bg-[#26211D] border-[#CBB59D] dark:border-[#4A3E36] text-[#231B15] dark:text-[#F3ECE1]';
  }
}

function getMatrixCellClasses(mult: 0 | 0.5 | 1 | 2, isCrosshair: boolean): string {
  if (mult === 2) {
    return isCrosshair
      ? 'bg-emerald-600 text-white font-bold'
      : 'bg-emerald-100 dark:bg-emerald-950/75 text-emerald-900 dark:text-emerald-300 font-bold hover:bg-emerald-200 dark:hover:bg-emerald-900/70';
  }
  if (mult === 0.5) {
    return isCrosshair
      ? 'bg-rose-600 text-white font-bold'
      : 'bg-rose-100 dark:bg-rose-950/75 text-rose-900 dark:text-rose-300 font-bold hover:bg-rose-200 dark:hover:bg-rose-900/70';
  }
  if (mult === 0) {
    return isCrosshair
      ? 'bg-stone-700 text-white font-bold'
      : 'bg-stone-200 dark:bg-stone-800 text-stone-700 dark:text-stone-300 font-bold hover:bg-stone-300 dark:hover:bg-stone-700';
  }
  return isCrosshair
    ? 'bg-[#EAE0CE] dark:bg-[#322B26]'
    : 'bg-[#FFFDF9] dark:bg-[#1E1A17] hover:bg-[#F5EFE2] dark:hover:bg-[#2A2420]';
}

function TypeChipButton({
  type,
  active,
  onClick,
  size = 'sm',
}: {
  type: PokemonType;
  active?: boolean;
  onClick: () => void;
  size?: 'xs' | 'sm';
}) {
  const style = TYPE_STYLES[type];
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded border font-mono font-semibold uppercase tracking-wide transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
        size === 'xs' ? 'px-2 py-0.5 text-[11px]' : 'px-2.5 py-1.5 text-[11px] min-h-[34px] sm:min-h-[30px]'
      } ${
        active
          ? 'bg-[#231B15] dark:bg-[#F3ECE1] text-[#FFFDF9] dark:text-[#1A1613] border-[#231B15] dark:border-[#F3ECE1]'
          : `${style.bg} ${style.text} ${style.border} hover:brightness-95 dark:hover:brightness-110`
      }`}
    >
      {type}
    </button>
  );
}

export function TypeEffectivenessModal({
  onClose,
  initialAttackType,
  initialDefenderTypes,
}: TypeEffectivenessModalProps) {
  const activeChar = useCharacterStore(selectActiveCharacter);
  const rollLog = useCharacterStore((s) => s.rollLog);
  const obrState = useCharacterStore((s) => s.obrState);

  const activePokemon = activeChar.kind === 'pokemon' ? activeChar : null;

  const [tab, setTab] = useState<ModalTab>('calculator');
  const [ruleMode, setRuleMode] = useState<TypeRuleMode>('5e');
  const [attackType, setAttackType] = useState<PokemonType>(
    initialAttackType ?? activePokemon?.moves[0]?.type ?? activePokemon?.types[0] ?? 'Fire'
  );
  const [defendType1, setDefendType1] = useState<PokemonType>(
    initialDefenderTypes?.[0] ?? activePokemon?.types[0] ?? 'Grass'
  );
  const [defendType2, setDefendType2] = useState<PokemonType | ''>(
    initialDefenderTypes?.[1] ?? activePokemon?.types[1] ?? ''
  );
  const [rawDamageInput, setRawDamageInput] = useState('12');
  const [chartSelectedAtk, setChartSelectedAtk] = useState<PokemonType | null>(null);
  const [chartSelectedDef, setChartSelectedDef] = useState<PokemonType | null>(null);

  const latestDamageRoll = useMemo(() => {
    const visible = rollLog.filter((r) => isRollVisibleToViewer(r, obrState));
    return visible.find((r) => r.category === 'damage') ?? visible[0];
  }, [rollLog, obrState]);

  const activeMoveTypes = useMemo(() => {
    if (!activePokemon) return [];
    return Array.from(new Set(activePokemon.moves.map((m) => m.type)));
  }, [activePokemon]);

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handleKey);
    return () => document.removeEventListener('keydown', handleKey);
  }, [onClose]);

  const defendTypes = useMemo<PokemonType[]>(() => {
    if (defendType2 && defendType2 !== defendType1) {
      return [defendType1, defendType2];
    }
    return [defendType1];
  }, [defendType1, defendType2]);

  const matchup = useMemo(
    () => evaluateMatchup(attackType, defendTypes, ruleMode),
    [attackType, defendTypes, ruleMode]
  );

  const defenderProfile = useMemo(
    () => getDefenderProfile(defendTypes, ruleMode),
    [defendTypes, ruleMode]
  );

  const attackerProfile = useMemo(
    () => getAttackerProfile(attackType),
    [attackType]
  );

  const parsedRawDamage = Math.max(0, parseInt(rawDamageInput || '0', 10) || 0);
  const adjustedDamage = calculateTypeDamage(parsedRawDamage, matchup.multiplier);

  const handleLoadActiveDefender = () => {
    if (!activePokemon) return;
    setDefendType1(activePokemon.types[0] ?? 'Normal');
    setDefendType2(activePokemon.types[1] ?? '');
  };

  const handleSwapTypes = () => {
    const prevAtk = attackType;
    setAttackType(defendType1);
    setDefendType1(prevAtk);
    setDefendType2('');
  };

  const handleChartCellClick = (atk: PokemonType, def: PokemonType) => {
    setChartSelectedAtk(atk);
    setChartSelectedDef(def);
    setAttackType(atk);
    setDefendType1(def);
    setDefendType2('');
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#231B15]/50 dark:bg-black/70 backdrop-blur-[1px] flex items-center justify-center p-2 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="type-chart-modal-title"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="gba-panel w-full max-w-4xl overflow-hidden flex flex-col max-h-[92vh] shadow-xl">
        {/* Header */}
        <div className="px-4 sm:px-5 py-3 bg-[#B91C1C] dark:bg-[#7F1D1D] border-b border-[#8C1D1D] dark:border-[#5C1414] flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h2
              id="type-chart-modal-title"
              className="font-display text-sm font-bold text-white uppercase tracking-wide truncate"
            >
              Type Effectiveness Helper
            </h2>
            <p className="text-xs text-rose-100/90 mt-0.5 truncate">
              Pokémon 5e matchups, quick damage calculator, and 18×18 chart
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Type Effectiveness Modal"
            className="gba-btn p-1.5 bg-[#FFFDF9] dark:bg-[#26211D] hover:bg-[#F4ECE0] dark:hover:bg-[#322B26] border-[#8C1D1D] dark:border-[#5C1414] text-[#231B15] dark:text-[#F3ECE1] cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Navigation Tabs + Rule Mode Toggle */}
        <div className="px-4 sm:px-5 py-2 bg-[#F4ECE0] dark:bg-[#1A1613] border-b border-[#D5C2AE] dark:border-[#3E342D] flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-1" role="tablist" aria-label="Type Helper Views">
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'calculator'}
              onClick={() => setTab('calculator')}
              className={`gba-btn inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold cursor-pointer whitespace-nowrap ${
                tab === 'calculator'
                  ? 'bg-[#FFFDF9] dark:bg-[#26211D] text-[#B91C1C] dark:text-red-400 border-[#9E7352] dark:border-[#6B5A4D]'
                  : 'bg-transparent border-transparent text-[#6D5848] dark:text-[#A89786] hover:text-[#231B15] dark:hover:text-[#F3ECE1]'
              }`}
            >
              <Calculator className="w-3.5 h-3.5" />
              <span>Calculator</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'chart'}
              onClick={() => setTab('chart')}
              className={`gba-btn inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold cursor-pointer whitespace-nowrap ${
                tab === 'chart'
                  ? 'bg-[#FFFDF9] dark:bg-[#26211D] text-[#B91C1C] dark:text-red-400 border-[#9E7352] dark:border-[#6B5A4D]'
                  : 'bg-transparent border-transparent text-[#6D5848] dark:text-[#A89786] hover:text-[#231B15] dark:hover:text-[#F3ECE1]'
              }`}
            >
              <Grid3x3 className="w-3.5 h-3.5" />
              <span>Type Chart</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'rules'}
              onClick={() => setTab('rules')}
              className={`gba-btn inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold cursor-pointer whitespace-nowrap ${
                tab === 'rules'
                  ? 'bg-[#FFFDF9] dark:bg-[#26211D] text-[#B91C1C] dark:text-red-400 border-[#9E7352] dark:border-[#6B5A4D]'
                  : 'bg-transparent border-transparent text-[#6D5848] dark:text-[#A89786] hover:text-[#231B15] dark:hover:text-[#F3ECE1]'
              }`}
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>5e Rules</span>
            </button>
          </div>

          {tab !== 'rules' && (
            <div className="inline-flex items-center gap-1 bg-[#EAE0CE] dark:bg-[#26211D] border border-[#CBB59D] dark:border-[#3E342D] rounded-md p-0.5">
              <button
                type="button"
                onClick={() => setRuleMode('5e')}
                title="poke5e.app rules: dual-type weaknesses/resistances do not stack beyond 2× / ½×"
                className={`px-2 py-1 text-[11px] font-semibold rounded cursor-pointer whitespace-nowrap transition-colors ${
                  ruleMode === '5e'
                    ? 'bg-[#FFFDF9] dark:bg-[#1E1A17] text-[#231B15] dark:text-[#F3ECE1] shadow-xs'
                    : 'text-[#6D5848] dark:text-[#A89786]'
                }`}
              >
                5e Cap (2×/½×)
              </button>
              <button
                type="button"
                onClick={() => setRuleMode('stacked')}
                title="Standard video game stacking: allow 4× double vulnerability and ¼× double resistance"
                className={`px-2 py-1 text-[11px] font-semibold rounded cursor-pointer whitespace-nowrap transition-colors ${
                  ruleMode === 'stacked'
                    ? 'bg-[#FFFDF9] dark:bg-[#1E1A17] text-[#231B15] dark:text-[#F3ECE1] shadow-xs'
                    : 'text-[#6D5848] dark:text-[#A89786]'
                }`}
              >
                Stacked (4×/¼×)
              </button>
            </div>
          )}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {tab === 'calculator' && (
            <>
              {/* Result Focal Banner + Quick Damage Calculator */}
              <div className={`rounded-lg border p-3.5 sm:p-4 space-y-3 ${getResultSurfaceClasses(matchup.multiplier)}`}>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs font-medium opacity-85">
                      <span>{attackType} Move</span>
                      <span aria-hidden="true">→</span>
                      <span>{defendTypes.join(' / ')} Target</span>
                    </div>
                    <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                      <span className="font-mono tabular-nums text-2xl sm:text-3xl font-bold leading-none">
                        {formatMultiplier(matchup.multiplier)}
                      </span>
                      <span className="font-display text-base sm:text-lg font-bold">
                        {matchup.label}
                      </span>
                    </div>
                    <div className="text-xs opacity-90">
                      {matchup.perType
                        .map((p) => `${p.type}: ${formatMultiplier(p.mult)}`)
                        .join(' × ')}
                      {matchup.perType.length > 1 && ` = ${formatMultiplier(matchup.rawProduct)}`}
                      {matchup.wasCappedBy5e &&
                        ` · 5e rule caps at ${formatMultiplier(matchup.multiplier)}`}
                      {matchup.multiplier === 0 && ' · Immune to secondary effects of damaging moves'}
                    </div>
                  </div>

                  {/* Quick Damage Helper */}
                  <div className="flex flex-col gap-1.5 sm:items-end shrink-0">
                    <div className="flex items-center gap-2">
                      <label htmlFor="type-calc-raw-dmg" className="text-[11px] font-semibold uppercase tracking-wide opacity-80">
                        Raw Dmg
                      </label>
                      <input
                        id="type-calc-raw-dmg"
                        type="number"
                        min={0}
                        max={999}
                        value={rawDamageInput}
                        onChange={(e) => setRawDamageInput(e.target.value)}
                        className="w-20 px-2 py-1 text-right font-mono tabular-nums text-sm font-bold rounded border border-current/30 bg-white/80 dark:bg-black/35 focus:outline-none focus:ring-2 focus:ring-current/40"
                      />
                      <span className="text-xs font-medium opacity-75">→</span>
                      <div className="text-right min-w-[54px]">
                        <div className="font-mono tabular-nums text-xl font-bold leading-none">
                          {adjustedDamage}
                        </div>
                        <div className="text-[10px] opacity-75 mt-0.5">HP lost</div>
                      </div>
                    </div>
                    {latestDamageRoll && (
                      <button
                        type="button"
                        onClick={() => setRawDamageInput(String(latestDamageRoll.total))}
                        className="text-[11px] font-medium underline opacity-85 hover:opacity-100 cursor-pointer self-start sm:self-end"
                      >
                        Use latest roll: {latestDamageRoll.label} ({latestDamageRoll.total})
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* Selectors */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {/* Attacking Move Type */}
                <div className="space-y-2 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <Swords className="w-3.5 h-3.5 text-[#B91C1C] dark:text-red-400" />
                      <h3 className="font-display text-xs font-bold uppercase tracking-wide text-[#231B15] dark:text-[#F3ECE1]">
                        Attacking Move Type
                      </h3>
                    </div>
                    <button
                      type="button"
                      onClick={handleSwapTypes}
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-[#6D5848] dark:text-[#A89786] hover:text-[#231B15] dark:hover:text-[#F3ECE1] cursor-pointer"
                      title="Swap attacker and primary defender type"
                    >
                      <ArrowRightLeft className="w-3 h-3" />
                      <span>Swap</span>
                    </button>
                  </div>

                  {activeMoveTypes.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[#6D5848] dark:text-[#A89786]">
                      <span>{activePokemon?.name} moves:</span>
                      {activeMoveTypes.map((mt) => (
                        <button
                          key={mt}
                          type="button"
                          onClick={() => setAttackType(mt)}
                          className={`underline font-semibold cursor-pointer ${
                            attackType === mt
                              ? 'text-[#B91C1C] dark:text-red-400'
                              : 'text-[#4B3B2E] dark:text-[#CFC1B2] hover:text-[#231B15] dark:hover:text-[#F3ECE1]'
                          }`}
                        >
                          {mt}
                        </button>
                      ))}
                    </div>
                  )}

                  <div className="flex flex-wrap gap-1.5">
                    {POKEMON_TYPES.map((type) => (
                      <TypeChipButton
                        key={type}
                        type={type}
                        active={attackType === type}
                        onClick={() => setAttackType(type)}
                      />
                    ))}
                  </div>
                </div>

                {/* Defending Target Type(s) */}
                <div className="space-y-3 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <Shield className="w-3.5 h-3.5 text-[#0284C7] dark:text-sky-400" />
                      <h3 className="font-display text-xs font-bold uppercase tracking-wide text-[#231B15] dark:text-[#F3ECE1]">
                        Defending Pokémon Type(s)
                      </h3>
                    </div>
                    {activePokemon && (
                      <button
                        type="button"
                        onClick={handleLoadActiveDefender}
                        className="text-[11px] font-medium text-[#1D4ED8] dark:text-sky-400 hover:underline cursor-pointer whitespace-nowrap"
                      >
                        Use {activePokemon.name}
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label htmlFor="def-type-1" className="block text-[11px] font-medium text-[#6D5848] dark:text-[#A89786] mb-1">
                        Primary Type
                      </label>
                      <select
                        id="def-type-1"
                        value={defendType1}
                        onChange={(e) => {
                          const next = e.target.value as PokemonType;
                          setDefendType1(next);
                          if (defendType2 === next) setDefendType2('');
                        }}
                        className="gba-well w-full px-2.5 py-2 text-xs font-semibold text-[#231B15] dark:text-[#F3ECE1] bg-[#FFFDF9] dark:bg-[#26211D] cursor-pointer"
                      >
                        {POKEMON_TYPES.map((t) => (
                          <option key={t} value={t}>
                            {t}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label htmlFor="def-type-2" className="block text-[11px] font-medium text-[#6D5848] dark:text-[#A89786] mb-1">
                        Secondary Type
                      </label>
                      <select
                        id="def-type-2"
                        value={defendType2}
                        onChange={(e) => setDefendType2(e.target.value as PokemonType | '')}
                        className="gba-well w-full px-2.5 py-2 text-xs font-semibold text-[#231B15] dark:text-[#F3ECE1] bg-[#FFFDF9] dark:bg-[#26211D] cursor-pointer"
                      >
                        <option value="">None (Single Type)</option>
                        {POKEMON_TYPES.filter((t) => t !== defendType1).map((t) => (
                          <option key={t} value={t}>
                            {t}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {/* Defender Profile Summary */}
                  <div className="pt-2 border-t border-[#D5C2AE]/70 dark:border-[#3E342D] space-y-2.5">
                    <div className="text-[11px] font-semibold text-[#6D5848] dark:text-[#A89786]">
                      Defensive matchups for <strong className="text-[#231B15] dark:text-[#F3ECE1]">{defendTypes.join(' / ')}</strong> (click a type to test)
                    </div>

                    {defenderProfile.doubleVulnerable.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono tabular-nums text-[11px] font-bold text-rose-700 dark:text-rose-400 w-16 shrink-0">
                          4× Weak
                        </span>
                        {defenderProfile.doubleVulnerable.map((t) => (
                          <TypeChipButton
                            key={t}
                            type={t}
                            size="xs"
                            active={attackType === t}
                            onClick={() => setAttackType(t)}
                          />
                        ))}
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-mono tabular-nums text-[11px] font-bold text-rose-700 dark:text-rose-400 w-16 shrink-0">
                        2× Weak
                      </span>
                      {defenderProfile.vulnerable.length > 0 ? (
                        defenderProfile.vulnerable.map((t) => (
                          <TypeChipButton
                            key={t}
                            type={t}
                            size="xs"
                            active={attackType === t}
                            onClick={() => setAttackType(t)}
                          />
                        ))
                      ) : (
                        <span className="text-xs text-[#8C7664] dark:text-[#8C7B6B]">None</span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-mono tabular-nums text-[11px] font-bold text-sky-700 dark:text-sky-400 w-16 shrink-0">
                        ½× Resist
                      </span>
                      {defenderProfile.resistant.length > 0 ? (
                        defenderProfile.resistant.map((t) => (
                          <TypeChipButton
                            key={t}
                            type={t}
                            size="xs"
                            active={attackType === t}
                            onClick={() => setAttackType(t)}
                          />
                        ))
                      ) : (
                        <span className="text-xs text-[#8C7664] dark:text-[#8C7B6B]">None</span>
                      )}
                    </div>

                    {defenderProfile.doubleResistant.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono tabular-nums text-[11px] font-bold text-sky-700 dark:text-sky-400 w-16 shrink-0">
                          ¼× Resist
                        </span>
                        {defenderProfile.doubleResistant.map((t) => (
                          <TypeChipButton
                            key={t}
                            type={t}
                            size="xs"
                            active={attackType === t}
                            onClick={() => setAttackType(t)}
                          />
                        ))}
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-mono tabular-nums text-[11px] font-bold text-stone-600 dark:text-stone-400 w-16 shrink-0">
                        0× Immune
                      </span>
                      {defenderProfile.immune.length > 0 ? (
                        defenderProfile.immune.map((t) => (
                          <TypeChipButton
                            key={t}
                            type={t}
                            size="xs"
                            active={attackType === t}
                            onClick={() => setAttackType(t)}
                          />
                        ))
                      ) : (
                        <span className="text-xs text-[#8C7664] dark:text-[#8C7B6B]">None</span>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {/* Offensive Quick Summary for Selected Attacking Type */}
              <div className="pt-3 border-t border-[#D5C2AE]/75 dark:border-[#3E342D] grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div className="space-y-1">
                  <div className="font-semibold text-emerald-700 dark:text-emerald-400">
                    {attackType} hits 2× vs
                  </div>
                  <div className="text-[#4B3B2E] dark:text-[#CFC1B2]">
                    {attackerProfile.superEffective.length > 0
                      ? attackerProfile.superEffective.join(' · ')
                      : 'None'}
                  </div>
                </div>
                <div className="space-y-1">
                  <div className="font-semibold text-rose-700 dark:text-rose-400">
                    {attackType} hits ½× vs
                  </div>
                  <div className="text-[#4B3B2E] dark:text-[#CFC1B2]">
                    {attackerProfile.notVeryEffective.length > 0
                      ? attackerProfile.notVeryEffective.join(' · ')
                      : 'None'}
                  </div>
                </div>
                <div className="space-y-1">
                  <div className="font-semibold text-stone-600 dark:text-stone-400">
                    {attackType} hits 0× vs
                  </div>
                  <div className="text-[#4B3B2E] dark:text-[#CFC1B2]">
                    {attackerProfile.immune.length > 0
                      ? attackerProfile.immune.join(' · ')
                      : 'None'}
                  </div>
                </div>
              </div>
            </>
          )}

          {tab === 'chart' && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex flex-wrap items-center gap-3 text-[#4B3B2E] dark:text-[#CFC1B2]">
                  <span>
                    <strong className="text-emerald-700 dark:text-emerald-400 font-mono">2</strong> = Vulnerable (2×)
                  </span>
                  <span>
                    <strong className="text-rose-700 dark:text-rose-400 font-mono">½</strong> = Resistant (½×)
                  </span>
                  <span>
                    <strong className="text-stone-600 dark:text-stone-300 font-mono">0</strong> = Immune (0×)
                  </span>
                  <span className="text-[#8C7664] dark:text-[#8C7B6B]">Blank = Normal (1×)</span>
                </div>

                {chartSelectedAtk && chartSelectedDef && (
                  <button
                    type="button"
                    onClick={() => setTab('calculator')}
                    className="gba-btn px-2.5 py-1 text-[11px] font-semibold bg-[#FFFDF9] dark:bg-[#26211D] text-[#B91C1C] dark:text-red-400 cursor-pointer"
                  >
                    Open {chartSelectedAtk} → {chartSelectedDef} ({formatMultiplier(getSingleTypeMultiplier(chartSelectedAtk, chartSelectedDef))})
                  </button>
                )}
              </div>

              <div className="overflow-x-auto border border-[#CBB59D] dark:border-[#3E342D] rounded-lg">
                <table className="border-collapse text-[11px] font-mono tabular-nums w-full min-w-[660px]">
                  <thead>
                    <tr className="bg-[#F4ECE0] dark:bg-[#26211D]">
                      <th className="sticky left-0 z-10 bg-[#F4ECE0] dark:bg-[#26211D] border-b border-r border-[#CBB59D] dark:border-[#3E342D] px-2 py-1.5 text-left text-[10px] font-bold text-[#6D5848] dark:text-[#A89786]">
                        ATK ↓ / DEF →
                      </th>
                      {POKEMON_TYPES.map((def) => {
                        const style = TYPE_STYLES[def];
                        const isColActive = chartSelectedDef === def;
                        return (
                          <th
                            key={def}
                            title={`Defending: ${def}`}
                            className={`border-b border-r last:border-r-0 border-[#D5C2AE]/70 dark:border-[#3E342D] px-1 py-1.5 text-center font-bold ${
                              isColActive ? 'bg-[#231B15] text-[#FFFDF9] dark:bg-[#F3ECE1] dark:text-[#1A1613]' : `${style.bg} ${style.text}`
                            }`}
                          >
                            {TYPE_SHORT_LABELS[def]}
                          </th>
                        );
                      })}
                    </tr>
                  </thead>
                  <tbody>
                    {POKEMON_TYPES.map((atk) => {
                      const style = TYPE_STYLES[atk];
                      const isRowActive = chartSelectedAtk === atk;
                      return (
                        <tr key={atk}>
                          <th
                            scope="row"
                            title={`Attacking: ${atk}`}
                            className={`sticky left-0 z-10 border-b border-r border-[#CBB59D] dark:border-[#3E342D] px-2 py-1 text-left font-bold whitespace-nowrap ${
                              isRowActive
                                ? 'bg-[#231B15] text-[#FFFDF9] dark:bg-[#F3ECE1] dark:text-[#1A1613]'
                                : `${style.bg} ${style.text}`
                            }`}
                          >
                            {atk}
                          </th>
                          {POKEMON_TYPES.map((def) => {
                            const mult = getSingleTypeMultiplier(atk, def);
                            const isSelected = chartSelectedAtk === atk && chartSelectedDef === def;
                            const isCrosshair = isRowActive || chartSelectedDef === def;
                            return (
                              <td
                                key={def}
                                className={`border-b border-r last:border-r-0 border-[#D5C2AE]/55 dark:border-[#3E342D]/70 p-0 text-center ${
                                  isSelected ? 'ring-2 ring-inset ring-[#B91C1C] dark:ring-amber-400' : ''
                                }`}
                              >
                                <button
                                  type="button"
                                  onClick={() => handleChartCellClick(atk, def)}
                                  title={`${atk} → ${def}: ${formatMultiplier(mult)}`}
                                  className={`w-full h-7 flex items-center justify-center cursor-pointer transition-colors ${getMatrixCellClasses(
                                    mult,
                                    isCrosshair
                                  )}`}
                                >
                                  {mult === 2 ? '2' : mult === 0.5 ? '½' : mult === 0 ? '0' : ''}
                                </button>
                              </td>
                            );
                          })}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {tab === 'rules' && (
            <div className="divide-y divide-[#D5C2AE]/75 dark:divide-[#3E342D] text-xs sm:text-sm text-[#4B3B2E] dark:text-[#CFC1B2]">
              <div className="pb-3 space-y-1">
                <h3 className="font-display font-bold text-[#231B15] dark:text-[#F3ECE1]">
                  Vulnerability (2×) &amp; Resistance (½×)
                </h3>
                <p className="leading-relaxed">
                  Following D&amp;D 5e rules (as used by poke5e.app), a vulnerable target takes double damage and a resistant target takes half damage (rounded down).
                </p>
              </div>
              <div className="py-3 space-y-1">
                <h3 className="font-display font-bold text-[#231B15] dark:text-[#F3ECE1]">
                  Dual-Type Pokémon (No Stacking in 5e)
                </h3>
                <p className="leading-relaxed">
                  Vulnerability and resistance do not stack beyond 2× or ½× in standard Pokémon 5e rules. If one type is vulnerable and the other is resistant to the same attack, they cancel out to normal 1× damage. Toggle <strong>Stacked (4×/¼×)</strong> in the header if your table uses video-game multipliers instead.
                </p>
              </div>
              <div className="py-3 space-y-1">
                <h3 className="font-display font-bold text-[#231B15] dark:text-[#F3ECE1]">
                  Immunity (0×) &amp; Status Moves
                </h3>
                <p className="leading-relaxed">
                  Immunity always overrides weakness or resistance and reduces damage to 0. In poke5e.app, immune targets are also unaffected by secondary effects of damaging moves of that type, though non-damaging status moves (like Thunder Wave or Confuse Ray) can still affect them unless a specific rule states otherwise.
                </p>
              </div>
              <div className="py-3 space-y-1">
                <h3 className="font-display font-bold text-[#231B15] dark:text-[#F3ECE1]">
                  Order of Operations
                </h3>
                <p className="leading-relaxed">
                  Roll damage (doubling dice on a critical hit) → add Move Power modifier &amp; STAB → apply flat reductions or increases → multiply by type effectiveness (0×, ½×, 1×, or 2×) → round down to a whole number.
                </p>
              </div>
              <div className="pt-3 space-y-1">
                <h3 className="font-display font-bold text-[#231B15] dark:text-[#F3ECE1]">
                  STAB (Same Type Attack Bonus)
                </h3>
                <p className="leading-relaxed">
                  When a Pokémon uses a damaging move matching one of its own types, STAB adds extra flat damage to the roll before multiplying for vulnerability or resistance. This app automatically includes STAB on eligible moves in Battle Moves.
                </p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
