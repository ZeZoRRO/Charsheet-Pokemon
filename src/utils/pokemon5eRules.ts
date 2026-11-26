import {
  AbilityKey,
  AbilityScores,
  DamageLevelTier,
  Move,
  PartyWorkspace,
  PokemonSheet,
  PokemonStatusCondition,
  PokemonType,
  RollCategory,
  RollEntry,
  SavingThrowProficiencies,
  SkillName,
  SkillProficiencies,
  StabMode,
  TrainerItem,
  TrainerItemCategory,
  TrainerSheet,
} from '../types/pokemon5e';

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
  return `${prefix}${who} · ${actionLabel} · ${detail.diceSummary} → ${roll.total}${tagSuffix}`;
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
    hex: '#94A3B8',
    bg: 'bg-slate-500/15',
    text: 'text-slate-200',
    border: 'border-slate-500/35',
  },
  Fire: {
    hex: '#F97316',
    bg: 'bg-orange-500/15',
    text: 'text-orange-300',
    border: 'border-orange-500/35',
  },
  Water: {
    hex: '#3B82F6',
    bg: 'bg-blue-500/15',
    text: 'text-blue-300',
    border: 'border-blue-500/35',
  },
  Electric: {
    hex: '#EAB308',
    bg: 'bg-yellow-500/15',
    text: 'text-yellow-300',
    border: 'border-yellow-500/35',
  },
  Grass: {
    hex: '#22C55E',
    bg: 'bg-emerald-500/15',
    text: 'text-emerald-300',
    border: 'border-emerald-500/35',
  },
  Ice: {
    hex: '#38BDF8',
    bg: 'bg-sky-400/15',
    text: 'text-sky-200',
    border: 'border-sky-400/35',
  },
  Fighting: {
    hex: '#EF4444',
    bg: 'bg-red-500/15',
    text: 'text-red-300',
    border: 'border-red-500/35',
  },
  Poison: {
    hex: '#A855F7',
    bg: 'bg-purple-500/15',
    text: 'text-purple-300',
    border: 'border-purple-500/35',
  },
  Ground: {
    hex: '#D97706',
    bg: 'bg-amber-600/15',
    text: 'text-amber-300',
    border: 'border-amber-600/35',
  },
  Flying: {
    hex: '#818CF8',
    bg: 'bg-indigo-400/15',
    text: 'text-indigo-200',
    border: 'border-indigo-400/35',
  },
  Psychic: {
    hex: '#EC4899',
    bg: 'bg-pink-500/15',
    text: 'text-pink-300',
    border: 'border-pink-500/35',
  },
  Bug: {
    hex: '#84CC16',
    bg: 'bg-lime-500/15',
    text: 'text-lime-300',
    border: 'border-lime-500/35',
  },
  Rock: {
    hex: '#A16207',
    bg: 'bg-yellow-700/20',
    text: 'text-amber-200',
    border: 'border-yellow-600/40',
  },
  Ghost: {
    hex: '#8B5CF6',
    bg: 'bg-violet-500/15',
    text: 'text-violet-300',
    border: 'border-violet-500/35',
  },
  Dragon: {
    hex: '#6366F1',
    bg: 'bg-indigo-500/20',
    text: 'text-indigo-300',
    border: 'border-indigo-500/40',
  },
  Dark: {
    hex: '#71717A',
    bg: 'bg-zinc-600/25',
    text: 'text-zinc-200',
    border: 'border-zinc-500/40',
  },
  Steel: {
    hex: '#64748B',
    bg: 'bg-slate-400/15',
    text: 'text-slate-200',
    border: 'border-slate-400/35',
  },
  Fairy: {
    hex: '#F472B6',
    bg: 'bg-pink-400/15',
    text: 'text-pink-200',
    border: 'border-pink-400/35',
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

export function getEffectiveMoveDamageDice(pokemon: PokemonSheet, move: Move): string {
  if (move.damageByLevel) {
    const lv = Math.max(1, Math.min(20, Math.floor(pokemon.level || 1)));
    const tiers: DamageLevelTier[] = [17, 10, 5, 1];
    for (const tier of tiers) {
      const dice = move.damageByLevel[tier];
      if (lv >= tier && dice) {
        return dice;
      }
    }
    const fallback =
      move.damageByLevel[1] ||
      move.damageByLevel[5] ||
      move.damageByLevel[10] ||
      move.damageByLevel[17];
    if (fallback) return fallback;
  }
  return move.damageDice;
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
  const cleaned = species
    .trim()
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  if (!cleaned || cleaned === 'unknown') return undefined;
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
  ruleSummary: string;
}

export const STATUS_CONDITIONS: StatusConditionMeta[] = [
  {
    id: 'Healthy',
    label: 'Healthy',
    shortCode: 'OK',
    hex: '#38D46A',
    solidHex: '#1F6A44',
    badgeBg: 'bg-emerald-500/15',
    badgeText: 'text-emerald-300',
    badgeBorder: 'border-emerald-500/35',
    solidBg: 'bg-[#1F6A44]',
    solidText: 'text-white',
    endOfTurnDamage: false,
    ruleSummary: 'No active status condition.',
  },
  {
    id: 'Burn',
    label: 'Burn',
    shortCode: 'BRN',
    hex: '#F97316',
    solidHex: '#C2410C',
    badgeBg: 'bg-orange-500/20',
    badgeText: 'text-orange-200',
    badgeBorder: 'border-orange-500/50',
    solidBg: 'bg-[#C2410C]',
    solidText: 'text-white',
    endOfTurnDamage: true,
    ruleSummary:
      'Takes Fire damage equal to Proficiency Bonus at the end of its turn · Disadvantage on STR & melee attack rolls.',
  },
  {
    id: 'Paralysis',
    label: 'Paralysis',
    shortCode: 'PAR',
    hex: '#EAB308',
    solidHex: '#A16207',
    badgeBg: 'bg-yellow-500/20',
    badgeText: 'text-yellow-200',
    badgeBorder: 'border-yellow-500/50',
    solidBg: 'bg-[#A16207]',
    solidText: 'text-white',
    endOfTurnDamage: false,
    ruleSummary:
      'Speed halved · Disadvantage on DEX saves · Roll 1d4 before acting (on 1, paralyzed and cannot take actions).',
  },
  {
    id: 'Poison',
    label: 'Poison',
    shortCode: 'PSN',
    hex: '#A855F7',
    solidHex: '#7E22CE',
    badgeBg: 'bg-purple-500/20',
    badgeText: 'text-purple-200',
    badgeBorder: 'border-purple-500/50',
    solidBg: 'bg-[#7E22CE]',
    solidText: 'text-white',
    endOfTurnDamage: true,
    ruleSummary:
      'Takes Poison damage equal to Proficiency Bonus at the end of its turn · Disadvantage on attack rolls & ability checks.',
  },
  {
    id: 'Sleep',
    label: 'Sleep',
    shortCode: 'SLP',
    hex: '#818CF8',
    solidHex: '#4338CA',
    badgeBg: 'bg-indigo-500/20',
    badgeText: 'text-indigo-200',
    badgeBorder: 'border-indigo-400/50',
    solidBg: 'bg-[#4338CA]',
    solidText: 'text-white',
    endOfTurnDamage: false,
    ruleSummary:
      'Incapacitated & unable to move or act · Automatically wakes on taking damage or succeeding a save.',
  },
  {
    id: 'Frozen',
    label: 'Frozen',
    shortCode: 'FRZ',
    hex: '#38BDF8',
    solidHex: '#0369A1',
    badgeBg: 'bg-sky-500/20',
    badgeText: 'text-sky-200',
    badgeBorder: 'border-sky-400/50',
    solidBg: 'bg-[#0369A1]',
    solidText: 'text-white',
    endOfTurnDamage: false,
    ruleSummary:
      'Incapacitated & speed becomes 0 · Thaws on taking Fire damage or succeeding a STR check.',
  },
  {
    id: 'Confused',
    label: 'Confused',
    shortCode: 'CNF',
    hex: '#EC4899',
    solidHex: '#BE185D',
    badgeBg: 'bg-pink-500/20',
    badgeText: 'text-pink-200',
    badgeBorder: 'border-pink-500/50',
    solidBg: 'bg-[#BE185D]',
    solidText: 'text-white',
    endOfTurnDamage: false,
    ruleSummary:
      'Roll 1d8 at start of turn to determine erratic movement/action; ends on a save or after duration.',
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
  if (cleaned.includes('poison') || cleaned === 'psn' || cleaned === 'tox') return 'Poison';
  if (cleaned.includes('sleep') || cleaned.includes('asleep') || cleaned === 'slp') return 'Sleep';
  if (cleaned.includes('froz') || cleaned.includes('freez') || cleaned === 'frz') return 'Frozen';
  if (cleaned.includes('confus') || cleaned === 'cnf') return 'Confused';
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

