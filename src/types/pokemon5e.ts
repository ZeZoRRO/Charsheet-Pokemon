export type AbilityKey = 'str' | 'dex' | 'con' | 'int' | 'wis' | 'cha';

export type PokemonType =
  | 'Normal'
  | 'Fire'
  | 'Water'
  | 'Electric'
  | 'Grass'
  | 'Ice'
  | 'Fighting'
  | 'Poison'
  | 'Ground'
  | 'Flying'
  | 'Psychic'
  | 'Bug'
  | 'Rock'
  | 'Ghost'
  | 'Dragon'
  | 'Dark'
  | 'Steel'
  | 'Fairy';

export type SkillName =
  | 'Acrobatics'
  | 'Animal Handling'
  | 'Arcana'
  | 'Athletics'
  | 'Deception'
  | 'History'
  | 'Insight'
  | 'Intimidation'
  | 'Investigation'
  | 'Medicine'
  | 'Nature'
  | 'Perception'
  | 'Performance'
  | 'Persuasion'
  | 'Religion'
  | 'Sleight of Hand'
  | 'Stealth'
  | 'Survival';

export type SkillProficiencyLevel = 'none' | 'proficient' | 'expertise';

export type AbilityScores = Record<AbilityKey, number>;

export type SavingThrowProficiencies = Record<AbilityKey, boolean>;

export type SkillProficiencies = Record<SkillName, SkillProficiencyLevel>;

export type StabMode = 'proficiency' | 'move-power' | 'legacy-level';

export type DamageModifierRule =
  | 'move'
  | 'none'
  | 'level'
  | 'move-stab'
  | 'move-plus-5'
  | 'move-plus-10';

export type DamageLevelTier = 1 | 5 | 10 | 17;

export type DamageByLevel = Partial<Record<DamageLevelTier, string>>;

export type MoveSpecialMechanic = 'rollout' | 'magnitude';

export interface Move {
  id: string;
  name: string;
  type: PokemonType;
  ppCurrent: number;
  ppMax: number;
  /** Primary ability used for Attack Roll and Damage Modifier (Move Power) */
  movePower: AbilityKey;
  /** Allowed Move Power ability options from poke5e.app (empty for "none") */
  powerOptions?: AbilityKey[];
  /** Dice expression such as "1d8", "2d6", "1d10", or "" for non-damaging moves */
  damageDice: string;
  /** Official poke5e.app level threshold dice (1, 5, 10, 17) for live level scaling */
  damageByLevel?: DamageByLevel;
  /** How bonus damage is calculated per poke5e.app/rules */
  damageModifierRule?: DamageModifierRule;
  /** Special move rolling mechanic (e.g. Rollout/Ice Ball consecutive doubling or Magnitude d100 table) */
  specialMechanic?: MoveSpecialMechanic;
  /** Current consecutive hit step (1..5) for Rollout / Ice Ball doubling */
  comboStep?: number;
  /** Whether the move makes an attack roll (d20 + Move Power mod + Proficiency) */
  isAttack: boolean;
  /** Whether the move automatically hits without attack roll or save (e.g. Swift, Aerial Ace) */
  isAutoHit?: boolean;
  /** Optional Save DC ability if the move forces a saving throw */
  saveAbility?: AbilityKey;
  /** Whether STAB bonus applies to damage when move type matches Pokémon type */
  stabEligible: boolean;
  /** Natural d20 threshold for a critical hit (default 20, or 19 for Slash/Thunderbolt/etc.) */
  critRange?: number;
  /** Optional flat custom attack bonus override */
  attackBonusOverride?: number;
  /** Optional flat custom damage bonus override */
  damageBonusOverride?: number;
  range: string;
  castingTime: string;
  description: string;
}

export type PokemonStatusCondition =
  | 'Healthy'
  | 'Burn'
  | 'Paralysis'
  | 'Poison'
  | 'Badly Poisoned'
  | 'Sleep'
  | 'Frozen'
  | 'Confused'
  | 'Flinched';

export interface DeployedPokemonSummary {
  id: string;
  name: string;
  species: string;
  avatarUrl?: string;
  hpCurrent: number;
  hpMax: number;
  tempHp?: number;
  statusCondition?: string;
  profBonus?: number;
  linkedTokenName?: string;
}

export interface PokemonExtraAbility {
  id: string;
  name: string;
  description: string;
}

export interface PokemonFeat {
  id: string;
  name: string;
  description: string;
  notes?: string;
  isCustom?: boolean;
}

export interface PokemonSheet {
  id: string;
  kind: 'pokemon';
  name: string;
  species: string;
  level: number;
  sr: string;
  types: PokemonType[];
  nature: string;
  ability: string;
  abilityDescription: string;
  extraAbilities?: PokemonExtraAbility[];
  feats?: PokemonFeat[];
  hpCurrent: number;
  hpMax: number;
  tempHp: number;
  ac: number;
  speed: number;
  hitDice: string;
  /** STAB base formula: 'proficiency' (poke5e.app default), 'move-power', or 'legacy-level' */
  stabMode?: StabMode;
  /** Additional flat bonus applied to STAB (from Trainer Paths, Abilities, or poke5e stab_bonus) */
  stabFlatBonus?: number;
  /** Optional custom STAB override; if undefined, computed from stabMode + level/power */
  stabOverride?: number;
  /** Optional custom Proficiency override; if undefined, computed from 5e level table */
  proficiencyOverride?: number;
  abilities: AbilityScores;
  savingThrows: SavingThrowProficiencies;
  skills: SkillProficiencies;
  moves: Move[];
  heldItem: string;
  statusCondition: string;
  notes: string;
  avatarUrl?: string;
  linkedTokenId?: string;
  linkedTokenName?: string;
}

export type TrainerItemCategory =
  | 'pokeballs'
  | 'medicine'
  | 'held'
  | 'key'
  | 'gear';

export interface TrainerItem {
  id: string;
  name: string;
  category: TrainerItemCategory;
  quantity: number;
  description?: string;
  /** Remote row id in poke5e.app private.inventory_items */
  poke5eId?: number;
  /** Standard catalog item_id in poke5e.app (null if custom item) */
  poke5eItemId?: string | null;
  /** Remote sort order rank in poke5e.app */
  poke5eRank?: number;
}

export interface TrainerSheet {
  id: 'trainer';
  kind: 'trainer';
  name: string;
  level: number;
  trainerClass: string;
  origin: string;
  hpCurrent: number;
  hpMax: number;
  tempHp: number;
  ac: number;
  speed: number;
  hitDice: string;
  proficiencyOverride?: number;
  abilities: AbilityScores;
  savingThrows: SavingThrowProficiencies;
  skills: SkillProficiencies;
  pokeballs: {
    pokeBall: number;
    greatBall: number;
    ultraBall: number;
    other: string;
  };
  items?: TrainerItem[];
  feats?: PokemonFeat[];
  money: number;
  badges: number;
  trainerPaths: string;
  notes: string;
  avatarUrl?: string;
  poke5eMeta?: {
    trainerId: string;
    readKey?: string;
    accessKey?: string;
    importedAt: string;
    bagSyncedAt?: string;
  };
}

export type ActiveCharacter = TrainerSheet | PokemonSheet;

export interface PartyWorkspace {
  trainer: TrainerSheet;
  pokemon: PokemonSheet[];
}

export type RollMode = 'normal' | 'advantage' | 'disadvantage';

export type RollVisibility = 'visible' | 'hidden';

export type DiceIntegrationMode = 'internal' | 'obr-dice-plus';

export type RollCategory =
  | 'ability'
  | 'save'
  | 'skill'
  | 'attack'
  | 'damage'
  | 'initiative'
  | 'custom';

export interface DieChip {
  sides: number;
  value: number;
  kept: boolean;
  exploded?: boolean;
  rerolled?: boolean;
  originalValue?: number;
}

export interface RollEntry {
  id: string;
  timestamp: string;
  rollerName: string;
  ownerId: string;
  characterId: string;
  characterName: string;
  label: string;
  category: RollCategory;
  abilityKey?: AbilityKey;
  rollMode: RollMode;
  visibility: RollVisibility;
  formula: string;
  diceRolls: number[];
  dieChips?: DieChip[];
  selectedDie?: number;
  total: number;
  breakdown: string;
  isCrit: boolean;
  isFumble: boolean;
  moveType?: PokemonType;
  dexMod?: number;
  avatarUrl?: string;
  hpText?: string;
  tempHp?: number;
  ac?: number;
  statusCondition?: string;
  statusNote?: string;
  profBonus?: number;
  deployedPokemon?: DeployedPokemonSummary[];
  ownerRole?: 'GM' | 'PLAYER';
  tabSessionId?: string;
  source: 'local' | 'obr-remote';
}

export interface InitiativeEntry {
  id: string;
  characterId: string;
  characterName: string;
  playerName: string;
  ownerId: string;
  initiative: number;
  dexMod: number;
  breakdown: string;
  visibility: RollVisibility;
  hpText?: string;
  tempHp?: number;
  ac?: number;
  statusCondition?: string;
  avatarUrl?: string;
  profBonus?: number;
  deployedPokemon?: DeployedPokemonSummary[];
  hasActed?: boolean;
  isNpc?: boolean;
  updatedAt: string;
}

export interface InitiativeSyncState {
  entries: InitiativeEntry[];
  turnIndex: number;
  round: number;
  updatedAt: string;
  revision?: number;
  authorRole?: 'GM' | 'PLAYER';
  clearedAt?: string;
}

export interface SavedEncounter {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  autoArchived?: boolean;
  state: InitiativeSyncState;
}

export interface InitiativeBackupPayload {
  active: InitiativeSyncState;
  savedEncounters: SavedEncounter[];
}

export interface ObrState {
  isAvailable: boolean;
  isReady: boolean;
  playerId: string;
  playerName: string;
  role: 'GM' | 'PLAYER';
  partyCount: number;
}

export interface Poke5eFileEntry {
  id?: string;
  trainerId?: string;
  readKey?: string;
  accessKey?: string;
  name?: string;
}

export interface Poke5eImportResult {
  success: boolean;
  tier: 'link-fetch' | 'auto-fetch' | 'json-parse' | 'manual-map';
  message: string;
  warnings: string[];
  workspace?: PartyWorkspace;
  extractedKeys?: Poke5eFileEntry[];
}

export interface SavedTrainerProfile {
  id: string;
  trainerName: string;
  trainerLevel: number;
  trainerClass: string;
  pokemonCount: number;
  pokemonSummary: string;
  source: 'link' | 'file' | 'json';
  readKey?: string;
  accessKey?: string;
  trainerId?: string;
  lastImportedAt: string;
  workspace: PartyWorkspace;
}
