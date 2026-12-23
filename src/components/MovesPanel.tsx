import { AlertTriangle, Check, Crosshair, Edit3, Flame, Grid3x3, Minus, Plus, RotateCcw, ShieldAlert, Sparkles, Trash2, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
  AbilityKey,
  DamageModifierRule,
  Move,
  PokemonSheet,
  PokemonType,
} from '../types/pokemon5e';
import {
  Poke5eMoveRef,
  getPoke5eCatalogMoves,
  mapPoke5eRefToMove,
} from '../utils/poke5eImporter';
import {
  ABILITY_KEYS,
  ABILITY_LABELS,
  MAGNITUDE_TABLE,
  POKEMON_TYPES,
  TYPE_STYLES,
  clampRolloutComboStep,
  detectMoveSpecialMechanic,
  formatSignedModifier,
  getAbilityModifier,
  getEffectiveMoveDamageDice,
  getMoveAttackBonus,
  getMoveDamageBonus,
  getMoveSaveDc,
  getProficiencyBonus,
  getStatusActionWarning,
  hasMoveStab,
} from '../utils/pokemon5eRules';

interface MovesPanelProps {
  pokemon: PokemonSheet;
  onRollAttack: (move: Move) => void;
  onRollDamage: (
    move: Move,
    isCriticalDamage?: boolean,
    options?: { burrowedDouble?: boolean }
  ) => void;
  onAdjustPp: (moveId: string, delta: number) => void;
  onAddMove: (move: Omit<Move, 'id'>) => void;
  onUpdateMove: (moveId: string, patch: Partial<Move>) => void;
  onRemoveMove: (moveId: string) => void;
  onOpenTypeChart?: (ctx?: {
    attackType?: PokemonType;
    defenderTypes?: PokemonType[];
  }) => void;
}

const DAMAGE_MODIFIER_OPTIONS: Array<{ value: DamageModifierRule; label: string }> = [
  { value: 'move', label: '+ MOVE (Power Mod)' },
  { value: 'none', label: '+ 0 (No Power Mod)' },
  { value: 'level', label: '+ Pokémon Level' },
  { value: 'move-stab', label: '+ MOVE + Force STAB' },
  { value: 'move-plus-5', label: '+ MOVE + 5' },
  { value: 'move-plus-10', label: '+ MOVE + 10' },
];

type TargetingMode = 'attack' | 'save' | 'both' | 'autohit' | 'utility';

function getTargetingMode(move: Move): TargetingMode {
  if (move.isAttack && move.saveAbility) return 'both';
  if (move.isAttack) return 'attack';
  if (move.saveAbility) return 'save';
  if (move.isAutoHit) return 'autohit';
  return 'utility';
}

export function MovesPanel({
  pokemon,
  onRollAttack,
  onRollDamage,
  onAdjustPp,
  onAddMove,
  onUpdateMove,
  onRemoveMove,
  onOpenTypeChart,
}: MovesPanelProps) {
  const [showAddForm, setShowAddForm] = useState(false);
  const [catalogMoves, setCatalogMoves] = useState<Poke5eMoveRef[]>([]);

  // Add move form state
  const [name, setName] = useState('');
  const [type, setType] = useState<PokemonType>(pokemon.types[0] ?? 'Normal');
  const [movePower, setMovePower] = useState<AbilityKey>('str');
  const [damageDice, setDamageDice] = useState('1d8');
  const [damageModifierRule, setDamageModifierRule] = useState<DamageModifierRule>('move');
  const [ppMax, setPpMax] = useState(15);
  const [targeting, setTargeting] = useState<TargetingMode>('attack');
  const [saveAbility, setSaveAbility] = useState<AbilityKey>('dex');
  const [stabEligible, setStabEligible] = useState(true);
  const [critRange, setCritRange] = useState<number>(20);
  const [range, setRange] = useState('Melee (5 ft)');
  const [castingTime, setCastingTime] = useState('1 Action');
  const [description, setDescription] = useState('');
  const [draftFromCatalog, setDraftFromCatalog] = useState<Omit<Move, 'id'> | null>(null);

  // Inline edit state for existing moves
  const [editingMoveId, setEditingMoveId] = useState<string | null>(null);
  const [editPower, setEditPower] = useState<AbilityKey>('str');
  const [editDice, setEditDice] = useState('');
  const [editRule, setEditRule] = useState<DamageModifierRule>('move');
  const [editTargeting, setEditTargeting] = useState<TargetingMode>('attack');
  const [editSaveAbility, setEditSaveAbility] = useState<AbilityKey>('dex');
  const [editStabEligible, setEditStabEligible] = useState(true);
  const [editCritRange, setEditCritRange] = useState<number>(20);
  const [editAtkBonus, setEditAtkBonus] = useState<number>(0);
  const [editDmgBonus, setEditDmgBonus] = useState<number>(0);

  useEffect(() => {
    if (!showAddForm || catalogMoves.length > 0) return;
    let active = true;
    void getPoke5eCatalogMoves().then((list) => {
      if (active && list.length > 0) {
        setCatalogMoves(list);
      }
    });
    return () => {
      active = false;
    };
  }, [showAddForm, catalogMoves.length]);

  const catalogSuggestions = useMemo(() => {
    const q = name.trim().toLowerCase();
    if (!q || catalogMoves.length === 0) return [];
    return catalogMoves
      .filter(
        (mv) => mv.name.toLowerCase().includes(q) || mv.id.toLowerCase().includes(q)
      )
      .slice(0, 6);
  }, [name, catalogMoves]);

  const handleApplyCatalogMove = (ref: Poke5eMoveRef) => {
    const mapped = mapPoke5eRefToMove(ref, pokemon.level, pokemon.abilities);
    setDraftFromCatalog(mapped);
    setName(mapped.name);
    setType(mapped.type);
    setMovePower(mapped.movePower);
    setDamageDice(mapped.damageDice);
    setDamageModifierRule(mapped.damageModifierRule ?? 'move');
    setPpMax(mapped.ppMax);
    setTargeting(getTargetingMode({ id: 'tmp', ...mapped }));
    setSaveAbility(mapped.saveAbility ?? 'dex');
    setStabEligible(mapped.stabEligible);
    setCritRange(mapped.critRange ?? 20);
    setRange(mapped.range);
    setCastingTime(mapped.castingTime);
    setDescription(mapped.description);
  };

  const handleCreateMove = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;

    const isAttack = targeting === 'attack' || targeting === 'both';
    const hasSave = targeting === 'save' || targeting === 'both';
    const isAutoHit = targeting === 'autohit';

    onAddMove({
      ...(draftFromCatalog ?? {}),
      name: name.trim(),
      type,
      ppCurrent: ppMax,
      ppMax,
      movePower,
      damageDice: damageDice.trim(),
      damageModifierRule,
      isAttack,
      isAutoHit: isAutoHit || undefined,
      saveAbility: hasSave ? saveAbility : undefined,
      stabEligible,
      critRange: critRange < 20 ? critRange : undefined,
      range: range.trim() || 'Melee (5 ft)',
      castingTime: castingTime.trim() || '1 Action',
      description: description.trim(),
    });

    setName('');
    setDescription('');
    setDraftFromCatalog(null);
    setShowAddForm(false);
  };

  const startEditMove = (move: Move) => {
    setEditingMoveId(move.id);
    setEditPower(move.movePower);
    setEditDice(getEffectiveMoveDamageDice(pokemon, move));
    setEditRule(move.damageModifierRule ?? 'move');
    setEditTargeting(getTargetingMode(move));
    setEditSaveAbility(move.saveAbility ?? 'dex');
    setEditStabEligible(move.stabEligible);
    setEditCritRange(move.critRange ?? 20);
    setEditAtkBonus(move.attackBonusOverride ?? 0);
    setEditDmgBonus(move.damageBonusOverride ?? 0);
  };

  const saveEditMove = (move: Move) => {
    const isAttack = editTargeting === 'attack' || editTargeting === 'both';
    const hasSave = editTargeting === 'save' || editTargeting === 'both';
    const isAutoHit = editTargeting === 'autohit';

    const effectiveCurrent = getEffectiveMoveDamageDice(pokemon, move);
    const diceChangedManually = editDice.trim() !== effectiveCurrent.trim();

    onUpdateMove(move.id, {
      movePower: editPower,
      damageDice: editDice.trim(),
      damageByLevel: diceChangedManually ? undefined : move.damageByLevel,
      damageModifierRule: editRule,
      isAttack,
      isAutoHit: isAutoHit || undefined,
      saveAbility: hasSave ? editSaveAbility : undefined,
      stabEligible: editStabEligible,
      critRange: editCritRange < 20 ? editCritRange : undefined,
      attackBonusOverride: editAtkBonus !== 0 ? editAtkBonus : undefined,
      damageBonusOverride: editDmgBonus !== 0 ? editDmgBonus : undefined,
    });
    setEditingMoveId(null);
  };

  const profBonus = getProficiencyBonus(pokemon.level, pokemon.proficiencyOverride);
  const statusWarning = getStatusActionWarning(pokemon.statusCondition);

  return (
    <section className="space-y-2.5 min-w-0">
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-display text-sm font-bold text-[#231B15] dark:text-[#F3ECE1]">
          Battle Moves ({pokemon.moves.length})
        </h3>

        <div className="flex items-center gap-1.5 shrink-0">
          {onOpenTypeChart && (
            <button
              type="button"
              onClick={() =>
                onOpenTypeChart({
                  attackType: pokemon.moves[0]?.type ?? pokemon.types[0],
                  defenderTypes: pokemon.types,
                })
              }
              title="Open Type Effectiveness Helper"
              className="gba-btn min-h-[38px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-[#231B15] dark:text-[#F3ECE1] bg-[#FFFDF9] dark:bg-[#26211D] hover:bg-[#F5EFE2] dark:hover:bg-[#322B26] cursor-pointer whitespace-nowrap"
            >
              <Grid3x3 className="w-3.5 h-3.5 text-[#0284C7] dark:text-sky-400" />
              <span>Types</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowAddForm((prev) => !prev)}
            className="gba-btn min-h-[38px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#C62828] hover:bg-[#B71C1C] border-[#991B1B] cursor-pointer whitespace-nowrap"
          >
            {showAddForm ? <X className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
            <span>{showAddForm ? 'Close' : 'Add Move'}</span>
          </button>
        </div>
      </div>

      {statusWarning && (
        <div
          role="alert"
          className={`rounded-lg border px-3 py-2 text-xs flex items-start gap-2 ${
            statusWarning.isIncapacitated
              ? 'bg-rose-50 dark:bg-rose-950/55 border-[#C62828] dark:border-red-500/80 text-[#991B1B] dark:text-red-200'
              : `${statusWarning.meta.badgeBg} ${statusWarning.meta.badgeBorder} ${statusWarning.meta.badgeText}`
          }`}
        >
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <div className="min-w-0 space-y-0.5">
            <div className="flex flex-wrap items-center gap-1.5 font-bold">
              <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-white/80 dark:bg-black/30 border border-current/25 uppercase">
                {statusWarning.meta.shortCode}
              </span>
              <span>{statusWarning.title}</span>
            </div>
            <p className="leading-snug opacity-95">{statusWarning.detail}</p>
          </div>
        </div>
      )}

      {showAddForm && (
        <form onSubmit={handleCreateMove} className="gba-panel p-4 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs text-[#6D5848] dark:text-[#A89786] mb-1">Move Name</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  setDraftFromCatalog(null);
                }}
                placeholder="e.g. Thunderbolt, Quick Attack"
                className="gba-well w-full px-2.5 py-2 sm:py-1.5 text-xs text-[#231B15] dark:text-[#F3ECE1] placeholder:text-[#8C7664] dark:placeholder:text-[#8C7B6B]"
              />
            </div>

            <div>
              <label className="block text-xs text-[#6D5848] dark:text-[#A89786] mb-1">Type</label>
              <select
                value={type}
                onChange={(e) => setType(e.target.value as PokemonType)}
                className="gba-well w-full px-2.5 py-2 sm:py-1.5 text-xs text-[#231B15] dark:text-[#F3ECE1]"
              >
                {POKEMON_TYPES.map((t) => (
                  <option
                    key={t}
                    value={t}
                    className="bg-[#FFFDF9] dark:bg-[#1E1A17] text-[#231B15] dark:text-[#F3ECE1]"
                  >
                    {t}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs text-[#6D5848] dark:text-[#A89786] mb-1">Move Power</label>
              <select
                value={movePower}
                onChange={(e) => setMovePower(e.target.value as AbilityKey)}
                className="gba-well w-full px-2.5 py-2 sm:py-1.5 text-xs text-[#231B15] dark:text-[#F3ECE1]"
              >
                {ABILITY_KEYS.map((k) => (
                  <option
                    key={k}
                    value={k}
                    className="bg-[#FFFDF9] dark:bg-[#1E1A17] text-[#231B15] dark:text-[#F3ECE1]"
                  >
                    {ABILITY_LABELS[k].short} ({ABILITY_LABELS[k].full})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs text-[#6D5848] dark:text-[#A89786] mb-1">Damage Dice</label>
              <input
                type="text"
                value={damageDice}
                onChange={(e) => setDamageDice(e.target.value)}
                placeholder="2d10 or empty"
                className="gba-well w-full px-2.5 py-2 sm:py-1.5 text-xs font-mono text-[#231B15] dark:text-[#F3ECE1] placeholder:text-[#8C7664] dark:placeholder:text-[#8C7B6B]"
              />
            </div>
          </div>

          {catalogSuggestions.length > 0 && (
            <div className="space-y-1.5">
              <span className="block text-[11px] text-[#6D5848] dark:text-[#A89786]">
                Katalog resmi poke5e.app (otomatis isi dadu level {pokemon.level} &amp; modifier):
              </span>
              <div className="flex flex-wrap gap-1.5">
                {catalogSuggestions.map((mv) => (
                  <button
                    key={mv.id}
                    type="button"
                    onClick={() => handleApplyCatalogMove(mv)}
                    className={`gba-btn px-2.5 py-1.5 sm:py-1 text-xs cursor-pointer whitespace-nowrap ${
                      draftFromCatalog?.name === mv.name
                        ? 'bg-[#15803D] border-[#14532D] text-white'
                        : 'bg-[#FFFDF9] dark:bg-[#26211D] text-[#0369A1] dark:text-sky-400 hover:bg-[#F5EFE2] dark:hover:bg-[#322B26]'
                    }`}
                  >
                    {mv.name} · {mv.type}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 items-end">
            <div>
              <label className="block text-xs text-[#6D5848] dark:text-[#A89786] mb-1">Damage Modifier</label>
              <select
                value={damageModifierRule}
                onChange={(e) => setDamageModifierRule(e.target.value as DamageModifierRule)}
                className="gba-well w-full px-2.5 py-2 sm:py-1.5 text-xs text-[#231B15] dark:text-[#F3ECE1]"
              >
                {DAMAGE_MODIFIER_OPTIONS.map((opt) => (
                  <option
                    key={opt.value}
                    value={opt.value}
                    className="bg-[#FFFDF9] dark:bg-[#1E1A17] text-[#231B15] dark:text-[#F3ECE1]"
                  >
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs text-[#6D5848] dark:text-[#A89786] mb-1">Targeting</label>
              <select
                value={targeting}
                onChange={(e) => setTargeting(e.target.value as TargetingMode)}
                className="gba-well w-full px-2.5 py-2 sm:py-1.5 text-xs text-[#231B15] dark:text-[#F3ECE1]"
              >
                <option value="attack" className="bg-[#FFFDF9] dark:bg-[#1E1A17] text-[#231B15] dark:text-[#F3ECE1]">Attack Roll</option>
                <option value="save" className="bg-[#FFFDF9] dark:bg-[#1E1A17] text-[#231B15] dark:text-[#F3ECE1]">Saving Throw DC</option>
                <option value="both" className="bg-[#FFFDF9] dark:bg-[#1E1A17] text-[#231B15] dark:text-[#F3ECE1]">Attack + Save DC</option>
                <option value="autohit" className="bg-[#FFFDF9] dark:bg-[#1E1A17] text-[#231B15] dark:text-[#F3ECE1]">Auto-Hit Damage</option>
                <option value="utility" className="bg-[#FFFDF9] dark:bg-[#1E1A17] text-[#231B15] dark:text-[#F3ECE1]">Utility / Status</option>
              </select>
            </div>

            {(targeting === 'save' || targeting === 'both') && (
              <div>
                <label className="block text-xs text-[#6D5848] dark:text-[#A89786] mb-1">Target Save</label>
                <select
                  value={saveAbility}
                  onChange={(e) => setSaveAbility(e.target.value as AbilityKey)}
                  className="gba-well w-full px-2.5 py-2 sm:py-1.5 text-xs text-[#231B15] dark:text-[#F3ECE1]"
                >
                  {ABILITY_KEYS.map((k) => (
                    <option
                      key={k}
                      value={k}
                      className="bg-[#FFFDF9] dark:bg-[#1E1A17] text-[#231B15] dark:text-[#F3ECE1]"
                    >
                      {ABILITY_LABELS[k].short} Save
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label className="block text-xs text-[#6D5848] dark:text-[#A89786] mb-1">Max PP</label>
              <input
                type="number"
                min={1}
                max={40}
                value={ppMax}
                onChange={(e) => setPpMax(Math.max(1, parseInt(e.target.value || '10', 10)))}
                className="gba-well w-full px-2.5 py-2 sm:py-1.5 text-xs font-mono text-[#231B15] dark:text-[#F3ECE1]"
              />
            </div>

            <div>
              <label className="block text-xs text-[#6D5848] dark:text-[#A89786] mb-1">Range</label>
              <input
                type="text"
                value={range}
                onChange={(e) => setRange(e.target.value)}
                className="gba-well w-full px-2.5 py-2 sm:py-1.5 text-xs text-[#231B15] dark:text-[#F3ECE1]"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-4">
              <label className="inline-flex items-center gap-2 text-xs text-[#231B15] dark:text-[#F3ECE1] cursor-pointer">
                <input
                  type="checkbox"
                  checked={stabEligible}
                  onChange={(e) => setStabEligible(e.target.checked)}
                  className="rounded border-[#CBB59D] dark:border-[#3E342D] text-[#C62828]"
                />
                <span>Allow STAB (+{getProficiencyBonus(pokemon.level, pokemon.proficiencyOverride)})</span>
              </label>

              <label className="inline-flex items-center gap-2 text-xs text-[#231B15] dark:text-[#F3ECE1] cursor-pointer">
                <input
                  type="checkbox"
                  checked={critRange === 19}
                  onChange={(e) => setCritRange(e.target.checked ? 19 : 20)}
                  className="rounded border-[#CBB59D] dark:border-[#3E342D] text-[#D97706]"
                />
                <span>Crit 19–20</span>
              </label>
            </div>

            <button
              type="submit"
              className="gba-btn px-4 py-2 text-xs font-semibold text-white bg-[#C62828] hover:bg-[#B71C1C] border-[#991B1B] cursor-pointer"
            >
              Save Move
            </button>
          </div>

          <div>
            <label className="block text-xs text-[#6D5848] dark:text-[#A89786] mb-1">Description</label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Move rules, status effects, range..."
              className="gba-well w-full px-2.5 py-1.5 text-xs text-[#231B15] dark:text-[#F3ECE1] placeholder:text-[#8C7664] dark:placeholder:text-[#8C7B6B]"
            />
          </div>
        </form>
      )}

      {pokemon.moves.length === 0 ? (
        <div className="gba-panel p-6 text-center">
          <p className="text-sm text-[#6D5848] dark:text-[#A89786]">
            Belum ada Move. Tambahkan Move untuk roll Attack &amp; Damage otomatis.
          </p>
        </div>
      ) : (
        <div className="space-y-2">
          {pokemon.moves.map((move) => {
            const typeStyle = TYPE_STYLES[move.type];
            const effectiveDice = getEffectiveMoveDamageDice(pokemon, move);
            const atkBonus = getMoveAttackBonus(pokemon, move);
            const saveDc = getMoveSaveDc(pokemon, move);
            const dmgInfo = getMoveDamageBonus(pokemon, move);
            const isStab = hasMoveStab(pokemon, move);
            const powerMod = getAbilityModifier(pokemon.abilities[move.movePower]);
            const hasMultiPower =
              Array.isArray(move.powerOptions) && move.powerOptions.length > 1;
            const isEditingThis = editingMoveId === move.id;
            const specialMechanic =
              move.specialMechanic ?? detectMoveSpecialMechanic(move.name);
            const rolloutStep =
              specialMechanic === 'rollout'
                ? clampRolloutComboStep(move.comboStep)
                : 1;

            return (
              <div key={move.id} className="gba-panel p-3 flex flex-col gap-2 min-w-0">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2.5">
                  <div className="min-w-0 flex-1 w-full">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span
                        className={`font-mono text-[11px] font-bold uppercase ${typeStyle.text}`}
                      >
                        {move.type}
                      </span>
                      <span aria-hidden="true" className="text-[#8C7664] dark:text-[#8C7B6B]">
                        ·
                      </span>
                      <h4 className="font-display text-sm sm:text-base font-bold text-[#231B15] dark:text-[#F3ECE1]">
                        {move.name}
                      </h4>
                      <span aria-hidden="true" className="text-[#8C7664] dark:text-[#8C7B6B]">
                        ·
                      </span>
                      {hasMultiPower ? (
                        <div className="inline-flex items-center gap-1 bg-[#F7F1E4] dark:bg-[#26211D] border border-[#D5C2AE] dark:border-[#3E342D] rounded-md p-0.5">
                          {move.powerOptions!.map((opt) => (
                            <button
                              key={opt}
                              type="button"
                              onClick={() => onUpdateMove(move.id, { movePower: opt })}
                              title={`Use ${ABILITY_LABELS[opt].full} as Move Power`}
                              className={`px-1.5 py-0.5 text-[11px] font-mono font-semibold rounded cursor-pointer transition-colors ${
                                move.movePower === opt
                                  ? 'bg-[#FFFDF9] dark:bg-[#1E1A17] text-[#B91C1C] dark:text-red-400 border border-[#CBB59D] dark:border-[#4A3E36]'
                                  : 'text-[#6D5848] dark:text-[#A89786] hover:text-[#231B15] dark:hover:text-[#F3ECE1]'
                              }`}
                            >
                              {ABILITY_LABELS[opt].short}
                            </button>
                          ))}
                        </div>
                      ) : (
                        <span className="text-xs text-[#4B3B2E] dark:text-[#CFC1B2] font-medium">
                          {move.isAutoHit && move.powerOptions?.length === 0
                            ? 'Power: None'
                            : ABILITY_LABELS[move.movePower].short}
                        </span>
                      )}
                      <span className="text-xs text-[#6D5848] dark:text-[#A89786]">
                        · {move.castingTime} · {move.range}
                        {isStab ? ` · STAB +${dmgInfo.stabBonus}` : ''}
                        {move.critRange && move.critRange < 20
                          ? ` · Crit ${move.critRange}–20`
                          : ''}
                      </span>
                    </div>

                    {move.description && (
                      <p className="text-xs sm:text-sm text-[#4B3B2E] dark:text-[#CFC1B2] mt-1.5 leading-relaxed break-words">
                        {move.description}
                      </p>
                    )}
                  </div>

                  {/* PP Stepper + Edit / Delete */}
                  <div className="flex items-center justify-between sm:justify-end gap-1.5 shrink-0 w-full sm:w-auto">
                    <div className="gba-well flex items-center gap-1 px-2 py-0.5">
                      <span className="font-mono text-[10px] font-bold text-[#9A3412] dark:text-amber-400 mr-0.5">
                        PP
                      </span>
                      <button
                        type="button"
                        aria-label={`Spend 1 PP for ${move.name}`}
                        onClick={() => onAdjustPp(move.id, -1)}
                        className="w-8 h-8 sm:w-6 sm:h-6 inline-flex items-center justify-center rounded hover:bg-[#EAE0CE] dark:hover:bg-[#322B26] text-[#231B15] dark:text-[#F3ECE1] cursor-pointer"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <span
                        className={`font-mono tabular-nums text-xs font-bold px-1 ${
                          move.ppCurrent === 0
                            ? 'text-[#C62828] dark:text-red-400'
                            : 'text-[#231B15] dark:text-[#F3ECE1]'
                        }`}
                      >
                        {move.ppCurrent}/{move.ppMax}
                      </span>
                      <button
                        type="button"
                        aria-label={`Restore 1 PP for ${move.name}`}
                        onClick={() => onAdjustPp(move.id, 1)}
                        className="w-8 h-8 sm:w-6 sm:h-6 inline-flex items-center justify-center rounded hover:bg-[#EAE0CE] dark:hover:bg-[#322B26] text-[#231B15] dark:text-[#F3ECE1] cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        aria-label={`Edit ${move.name} rules`}
                        onClick={() =>
                          isEditingThis ? setEditingMoveId(null) : startEditMove(move)
                        }
                        className={`gba-btn w-10 h-10 sm:w-8 sm:h-8 inline-flex items-center justify-center cursor-pointer ${
                          isEditingThis
                            ? 'bg-[#FEF3C7] dark:bg-amber-950/60 border-[#D97706] dark:border-amber-700/60 text-[#92400E] dark:text-amber-300'
                            : 'bg-[#FFFDF9] dark:bg-[#26211D] hover:bg-[#F5EFE2] dark:hover:bg-[#322B26] text-[#6D5848] dark:text-[#A89786] hover:text-[#231B15] dark:hover:text-[#F3ECE1]'
                        }`}
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>

                      <button
                        type="button"
                        aria-label={`Delete ${move.name}`}
                        onClick={() => onRemoveMove(move.id)}
                        className="gba-btn w-10 h-10 sm:w-8 sm:h-8 inline-flex items-center justify-center bg-[#FFFDF9] dark:bg-[#26211D] hover:bg-rose-50 dark:hover:bg-rose-950/50 hover:border-rose-300 dark:hover:border-rose-700/60 text-[#6D5848] dark:text-[#A89786] hover:text-[#B91C1C] dark:hover:text-red-400 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>

                {/* Inline Move Rules Editor */}
                {isEditingThis && (
                  <div className="gba-well p-3 space-y-2.5 border border-[#0284C7]/50 dark:border-sky-500/40">
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      <div>
                        <label className="block text-[11px] text-[#6D5848] dark:text-[#A89786] mb-1">
                          Move Power
                        </label>
                        <select
                          value={editPower}
                          onChange={(e) => setEditPower(e.target.value as AbilityKey)}
                          className="w-full rounded border border-[#CBB59D] dark:border-[#3E342D] bg-[#FFFDF9] dark:bg-[#1E1A17] px-2 py-1.5 text-xs text-[#231B15] dark:text-[#F3ECE1]"
                        >
                          {ABILITY_KEYS.map((k) => (
                            <option
                              key={k}
                              value={k}
                              className="bg-[#FFFDF9] dark:bg-[#1E1A17] text-[#231B15] dark:text-[#F3ECE1]"
                            >
                              {ABILITY_LABELS[k].short} ({formatSignedModifier(getAbilityModifier(pokemon.abilities[k]))})
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="block text-[11px] text-[#6D5848] dark:text-[#A89786] mb-1">
                          Damage Dice
                        </label>
                        <input
                          type="text"
                          value={editDice}
                          onChange={(e) => setEditDice(e.target.value)}
                          placeholder="e.g. 2d10"
                          className="w-full rounded border border-[#CBB59D] dark:border-[#3E342D] bg-[#FFFDF9] dark:bg-[#1E1A17] px-2 py-1.5 text-xs font-mono text-[#231B15] dark:text-[#F3ECE1] placeholder:text-[#8C7664] dark:placeholder:text-[#8C7B6B]"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] text-[#6D5848] dark:text-[#A89786] mb-1">
                          Damage Bonus Rule
                        </label>
                        <select
                          value={editRule}
                          onChange={(e) => setEditRule(e.target.value as DamageModifierRule)}
                          className="w-full rounded border border-[#CBB59D] dark:border-[#3E342D] bg-[#FFFDF9] dark:bg-[#1E1A17] px-2 py-1.5 text-xs text-[#231B15] dark:text-[#F3ECE1]"
                        >
                          {DAMAGE_MODIFIER_OPTIONS.map((opt) => (
                            <option
                              key={opt.value}
                              value={opt.value}
                              className="bg-[#FFFDF9] dark:bg-[#1E1A17] text-[#231B15] dark:text-[#F3ECE1]"
                            >
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="block text-[11px] text-[#6D5848] dark:text-[#A89786] mb-1">
                          Targeting
                        </label>
                        <select
                          value={editTargeting}
                          onChange={(e) => setEditTargeting(e.target.value as TargetingMode)}
                          className="w-full rounded border border-[#CBB59D] dark:border-[#3E342D] bg-[#FFFDF9] dark:bg-[#1E1A17] px-2 py-1.5 text-xs text-[#231B15] dark:text-[#F3ECE1]"
                        >
                          <option value="attack" className="bg-[#FFFDF9] dark:bg-[#1E1A17] text-[#231B15] dark:text-[#F3ECE1]">Attack Roll</option>
                          <option value="save" className="bg-[#FFFDF9] dark:bg-[#1E1A17] text-[#231B15] dark:text-[#F3ECE1]">Saving Throw DC</option>
                          <option value="both" className="bg-[#FFFDF9] dark:bg-[#1E1A17] text-[#231B15] dark:text-[#F3ECE1]">Attack + Save DC</option>
                          <option value="autohit" className="bg-[#FFFDF9] dark:bg-[#1E1A17] text-[#231B15] dark:text-[#F3ECE1]">Auto-Hit Damage</option>
                          <option value="utility" className="bg-[#FFFDF9] dark:bg-[#1E1A17] text-[#231B15] dark:text-[#F3ECE1]">Utility / Status</option>
                        </select>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 items-end">
                      {(editTargeting === 'save' || editTargeting === 'both') && (
                        <div>
                          <label className="block text-[11px] text-[#6D5848] dark:text-[#A89786] mb-1">
                            Target Save
                          </label>
                          <select
                            value={editSaveAbility}
                            onChange={(e) => setEditSaveAbility(e.target.value as AbilityKey)}
                            className="w-full rounded border border-[#CBB59D] dark:border-[#3E342D] bg-[#FFFDF9] dark:bg-[#1E1A17] px-2 py-1.5 text-xs text-[#231B15] dark:text-[#F3ECE1]"
                          >
                            {ABILITY_KEYS.map((k) => (
                              <option
                                key={k}
                                value={k}
                                className="bg-[#FFFDF9] dark:bg-[#1E1A17] text-[#231B15] dark:text-[#F3ECE1]"
                              >
                                {ABILITY_LABELS[k].short} Save
                              </option>
                            ))}
                          </select>
                        </div>
                      )}

                      <div>
                        <label className="block text-[11px] text-[#6D5848] dark:text-[#A89786] mb-1">
                          Extra Atk Bonus
                        </label>
                        <input
                          type="number"
                          value={editAtkBonus}
                          onChange={(e) =>
                            setEditAtkBonus(parseInt(e.target.value || '0', 10) || 0)
                          }
                          className="w-full rounded border border-[#CBB59D] dark:border-[#3E342D] bg-[#FFFDF9] dark:bg-[#1E1A17] px-2 py-1.5 text-xs font-mono text-[#231B15] dark:text-[#F3ECE1]"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] text-[#6D5848] dark:text-[#A89786] mb-1">
                          Extra Dmg Bonus
                        </label>
                        <input
                          type="number"
                          value={editDmgBonus}
                          onChange={(e) =>
                            setEditDmgBonus(parseInt(e.target.value || '0', 10) || 0)
                          }
                          className="w-full rounded border border-[#CBB59D] dark:border-[#3E342D] bg-[#FFFDF9] dark:bg-[#1E1A17] px-2 py-1.5 text-xs font-mono text-[#231B15] dark:text-[#F3ECE1]"
                        />
                      </div>

                      <div className="flex flex-wrap items-center gap-3 pb-1">
                        <label className="inline-flex items-center gap-1.5 text-xs text-[#231B15] dark:text-[#F3ECE1] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={editStabEligible}
                            onChange={(e) => setEditStabEligible(e.target.checked)}
                          />
                          <span>STAB</span>
                        </label>
                        <label className="inline-flex items-center gap-1.5 text-xs text-[#231B15] dark:text-[#F3ECE1] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={editCritRange === 19}
                            onChange={(e) => setEditCritRange(e.target.checked ? 19 : 20)}
                          />
                          <span>19–20</span>
                        </label>
                      </div>
                    </div>

                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingMoveId(null)}
                        className="gba-btn px-3 py-1.5 text-xs text-[#4B3B2E] dark:text-[#CFC1B2] bg-[#FFFDF9] dark:bg-[#26211D] hover:bg-[#F5EFE2] dark:hover:bg-[#322B26] cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={() => saveEditMove(move)}
                        className="gba-btn inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-[#15803D] hover:bg-[#166534] border-[#14532D] cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>Apply</span>
                      </button>
                    </div>
                  </div>
                )}

                {/* Special Mechanic Controls: Rollout / Ice Ball Combo */}
                {specialMechanic === 'rollout' && (
                  <div className="gba-well px-2.5 py-2 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-mono text-[11px] font-bold uppercase text-[#9A3412] dark:text-amber-400 mr-1">
                        Combo
                      </span>
                      {[1, 2, 3, 4, 5].map((step) => {
                        const isActive = rolloutStep === step;
                        const mult = 2 ** (step - 1);
                        return (
                          <button
                            key={step}
                            type="button"
                            onClick={() => onUpdateMove(move.id, { comboStep: step })}
                            title={`Putaran ${step}: ${mult}× dadu damage`}
                            className={`px-2 py-1 text-[11px] font-mono font-semibold rounded border cursor-pointer transition-colors ${
                              isActive
                                ? 'bg-[#C62828] text-white border-[#991B1B]'
                                : 'bg-[#FFFDF9] dark:bg-[#26211D] text-[#4B3B2E] dark:text-[#CFC1B2] border-[#CBB59D] dark:border-[#3E342D] hover:bg-[#F5EFE2] dark:hover:bg-[#322B26]'
                            }`}
                          >
                            H{step}·{mult}×
                          </button>
                        );
                      })}
                    </div>
                    <button
                      type="button"
                      onClick={() => onUpdateMove(move.id, { comboStep: 1 })}
                      disabled={rolloutStep === 1}
                      className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-[#6D5848] dark:text-[#A89786] hover:text-[#231B15] dark:hover:text-[#F3ECE1] disabled:opacity-40 cursor-pointer"
                      title="Reset combo ke Hit 1 (saat meleset atau ganti move)"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Reset</span>
                    </button>
                  </div>
                )}

                {/* Special Mechanic Controls: Magnitude d100 Table Summary */}
                {specialMechanic === 'magnitude' && (
                  <div className="gba-well px-2.5 py-1.5 text-[11px] text-[#4B3B2E] dark:text-[#CFC1B2] flex flex-wrap items-center gap-x-2.5 gap-y-0.5 font-mono">
                    <span className="font-bold uppercase text-[#9A3412] dark:text-amber-400">
                      d100
                    </span>
                    {MAGNITUDE_TABLE.map((t) => (
                      <span key={t.label}>
                        {t.min}–{t.max}:{t.dice}
                      </span>
                    ))}
                  </div>
                )}

                {/* Battle Command Buttons */}
                <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 pt-2 border-t border-[#E6DAC8] dark:border-[#3E342D]">
                  {move.isAttack && (
                    <button
                      type="button"
                      onClick={() => onRollAttack(move)}
                      title={`1d20 + ${ABILITY_LABELS[move.movePower].short}(${formatSignedModifier(powerMod)}) + Prof(+${profBonus})${move.attackBonusOverride ? ` + Bonus(${formatSignedModifier(move.attackBonusOverride)})` : ''}`}
                      className="gba-btn min-h-[44px] sm:min-h-0 inline-flex items-center justify-center gap-2 px-3 py-2 sm:py-1.5 text-xs font-semibold text-[#231B15] dark:text-[#F3ECE1] bg-[#FFFDF9] dark:bg-[#26211D] hover:bg-[#F5EFE2] dark:hover:bg-[#322B26] cursor-pointer whitespace-nowrap"
                    >
                      <Crosshair className="w-3.5 h-3.5 text-[#B45309] dark:text-amber-400 shrink-0" />
                      <span>Attack</span>
                      <span className="font-mono tabular-nums text-xs font-bold text-[#9A3412] dark:text-amber-400">
                        {formatSignedModifier(atkBonus)}
                      </span>
                    </button>
                  )}

                  {move.saveAbility && (
                    <div
                      title={`8 + Prof(+${profBonus}) + ${ABILITY_LABELS[move.movePower].short}(${formatSignedModifier(powerMod)})`}
                      className="gba-well min-h-[44px] sm:min-h-0 inline-flex items-center justify-center gap-2 px-3 py-2 sm:py-1.5 text-xs font-medium text-[#231B15] dark:text-[#F3ECE1] whitespace-nowrap"
                    >
                      <ShieldAlert className="w-3.5 h-3.5 text-[#0284C7] dark:text-sky-400 shrink-0" />
                      <span>{ABILITY_LABELS[move.saveAbility].short} Save</span>
                      <span className="font-mono tabular-nums text-xs font-bold text-[#9A3412] dark:text-amber-400">
                        DC {saveDc}
                      </span>
                    </div>
                  )}

                  {!move.isAttack && !move.saveAbility && move.isAutoHit && (
                    <div className="gba-well min-h-[44px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 px-3 py-2 sm:py-1.5 text-xs font-medium text-[#15803D] dark:text-emerald-400 whitespace-nowrap">
                      <Sparkles className="w-3.5 h-3.5 shrink-0" />
                      <span>Auto-Hit</span>
                    </div>
                  )}

                  {specialMechanic === 'magnitude' ? (
                    <>
                      <button
                        type="button"
                        onClick={() => onRollDamage(move, false)}
                        title={`Otomatis lempar d100 untuk menentukan dadu Magnitude${dmgInfo.parts.length > 0 ? ` + ${dmgInfo.parts.join(' + ')}` : ''}`}
                        className="gba-btn min-h-[44px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 px-3 py-2 sm:py-1.5 text-xs font-semibold text-white bg-[#C62828] hover:bg-[#B71C1C] border-[#991B1B] cursor-pointer whitespace-nowrap"
                      >
                        <Flame className="w-3.5 h-3.5 shrink-0" />
                        <span>Dmg (d100)</span>
                        {dmgInfo.totalBonus !== 0 && (
                          <span className="font-mono tabular-nums text-xs">
                            {formatSignedModifier(dmgInfo.totalBonus)}
                          </span>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          onRollDamage(move, false, { burrowedDouble: true })
                        }
                        title="Target sedang Dig / menggali tanah (2× dadu Magnitude)"
                        className="gba-btn min-h-[44px] sm:min-h-0 inline-flex items-center justify-center gap-1 px-3 py-2 sm:py-1.5 text-xs font-bold text-[#92400E] dark:text-amber-300 bg-[#FEF3C7] dark:bg-amber-950/60 hover:bg-[#FDE68A] dark:hover:bg-amber-900/60 border-[#D97706]/60 dark:border-amber-700/60 cursor-pointer whitespace-nowrap"
                      >
                        <span>Burrowed 2×</span>
                      </button>
                    </>
                  ) : (
                    effectiveDice && (
                      <>
                        <button
                          type="button"
                          onClick={() => onRollDamage(move, false)}
                          title={
                            dmgInfo.parts.length > 0
                              ? `${effectiveDice} + ${dmgInfo.parts.join(' + ')}`
                              : effectiveDice
                          }
                          className="gba-btn min-h-[44px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 px-3 py-2 sm:py-1.5 text-xs font-semibold text-white bg-[#C62828] hover:bg-[#B71C1C] border-[#991B1B] cursor-pointer whitespace-nowrap"
                        >
                          <Flame className="w-3.5 h-3.5 shrink-0" />
                          <span>Dmg</span>
                          <span className="font-mono tabular-nums text-xs">
                            {effectiveDice}
                            {dmgInfo.totalBonus !== 0
                              ? ` ${formatSignedModifier(dmgInfo.totalBonus)}`
                              : ''}
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() => onRollDamage(move, true)}
                          title="Roll Critical Hit Damage (2× damage dice)"
                          className="gba-btn min-h-[44px] sm:min-h-0 inline-flex items-center justify-center gap-1 px-3 py-2 sm:py-1.5 text-xs font-bold text-[#92400E] dark:text-amber-300 bg-[#FEF3C7] dark:bg-amber-950/60 hover:bg-[#FDE68A] dark:hover:bg-amber-900/60 border-[#D97706]/60 dark:border-amber-700/60 cursor-pointer whitespace-nowrap"
                        >
                          <span>Crit 2×</span>
                        </button>
                      </>
                    )
                  )}

                  {!move.isAttack && !effectiveDice && specialMechanic !== 'magnitude' && (
                    <button
                      type="button"
                      onClick={() => onAdjustPp(move.id, -1)}
                      className="gba-btn col-span-2 min-h-[44px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 px-3.5 py-2 sm:py-1.5 text-xs font-medium text-[#231B15] dark:text-[#F3ECE1] bg-[#FFFDF9] dark:bg-[#26211D] hover:bg-[#F5EFE2] dark:hover:bg-[#322B26] cursor-pointer whitespace-nowrap"
                    >
                      <span>Use Move (-1 PP)</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
