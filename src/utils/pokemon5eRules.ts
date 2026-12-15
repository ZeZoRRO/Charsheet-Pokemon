import {
  AbilityKey,
  AbilityScores,
  DamageLevelTier,
  DeployedPokemonSummary,
  InitiativeEntry,
  InitiativeSyncState,
  Move,
  ObrState,
  PartyWorkspace,
  PokemonSheet,
  PokemonStatusCondition,
  PokemonType,
  RollCategory,
  RollEntry,
  RollMode,
  SavingThrowProficiencies,
  SkillName,
  SkillProficiencies,
  StabMode,
  TrainerItem,
  TrainerItemCategory,
  TrainerSheet,
} from '../types/pokemon5e';

export function getTabSessionId(): string {
  if (typeof window === 'undefined') return 'ssr';
  try {
    const key = 'pokemon5e-tab-session-id';
    let id = window.sessionStorage.getItem(key);
    if (!id) {
      id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
      window.sessionStorage.setItem(key, id);
    }
    return id;
  } catch {
    return 'local-tab';
  }
}

export function isRollVisibleToViewer(
  roll: RollEntry,
  obrState: Pick<ObrState, 'isAvailable' | 'isReady' | 'role' | 'playerId'>
): boolean {
  if (roll.visibility !== 'hidden') return true;
  if (!obrState.isAvailable) return true;
  if (!obrState.isReady) return false;
  if (obrState.role === 'GM') return true;
  if (roll.source === 'obr-remote') return false;
  if (roll.ownerRole === 'GM') return false;
  if (roll.ownerId !== obrState.playerId) return false;
  if (!roll.tabSessionId || roll.tabSessionId !== getTabSessionId()) return false;
  return true;
}

export function getRollCategoryLabel(category: RollCategory): string {
  switch (category) {
    case 'ability':
      return 'Ability Check';
    case 'save':
      return 'Saving Throw';
    case 'skill':
      return 'Skill Check';
    case 'attack':
      return 'Move Attack';
    case 'damage':
      return 'Move Damage';
    case 'initiative':
      return 'Initiative';
    case 'custom':
    default:
      return 'Custom Roll';
  }
}

export interface CompactRollDetail {
  modeTag?: 'ADV' | 'DIS';
  diceBody: string;
  diceSummary: string;
  critTag?: 'NAT 20' | 'CRIT' | 'NAT 1';
}

export function formatCompactRollDetail(roll: RollEntry): CompactRollDetail {
  const modeTag: 'ADV' | 'DIS' | undefined =
    roll.rollMode === 'advantage'
      ? 'ADV'
      : roll.rollMode === 'disadvantage'
        ? 'DIS'
        : undefined;

  const isD20Roll =
    roll.diceRolls.length > 0 &&
    ((roll.category !== 'damage' && roll.category !== 'custom') ||
      Boolean(modeTag) ||
      (Array.isArray(roll.dieChips) &&
        roll.dieChips.length > 0 &&
        roll.dieChips.every((c) => c.sides === 20)) ||
      /^\s*[+-]?\s*1d20\b/i.test(roll.formula));

  const critTag: 'NAT 20' | 'CRIT' | 'NAT 1' | undefined =
    isD20Roll && roll.selectedDie === 20
      ? 'NAT 20'
      : roll.isCrit
        ? 'CRIT'
        : roll.isFumble || (isD20Roll && roll.selectedDie === 1)
          ? 'NAT 1'
          : undefined;

  let diceBody = roll.formula;
  let diceSummary = roll.formula;

  if (isD20Roll && roll.diceRolls.length > 0) {
    const chosen =
      typeof roll.selectedDie === 'number' ? roll.selectedDie : roll.diceRolls[0];
    const netMod = roll.total - chosen;
    const modSuffix =
      netMod > 0 ? ` + ${netMod}` : netMod < 0 ? ` - ${Math.abs(netMod)}` : '';

    if (modeTag && roll.diceRolls.length >= 2) {
      diceBody = `(${roll.diceRolls.join(', ')} → ${chosen})${modSuffix}`;
      diceSummary = `${modeTag} ${diceBody}`;
    } else {
      diceBody = `d20(${chosen})${modSuffix}`;
      diceSummary = modeTag ? `${modeTag} ${diceBody}` : diceBody;
    }
  } else if (roll.breakdown) {
    const lhs = roll.breakdown.split(' = ')[0]?.trim();
    diceBody = lhs || roll.formula;
    diceSummary = modeTag ? `${modeTag} ${diceBody}` : diceBody;
  }

  return {
    modeTag,
    diceBody,
    diceSummary,
    critTag,
  };
}

export function formatRollNotificationMessage(roll: RollEntry): string {
  const prefix = roll.visibility === 'hidden' ? '[Hidden GM] ' : '';
  const checkType = getRollCategoryLabel(roll.category);
  const who =
    roll.rollerName && roll.rollerName !== roll.characterName
      ? `${roll.rollerName} (${roll.characterName})`
      : roll.characterName;
  const actionLabel =
    roll.category === 'initiative'
      ? roll.label && roll.label.toLowerCase() !== 'initiative'
        ? roll.label
        : 'Initiative'
      : `${checkType}: ${roll.label}`;

  const detail = formatCompactRollDetail(roll);
  const tagSuffix = detail.critTag ? ` [${detail.critTag}]` : '';
  const statusSuffix = roll.statusNote ? ` · [${roll.statusNote}]` : '';
  return `${prefix}${who} · ${actionLabel} · ${detail.diceSummary} → ${roll.total}${tagSuffix}${statusSuffix}`;
}

export const ABILITY_KEYS: AbilityKey[] = ['str', 'dex', 'con', 'int', 'wis', 'cha'];

export const ABILITY_LABELS: Record<AbilityKey, { short: string; full: string }> = {
  str: { short: 'STR', full: 'Strength' },
  dex: { short: 'DEX', full: 'Dexterity' },
  con: { short: 'CON', full: 'Constitution' },
  int: { short: 'INT', full: 'Intelligence' },
  wis: { short: 'WIS', full: 'Wisdom' },
  cha: { short: 'CHA', full: 'Charisma' },
};

export const POKEMON_TYPES: PokemonType[] = [
  'Normal',
  'Fire',
  'Water',
  'Electric',
  'Grass',
  'Ice',
  'Fighting',
  'Poison',
  'Ground',
  'Flying',
  'Psychic',
  'Bug',
  'Rock',
  'Ghost',
  'Dragon',
  'Dark',
  'Steel',
  'Fairy',
];

export const TYPE_STYLES: Record<
  PokemonType,
  { hex: string; bg: string; text: string; border: string }
> = {
  Normal: {
    hex: '#78716C',
    bg: 'bg-stone-100 dark:bg-stone-800/70',
    text: 'text-stone-700 dark:text-stone-200',
    border: 'border-stone-300 dark:border-stone-600/80',
  },
  Fire: {
    hex: '#EA580C',
    bg: 'bg-orange-50 dark:bg-orange-950/60',
    text: 'text-orange-800 dark:text-orange-300',
    border: 'border-orange-300 dark:border-orange-700/70',
  },
  Water: {
    hex: '#2563EB',
    bg: 'bg-blue-50 dark:bg-blue-950/60',
    text: 'text-blue-800 dark:text-blue-300',
    border: 'border-blue-300 dark:border-blue-700/70',
  },
  Electric: {
    hex: '#D97706',
    bg: 'bg-amber-50 dark:bg-amber-950/60',
    text: 'text-amber-800 dark:text-amber-300',
    border: 'border-amber-300 dark:border-amber-700/70',
  },
  Grass: {
    hex: '#16A34A',
    bg: 'bg-emerald-50 dark:bg-emerald-950/60',
    text: 'text-emerald-800 dark:text-emerald-300',
    border: 'border-emerald-300 dark:border-emerald-700/70',
  },
  Ice: {
    hex: '#0284C7',
    bg: 'bg-sky-50 dark:bg-sky-950/60',
    text: 'text-sky-800 dark:text-sky-300',
    border: 'border-sky-300 dark:border-sky-700/70',
  },
  Fighting: {
    hex: '#DC2626',
    bg: 'bg-red-50 dark:bg-red-950/60',
    text: 'text-red-800 dark:text-red-300',
    border: 'border-red-300 dark:border-red-700/70',
  },
  Poison: {
    hex: '#9333EA',
    bg: 'bg-purple-50 dark:bg-purple-950/60',
    text: 'text-purple-800 dark:text-purple-300',
    border: 'border-purple-300 dark:border-purple-700/70',
  },
  Ground: {
    hex: '#B45309',
    bg: 'bg-amber-50 dark:bg-amber-950/60',
    text: 'text-amber-900 dark:text-amber-300',
    border: 'border-amber-400 dark:border-amber-700/70',
  },
  Flying: {
    hex: '#4F46E5',
    bg: 'bg-indigo-50 dark:bg-indigo-950/60',
    text: 'text-indigo-800 dark:text-indigo-300',
    border: 'border-indigo-300 dark:border-indigo-700/70',
  },
  Psychic: {
    hex: '#DB2777',
    bg: 'bg-pink-50 dark:bg-pink-950/60',
    text: 'text-pink-800 dark:text-pink-300',
    border: 'border-pink-300 dark:border-pink-700/70',
  },
  Bug: {
    hex: '#65A30D',
    bg: 'bg-lime-50 dark:bg-lime-950/60',
    text: 'text-lime-800 dark:text-lime-300',
    border: 'border-lime-300 dark:border-lime-700/70',
  },
  Rock: {
    hex: '#92400E',
    bg: 'bg-yellow-50 dark:bg-yellow-950/60',
    text: 'text-yellow-900 dark:text-yellow-300',
    border: 'border-yellow-400 dark:border-yellow-700/70',
  },
  Ghost: {
    hex: '#7C3AED',
    bg: 'bg-violet-50 dark:bg-violet-950/60',
    text: 'text-violet-800 dark:text-violet-300',
    border: 'border-violet-300 dark:border-violet-700/70',
  },
  Dragon: {
    hex: '#4338CA',
    bg: 'bg-indigo-50 dark:bg-indigo-950/60',
    text: 'text-indigo-900 dark:text-indigo-300',
    border: 'border-indigo-300 dark:border-indigo-700/70',
  },
  Dark: {
    hex: '#3F3F46',
    bg: 'bg-zinc-100 dark:bg-zinc-800/80',
    text: 'text-zinc-800 dark:text-zinc-200',
    border: 'border-zinc-300 dark:border-zinc-600/80',
  },
  Steel: {
    hex: '#475569',
    bg: 'bg-slate-100 dark:bg-slate-800/80',
    text: 'text-slate-700 dark:text-slate-200',
    border: 'border-slate-300 dark:border-slate-600/80',
  },
  Fairy: {
    hex: '#EC4899',
    bg: 'bg-pink-50 dark:bg-pink-950/60',
    text: 'text-pink-800 dark:text-pink-300',
    border: 'border-pink-300 dark:border-pink-700/70',
  },
};

export const SKILL_ABILITY_MAP: Record<SkillName, AbilityKey> = {
  Acrobatics: 'dex',
  'Animal Handling': 'wis',
  Arcana: 'int',
  Athletics: 'str',
  Deception: 'cha',
  History: 'int',
  Insight: 'wis',
  Intimidation: 'cha',
  Investigation: 'int',
  Medicine: 'wis',
  Nature: 'int',
  Perception: 'wis',
  Performance: 'cha',
  Persuasion: 'cha',
  Religion: 'int',
  'Sleight of Hand': 'dex',
  Stealth: 'dex',
  Survival: 'wis',
};

export const ALL_SKILLS = Object.keys(SKILL_ABILITY_MAP) as SkillName[];

export function getAbilityModifier(score: number): number {
  return Math.floor((score - 10) / 2);
}

export function formatSignedModifier(mod: number): string {
  return mod >= 0 ? `+${mod}` : `${mod}`;
}

export function getProficiencyBonus(level: number, override?: number): number {
  if (typeof override === 'number' && !Number.isNaN(override)) {
    return override;
  }
  const clamped = Math.max(1, Math.min(20, Math.floor(level || 1)));
  return Math.ceil(clamped / 4) + 1;
}

/**
 * poke5e.app STAB Progression (v1.11+ default: Proficiency Bonus; optional legacy-level).
 * Proficiency Bonus: Lv 1-4: +2 | Lv 5-8: +3 | Lv 9-12: +4 | Lv 13-16: +5 | Lv 17-20: +6
 */
export function getStabValue(
  level: number,
  override?: number,
  stabMode: StabMode = 'proficiency',
  flatBonus = 0
): number {
  if (typeof override === 'number' && !Number.isNaN(override)) {
    return Math.max(0, override);
  }
  const lv = Math.max(1, Math.min(20, Math.floor(level || 1)));
  if (stabMode === 'legacy-level') {
    return Math.max(0, Math.floor((lv + 1) / 4) + flatBonus);
  }
  return Math.max(0, getProficiencyBonus(lv) + flatBonus);
}

export function getPokemonStabValue(pokemon: PokemonSheet, move?: Move): number {
  if (typeof pokemon.stabOverride === 'number' && !Number.isNaN(pokemon.stabOverride)) {
    return Math.max(0, pokemon.stabOverride);
  }
  const flatBonus =
    typeof pokemon.stabFlatBonus === 'number' && !Number.isNaN(pokemon.stabFlatBonus)
      ? pokemon.stabFlatBonus
      : 0;
  const mode: StabMode = pokemon.stabMode ?? 'proficiency';

  if (mode === 'legacy-level') {
    return getStabValue(pokemon.level, undefined, 'legacy-level', flatBonus);
  }

  if (mode === 'move-power') {
    const powerMod = move
      ? getAbilityModifier(pokemon.abilities[move.movePower])
      : Math.max(...ABILITY_KEYS.map((k) => getAbilityModifier(pokemon.abilities[k])));
    return Math.max(0, powerMod + flatBonus);
  }

  const prof = getProficiencyBonus(pokemon.level, pokemon.proficiencyOverride);
  return Math.max(0, prof + flatBonus);
}

export function getSavingThrowModifier(
  abilities: AbilityScores,
  savingThrows: SavingThrowProficiencies,
  key: AbilityKey,
  profBonus: number
): number {
  return getAbilityModifier(abilities[key]) + (savingThrows[key] ? profBonus : 0);
}

export function getSkillModifier(
  abilities: AbilityScores,
  skills: SkillProficiencies,
  skill: SkillName,
  profBonus: number
): number {
  const ability = SKILL_ABILITY_MAP[skill];
  const base = getAbilityModifier(abilities[ability]);
  const level = skills[skill];
  if (level === 'expertise') return base + profBonus * 2;
  if (level === 'proficient') return base + profBonus;
  return base;
}

export interface MagnitudeTier {
  min: number;
  max: number;
  dice: string;
  label: string;
}

export const MAGNITUDE_TABLE: MagnitudeTier[] = [
  { min: 1, max: 5, dice: '1d4', label: 'Magnitude 4' },
  { min: 6, max: 15, dice: '1d8', label: 'Magnitude 5' },
  { min: 16, max: 35, dice: '1d10', label: 'Magnitude 6' },
  { min: 36, max: 65, dice: '1d12', label: 'Magnitude 7' },
  { min: 66, max: 85, dice: '2d6', label: 'Magnitude 8' },
  { min: 86, max: 95, dice: '2d8', label: 'Magnitude 9' },
  { min: 96, max: 100, dice: '2d12', label: 'Magnitude 10' },
];

export function detectMoveSpecialMechanic(name: string): Move['specialMechanic'] {
  const normalized = name.trim().toLowerCase();
  if (normalized === 'rollout' || normalized === 'ice ball') {
    return 'rollout';
  }
  if (normalized === 'magnitude') {
    return 'magnitude';
  }
  return undefined;
}

export function clampRolloutComboStep(step: number | undefined): number {
  if (typeof step !== 'number' || !Number.isFinite(step)) return 1;
  return Math.max(1, Math.min(5, Math.floor(step)));
}

export function scaleDiceCount(diceExpression: string, multiplier: number): string {
  const trimmed = diceExpression.trim();
  if (!trimmed || multiplier <= 1) return trimmed;
  const match = trimmed.match(/^(\d+)d(\d+)(.*)$/i);
  if (!match) return trimmed;
  const count = Math.max(1, parseInt(match[1], 10) * Math.max(1, Math.floor(multiplier)));
  return `${count}d${match[2]}${match[3]}`;
}

export function rollMagnitudeTable(): {
  roll: number;
  dice: string;
  label: string;
} {
  let roll = 1;
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const buf = new Uint32Array(1);
    const limit = Math.floor(0x100000000 / 100) * 100;
    let value = 0;
    do {
      crypto.getRandomValues(buf);
      value = buf[0];
    } while (value >= limit);
    roll = (value % 100) + 1;
  } else {
    roll = Math.floor(Math.random() * 100) + 1;
  }
  const tier =
    MAGNITUDE_TABLE.find((t) => roll >= t.min && roll <= t.max) ??
    MAGNITUDE_TABLE[MAGNITUDE_TABLE.length - 1];
  return { roll, dice: tier.dice, label: tier.label };
}

export function normalizeSpecialMove<T extends Omit<Move, 'id'> | Move>(move: T): T {
  const mechanic = move.specialMechanic ?? detectMoveSpecialMechanic(move.name);
  if (!mechanic) return move;

  if (mechanic === 'rollout') {
    const nextComboStep = clampRolloutComboStep(move.comboStep);
    const needsBaseDice = !move.damageDice?.trim();
    const needsModRule = !move.damageModifierRule || move.damageModifierRule === 'none';
    if (
      move.specialMechanic === 'rollout' &&
      move.comboStep === nextComboStep &&
      !needsBaseDice &&
      !needsModRule &&
      move.isAttack &&
      move.stabEligible
    ) {
      return move;
    }
    return {
      ...move,
      specialMechanic: 'rollout',
      comboStep: nextComboStep,
      damageDice: needsBaseDice ? '1d6' : move.damageDice,
      damageModifierRule: needsModRule ? 'move' : move.damageModifierRule,
      isAttack: true,
      stabEligible: true,
    };
  }

  // Magnitude: DEX save, d100 table drives damage dice + MOVE + STAB
  const nextSave = move.saveAbility ?? 'dex';
  if (
    move.specialMechanic === 'magnitude' &&
    !move.isAttack &&
    move.saveAbility === nextSave &&
    move.damageModifierRule === 'move' &&
    move.damageDice === '' &&
    move.stabEligible
  ) {
    return move;
  }
  return {
    ...move,
    specialMechanic: 'magnitude',
    isAttack: false,
    isAutoHit: undefined,
    saveAbility: nextSave,
    damageDice: '',
    damageByLevel: undefined,
    damageModifierRule: 'move',
    stabEligible: true,
  };
}

export function getEffectiveMoveDamageDice(pokemon: PokemonSheet, move: Move): string {
  const mechanic = move.specialMechanic ?? detectMoveSpecialMechanic(move.name);
  if (mechanic === 'magnitude') {
    return '';
  }

  let baseDice = move.damageDice;
  if (move.damageByLevel) {
    const lv = Math.max(1, Math.min(20, Math.floor(pokemon.level || 1)));
    const tiers: DamageLevelTier[] = [17, 10, 5, 1];
    let found = false;
    for (const tier of tiers) {
      const dice = move.damageByLevel[tier];
      if (lv >= tier && dice) {
        baseDice = dice;
        found = true;
        break;
      }
    }
    if (!found) {
      const fallback =
        move.damageByLevel[1] ||
        move.damageByLevel[5] ||
        move.damageByLevel[10] ||
        move.damageByLevel[17];
      if (fallback) baseDice = fallback;
    }
  }

  if (mechanic === 'rollout') {
    const step = clampRolloutComboStep(move.comboStep);
    const multiplier = 2 ** (step - 1);
    return scaleDiceCount(baseDice || '1d6', multiplier);
  }

  return baseDice;
}

export function hasMoveStab(pokemon: PokemonSheet, move: Move): boolean {
  if (!move.stabEligible) return false;
  if (move.damageModifierRule === 'move-stab') return true;
  return pokemon.types.includes(move.type);
}

export function getMoveAttackBonus(pokemon: PokemonSheet, move: Move): number {
  const prof = getProficiencyBonus(pokemon.level, pokemon.proficiencyOverride);
  const powerMod = getAbilityModifier(pokemon.abilities[move.movePower]);
  const custom = typeof move.attackBonusOverride === 'number' ? move.attackBonusOverride : 0;
  return powerMod + prof + custom;
}

export function getMoveSaveDc(pokemon: PokemonSheet, move: Move): number {
  const prof = getProficiencyBonus(pokemon.level, pokemon.proficiencyOverride);
  const powerMod = getAbilityModifier(pokemon.abilities[move.movePower]);
  return 8 + prof + powerMod;
}

export function getMoveDamageBonus(pokemon: PokemonSheet, move: Move): {
  powerMod: number;
  levelBonus: number;
  flatRuleBonus: number;
  stabBonus: number;
  customBonus: number;
  totalBonus: number;
  parts: string[];
} {
  const rule = move.damageModifierRule ?? 'move';
  const powerMod =
    rule === 'none' || rule === 'level'
      ? 0
      : getAbilityModifier(pokemon.abilities[move.movePower]);
  const levelBonus =
    rule === 'level' ? Math.max(1, Math.min(20, Math.floor(pokemon.level || 1))) : 0;
  const flatRuleBonus =
    rule === 'move-plus-5' ? 5 : rule === 'move-plus-10' ? 10 : 0;
  const stabBonus = hasMoveStab(pokemon, move)
    ? getPokemonStabValue(pokemon, move)
    : 0;
  const customBonus =
    typeof move.damageBonusOverride === 'number' ? move.damageBonusOverride : 0;

  const parts: string[] = [];
  if (rule !== 'none' && rule !== 'level') {
    parts.push(`${ABILITY_LABELS[move.movePower].short}(${formatSignedModifier(powerMod)})`);
  }
  if (levelBonus > 0) {
    parts.push(`Lv(+${levelBonus})`);
  }
  if (flatRuleBonus > 0) {
    parts.push(`Move(+${flatRuleBonus})`);
  }
  if (stabBonus > 0) {
    parts.push(`STAB(+${stabBonus})`);
  }
  if (customBonus !== 0) {
    parts.push(`Bonus(${formatSignedModifier(customBonus)})`);
  }

  return {
    powerMod,
    levelBonus,
    flatRuleBonus,
    stabBonus,
    customBonus,
    totalBonus: powerMod + levelBonus + flatRuleBonus + stabBonus + customBonus,
    parts,
  };
}

export function createEmptySkills(): SkillProficiencies {
  return ALL_SKILLS.reduce((acc, skill) => {
    acc[skill] = 'none';
    return acc;
  }, {} as SkillProficiencies);
}

export function createEmptySaves(): SavingThrowProficiencies {
  return {
    str: false,
    dex: false,
    con: false,
    int: false,
    wis: false,
    cha: false,
  };
}

export function createId(prefix = 'id'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}-${Math.random().toString(36).slice(2, 10)}`;
}

export function getPokemonArtworkUrl(species: string): string | undefined {
  const trimmed = species.trim();
  if (!trimmed || /^f\./i.test(trimmed)) return undefined;
  const cleaned = trimmed
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  if (!cleaned || cleaned === 'unknown' || cleaned === 'fakemon') return undefined;
  return `https://poke5e.app/assets/pokemon/${cleaned}/main.png`;
}

export const TRAINER_ITEM_CATEGORIES: Array<{
  id: TrainerItemCategory;
  label: string;
  shortLabel: string;
}> = [
  { id: 'pokeballs', label: 'Poké Balls', shortLabel: 'Balls' },
  { id: 'medicine', label: 'Medicine', shortLabel: 'Medicine' },
  { id: 'held', label: 'Held Items', shortLabel: 'Held' },
  { id: 'key', label: 'Key Items', shortLabel: 'Key' },
  { id: 'gear', label: 'Adventure Gear', shortLabel: 'Gear' },
];

export const TRAINER_ITEM_PRESETS: Array<{
  name: string;
  category: TrainerItemCategory;
  description: string;
}> = [
  {
    name: 'Poké Ball',
    category: 'pokeballs',
    description: 'Standard capture ball (+0 catch modifier).',
  },
  {
    name: 'Great Ball',
    category: 'pokeballs',
    description: 'Improved capture ball (+2 catch modifier).',
  },
  {
    name: 'Ultra Ball',
    category: 'pokeballs',
    description: 'High-performance capture ball (+4 catch modifier).',
  },
  {
    name: 'Potion',
    category: 'medicine',
    description: 'Restores 2d4 + 2 HP to a Pokémon.',
  },
  {
    name: 'Super Potion',
    category: 'medicine',
    description: 'Restores 4d4 + 4 HP to a Pokémon.',
  },
  {
    name: 'Hyper Potion',
    category: 'medicine',
    description: 'Restores 10d4 + 20 HP to a Pokémon.',
  },
  {
    name: 'Antidote',
    category: 'medicine',
    description: 'Cures the Poisoned status condition.',
  },
  {
    name: 'Revive',
    category: 'medicine',
    description: 'Revives a fainted Pokémon with half its max HP.',
  },
  {
    name: 'Oran Berry',
    category: 'held',
    description: 'Held/consumable: restores 10 HP when below 50% HP.',
  },
  {
    name: 'Escape Rope',
    category: 'gear',
    description: 'Quickly escape from caves or dungeons.',
  },
];

export function classifyTrainerItemCategory(nameOrId: string): TrainerItemCategory {
  const s = nameOrId.trim().toLowerCase();
  if (/ball\b|pokeball|greatball|ultraball|masterball/.test(s)) {
    return 'pokeballs';
  }
  if (
    /potion|antidote|heal|revive|elixir|ether|remedy|medicine|spray|powder|milk|water|soda|lemonade/.test(
      s
    )
  ) {
    return 'medicine';
  }
  if (
    /berry|band|scarf|specs|orb|leftovers|charcoal|magnet|silk|stone|plate|vest|helmet|focus|bell|claw|fang|herb|tm\d|hm\d|technical machine/.test(
      s
    )
  ) {
    return 'held';
  }
  if (
    /pokedex|pokédex|badge|map|bike|bicycle|rod|pass|ticket|flute|scope|detector|coin case|key|egg|fossil|silph|parcel|diary/.test(
      s
    )
  ) {
    return 'key';
  }
  return 'gear';
}

export function mapPoke5eItemTypeToCategory(
  poke5eType?: string,
  nameOrId?: string
): TrainerItemCategory {
  const t = (poke5eType ?? '').trim().toLowerCase();
  if (t === 'pokeball') return 'pokeballs';
  if (t === 'medicine') return 'medicine';
  if (t === 'held item' || t === 'berry' || t === 'evolution') return 'held';
  if (t === 'trainer gear') {
    const inferred = classifyTrainerItemCategory(nameOrId ?? '');
    return inferred === 'key' ? 'key' : 'gear';
  }
  return classifyTrainerItemCategory(nameOrId ?? '');
}

export function normalizeTrainerItems(
  trainer: Partial<TrainerSheet>
): TrainerItem[] {
  if (Array.isArray(trainer.items)) {
    return trainer.items
      .filter((it) => it && typeof it.name === 'string' && it.name.trim().length > 0)
      .map((it) => ({
        id: it.id || createId('item'),
        name: it.name.trim(),
        category: it.category || classifyTrainerItemCategory(it.name),
        quantity: Math.max(0, Math.floor(Number(it.quantity ?? 0) || 0)),
        description: it.description?.trim() || undefined,
        ...(typeof it.poke5eId === 'number' ? { poke5eId: it.poke5eId } : {}),
        ...(it.poke5eItemId !== undefined ? { poke5eItemId: it.poke5eItemId } : {}),
        ...(typeof it.poke5eRank === 'number' ? { poke5eRank: it.poke5eRank } : {}),
      }));
  }

  const migrated: TrainerItem[] = [];
  const balls = trainer.pokeballs;
  if (balls) {
    migrated.push({
      id: 'item-pokeball',
      name: 'Poké Ball',
      category: 'pokeballs',
      quantity: Math.max(0, Number(balls.pokeBall ?? 0)),
      description: 'Standard capture ball (+0 catch modifier).',
    });
    if ((balls.greatBall ?? 0) > 0) {
      migrated.push({
        id: 'item-greatball',
        name: 'Great Ball',
        category: 'pokeballs',
        quantity: Math.max(0, Number(balls.greatBall ?? 0)),
        description: 'Improved capture ball (+2 catch modifier).',
      });
    }
    if ((balls.ultraBall ?? 0) > 0) {
      migrated.push({
        id: 'item-ultraball',
        name: 'Ultra Ball',
        category: 'pokeballs',
        quantity: Math.max(0, Number(balls.ultraBall ?? 0)),
        description: 'High-performance capture ball (+4 catch modifier).',
      });
    }

    if (balls.other && balls.other.trim()) {
      const parts = balls.other
        .split(',')
        .map((p) => p.trim())
        .filter(Boolean);
      for (const part of parts) {
        const qtyMatch = part.match(/^(\d+)\s*[x×]\s+(.+)$/i);
        const quantity = qtyMatch ? Math.max(1, parseInt(qtyMatch[1], 10)) : 1;
        const name = (qtyMatch ? qtyMatch[2] : part).trim();
        if (!name) continue;
        migrated.push({
          id: createId('item'),
          name,
          category: classifyTrainerItemCategory(name),
          quantity,
        });
      }
    }
  }

  return migrated;
}

export function syncPokeballsFromItems(
  items: TrainerItem[],
  fallback?: TrainerSheet['pokeballs']
): TrainerSheet['pokeballs'] {
  let pokeBall = 0;
  let greatBall = 0;
  let ultraBall = 0;
  const otherList: string[] = [];

  for (const item of items) {
    const key = item.name.trim().toLowerCase().replace(/[\s_-]+/g, '');
    if (key === 'pokeball' || key === 'pokéball' || key === 'pokeballs') {
      pokeBall += item.quantity;
    } else if (key === 'greatball' || key === 'greatballs') {
      greatBall += item.quantity;
    } else if (key === 'ultraball' || key === 'ultraballs') {
      ultraBall += item.quantity;
    } else if (item.quantity > 0) {
      otherList.push(`${item.quantity}x ${item.name}`);
    }
  }

  return {
    pokeBall: items.length > 0 ? pokeBall : (fallback?.pokeBall ?? 0),
    greatBall: items.length > 0 ? greatBall : (fallback?.greatBall ?? 0),
    ultraBall: items.length > 0 ? ultraBall : (fallback?.ultraBall ?? 0),
    other: otherList.slice(0, 8).join(', '),
  };
}

export function createStarterParty(): PartyWorkspace {
  const trainerSkills = createEmptySkills();
  trainerSkills.Athletics = 'proficient';
  trainerSkills['Animal Handling'] = 'proficient';
  trainerSkills.Perception = 'proficient';
  trainerSkills.Persuasion = 'proficient';

  const pikachuSkills = createEmptySkills();
  pikachuSkills.Acrobatics = 'proficient';
  pikachuSkills.Perception = 'proficient';
  pikachuSkills.Stealth = 'proficient';

  const charmeleonSkills = createEmptySkills();
  charmeleonSkills.Athletics = 'proficient';
  charmeleonSkills.Intimidation = 'proficient';

  return {
    trainer: {
      id: 'trainer',
      kind: 'trainer',
      name: 'Kael Vance',
      level: 5,
      trainerClass: 'Ace Trainer',
      origin: 'Cerulean Outpost',
      hpCurrent: 42,
      hpMax: 42,
      tempHp: 0,
      ac: 14,
      speed: 30,
      hitDice: '5d8',
      abilities: {
        str: 12,
        dex: 15,
        con: 14,
        int: 12,
        wis: 14,
        cha: 16,
      },
      savingThrows: {
        str: false,
        dex: true,
        con: false,
        int: false,
        wis: false,
        cha: true,
      },
      skills: trainerSkills,
      pokeballs: {
        pokeBall: 8,
        greatBall: 4,
        ultraBall: 1,
        other: '1x Premier Ball, 2x Dusk Ball',
      },
      items: [
        {
          id: 'item-pokeball',
          name: 'Poké Ball',
          category: 'pokeballs',
          quantity: 8,
          description: 'Standard capture ball (+0 catch modifier).',
        },
        {
          id: 'item-greatball',
          name: 'Great Ball',
          category: 'pokeballs',
          quantity: 4,
          description: 'Improved capture ball (+2 catch modifier).',
        },
        {
          id: 'item-ultraball',
          name: 'Ultra Ball',
          category: 'pokeballs',
          quantity: 1,
          description: 'High-performance capture ball (+4 catch modifier).',
        },
        {
          id: 'item-premierball',
          name: 'Premier Ball',
          category: 'pokeballs',
          quantity: 1,
          description: 'Commemorative capture ball.',
        },
        {
          id: 'item-duskball',
          name: 'Dusk Ball',
          category: 'pokeballs',
          quantity: 2,
          description: 'Bonus catch modifier in caves or at night.',
        },
        {
          id: 'item-super-potion',
          name: 'Super Potion',
          category: 'medicine',
          quantity: 3,
          description: 'Restores 4d4 + 4 HP to a Pokémon.',
        },
        {
          id: 'item-antidote',
          name: 'Antidote',
          category: 'medicine',
          quantity: 2,
          description: 'Cures the Poisoned status condition.',
        },
        {
          id: 'item-oran-berry',
          name: 'Oran Berry',
          category: 'held',
          quantity: 2,
          description: 'Held/consumable: restores 10 HP when below 50% HP.',
        },
        {
          id: 'item-pokedex',
          name: 'Pokédex v2',
          category: 'key',
          quantity: 1,
          description: 'Identifies species SR, types, and abilities.',
        },
        {
          id: 'item-town-map',
          name: 'Town Map',
          category: 'key',
          quantity: 1,
          description: 'Regional navigation map.',
        },
        {
          id: 'item-medic-kit',
          name: 'Field Medic Kit',
          category: 'gear',
          quantity: 1,
          description: 'Supplies for stabilizing fainted Pokémon in the field.',
        },
      ],
      money: 4250,
      badges: 3,
      trainerPaths: 'Ace Trainer (Tactician) · Field Medic Specialization',
      notes:
        'Bonus action to issue tactical command (+1 AC or advantage on next save).',
    },
    pokemon: [
      {
        id: 'poke-pikachu',
        kind: 'pokemon',
        name: 'Sparky',
        species: 'Pikachu',
        level: 5,
        sr: '2',
        types: ['Electric'],
        nature: 'Jolly',
        ability: 'Static',
        abilityDescription:
          'Melee attackers that hit this Pokémon must succeed on a CON save or become Paralyzed until the end of their next turn.',
        hpCurrent: 38,
        hpMax: 38,
        tempHp: 0,
        ac: 15,
        speed: 35,
        hitDice: '5d8',
        abilities: {
          str: 10,
          dex: 18,
          con: 12,
          int: 10,
          wis: 12,
          cha: 14,
        },
        savingThrows: {
          str: false,
          dex: true,
          con: false,
          int: false,
          wis: false,
          cha: true,
        },
        skills: pikachuSkills,
        heldItem: 'Light Ball',
        statusCondition: 'Healthy',
        notes: 'High initiative scout. Uses Quick Attack to close distance before Thunderbolt.',
        avatarUrl: 'https://poke5e.app/assets/pokemon/pikachu/main.png',
        moves: [
          {
            id: 'mv-thunderbolt',
            name: 'Thunderbolt',
            type: 'Electric',
            ppCurrent: 10,
            ppMax: 10,
            movePower: 'dex',
            powerOptions: ['str', 'dex'],
            damageDice: '2d10',
            damageByLevel: { 1: '2d8', 5: '2d10', 10: '3d10', 17: '4d12' },
            damageModifierRule: 'move',
            isAttack: true,
            stabEligible: true,
            critRange: 19,
            range: '60 ft',
            castingTime: '1 Action',
            description:
              'Make a ranged attack roll, doing 2d8 + MOVE electric damage on a hit (2d10 at Lv 5). On a natural attack roll of 19 or 20, the target is Paralyzed.',
          },
          {
            id: 'mv-quick-attack',
            name: 'Quick Attack',
            type: 'Normal',
            ppCurrent: 15,
            ppMax: 15,
            movePower: 'dex',
            powerOptions: ['dex'],
            damageDice: '1d6',
            damageByLevel: { 1: '1d4', 5: '1d6', 10: '1d8', 17: '1d10' },
            damageModifierRule: 'none',
            isAttack: true,
            stabEligible: true,
            range: 'Melee (5 ft)',
            castingTime: '1 Bonus Action',
            description:
              'As a bonus action, immediately move up to 10 ft and make a melee attack without provoking opportunity attacks, dealing 1d4 normal damage (1d6 at Lv 5).',
          },
          {
            id: 'mv-thunder-wave',
            name: 'Thunder Wave',
            type: 'Electric',
            ppCurrent: 10,
            ppMax: 10,
            movePower: 'dex',
            powerOptions: ['str', 'dex'],
            damageDice: '',
            damageModifierRule: 'none',
            isAttack: false,
            saveAbility: 'con',
            stabEligible: false,
            range: '60 ft',
            castingTime: '1 Action',
            description:
              'The target must make a CON save against your Move DC or become Paralyzed.',
          },
        ],
      },
      {
        id: 'poke-charmeleon',
        kind: 'pokemon',
        name: 'Cinder',
        species: 'Charmeleon',
        level: 5,
        sr: '5',
        types: ['Fire'],
        nature: 'Brave',
        ability: 'Blaze',
        abilityDescription:
          'When at or below 25% max HP, Fire-type moves gain +2 to damage rolls.',
        hpCurrent: 49,
        hpMax: 52,
        tempHp: 0,
        ac: 14,
        speed: 30,
        hitDice: '5d10',
        abilities: {
          str: 16,
          dex: 14,
          con: 15,
          int: 10,
          wis: 11,
          cha: 13,
        },
        savingThrows: {
          str: true,
          dex: false,
          con: true,
          int: false,
          wis: false,
          cha: false,
        },
        skills: charmeleonSkills,
        heldItem: 'Charcoal',
        statusCondition: 'Healthy',
        notes: 'Frontline striker.',
        avatarUrl: 'https://poke5e.app/assets/pokemon/charmeleon/main.png',
        moves: [
          {
            id: 'mv-flamethrower',
            name: 'Flamethrower',
            type: 'Fire',
            ppCurrent: 10,
            ppMax: 10,
            movePower: 'str',
            powerOptions: ['str', 'dex'],
            damageDice: '2d10',
            damageByLevel: { 1: '2d8', 5: '2d10', 10: '3d10', 17: '4d12' },
            damageModifierRule: 'move',
            isAttack: false,
            saveAbility: 'dex',
            stabEligible: true,
            range: 'Self (40 ft cone)',
            castingTime: '1 Action',
            description:
              'Creatures in a 40 ft cone must make a DEX save against your Move DC, taking 2d8 + MOVE fire damage on a fail (2d10 at Lv 5), or half on a success.',
          },
          {
            id: 'mv-slash',
            name: 'Slash',
            type: 'Normal',
            ppCurrent: 10,
            ppMax: 10,
            movePower: 'str',
            powerOptions: ['str', 'dex'],
            damageDice: '2d8',
            damageByLevel: { 1: '1d12', 5: '2d8', 10: '2d12', 17: '6d6' },
            damageModifierRule: 'move',
            isAttack: true,
            stabEligible: true,
            critRange: 19,
            range: 'Melee (5 ft)',
            castingTime: '1 Action',
            description:
              'Make a melee attack, doing 1d12 + MOVE normal damage (2d8 at Lv 5). Results in a critical hit on 19s and 20s.',
          },
        ],
      },
    ],
  };
}

export interface StatusConditionMeta {
  id: PokemonStatusCondition;
  label: string;
  shortCode: string;
  hex: string;
  solidHex: string;
  badgeBg: string;
  badgeText: string;
  badgeBorder: string;
  solidBg: string;
  solidText: string;
  endOfTurnDamage: boolean;
  endOfTurnDamageMultiplier: 0 | 1 | 2;
  damageTypeLabel?: 'Fire' | 'Poison';
  isIncapacitated?: boolean;
  ruleSummary: string;
}

export const STATUS_CONDITIONS: StatusConditionMeta[] = [
  {
    id: 'Healthy',
    label: 'Healthy',
    shortCode: 'OK',
    hex: '#16A34A',
    solidHex: '#1F6A44',
    badgeBg: 'bg-emerald-50 dark:bg-emerald-950/60',
    badgeText: 'text-emerald-800 dark:text-emerald-300',
    badgeBorder: 'border-emerald-300 dark:border-emerald-700/70',
    solidBg: 'bg-[#1F6A44]',
    solidText: 'text-white',
    endOfTurnDamage: false,
    endOfTurnDamageMultiplier: 0,
    ruleSummary: 'No active status condition.',
  },
  {
    id: 'Burn',
    label: 'Burn',
    shortCode: 'BRN',
    hex: '#EA580C',
    solidHex: '#C2410C',
    badgeBg: 'bg-orange-50 dark:bg-orange-950/60',
    badgeText: 'text-orange-800 dark:text-orange-300',
    badgeBorder: 'border-orange-300 dark:border-orange-700/70',
    solidBg: 'bg-[#C2410C]',
    solidText: 'text-white',
    endOfTurnDamage: true,
    endOfTurnDamageMultiplier: 1,
    damageTypeLabel: 'Fire',
    ruleSummary:
      'Roll all damage rolls twice and take the lower result · Takes Fire damage equal to Proficiency Bonus at end of turn.',
  },
  {
    id: 'Paralysis',
    label: 'Paralysis',
    shortCode: 'PAR',
    hex: '#D97706',
    solidHex: '#A16207',
    badgeBg: 'bg-amber-50 dark:bg-amber-950/60',
    badgeText: 'text-amber-900 dark:text-amber-300',
    badgeBorder: 'border-amber-300 dark:border-amber-700/70',
    solidBg: 'bg-[#A16207]',
    solidText: 'text-white',
    endOfTurnDamage: false,
    endOfTurnDamageMultiplier: 0,
    ruleSummary:
      'Speed halved · Disadvantage on STR & DEX saves · Roll 1d4 at start of turn (on 1, incapacitated & restrained until next turn).',
  },
  {
    id: 'Poison',
    label: 'Poison',
    shortCode: 'PSN',
    hex: '#9333EA',
    solidHex: '#7E22CE',
    badgeBg: 'bg-purple-50 dark:bg-purple-950/60',
    badgeText: 'text-purple-800 dark:text-purple-300',
    badgeBorder: 'border-purple-300 dark:border-purple-700/70',
    solidBg: 'bg-[#7E22CE]',
    solidText: 'text-white',
    endOfTurnDamage: true,
    endOfTurnDamageMultiplier: 1,
    damageTypeLabel: 'Poison',
    ruleSummary:
      'Disadvantage on ability checks & attack rolls · Takes Poison damage equal to Proficiency Bonus at end of turn.',
  },
  {
    id: 'Badly Poisoned',
    label: 'Badly Poisoned',
    shortCode: 'TOX',
    hex: '#7C3AED',
    solidHex: '#581C87',
    badgeBg: 'bg-fuchsia-50 dark:bg-fuchsia-950/60',
    badgeText: 'text-fuchsia-900 dark:text-fuchsia-300',
    badgeBorder: 'border-fuchsia-300 dark:border-fuchsia-700/70',
    solidBg: 'bg-[#6B21A8]',
    solidText: 'text-white',
    endOfTurnDamage: true,
    endOfTurnDamageMultiplier: 2,
    damageTypeLabel: 'Poison',
    ruleSummary:
      'Disadvantage on ability checks & attack rolls · Takes Poison damage equal to 2× Proficiency Bonus at end of turn.',
  },
  {
    id: 'Sleep',
    label: 'Sleep',
    shortCode: 'SLP',
    hex: '#4F46E5',
    solidHex: '#4338CA',
    badgeBg: 'bg-indigo-50 dark:bg-indigo-950/60',
    badgeText: 'text-indigo-800 dark:text-indigo-300',
    badgeBorder: 'border-indigo-300 dark:border-indigo-700/70',
    solidBg: 'bg-[#4338CA]',
    solidText: 'text-white',
    endOfTurnDamage: false,
    endOfTurnDamageMultiplier: 0,
    isIncapacitated: true,
    ruleSummary:
      'Incapacitated & restrained · Disadvantage on all saving throws · Lasts 3 rounds; roll d20 (11+) at end of turn or when moved to wake.',
  },
  {
    id: 'Frozen',
    label: 'Frozen',
    shortCode: 'FRZ',
    hex: '#0284C7',
    solidHex: '#0369A1',
    badgeBg: 'bg-sky-50 dark:bg-sky-950/60',
    badgeText: 'text-sky-800 dark:text-sky-300',
    badgeBorder: 'border-sky-300 dark:border-sky-700/70',
    solidBg: 'bg-[#0369A1]',
    solidText: 'text-white',
    endOfTurnDamage: false,
    endOfTurnDamageMultiplier: 0,
    isIncapacitated: true,
    ruleSummary:
      'Incapacitated & restrained · Ends on Fire damage or end-of-turn STR save (DC 10 + source Prof).',
  },
  {
    id: 'Confused',
    label: 'Confused',
    shortCode: 'CNF',
    hex: '#DB2777',
    solidHex: '#BE185D',
    badgeBg: 'bg-pink-50 dark:bg-pink-950/60',
    badgeText: 'text-pink-800 dark:text-pink-300',
    badgeBorder: 'border-pink-300 dark:border-pink-700/70',
    solidBg: 'bg-[#BE185D]',
    solidText: 'text-white',
    endOfTurnDamage: false,
    endOfTurnDamageMultiplier: 0,
    ruleSummary:
      'No reactions (3 rounds) · Start of turn roll 1d8 (1: Struggle self, 2: Struggle nearest, 3: no move/action, 4–7: act normally, 8: ends).',
  },
  {
    id: 'Flinched',
    label: 'Flinched',
    shortCode: 'FLN',
    hex: '#B45309',
    solidHex: '#92400E',
    badgeBg: 'bg-yellow-50 dark:bg-yellow-950/60',
    badgeText: 'text-yellow-900 dark:text-yellow-300',
    badgeBorder: 'border-yellow-400 dark:border-yellow-700/70',
    solidBg: 'bg-[#92400E]',
    solidText: 'text-white',
    endOfTurnDamage: false,
    endOfTurnDamageMultiplier: 0,
    ruleSummary:
      'Disadvantage on all attack rolls, ability checks & saving throws until end of next turn · Targets gain advantage on saves against its moves.',
  },
];

export const ACTIVE_STATUS_CONDITIONS = STATUS_CONDITIONS.filter(
  (s) => s.id !== 'Healthy'
);

export function normalizeStatusCondition(
  raw?: string | null
): PokemonStatusCondition {
  const cleaned = (raw || '').trim().toLowerCase();
  if (!cleaned || cleaned === 'healthy' || cleaned === 'none' || cleaned === 'ok' || cleaned === '-') {
    return 'Healthy';
  }
  if (cleaned.includes('burn') || cleaned === 'brn') return 'Burn';
  if (cleaned.includes('para') || cleaned === 'par') return 'Paralysis';
  if (
    cleaned.includes('badly poison') ||
    cleaned.includes('badly_poison') ||
    cleaned.includes('badly-poison') ||
    cleaned.includes('toxic') ||
    cleaned === 'tox'
  ) {
    return 'Badly Poisoned';
  }
  if (cleaned.includes('poison') || cleaned === 'psn') return 'Poison';
  if (cleaned.includes('sleep') || cleaned.includes('asleep') || cleaned === 'slp') return 'Sleep';
  if (cleaned.includes('froz') || cleaned.includes('freez') || cleaned === 'frz') return 'Frozen';
  if (cleaned.includes('confus') || cleaned === 'cnf') return 'Confused';
  if (cleaned.includes('flinch') || cleaned === 'fln') return 'Flinched';
  return 'Healthy';
}

export function getStatusConditionMeta(
  raw?: string | null
): StatusConditionMeta {
  const normalized = normalizeStatusCondition(raw);
  return (
    STATUS_CONDITIONS.find((item) => item.id === normalized) ??
    STATUS_CONDITIONS[0]
  );
}

export function isStatusConditionActive(raw?: string | null): boolean {
  return normalizeStatusCondition(raw) !== 'Healthy';
}

export interface EvaluatedStatusRollEffect {
  effectiveRollMode: RollMode;
  statusImposesDisadvantage: boolean;
  rollDamageTwiceTakeLower: boolean;
  statusReason: string;
  statusMeta: StatusConditionMeta;
}

export function evaluateStatusRollEffect(
  statusRaw: string | null | undefined,
  category: RollCategory,
  abilityKey: AbilityKey | undefined,
  manualRollMode: RollMode
): EvaluatedStatusRollEffect {
  const statusMeta = getStatusConditionMeta(statusRaw);
  let statusImposesDisadvantage = false;
  let rollDamageTwiceTakeLower = false;
  let statusReason = '';

  switch (statusMeta.id) {
    case 'Burn':
      if (category === 'damage') {
        rollDamageTwiceTakeLower = true;
        statusReason = 'BRN: Damage 2× ambil terendah';
      }
      break;
    case 'Poison':
    case 'Badly Poisoned':
      if (category === 'attack' || category === 'ability' || category === 'skill') {
        statusImposesDisadvantage = true;
        statusReason = `${statusMeta.shortCode}: Disadvantage (${
          category === 'attack' ? 'Attack' : category === 'skill' ? 'Skill Check' : 'Ability Check'
        })`;
      }
      break;
    case 'Paralysis':
      if (category === 'save' && (abilityKey === 'str' || abilityKey === 'dex')) {
        statusImposesDisadvantage = true;
        statusReason = `PAR: Disadvantage (${abilityKey.toUpperCase()} Save)`;
      }
      break;
    case 'Sleep':
      if (category === 'save') {
        statusImposesDisadvantage = true;
        statusReason = 'SLP: Disadvantage (Saving Throw)';
      }
      break;
    case 'Flinched':
      if (
        category === 'attack' ||
        category === 'ability' ||
        category === 'skill' ||
        category === 'save'
      ) {
        statusImposesDisadvantage = true;
        statusReason = 'FLN: Disadvantage';
      }
      break;
    default:
      break;
  }

  let effectiveRollMode: RollMode = manualRollMode;
  if (statusImposesDisadvantage) {
    if (manualRollMode === 'advantage') {
      effectiveRollMode = 'normal';
      statusReason = `${statusReason} (batal dgn ADV → Normal)`;
    } else {
      effectiveRollMode = 'disadvantage';
    }
  }

  return {
    effectiveRollMode,
    statusImposesDisadvantage,
    rollDamageTwiceTakeLower,
    statusReason,
    statusMeta,
  };
}

export interface EndOfTurnStatusDamageInfo {
  amount: number;
  damageType: 'Fire' | 'Poison';
  statusMeta: StatusConditionMeta;
}

export function getEndOfTurnStatusDamage(
  statusRaw?: string | null,
  profBonus = 2
): EndOfTurnStatusDamageInfo | null {
  const statusMeta = getStatusConditionMeta(statusRaw);
  if (
    !statusMeta.endOfTurnDamage ||
    statusMeta.endOfTurnDamageMultiplier <= 0 ||
    !statusMeta.damageTypeLabel
  ) {
    return null;
  }
  const safeProf = Math.max(1, Math.floor(Number.isFinite(profBonus) ? profBonus : 2));
  return {
    amount: safeProf * statusMeta.endOfTurnDamageMultiplier,
    damageType: statusMeta.damageTypeLabel,
    statusMeta,
  };
}

export interface StatusActionWarning {
  title: string;
  detail: string;
  isIncapacitated: boolean;
  meta: StatusConditionMeta;
}

export function getStatusActionWarning(
  statusRaw?: string | null
): StatusActionWarning | null {
  if (!isStatusConditionActive(statusRaw)) return null;
  const meta = getStatusConditionMeta(statusRaw);

  switch (meta.id) {
    case 'Sleep':
      return {
        title: 'Pokémon Tertidur · Incapacitated & Restrained',
        detail:
          'Sesuai aturan poke5e, Pokémon tidak bisa Action/Reaction (Speed 0) dan terkena Disadvantage pada semua Saving Throw. Tombol Move tetap aktif jika perlu override manual.',
        isIncapacitated: true,
        meta,
      };
    case 'Frozen':
      return {
        title: 'Pokémon Membeku · Incapacitated & Restrained',
        detail:
          'Sesuai aturan poke5e, Pokémon tidak bisa Action/Reaction (Speed 0) hingga mencair oleh Fire damage atau lolos STR Save akhir giliran. Tombol Move tetap aktif untuk override manual.',
        isIncapacitated: true,
        meta,
      };
    case 'Paralysis':
      return {
        title: 'Pokémon Paralysis (PAR)',
        detail:
          'Speed menjadi setengah & STR/DEX Save otomatis Disadvantage. Roll 1d4 di awal giliran (jika hasil 1, menjadi Incapacitated & Restrained).',
        isIncapacitated: false,
        meta,
      };
    case 'Confused':
      return {
        title: 'Pokémon Confused (CNF)',
        detail:
          'Tidak dapat menggunakan Reaction (3 ronde). Roll 1d8 di awal giliran (1: Struggle diri sendiri, 2: Struggle terdekat, 3: tidak bertindak, 4–7: normal, 8: sembuh).',
        isIncapacitated: false,
        meta,
      };
    case 'Burn':
      return {
        title: 'Pokémon Burn (BRN)',
        detail:
          'Semua Damage Roll otomatis di-roll 2× dan diambil hasil terendah. Fire damage sebesar Proficiency Bonus otomatis diterapkan saat End Turn.',
        isIncapacitated: false,
        meta,
      };
    case 'Poison':
    case 'Badly Poisoned':
      return {
        title: `${meta.label} (${meta.shortCode}) Aktif`,
        detail: `Attack Roll dan Ability/Skill Check otomatis Disadvantage. Poison damage sebesar ${
          meta.endOfTurnDamageMultiplier === 2 ? '2× Proficiency Bonus' : 'Proficiency Bonus'
        } otomatis diterapkan saat End Turn.`,
        isIncapacitated: false,
        meta,
      };
    case 'Flinched':
      return {
        title: 'Pokémon Flinched (FLN)',
        detail:
          'Attack Roll, Ability/Skill Check, dan Saving Throw otomatis Disadvantage hingga akhir giliran berikutnya.',
        isIncapacitated: false,
        meta,
      };
    default:
      return null;
  }
}

export function buildDeployedPokemonSummaries(
  pokemonList: PokemonSheet[]
): DeployedPokemonSummary[] {
  return pokemonList
    .filter((p) => Boolean(p.linkedTokenId))
    .map((p) => {
      const cleanTempHp = Math.max(
        0,
        Math.floor(Number.isFinite(Number(p.tempHp)) ? Number(p.tempHp) : 0)
      );
      return {
        id: p.id,
        name: p.name,
        species: p.species,
        avatarUrl: p.avatarUrl || getPokemonArtworkUrl(p.species),
        hpCurrent: Math.max(0, Math.floor(p.hpCurrent || 0)),
        hpMax: Math.max(1, Math.floor(p.hpMax || 1)),
        ...(cleanTempHp > 0 ? { tempHp: cleanTempHp } : {}),
        statusCondition: p.statusCondition,
        profBonus: getProficiencyBonus(p.level, p.proficiencyOverride),
        linkedTokenName: p.linkedTokenName,
      };
    });
}

export interface DamageAbsorptionResult {
  damageAmount: number;
  tempHpBefore: number;
  tempHpAfter: number;
  absorbedTempHp: number;
  hpBefore: number;
  hpAfter: number;
  overflowHpDamage: number;
}

export function applyDamageWithTempHp(
  hpCurrent: number,
  hpMax: number,
  tempHp: number | undefined,
  damageAmount: number
): DamageAbsorptionResult {
  const safeMax = Math.max(
    1,
    Math.floor(Number.isFinite(hpMax) ? hpMax : 1)
  );
  const safeHpBefore = Math.max(
    0,
    Math.min(
      safeMax,
      Math.floor(Number.isFinite(hpCurrent) ? hpCurrent : 0)
    )
  );
  const safeTempBefore = Math.max(
    0,
    Math.floor(Number.isFinite(Number(tempHp)) ? Number(tempHp) : 0)
  );
  const safeDamage = Math.max(
    0,
    Math.floor(Number.isFinite(damageAmount) ? damageAmount : 0)
  );

  const absorbedTempHp = Math.min(safeTempBefore, safeDamage);
  const tempHpAfter = safeTempBefore - absorbedTempHp;
  const overflowHpDamage = safeDamage - absorbedTempHp;
  const hpAfter = Math.max(0, safeHpBefore - overflowHpDamage);

  return {
    damageAmount: safeDamage,
    tempHpBefore: safeTempBefore,
    tempHpAfter,
    absorbedTempHp,
    hpBefore: safeHpBefore,
    hpAfter,
    overflowHpDamage,
  };
}

export interface EndTurnDamageEvent {
  ownerId: string;
  characterId: string;
  characterName: string;
  statusLabel: PokemonStatusCondition;
  statusShortCode: string;
  damageType: 'Fire' | 'Poison';
  amount: number;
  tempHpBefore: number;
  tempHpAfter: number;
  absorbedTempHp: number;
  hpBefore: number;
  hpAfter: number;
  hpMax: number;
}

export function formatEndTurnDamageSummary(ev: EndTurnDamageEvent): string {
  if (ev.absorbedTempHp > 0 && ev.hpAfter === ev.hpBefore) {
    return `${ev.characterName} -${ev.amount} ${ev.damageType} dmg (${ev.statusShortCode}) → Temp HP ${ev.tempHpBefore}→${ev.tempHpAfter} (HP ${ev.hpAfter}/${ev.hpMax})`;
  }
  if (ev.absorbedTempHp > 0) {
    return `${ev.characterName} -${ev.amount} ${ev.damageType} dmg (${ev.statusShortCode}) → Temp HP ${ev.tempHpBefore}→0, HP ${ev.hpBefore}→${ev.hpAfter}/${ev.hpMax}`;
  }
  return `${ev.characterName} -${ev.amount} ${ev.damageType} dmg (${ev.statusShortCode}) → HP ${ev.hpBefore}→${ev.hpAfter}/${ev.hpMax}`;
}

function parseEntryHpPair(hpText?: string): { current: number; max: number } | null {
  if (!hpText) return null;
  const match = hpText.match(/(-?\d+)\s*\/\s*(\d+)/);
  if (!match) return null;
  const current = parseInt(match[1], 10);
  const max = parseInt(match[2], 10);
  if (Number.isNaN(current) || Number.isNaN(max) || max <= 0) return null;
  return { current, max };
}

export function advanceInitiativeTurnWithStatusEffects(
  current: InitiativeSyncState,
  authorRole?: 'GM' | 'PLAYER'
): { nextState: InitiativeSyncState; damageEvents: EndTurnDamageEvent[] } {
  const count = current.entries.length;
  if (count === 0) {
    return { nextState: current, damageEvents: [] };
  }

  const prevMs = current.updatedAt ? Date.parse(current.updatedAt) : 0;
  const safePrevMs = Number.isFinite(prevMs) ? prevMs : 0;
  const now = new Date(Math.max(Date.now(), safePrevMs + 1)).toISOString();
  const nextRev =
    Math.max(0, Math.floor(Number(current.revision) || 0)) + 1;
  const resolvedRole = authorRole ?? current.authorRole;
  const safeTurnIdx = Math.max(0, Math.min(current.turnIndex, count - 1));
  const endingEntry = current.entries[safeTurnIdx];
  const damageEvents: EndTurnDamageEvent[] = [];
  const vitalChangesByCharKey = new Map<
    string,
    { hpAfter: number; tempHpAfter: number }
  >();

  // 1. Direct end-of-turn damage on the ending combatant (e.g. standalone Pokémon/NPC in Initiative)
  let updatedEntries: InitiativeEntry[] = current.entries.map((entry, idx) => {
    if (idx !== safeTurnIdx) return entry;

    let nextHpText = entry.hpText;
    let nextTempHp = entry.tempHp;
    const directDmg = getEndOfTurnStatusDamage(
      entry.statusCondition,
      entry.profBonus ?? 2
    );
    const parsedHp = parseEntryHpPair(entry.hpText);
    if (directDmg && parsedHp && parsedHp.current > 0) {
      const dmgRes = applyDamageWithTempHp(
        parsedHp.current,
        parsedHp.max,
        entry.tempHp,
        directDmg.amount
      );
      nextHpText = `${dmgRes.hpAfter}/${parsedHp.max}`;
      nextTempHp = dmgRes.tempHpAfter > 0 ? dmgRes.tempHpAfter : undefined;
      damageEvents.push({
        ownerId: entry.ownerId,
        characterId: entry.characterId,
        characterName: entry.characterName,
        statusLabel: directDmg.statusMeta.id,
        statusShortCode: directDmg.statusMeta.shortCode,
        damageType: directDmg.damageType,
        amount: directDmg.amount,
        tempHpBefore: dmgRes.tempHpBefore,
        tempHpAfter: dmgRes.tempHpAfter,
        absorbedTempHp: dmgRes.absorbedTempHp,
        hpBefore: dmgRes.hpBefore,
        hpAfter: dmgRes.hpAfter,
        hpMax: parsedHp.max,
      });
      if (!entry.isNpc) {
        vitalChangesByCharKey.set(`${entry.ownerId}::${entry.characterId}`, {
          hpAfter: dmgRes.hpAfter,
          tempHpAfter: dmgRes.tempHpAfter,
        });
      }
    }

    // 2. If ending combatant is a Trainer with linked deployed Pokémon, apply end-of-turn damage
    //    to deployed Pokémon that do not have their own separate non-NPC Initiative entry.
    let nextDeployed = entry.deployedPokemon;
    if (
      entry.characterId === 'trainer' &&
      Array.isArray(entry.deployedPokemon) &&
      entry.deployedPokemon.length > 0
    ) {
      const representedIds = new Set(
        current.entries
          .filter(
            (other) =>
              !other.isNpc &&
              other.ownerId === entry.ownerId &&
              other.characterId !== 'trainer'
          )
          .map((other) => other.characterId)
      );

      nextDeployed = entry.deployedPokemon.map((mon) => {
        if (representedIds.has(mon.id) || mon.hpCurrent <= 0) {
          return mon;
        }
        const monDmg = getEndOfTurnStatusDamage(
          mon.statusCondition,
          mon.profBonus ?? entry.profBonus ?? 2
        );
        if (!monDmg) return mon;

        const hpMax = Math.max(1, Math.floor(mon.hpMax));
        const dmgRes = applyDamageWithTempHp(
          mon.hpCurrent,
          hpMax,
          mon.tempHp,
          monDmg.amount
        );
        damageEvents.push({
          ownerId: entry.ownerId,
          characterId: mon.id,
          characterName: mon.name,
          statusLabel: monDmg.statusMeta.id,
          statusShortCode: monDmg.statusMeta.shortCode,
          damageType: monDmg.damageType,
          amount: monDmg.amount,
          tempHpBefore: dmgRes.tempHpBefore,
          tempHpAfter: dmgRes.tempHpAfter,
          absorbedTempHp: dmgRes.absorbedTempHp,
          hpBefore: dmgRes.hpBefore,
          hpAfter: dmgRes.hpAfter,
          hpMax,
        });
        vitalChangesByCharKey.set(`${entry.ownerId}::${mon.id}`, {
          hpAfter: dmgRes.hpAfter,
          tempHpAfter: dmgRes.tempHpAfter,
        });
        const { tempHp: _prevTemp, ...monWithoutTemp } = mon;
        return dmgRes.tempHpAfter > 0
          ? { ...monWithoutTemp, hpCurrent: dmgRes.hpAfter, tempHp: dmgRes.tempHpAfter }
          : { ...monWithoutTemp, hpCurrent: dmgRes.hpAfter };
      });
    }

    const { tempHp: _prevEntryTemp, ...entryWithoutTemp } = entry;
    return {
      ...entryWithoutTemp,
      hpText: nextHpText,
      ...(nextTempHp && nextTempHp > 0 ? { tempHp: nextTempHp } : {}),
      deployedPokemon: nextDeployed,
      hasActed: true,
      updatedAt: now,
    };
  });

  // 3. Mirror any direct Pokémon HP/Temp HP change back into the same owner's Trainer deployedPokemon snapshot
  if (endingEntry && !endingEntry.isNpc && endingEntry.characterId !== 'trainer') {
    const vitals = vitalChangesByCharKey.get(
      `${endingEntry.ownerId}::${endingEntry.characterId}`
    );
    if (vitals) {
      updatedEntries = updatedEntries.map((entry) => {
        if (
          entry.characterId === 'trainer' &&
          entry.ownerId === endingEntry.ownerId &&
          Array.isArray(entry.deployedPokemon)
        ) {
          return {
            ...entry,
            deployedPokemon: entry.deployedPokemon.map((mon) => {
              if (mon.id !== endingEntry.characterId) return mon;
              const { tempHp: _prevTemp, ...monWithoutTemp } = mon;
              return vitals.tempHpAfter > 0
                ? { ...monWithoutTemp, hpCurrent: vitals.hpAfter, tempHp: vitals.tempHpAfter }
                : { ...monWithoutTemp, hpCurrent: vitals.hpAfter };
            }),
            updatedAt: now,
          };
        }
        return entry;
      });
    }
  }

  // 4. Advance turn pointer & round wrap
  let nextIdx = -1;
  for (let offset = 1; offset <= count; offset += 1) {
    const candidateIdx = (safeTurnIdx + offset) % count;
    if (!updatedEntries[candidateIdx].hasActed) {
      nextIdx = candidateIdx;
      break;
    }
  }

  if (nextIdx === -1) {
    return {
      nextState: {
        entries: updatedEntries.map((entry) => ({
          ...entry,
          hasActed: false,
          updatedAt: now,
        })),
        turnIndex: 0,
        round: current.round + 1,
        updatedAt: now,
        revision: nextRev,
        ...(resolvedRole ? { authorRole: resolvedRole } : {}),
      },
      damageEvents,
    };
  }

  const wrappedRound = nextIdx <= safeTurnIdx;
  return {
    nextState: {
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
      revision: nextRev,
      ...(resolvedRole ? { authorRole: resolvedRole } : {}),
    },
    damageEvents,
  };
}


