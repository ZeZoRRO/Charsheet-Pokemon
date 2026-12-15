import {
  AbilityKey,
  AbilityScores,
  DamageByLevel,
  DamageLevelTier,
  DamageModifierRule,
  Move,
  PartyWorkspace,
  Poke5eFileEntry,
  Poke5eImportResult,
  PokemonExtraAbility,
  PokemonFeat,
  PokemonSheet,
  PokemonType,
  SkillName,
  SkillProficiencies,
  StabMode,
  TrainerItem,
  TrainerSheet,
} from '../types/pokemon5e';
import { findPokemonFeatPreset } from './poke5eFeatsCatalog';
import {
  ABILITY_KEYS,
  ALL_SKILLS,
  POKEMON_TYPES,
  createEmptySaves,
  createEmptySkills,
  createId,
  mapPoke5eItemTypeToCategory,
  normalizeSpecialMove,
  normalizeTrainerItems,
  syncPokeballsFromItems,
} from './pokemon5eRules';

/**
 * Public Supabase configuration embedded in the open-source poke5e.app client
 * (Auroratide/poke5e). Access to trainer rows is gated server-side by each
 * trainer's unique `read_key` inside Supabase RPCs.
 */
const POKE5E_SUPABASE_URL = 'https://logncbjjfmnvbfrjdxmg.supabase.co';
const POKE5E_SUPABASE_ANON_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImxvZ25jYmpqZm1udmJmcmpkeG1nIiwicm9sZSI6ImFub24iLCJpYXQiOjE2Njk1ODY2MzEsImV4cCI6MTk4NTE2MjYzMX0.RXw9pfN-4qOR2AbqPoM6GMzjDGRwYnClF9LEiI2VE5k';
const POKE5E_TRAINER_AVATARS_BASE = `${POKE5E_SUPABASE_URL}/storage/v1/object/public/trainer_avatars`;
const POKE5E_USER_ASSETS_BASE = 'https://poke5e.auroratide.cloud';

function resolveTrainerAvatarUrl(filename?: string | null): string | undefined {
  const trimmed = typeof filename === 'string' ? filename.trim() : '';
  if (!trimmed) return undefined;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  const encodedPath = trimmed
    .replace(/^\/+/, '')
    .split('/')
    .map((part) => encodeURIComponent(part))
    .join('/');
  return `${POKE5E_TRAINER_AVATARS_BASE}/${encodedPath}`;
}

function resolveUserAssetUrl(filename?: string | null): string | undefined {
  const trimmed = typeof filename === 'string' ? filename.trim() : '';
  if (!trimmed) return undefined;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  const encodedPath = trimmed
    .replace(/^\/+/, '')
    .split('/')
    .map((part) => encodeURIComponent(part))
    .join('/');
  return `${POKE5E_USER_ASSETS_BASE}/${encodedPath}`;
}

export interface Poke5eMoveRef {
  id: string;
  name: string;
  type: string;
  power?: string[] | string;
  time?: string;
  pp?: number;
  range?: string;
  description?: string[];
  higherLevels?: string;
  damage?: {
    dice?: Record<string, string>;
    modifier?: string | number;
    type?: string[];
  };
  attack?: {
    scope?: string;
  };
  save?: {
    attribute?: string[];
    dc?: string;
  };
}

export interface Poke5eAbilityRef {
  id: string;
  name: string;
  description: string;
  aliases?: string[];
  deprecated?: boolean;
}

interface Poke5eSpeciesAbilityRef {
  id?: string;
  referenceId?: string;
  name?: string;
  description?: string;
  hidden?: boolean;
}

interface Poke5eSpeciesRef {
  id: string;
  name: string;
  sr?: number | string;
  type?: string[];
  abilities?: Poke5eSpeciesAbilityRef[];
  media?: {
    main?: string;
    sprite?: string;
    mainShiny?: string;
    spriteShiny?: string;
  };
}

export interface Poke5eItemRef {
  id: string;
  name: string;
  type?: string;
  cost?: number | null;
  description?: string[];
}

let cachedRefData: {
  movesById: Map<string, Poke5eMoveRef>;
  movesList: Poke5eMoveRef[];
  speciesById: Map<string, Poke5eSpeciesRef>;
  itemsById: Map<string, Poke5eItemRef>;
  itemsByName: Map<string, Poke5eItemRef>;
  itemsList: Poke5eItemRef[];
  abilitiesById: Map<string, Poke5eAbilityRef>;
  abilitiesByName: Map<string, Poke5eAbilityRef>;
  abilitiesList: Poke5eAbilityRef[];
} | null = null;

function indexAbilityRef(
  ability: Poke5eAbilityRef,
  abilitiesById: Map<string, Poke5eAbilityRef>,
  abilitiesByName: Map<string, Poke5eAbilityRef>,
  abilitiesList: Poke5eAbilityRef[]
) {
  if (!ability?.id || !ability?.name) return;
  const idKey = ability.id.trim().toLowerCase();
  const nameKey = ability.name.trim().toLowerCase();
  if (!abilitiesById.has(idKey)) {
    abilitiesById.set(idKey, ability);
    if (!ability.deprecated) {
      abilitiesList.push(ability);
    }
  }
  if (!abilitiesByName.has(nameKey)) {
    abilitiesByName.set(nameKey, ability);
  }
  for (const alias of ability.aliases ?? []) {
    const aliasKey = alias.trim().toLowerCase();
    if (aliasKey && !abilitiesById.has(aliasKey)) {
      abilitiesById.set(aliasKey, ability);
    }
  }
}

async function getPoke5eReferenceData() {
  if (cachedRefData) return cachedRefData;

  const movesById = new Map<string, Poke5eMoveRef>();
  const movesList: Poke5eMoveRef[] = [];
  const speciesById = new Map<string, Poke5eSpeciesRef>();
  const itemsById = new Map<string, Poke5eItemRef>();
  const itemsByName = new Map<string, Poke5eItemRef>();
  const itemsList: Poke5eItemRef[] = [];
  const abilitiesById = new Map<string, Poke5eAbilityRef>();
  const abilitiesByName = new Map<string, Poke5eAbilityRef>();
  const abilitiesList: Poke5eAbilityRef[] = [];

  await Promise.all([
    fetch('https://poke5e.app/moves.json')
      .then(async (res) => {
        if (!res.ok) return;
        const json = (await res.json()) as { moves?: Poke5eMoveRef[] };
        for (const mv of json.moves ?? []) {
          if (mv?.id) {
            movesList.push(mv);
            movesById.set(mv.id.toLowerCase(), mv);
          }
        }
      })
      .catch(() => {}),
    fetch('https://poke5e.app/pokemon.json')
      .then(async (res) => {
        if (!res.ok) return;
        const json = (await res.json()) as { items?: Poke5eSpeciesRef[] };
        for (const sp of json.items ?? []) {
          if (sp?.id) speciesById.set(sp.id.toLowerCase(), sp);
        }
      })
      .catch(() => {}),
    fetch('https://poke5e.app/data/items.json')
      .then(async (res) => {
        if (!res.ok) return;
        const json = (await res.json()) as { items?: Poke5eItemRef[] };
        for (const item of json.items ?? []) {
          if (!item?.id || !item?.name) continue;
          itemsList.push(item);
          itemsById.set(item.id.toLowerCase(), item);
          itemsByName.set(item.name.trim().toLowerCase(), item);
        }
      })
      .catch(() => {}),
    (async () => {
      let loaded = false;
      try {
        const res = await fetch('https://poke5e.app/srd/v1/2024/abilities.json');
        if (res.ok) {
          const json = (await res.json()) as { values?: Poke5eAbilityRef[] };
          for (const ab of json.values ?? []) {
            indexAbilityRef(ab, abilitiesById, abilitiesByName, abilitiesList);
          }
          loaded = abilitiesList.length > 0;
        }
      } catch {
        // Fallback below
      }
      if (!loaded) {
        try {
          const res = await fetch('https://poke5e.app/data/abilities.json');
          if (res.ok) {
            const json = (await res.json()) as { items?: Poke5eAbilityRef[] };
            for (const ab of json.items ?? []) {
              indexAbilityRef(ab, abilitiesById, abilitiesByName, abilitiesList);
            }
          }
        } catch {
          // Ignore network errors cleanly
        }
      }
      abilitiesList.sort((a, b) => a.name.localeCompare(b.name));
    })(),
  ]);

  const data = {
    movesById,
    movesList,
    speciesById,
    itemsById,
    itemsByName,
    itemsList,
    abilitiesById,
    abilitiesByName,
    abilitiesList,
  };
  if (
    movesById.size > 0 ||
    speciesById.size > 0 ||
    itemsList.length > 0 ||
    abilitiesList.length > 0
  ) {
    cachedRefData = data;
  }
  return data;
}

export async function getPoke5eCatalogMoves(): Promise<Poke5eMoveRef[]> {
  const ref = await getPoke5eReferenceData();
  return ref.movesList;
}

export async function getPoke5eCatalogItems(): Promise<Poke5eItemRef[]> {
  const ref = await getPoke5eReferenceData();
  return ref.itemsList;
}

export async function findPoke5eCatalogItem(
  nameOrId: string
): Promise<Poke5eItemRef | undefined> {
  const key = nameOrId.trim().toLowerCase();
  if (!key) return undefined;
  const ref = await getPoke5eReferenceData();
  return (
    ref.itemsById.get(key) ??
    ref.itemsByName.get(key) ??
    ref.itemsById.get(key.replace(/[\s_]+/g, '-'))
  );
}

export async function getPoke5eCatalogAbilities(): Promise<Poke5eAbilityRef[]> {
  const ref = await getPoke5eReferenceData();
  return ref.abilitiesList;
}

export async function findPoke5eCatalogAbility(
  nameOrId: string
): Promise<Poke5eAbilityRef | undefined> {
  const key = nameOrId.trim().toLowerCase();
  if (!key) return undefined;
  const ref = await getPoke5eReferenceData();
  return (
    ref.abilitiesById.get(key) ??
    ref.abilitiesByName.get(key) ??
    ref.abilitiesById.get(key.replace(/[\s_]+/g, '-'))
  );
}

async function callPoke5eRpc<T>(
  fnName: string,
  params: Record<string, unknown>,
  singleObject = false
): Promise<T> {
  const res = await fetch(`${POKE5E_SUPABASE_URL}/rest/v1/rpc/${fnName}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: POKE5E_SUPABASE_ANON_KEY,
      Authorization: `Bearer ${POKE5E_SUPABASE_ANON_KEY}`,
      ...(singleObject ? { Accept: 'application/vnd.pgrst.object+json' } : {}),
    },
    body: JSON.stringify(params),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`poke5e RPC ${fnName} failed (${res.status}): ${errText}`);
  }

  return (await res.json()) as T;
}

/**
 * Normalizes a string into a valid PokemonType, defaulting to 'Normal'.
 */
function normalizePokemonType(raw: unknown): PokemonType {
  if (typeof raw !== 'string') return 'Normal';
  const normalized = raw.trim().toLowerCase();
  const match = POKEMON_TYPES.find((t) => t.toLowerCase() === normalized);
  return match ?? 'Normal';
}

function normalizeAbilityKey(raw: unknown): AbilityKey {
  if (typeof raw !== 'string') return 'str';
  const val = raw.trim().toLowerCase();
  if (val.startsWith('str')) return 'str';
  if (val.startsWith('dex')) return 'dex';
  if (val.startsWith('con')) return 'con';
  if (val.startsWith('int')) return 'int';
  if (val.startsWith('wis')) return 'wis';
  if (val.startsWith('cha')) return 'cha';
  return 'str';
}

function parseAttributes(raw: Record<string, unknown> | undefined) {
  const defaults = { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 };
  if (!raw || typeof raw !== 'object') return defaults;

  for (const key of ABILITY_KEYS) {
    const candidate =
      raw[key] ??
      raw[key.toUpperCase()] ??
      raw[
        key === 'str'
          ? 'strength'
          : key === 'dex'
            ? 'dexterity'
            : key === 'con'
              ? 'constitution'
              : key === 'int'
                ? 'intelligence'
                : key === 'wis'
                  ? 'wisdom'
                  : 'charisma'
      ];
    if (typeof candidate === 'number' && !Number.isNaN(candidate)) {
      defaults[key] = candidate;
    } else if (typeof candidate === 'string' && /^\d+$/.test(candidate)) {
      defaults[key] = parseInt(candidate, 10);
    }
  }
  return defaults;
}

function parseSaves(raw: unknown) {
  const saves = createEmptySaves();
  if (Array.isArray(raw)) {
    for (const item of raw) {
      saves[normalizeAbilityKey(item)] = true;
    }
  } else if (raw && typeof raw === 'object') {
    const obj = raw as Record<string, unknown>;
    for (const key of ABILITY_KEYS) {
      saves[key] = Boolean(obj[key] ?? obj[key.toUpperCase()]);
    }
  }
  return saves;
}

function parseSkills(raw: unknown) {
  const skills = createEmptySkills();
  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (typeof item !== 'string') continue;
      const found = ALL_SKILLS.find(
        (s) => s.toLowerCase() === item.trim().toLowerCase()
      );
      if (found) skills[found] = 'proficient';
    }
  } else if (raw && typeof raw === 'object') {
    const obj = raw as Record<string, unknown>;
    for (const skill of ALL_SKILLS) {
      const val =
        obj[skill] ??
        obj[skill.toLowerCase()] ??
        obj[skill.toLowerCase().replace(/\s+/g, '')];
      if (val === 'expertise' || val === 2) {
        skills[skill] = 'expertise';
      } else if (val === true || val === 'proficient' || val === 1) {
        skills[skill] = 'proficient';
      }
    }
  }
  return skills;
}

function parseMove(raw: Record<string, unknown>): Move {
  const ppRaw = raw.pp as Record<string, unknown> | number | undefined;
  let ppCurrent = 10;
  let ppMax = 10;
  if (typeof ppRaw === 'number') {
    ppCurrent = ppRaw;
    ppMax = ppRaw;
  } else if (ppRaw && typeof ppRaw === 'object') {
    ppCurrent = Number(ppRaw.current ?? ppRaw.max ?? 10);
    ppMax = Number(ppRaw.max ?? ppCurrent ?? 10);
  } else if (raw.ppCurrent !== undefined || raw.ppMax !== undefined) {
    ppCurrent = Number(raw.ppCurrent ?? raw.ppMax ?? 10);
    ppMax = Number(raw.ppMax ?? ppCurrent ?? 10);
  }

  const powerOptions = Array.isArray(raw.powerOptions)
    ? raw.powerOptions.map(normalizeAbilityKey)
    : Array.isArray(raw.movePower)
      ? raw.movePower.map(normalizeAbilityKey)
      : undefined;

  const powerRaw = Array.isArray(raw.movePower)
    ? raw.movePower[0]
    : raw.movePower ?? raw.power ?? raw.ability ?? 'str';

  const damageDice = String(
    raw.damageDice ?? raw.damage ?? raw.dice ?? ''
  ).trim();

  const saveAbility = raw.saveAbility ? normalizeAbilityKey(raw.saveAbility) : undefined;
  const isAutoHit = typeof raw.isAutoHit === 'boolean' ? raw.isAutoHit : undefined;
  const isAttack =
    typeof raw.isAttack === 'boolean'
      ? raw.isAttack
      : Boolean(damageDice) && !saveAbility && !isAutoHit;

  const damageByLevel =
    raw.damageByLevel && typeof raw.damageByLevel === 'object'
      ? (raw.damageByLevel as DamageByLevel)
      : undefined;

  const damageModifierRule =
    typeof raw.damageModifierRule === 'string'
      ? (raw.damageModifierRule as DamageModifierRule)
      : undefined;

  return {
    id: String(raw.id || createId('mv')),
    name: String(raw.name || 'Unnamed Move'),
    type: normalizePokemonType(raw.type),
    ppCurrent: Number.isFinite(ppCurrent) ? ppCurrent : 10,
    ppMax: Number.isFinite(ppMax) ? ppMax : 10,
    movePower: normalizeAbilityKey(powerRaw),
    powerOptions,
    damageDice,
    damageByLevel,
    damageModifierRule,
    isAttack,
    isAutoHit,
    saveAbility,
    stabEligible:
      typeof raw.stabEligible === 'boolean' ? raw.stabEligible : Boolean(damageDice),
    critRange: typeof raw.critRange === 'number' ? raw.critRange : undefined,
    attackBonusOverride:
      typeof raw.attackBonusOverride === 'number' ? raw.attackBonusOverride : undefined,
    damageBonusOverride:
      typeof raw.damageBonusOverride === 'number' ? raw.damageBonusOverride : undefined,
    range: String(raw.range || 'Melee (5 ft)'),
    castingTime: String(raw.castingTime || raw.time || '1 Action'),
    description: String(raw.description || raw.effect || ''),
  };
}

function formatSlugLabel(raw: string): string {
  return raw
    .trim()
    .replace(/[-_]+/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function parseFeatListFromJson(rawFeats: unknown): PokemonFeat[] {
  if (!Array.isArray(rawFeats)) return [];
  return rawFeats
    .map((f): PokemonFeat | null => {
      if (typeof f === 'string') {
        const name = f.trim();
        if (!name) return null;
        const preset = findPokemonFeatPreset(name);
        return {
          id: createId('feat'),
          name: preset?.name || name,
          description: preset?.description || '',
          isCustom: !preset || undefined,
        };
      }
      if (f && typeof f === 'object') {
        const rec = f as Record<string, unknown>;
        const rawName = String(rec.name ?? rec.feat_name ?? '').trim();
        if (!rawName) return null;
        const preset = findPokemonFeatPreset(rawName);
        const rawDesc = String(rec.description || '').trim();
        const rawNotes = typeof rec.notes === 'string' ? rec.notes.trim() : '';
        const explicitCustom =
          typeof rec.isCustom === 'boolean'
            ? rec.isCustom
            : typeof rec.is_custom === 'boolean'
              ? rec.is_custom
              : undefined;
        if (explicitCustom === false && preset) {
          const derivedNotes =
            rawNotes ||
            (rawDesc && rawDesc.toLowerCase() !== preset.description.toLowerCase()
              ? rawDesc
              : undefined);
          return {
            id: String(rec.id || createId('feat')),
            name: preset.name,
            description: preset.description,
            ...(derivedNotes ? { notes: derivedNotes } : {}),
            isCustom: false,
          };
        }
        const desc = rawDesc || preset?.description || '';
        return {
          id: String(rec.id || createId('feat')),
          name: rawName,
          description: desc,
          ...(rawNotes ? { notes: rawNotes } : {}),
          isCustom: explicitCustom !== undefined ? explicitCustom || undefined : !preset || undefined,
        };
      }
      return null;
    })
    .filter((f): f is PokemonFeat => f !== null);
}

function parsePokemon(raw: Record<string, unknown>): PokemonSheet {
  const hpObj = raw.hp as Record<string, unknown> | undefined;
  const hpMax = Number(raw.hpMax ?? hpObj?.max ?? raw.maxHp ?? 30);
  const hpCurrent = Number(raw.hpCurrent ?? hpObj?.current ?? raw.currentHp ?? hpMax);

  const typesRaw = Array.isArray(raw.types)
    ? raw.types
    : raw.type
      ? [raw.type]
      : ['Normal'];

  const movesRaw = Array.isArray(raw.moves) ? raw.moves : [];
  const rawAbilities = (raw.abilities ?? raw.attributes ?? raw.stats) as
    | Record<string, unknown>
    | undefined;

  const extraAbilitiesRaw = Array.isArray(raw.extraAbilities) ? raw.extraAbilities : [];
  const extraAbilities: PokemonExtraAbility[] = extraAbilitiesRaw
    .filter((ab): ab is Record<string, unknown> => Boolean(ab && typeof ab === 'object'))
    .map((ab) => ({
      id: String(ab.id || createId('ab')),
      name: String(ab.name || '').trim(),
      description: String(ab.description || '').trim(),
    }))
    .filter((ab) => Boolean(ab.name));

  const feats = parseFeatListFromJson(raw.feats);

  return {
    id: String(raw.id || createId('poke')),
    kind: 'pokemon',
    name: String(raw.nickname || raw.name || raw.species || 'Imported Pokémon'),
    species: String(raw.species || raw.pokemon || raw.name || 'Unknown'),
    level: Math.max(1, Math.min(20, Number(raw.level ?? 1))),
    sr: String(raw.sr ?? raw.speciesRating ?? '1'),
    types: typesRaw.map(normalizePokemonType).slice(0, 2),
    nature: String(raw.nature || 'Hardy'),
    ability: String(raw.ability || raw.pokeAbility || 'None'),
    abilityDescription: String(raw.abilityDescription || ''),
    ...(extraAbilities.length > 0 ? { extraAbilities } : {}),
    ...(feats.length > 0 ? { feats } : {}),
    hpCurrent: Number.isFinite(hpCurrent) ? hpCurrent : 30,
    hpMax: Number.isFinite(hpMax) ? hpMax : 30,
    tempHp: Number(raw.tempHp ?? 0),
    ac: Number(raw.ac ?? raw.armorClass ?? 12),
    speed: Number(raw.speed ?? 30),
    hitDice: String(raw.hitDice || `${Math.max(1, Number(raw.level ?? 1))}d8`),
    abilities: parseAttributes(rawAbilities),
    savingThrows: parseSaves(raw.savingThrows ?? raw.saves),
    skills: parseSkills(raw.skills ?? raw.proficientSkills),
    moves: movesRaw
      .filter((m): m is Record<string, unknown> => Boolean(m && typeof m === 'object'))
      .map(parseMove),
    heldItem: String(raw.heldItem || raw.item || ''),
    statusCondition: String(raw.statusCondition || 'Healthy'),
    notes: String(raw.notes || ''),
    avatarUrl:
      typeof raw.avatarUrl === 'string' && raw.avatarUrl.trim()
        ? raw.avatarUrl.trim()
        : typeof (raw.avatar as { href?: unknown } | undefined)?.href === 'string'
          ? String((raw.avatar as { href: string }).href)
          : resolveUserAssetUrl(
              typeof raw.avatar_filename === 'string' ? raw.avatar_filename : undefined
            ),
  };
}

/**
 * Extracts readKey / accessKey from a poke5e.app share URL or raw key string.
 * Supports:
 * - https://poke5e.app/trainers?id=READ_KEY
 * - https://poke5e.app/trainers?id=READ_KEY&access_key=WRITE_KEY
 * - Raw READ_KEY string
 */
export function parsePoke5eUrlOrKey(input: string): {
  readKey: string;
  accessKey?: string;
} | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  if (/^https?:\/\//i.test(trimmed) || trimmed.includes('poke5e.app')) {
    try {
      const normalizedUrl = /^https?:\/\//i.test(trimmed)
        ? trimmed
        : `https://${trimmed}`;
      const url = new URL(normalizedUrl);
      const id =
        url.searchParams.get('id') ||
        url.searchParams.get('trainer') ||
        url.searchParams.get('readKey') ||
        url.searchParams.get('read_key');
      const accessKey =
        url.searchParams.get('access_key') ||
        url.searchParams.get('accessKey') ||
        url.searchParams.get('write_key') ||
        url.searchParams.get('writeKey') ||
        undefined;

      if (id && id.trim()) {
        return {
          readKey: id.trim(),
          accessKey: accessKey?.trim() || undefined,
        };
      }
      return null;
    } catch {
      return null;
    }
  }

  // Raw Trainer Read Key (alphanumeric/dash/underscore token)
  if (/^[a-zA-Z0-9_-]{4,64}$/.test(trimmed)) {
    return { readKey: trimmed };
  }

  return null;
}

/**
 * Extracts a poke5e write/access key from either a full share URL (`&access_key=...`)
 * or a raw key token.
 */
export function parsePoke5eAccessKey(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  if (/^https?:\/\//i.test(trimmed) || trimmed.includes('poke5e.app') || trimmed.includes('access_key=')) {
    try {
      const normalizedUrl = /^https?:\/\//i.test(trimmed)
        ? trimmed
        : trimmed.includes('poke5e.app')
          ? `https://${trimmed}`
          : `https://poke5e.app/trainers?${trimmed.replace(/^\?/, '')}`;
      const url = new URL(normalizedUrl);
      const accessKey =
        url.searchParams.get('access_key') ||
        url.searchParams.get('accessKey') ||
        url.searchParams.get('write_key') ||
        url.searchParams.get('writeKey');
      return accessKey?.trim() || null;
    } catch {
      return null;
    }
  }

  if (/^[a-zA-Z0-9_-]{4,64}$/.test(trimmed)) {
    return trimmed;
  }

  return null;
}

interface SupabaseTrainerRow {
  id: string;
  read_key: string;
  name: string;
  description?: string | null;
  level: number;
  strength: number;
  dexterity: number;
  constitution: number;
  intelligence: number;
  wisdom: number;
  charisma: number;
  ac: number;
  hp_cur: number;
  hp_max: number;
  hit_dice_cur?: number;
  hit_dice_max?: number;
  home_region?: string | null;
  background?: string | null;
  avatar_filename?: string | null;
  money?: number;
  path_name?: string | null;
  save_str?: boolean;
  save_dex?: boolean;
  save_con?: boolean;
  save_int?: boolean;
  save_wis?: boolean;
  save_cha?: boolean;
  [key: string]: unknown;
}

interface SupabasePokemonRow {
  id: number;
  trainer_id: string;
  species: string;
  nickname: string;
  type: string[];
  nature: string;
  level: number;
  strength: number;
  dexterity: number;
  constitution: number;
  intelligence: number;
  wisdom: number;
  charisma: number;
  ac: number;
  hp_cur: number;
  hp_max: number;
  hit_dice_cur?: number;
  hit_dice_max?: number;
  hit_dice_size?: string | null;
  ability?: string | null;
  abilities?: Array<{ referenceId?: string; name?: string; description?: string }>;
  notes?: string | null;
  status?: string | null;
  held_item?: string | null;
  avatar_filename?: string | null;
  is_shiny?: boolean | null;
  speed_walking?: number | null;
  stab_base?: string | null;
  stab_bonus?: number | null;
  save_str?: boolean;
  save_dex?: boolean;
  save_con?: boolean;
  save_int?: boolean;
  save_wis?: boolean;
  save_cha?: boolean;
  [key: string]: unknown;
}

interface SupabaseFakemonRow {
  id: string;
  read_key: string;
  species_name: string;
  sr?: string | number | null;
  type?: string[] | null;
  abilities?: string[] | null;
  hidden_abilities?: string[] | null;
  ability_pool?: {
    normal?: Poke5eSpeciesAbilityRef[];
    hidden?: Poke5eSpeciesAbilityRef[];
  } | null;
  normal_portrait_filename?: string | null;
  normal_sprite_filename?: string | null;
  shiny_portrait_filename?: string | null;
  shiny_sprite_filename?: string | null;
}

interface SupabasePokemonFeatRow {
  id: number | string;
  pokemon_id?: number;
  feat_name: string;
  description?: string | null;
  is_custom?: boolean;
  rank?: number;
}

interface SupabaseTrainerFeatRow {
  id: number | string;
  feat_name: string;
  description?: string | null;
  is_custom?: boolean;
  rank?: number;
}

interface SupabaseMoveRow {
  id: number | string;
  pokemon_id: number;
  move_id: string;
  pp_cur: number;
  pp_max: number;
  notes?: string | null;
  custom_type?: string | null;
  custom_powers?: string[] | null;
  custom_time?: string | null;
  custom_range_type?: string | null;
  custom_range_value?: number | null;
}

interface SupabaseHeldItemRow {
  pokemon_id: number;
  item_id?: string | null;
  custom_name?: string | null;
}

interface SupabaseInventoryRow {
  id?: number;
  trainer_id?: string;
  item_id?: string | null;
  custom_name?: string | null;
  description?: string | null;
  quantity?: number;
  rank?: number;
}

function mapSupabaseSkills(row: Record<string, unknown>): SkillProficiencies {
  const mapping: Array<[SkillName, string]> = [
    ['Athletics', 'athletics'],
    ['Acrobatics', 'acrobatics'],
    ['Sleight of Hand', 'sleight_of_hand'],
    ['Stealth', 'stealth'],
    ['Arcana', 'arcana'],
    ['History', 'history'],
    ['Investigation', 'investigation'],
    ['Nature', 'nature'],
    ['Religion', 'religion'],
    ['Animal Handling', 'animal_handling'],
    ['Insight', 'insight'],
    ['Medicine', 'medicine'],
    ['Perception', 'perception'],
    ['Survival', 'survival'],
    ['Deception', 'deception'],
    ['Intimidation', 'intimidation'],
    ['Performance', 'performance'],
    ['Persuasion', 'persuasion'],
  ];

  const skills = createEmptySkills();
  for (const [skillName, col] of mapping) {
    const rank = Number(row[`rank_${col}`] ?? 0);
    const prof = Boolean(row[`prof_${col}`]);
    if (rank >= 2) skills[skillName] = 'expertise';
    else if (rank === 1 || prof) skills[skillName] = 'proficient';
  }
  return skills;
}

function extractDamageByLevel(
  refMove: Poke5eMoveRef | undefined
): DamageByLevel | undefined {
  if (!refMove?.damage?.dice) return undefined;
  const out: DamageByLevel = {};
  const tiers: DamageLevelTier[] = [1, 5, 10, 17];
  for (const tier of tiers) {
    const val = refMove.damage.dice[String(tier)];
    if (typeof val === 'string' && val.trim()) {
      out[tier] = val.trim();
    }
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

function mapDamageModifierRule(
  rawMod: string | number | undefined,
  desc: string
): DamageModifierRule {
  if (rawMod === 0 || String(rawMod).trim() === '0') {
    return 'none';
  }
  const normalized = String(rawMod ?? '').trim().toUpperCase();
  if (normalized === 'LEVEL') return 'level';
  if (normalized === 'MOVE + STAB') return 'move-stab';
  if (normalized === 'MOVE + 5') return 'move-plus-5';
  if (normalized === 'MOVE + 10') return 'move-plus-10';
  if (normalized === 'MOVE') return 'move';

  if (/\+\s*the\s+user[’']?s\s+level|\+\s*level\b/i.test(desc)) {
    return 'level';
  }
  if (/\+\s*MOVE\b/i.test(desc)) {
    return 'move';
  }
  if (/\b\d+d\d+\b/i.test(desc)) {
    return 'none';
  }
  return 'move';
}

function pickScaledDamageDice(
  refMove: Poke5eMoveRef | undefined,
  pokemonLevel: number
): string {
  if (refMove?.damage?.dice) {
    const thresholds = Object.keys(refMove.damage.dice)
      .map((k) => parseInt(k, 10))
      .filter((n) => !Number.isNaN(n) && n <= pokemonLevel)
      .sort((a, b) => b - a);
    if (thresholds.length > 0) {
      return refMove.damage.dice[String(thresholds[0])];
    }
    const firstKey = Object.keys(refMove.damage.dice)[0];
    if (firstKey) return refMove.damage.dice[firstKey];
  }

  const desc = refMove?.description?.join(' ') ?? '';
  const diceMatch = desc.match(/\b(\d+d\d+)\b/i);
  return diceMatch ? diceMatch[1] : '';
}

function detectCritRange(desc: string): number | undefined {
  if (/\bcritical\s+hit\s+on\s+(?:a\s+)?(?:natural\s+)?(?:attack\s+)?(?:roll\s+of\s+)?19|\b19s?\s+and\s+20s?\b|\b19-20\b/i.test(desc)) {
    return 19;
  }
  return undefined;
}

export function mapPoke5eRefToMove(
  ref: Poke5eMoveRef,
  pokemonLevel: number,
  pokemonAbilities: AbilityScores
): Omit<Move, 'id'> {
  const desc = ref.description?.join(' ') ?? '';
  const isNonePower = ref.power === 'none';
  const rawPowerList = isNonePower
    ? []
    : Array.isArray(ref.power)
      ? ref.power
      : ref.power
        ? [ref.power]
        : ['str'];

  const powerOptions = rawPowerList.map(normalizeAbilityKey);
  const bestPower =
    powerOptions.length > 0
      ? powerOptions.reduce(
          (best, curr) =>
            pokemonAbilities[curr] > pokemonAbilities[best] ? curr : best,
          powerOptions[0]
        )
      : 'str';

  const damageByLevel = extractDamageByLevel(ref);
  const damageDice = pickScaledDamageDice(ref, pokemonLevel);
  const damageModifierRule = mapDamageModifierRule(ref.damage?.modifier, desc);

  const saveFromRef = ref.save?.attribute?.[0]
    ? normalizeAbilityKey(ref.save.attribute[0])
    : undefined;
  const saveMatch = desc.match(/\b(STR|DEX|CON|INT|WIS|CHA)\s+(?:saving\s+throw|save)\b/i);
  const saveAbility = saveFromRef ?? (saveMatch ? normalizeAbilityKey(saveMatch[1]) : undefined);

  const hasAttack = Boolean(ref.attack);
  const isAutoHit =
    !hasAttack &&
    !saveAbility &&
    Boolean(damageDice) &&
    (isNonePower ||
      /\b(?:automatically\s+hits?|guaranteed\s+to\s+hit|each\s+hit\s+for)\b/i.test(desc));

  const isAttack = hasAttack || (!saveAbility && !isAutoHit && Boolean(damageDice));

  const stabEligible =
    Boolean(damageDice) &&
    damageModifierRule !== 'level' &&
    (!ref.damage?.type || ref.damage.type.length > 0);

  return normalizeSpecialMove({
    name: ref.name,
    type: normalizePokemonType(ref.type ?? 'Normal'),
    ppCurrent: Number(ref.pp ?? 15),
    ppMax: Number(ref.pp ?? 15),
    movePower: bestPower,
    powerOptions,
    damageDice,
    damageByLevel,
    damageModifierRule,
    isAttack,
    isAutoHit: isAutoHit || undefined,
    saveAbility,
    stabEligible,
    critRange: detectCritRange(desc),
    range: ref.range || 'Melee (5 ft)',
    castingTime: ref.time || '1 Action',
    description: desc,
  });
}

function mapSupabaseMove(
  row: SupabaseMoveRow,
  pokemonLevel: number,
  pokemonAbilities: AbilityScores,
  movesById: Map<string, Poke5eMoveRef>
): Move {
  const ref = movesById.get(String(row.move_id).toLowerCase());
  const desc = ref?.description?.join(' ') ?? row.notes ?? '';

  const isNonePower =
    (!Array.isArray(row.custom_powers) || row.custom_powers.length === 0) &&
    ref?.power === 'none';

  const powerOptionsRaw =
    Array.isArray(row.custom_powers) && row.custom_powers.length > 0
      ? row.custom_powers
      : isNonePower
        ? []
        : Array.isArray(ref?.power)
          ? ref.power
          : ref?.power
            ? [ref.power]
            : ['str'];

  const powerOptions = powerOptionsRaw.map(normalizeAbilityKey);
  const bestPower =
    powerOptions.length > 0
      ? powerOptions.reduce(
          (best, curr) =>
            pokemonAbilities[curr] > pokemonAbilities[best] ? curr : best,
          powerOptions[0]
        )
      : 'str';

  const damageByLevel = extractDamageByLevel(ref);
  const damageDice = pickScaledDamageDice(ref, pokemonLevel);
  const damageModifierRule = mapDamageModifierRule(ref?.damage?.modifier, desc);

  const saveFromRef = ref?.save?.attribute?.[0]
    ? normalizeAbilityKey(ref.save.attribute[0])
    : undefined;
  const saveMatch = desc.match(/\b(STR|DEX|CON|INT|WIS|CHA)\s+(?:saving\s+throw|save)\b/i);
  const saveAbility = saveFromRef ?? (saveMatch ? normalizeAbilityKey(saveMatch[1]) : undefined);

  const hasRefAttack = Boolean(ref?.attack);
  const hasDescAttack =
    /\b(?:melee|ranged)\s+attack\b/i.test(desc) || /\bmake\s+an\s+attack\b/i.test(desc);
  const isAutoHit =
    !hasRefAttack &&
    !hasDescAttack &&
    !saveAbility &&
    Boolean(damageDice) &&
    (isNonePower ||
      /\b(?:automatically\s+hits?|guaranteed\s+to\s+hit|each\s+hit\s+for)\b/i.test(desc));

  const isAttack =
    hasRefAttack ||
    hasDescAttack ||
    (!saveAbility && !isAutoHit && Boolean(damageDice));

  const stabEligible =
    Boolean(damageDice) &&
    damageModifierRule !== 'level' &&
    (!ref?.damage?.type || ref.damage.type.length > 0);

  const customRange =
    row.custom_range_type === 'ranged' && row.custom_range_value
      ? `${row.custom_range_value} ft`
      : row.custom_range_type || ref?.range || 'Melee (5 ft)';

  return normalizeSpecialMove({
    id: String(row.id || createId('mv')),
    name:
      ref?.name ||
      String(row.move_id)
        .replace(/[-_]/g, ' ')
        .replace(/\b\w/g, (c) => c.toUpperCase()),
    type: normalizePokemonType(row.custom_type ?? ref?.type ?? 'Normal'),
    ppCurrent: Number(row.pp_cur ?? ref?.pp ?? 15),
    ppMax: Number(row.pp_max ?? ref?.pp ?? 15),
    movePower: bestPower,
    powerOptions,
    damageDice,
    damageByLevel,
    damageModifierRule,
    isAttack,
    isAutoHit: isAutoHit || undefined,
    saveAbility,
    stabEligible,
    critRange: detectCritRange(desc),
    range: customRange,
    castingTime: row.custom_time || ref?.time || '1 Action',
    description: desc,
  });
}

function mapSupabaseInventoryRowsToBag(
  rows: SupabaseInventoryRow[],
  itemsById: Map<string, Poke5eItemRef>
): {
  items: TrainerItem[];
  pokeballs: TrainerSheet['pokeballs'];
} {
  const sorted = [...rows].sort((a, b) => (a.rank ?? 0) - (b.rank ?? 0));
  const trainerItems: TrainerItem[] = [];

  for (let i = 0; i < sorted.length; i += 1) {
    const row = sorted[i];
    const catalogId = row.item_id ? String(row.item_id).trim() : null;
    const ref = catalogId ? itemsById.get(catalogId.toLowerCase()) : undefined;
    const rawName = String(row.custom_name || ref?.name || catalogId || '').trim();
    if (!rawName) continue;

    const displayName = row.custom_name?.trim()
      ? row.custom_name.trim()
      : ref?.name
        ? ref.name
        : rawName
            .replace(/[-_]+/g, ' ')
            .replace(/\b\w/g, (c) => c.toUpperCase());

    const description =
      row.description?.trim() ||
      (ref?.description && ref.description.length > 0
        ? ref.description.join(' ')
        : undefined);

    const qty = Math.max(0, Number(row.quantity ?? 1) || 0);
    const remoteId =
      typeof row.id === 'number' && Number.isFinite(row.id) ? row.id : undefined;

    trainerItems.push({
      id: remoteId !== undefined ? `poke5e-item-${remoteId}` : createId('item'),
      name: displayName,
      category: mapPoke5eItemTypeToCategory(ref?.type, catalogId || displayName),
      quantity: qty,
      description,
      poke5eId: remoteId,
      poke5eItemId: catalogId,
      poke5eRank: typeof row.rank === 'number' ? row.rank : i,
    });
  }

  return {
    items: trainerItems,
    pokeballs: syncPokeballsFromItems(trainerItems),
  };
}

function mapSupabaseFeatRow(
  featRow: SupabasePokemonFeatRow | SupabaseTrainerFeatRow
): PokemonFeat | null {
  const rawFeatName = String(featRow.feat_name || '').trim();
  if (!rawFeatName) return null;
  const preset = findPokemonFeatPreset(rawFeatName);
  const rawDesc =
    typeof featRow.description === 'string' ? featRow.description.trim() : '';

  if (!featRow.is_custom && preset) {
    const extraNotes =
      rawDesc && rawDesc.toLowerCase() !== preset.description.toLowerCase()
        ? rawDesc
        : undefined;
    return {
      id: `feat-${featRow.id}`,
      name: preset.name,
      description: preset.description,
      ...(extraNotes ? { notes: extraNotes } : {}),
      isCustom: false,
    };
  }

  return {
    id: `feat-${featRow.id}`,
    name: rawFeatName,
    description: rawDesc || preset?.description || '',
    isCustom: Boolean(featRow.is_custom) || !preset || undefined,
  };
}

async function fetchFakemonMapByReadKeys(
  fakemonReadKeys: string[]
): Promise<Map<string, SupabaseFakemonRow>> {
  const fakemonBySpeciesId = new Map<string, SupabaseFakemonRow>();
  if (fakemonReadKeys.length === 0) return fakemonBySpeciesId;
  const fakemonResults = await Promise.all(
    fakemonReadKeys.map((readKey) =>
      callPoke5eRpc<SupabaseFakemonRow | null>(
        'get_fakemon',
        { _read_key: readKey },
        true
      ).catch(() => null)
    )
  );
  fakemonReadKeys.forEach((readKey, idx) => {
    const fakemonRow = fakemonResults[idx];
    if (fakemonRow) {
      fakemonBySpeciesId.set(`f.${readKey.toLowerCase()}`, fakemonRow);
    }
  });
  return fakemonBySpeciesId;
}

async function resolvePokemonFeatsByPartyRows(
  partyRows: SupabasePokemonRow[],
  trainerPokemonFeatRows: SupabasePokemonFeatRow[]
): Promise<Map<number, SupabasePokemonFeatRow[]>> {
  const featsByPokemonId = new Map<number, SupabasePokemonFeatRow[]>();
  for (const featRow of trainerPokemonFeatRows) {
    if (typeof featRow.pokemon_id !== 'number') continue;
    const list = featsByPokemonId.get(featRow.pokemon_id) ?? [];
    list.push(featRow);
    featsByPokemonId.set(featRow.pokemon_id, list);
  }

  if (featsByPokemonId.size === 0 && partyRows.length > 0) {
    const perPokemonResults = await Promise.all(
      partyRows.map((row) =>
        callPoke5eRpc<SupabasePokemonFeatRow[]>('get_pokemon_feats', {
          _pokemon_id: row.id,
        }).catch(() => [])
      )
    );
    partyRows.forEach((row, idx) => {
      const rows = perPokemonResults[idx] ?? [];
      if (rows.length > 0) {
        featsByPokemonId.set(row.id, rows);
      }
    });
  }

  for (const [pokeId, rows] of featsByPokemonId.entries()) {
    rows.sort((a, b) => (a.rank ?? 0) - (b.rank ?? 0));
    featsByPokemonId.set(pokeId, rows);
  }
  return featsByPokemonId;
}

function resolveRowAbilities(
  row: SupabasePokemonRow,
  refData: Awaited<ReturnType<typeof getPoke5eReferenceData>>,
  spRef?: Poke5eSpeciesRef,
  fakemonRef?: SupabaseFakemonRow
): {
  ability: string;
  abilityDescription: string;
  extraAbilities: PokemonExtraAbility[];
} {
  const lookupCatalogAbility = (
    keyOrName: string | null | undefined
  ): { name?: string; description?: string } => {
    const raw = typeof keyOrName === 'string' ? keyOrName.trim() : '';
    if (!raw) return {};
    const lower = raw.toLowerCase();
    const slug = lower.replace(/[\s_]+/g, '-');

    const spPool: Poke5eSpeciesAbilityRef[] = [
      ...(spRef?.abilities ?? []),
      ...(fakemonRef?.ability_pool?.normal ?? []),
      ...(fakemonRef?.ability_pool?.hidden ?? []),
    ];
    const spMatch = spPool.find((item) => {
      const refId = (item.id || item.referenceId || '').trim().toLowerCase();
      const nm = (item.name || '').trim().toLowerCase();
      return refId === lower || refId === slug || nm === lower;
    });

    const catMatch =
      refData.abilitiesById.get(lower) ??
      refData.abilitiesById.get(slug) ??
      refData.abilitiesByName.get(lower);

    return {
      name: spMatch?.name?.trim() || catMatch?.name?.trim(),
      description: spMatch?.description?.trim() || catMatch?.description?.trim(),
    };
  };

  const resolvedAbilities: Array<{ name: string; description: string }> = [];
  const seenAbilityKeys = new Set<string>();
  const pushAbility = (
    rawNameOrId?: string | null,
    rawDescription?: string | null
  ) => {
    const cleanInput = typeof rawNameOrId === 'string' ? rawNameOrId.trim() : '';
    const cleanDesc = typeof rawDescription === 'string' ? rawDescription.trim() : '';
    if (!cleanInput && !cleanDesc) return;
    const catalogInfo = lookupCatalogAbility(cleanInput);
    const resolvedName =
      catalogInfo.name ||
      (cleanInput.includes('-') || cleanInput.includes('_')
        ? formatSlugLabel(cleanInput)
        : cleanInput) ||
      'Ability';
    const dedupKey = resolvedName.toLowerCase();
    if (seenAbilityKeys.has(dedupKey)) return;
    seenAbilityKeys.add(dedupKey);
    resolvedAbilities.push({
      name: resolvedName,
      description: cleanDesc || catalogInfo.description || '',
    });
  };

  if (Array.isArray(row.abilities) && row.abilities.length > 0) {
    for (const abEntry of row.abilities) {
      if (!abEntry) continue;
      const catFromRef = lookupCatalogAbility(
        abEntry.referenceId || abEntry.name
      );
      const displayName =
        abEntry.name?.trim() ||
        catFromRef.name ||
        (abEntry.referenceId ? formatSlugLabel(abEntry.referenceId) : '');
      pushAbility(
        displayName || abEntry.referenceId,
        abEntry.description?.trim() || catFromRef.description
      );
    }
  }
  if (row.ability?.trim()) {
    pushAbility(row.ability);
  }
  if (resolvedAbilities.length === 0) {
    const fallbackSpAbility =
      spRef?.abilities?.[0] || fakemonRef?.ability_pool?.normal?.[0];
    if (fallbackSpAbility) {
      pushAbility(
        fallbackSpAbility.name ||
          fallbackSpAbility.id ||
          fallbackSpAbility.referenceId,
        fallbackSpAbility.description
      );
    } else if (fakemonRef?.abilities?.[0]) {
      pushAbility(fakemonRef.abilities[0]);
    }
  }

  const primaryAbility = resolvedAbilities[0] ?? {
    name: 'None',
    description: '',
  };
  const extraAbilities: PokemonExtraAbility[] = resolvedAbilities
    .slice(1)
    .map((ab, idx) => ({
      id: `ab-${row.id}-${idx + 1}`,
      name: ab.name,
      description: ab.description,
    }));

  return {
    ability: primaryAbility.name,
    abilityDescription: primaryAbility.description,
    extraAbilities,
  };
}

/**
 * Fetches live Trainer Feats + all party Pokémon Abilities and Feats directly
 * from a linked poke5e.app character sheet without overwriting HP/Moves/Bag.
 */
export async function fetchPoke5eTraitsByReadKey(urlOrKey: string): Promise<{
  trainerId: string;
  readKey: string;
  trainerFeats: PokemonFeat[];
  pokemonTraits: Array<{
    poke5eId: number;
    name: string;
    species: string;
    ability: string;
    abilityDescription: string;
    extraAbilities: PokemonExtraAbility[];
    feats: PokemonFeat[];
  }>;
}> {
  const parsed = parsePoke5eUrlOrKey(urlOrKey);
  if (!parsed) {
    throw new Error('Link atau Read Key poke5e.app tidak valid.');
  }

  const trainerRow = await callPoke5eRpc<SupabaseTrainerRow | null>(
    'get_trainer',
    { _read_key: parsed.readKey },
    true
  );

  if (!trainerRow || !trainerRow.id) {
    throw new Error(`Trainer "${parsed.readKey}" tidak ditemukan di poke5e.app.`);
  }

  const effectiveReadKey = trainerRow.read_key || parsed.readKey;

  const [pokemonRows, trainerFeatRows, trainerPokemonFeatRows, refData] =
    await Promise.all([
      callPoke5eRpc<SupabasePokemonRow[]>('get_pokemon', {
        _trainer_id: trainerRow.id,
      }).catch(() => []),
      callPoke5eRpc<SupabaseTrainerFeatRow[]>('get_trainer_feats', {
        _read_key: effectiveReadKey,
      }).catch(() => []),
      callPoke5eRpc<SupabasePokemonFeatRow[]>('get_trainer_pokemon_feats', {
        _trainer_id: trainerRow.id,
      }).catch(() => []),
      getPoke5eReferenceData(),
    ]);

  const partyRows = (pokemonRows ?? []).slice(0, 6);
  const fakemonReadKeys = Array.from(
    new Set(
      partyRows
        .map((row) => (typeof row.species === 'string' ? row.species.trim() : ''))
        .filter((sp) => /^f\./i.test(sp))
        .map((sp) => sp.slice(2).trim())
        .filter(Boolean)
    )
  );

  const [fakemonBySpeciesId, featsByPokemonId] = await Promise.all([
    fetchFakemonMapByReadKeys(fakemonReadKeys),
    resolvePokemonFeatsByPartyRows(partyRows, trainerPokemonFeatRows ?? []),
  ]);

  const trainerFeats = [...(trainerFeatRows ?? [])]
    .sort((a, b) => (a.rank ?? 0) - (b.rank ?? 0))
    .map(mapSupabaseFeatRow)
    .filter((f): f is PokemonFeat => f !== null);

  const pokemonTraits = partyRows.map((row) => {
    const rawSpecies = String(row.species || '').trim();
    const isFakemon = /^f\./i.test(rawSpecies);
    const spRef = !isFakemon
      ? refData.speciesById.get(rawSpecies.toLowerCase())
      : undefined;
    const fakemonRef = isFakemon
      ? fakemonBySpeciesId.get(rawSpecies.toLowerCase())
      : undefined;

    const resolvedSpecies =
      spRef?.name ||
      fakemonRef?.species_name ||
      (isFakemon ? 'Fakémon' : rawSpecies) ||
      'Unknown';

    const { ability, abilityDescription, extraAbilities } = resolveRowAbilities(
      row,
      refData,
      spRef,
      fakemonRef
    );

    const feats = (featsByPokemonId.get(row.id) ?? [])
      .map(mapSupabaseFeatRow)
      .filter((f): f is PokemonFeat => f !== null);

    return {
      poke5eId: row.id,
      name: row.nickname || resolvedSpecies || 'Pokémon',
      species: resolvedSpecies,
      ability,
      abilityDescription,
      extraAbilities,
      feats,
    };
  });

  return {
    trainerId: trainerRow.id,
    readKey: effectiveReadKey,
    trainerFeats,
    pokemonTraits,
  };
}

/**
 * Fetches a full Trainer + Pokémon team directly from poke5e.app using a
 * poke5e.app share link (`https://poke5e.app/trainers?id=...`) or raw Read Key.
 */
export async function importFromPoke5eLink(
  urlOrKey: string
): Promise<Poke5eImportResult> {
  const parsed = parsePoke5eUrlOrKey(urlOrKey);
  if (!parsed) {
    return {
      success: false,
      tier: 'link-fetch',
      message:
        'Invalid poke5e.app link or Trainer ID. Paste a URL like https://poke5e.app/trainers?id=...',
      warnings: [],
    };
  }

  try {
    const trainerRow = await callPoke5eRpc<SupabaseTrainerRow | null>(
      'get_trainer',
      { _read_key: parsed.readKey },
      true
    );

    if (!trainerRow || !trainerRow.id) {
      return {
        success: false,
        tier: 'link-fetch',
        message: `No trainer found on poke5e.app for ID "${parsed.readKey}".`,
        warnings: ['Check that the share link contains the full ?id=... parameter.'],
      };
    }

    const effectiveReadKey = trainerRow.read_key || parsed.readKey;
    let inventoryFetchFailed = false;

    const [
      pokemonRows,
      moveRows,
      heldItemRows,
      inventoryRows,
      trainerFeatRows,
      trainerPokemonFeatRows,
      refData,
    ] = await Promise.all([
      callPoke5eRpc<SupabasePokemonRow[]>('get_pokemon', {
        _trainer_id: trainerRow.id,
      }).catch(() => []),
      callPoke5eRpc<SupabaseMoveRow[]>('get_trainer_movesets', {
        _trainer_id: trainerRow.id,
      }).catch(() => []),
      callPoke5eRpc<SupabaseHeldItemRow[]>('get_trainer_held_items', {
        _trainer_id: trainerRow.id,
      }).catch(() => []),
      callPoke5eRpc<SupabaseInventoryRow[]>('get_inventory_items', {
        _read_key: effectiveReadKey,
      }).catch(() => {
        inventoryFetchFailed = true;
        return [];
      }),
      callPoke5eRpc<SupabaseTrainerFeatRow[]>('get_trainer_feats', {
        _read_key: effectiveReadKey,
      }).catch(() => []),
      callPoke5eRpc<SupabasePokemonFeatRow[]>('get_trainer_pokemon_feats', {
        _trainer_id: trainerRow.id,
      }).catch(() => []),
      getPoke5eReferenceData(),
    ]);

    const mappedBag = mapSupabaseInventoryRowsToBag(
      inventoryRows ?? [],
      refData.itemsById
    );
    const nowIso = new Date().toISOString();
    const trainerFeats = [...(trainerFeatRows ?? [])]
      .sort((a, b) => (a.rank ?? 0) - (b.rank ?? 0))
      .map(mapSupabaseFeatRow)
      .filter((f): f is PokemonFeat => f !== null);

    const trainer: TrainerSheet = {
      id: 'trainer',
      kind: 'trainer',
      name: trainerRow.name || 'Imported Trainer',
      level: Math.max(1, Math.min(20, Number(trainerRow.level ?? 1))),
      trainerClass: trainerRow.path_name || trainerRow.background || 'Pokémon Trainer',
      origin: trainerRow.home_region || '',
      hpCurrent: Number(trainerRow.hp_cur ?? 20),
      hpMax: Number(trainerRow.hp_max ?? 20),
      tempHp: 0,
      ac: Number(trainerRow.ac ?? 12),
      speed: 30,
      hitDice: `${Math.max(1, Number(trainerRow.level ?? 1))}d8`,
      abilities: {
        str: Number(trainerRow.strength ?? 10),
        dex: Number(trainerRow.dexterity ?? 10),
        con: Number(trainerRow.constitution ?? 10),
        int: Number(trainerRow.intelligence ?? 10),
        wis: Number(trainerRow.wisdom ?? 10),
        cha: Number(trainerRow.charisma ?? 10),
      },
      savingThrows: {
        str: Boolean(trainerRow.save_str),
        dex: Boolean(trainerRow.save_dex),
        con: Boolean(trainerRow.save_con),
        int: Boolean(trainerRow.save_int),
        wis: Boolean(trainerRow.save_wis),
        cha: Boolean(trainerRow.save_cha),
      },
      skills: mapSupabaseSkills(trainerRow),
      pokeballs: mappedBag.pokeballs,
      items: mappedBag.items,
      feats: trainerFeats,
      money: Number(trainerRow.money ?? 0),
      badges: 0,
      trainerPaths: trainerRow.path_name || '',
      notes: trainerRow.description || '',
      avatarUrl: resolveTrainerAvatarUrl(trainerRow.avatar_filename),
      poke5eMeta: {
        trainerId: trainerRow.id,
        readKey: effectiveReadKey,
        accessKey: parsed.accessKey,
        importedAt: nowIso,
        bagSyncedAt: inventoryFetchFailed ? undefined : nowIso,
      },
    };

    const movesByPokemon = new Map<number, SupabaseMoveRow[]>();
    for (const mv of moveRows ?? []) {
      const list = movesByPokemon.get(mv.pokemon_id) ?? [];
      list.push(mv);
      movesByPokemon.set(mv.pokemon_id, list);
    }

    const heldByPokemon = new Map<number, string>();
    for (const hi of heldItemRows ?? []) {
      const label = hi.custom_name || hi.item_id || '';
      if (label) heldByPokemon.set(hi.pokemon_id, label);
    }

    const allRows = pokemonRows ?? [];
    const partyRows = allRows.slice(0, 6);
    const warnings: string[] = [];
    if (inventoryFetchFailed) {
      warnings.push(
        'Could not fetch Trainer inventory from poke5e.app; try Sync Bag again in a moment.'
      );
    }
    if (allRows.length > 6) {
      warnings.push(
        `This trainer has ${allRows.length} Pokémon on poke5e.app; the first 6 were loaded into your active party.`
      );
    }

    const fakemonReadKeys = Array.from(
      new Set(
        partyRows
          .map((row) => (typeof row.species === 'string' ? row.species.trim() : ''))
          .filter((sp) => /^f\./i.test(sp))
          .map((sp) => sp.slice(2).trim())
          .filter(Boolean)
      )
    );

    const [fakemonBySpeciesId, featsByPokemonId] = await Promise.all([
      fetchFakemonMapByReadKeys(fakemonReadKeys),
      resolvePokemonFeatsByPartyRows(partyRows, trainerPokemonFeatRows ?? []),
    ]);

    const pokemon: PokemonSheet[] = partyRows.map((row) => {
      const rawSpecies = String(row.species || '').trim();
      const isFakemon = /^f\./i.test(rawSpecies);
      const spRef = !isFakemon
        ? refData.speciesById.get(rawSpecies.toLowerCase())
        : undefined;
      const fakemonRef = isFakemon
        ? fakemonBySpeciesId.get(rawSpecies.toLowerCase())
        : undefined;

      const {
        ability: primaryAbilityName,
        abilityDescription: primaryAbilityDescription,
        extraAbilities,
      } = resolveRowAbilities(row, refData, spRef, fakemonRef);

      const rawFeatRows = featsByPokemonId.get(row.id) ?? [];
      const pokemonFeats: PokemonFeat[] = rawFeatRows
        .map(mapSupabaseFeatRow)
        .filter((f): f is PokemonFeat => f !== null);

      const abilities = {
        str: Number(row.strength ?? 10),
        dex: Number(row.dexterity ?? 10),
        con: Number(row.constitution ?? 10),
        int: Number(row.intelligence ?? 10),
        wis: Number(row.wisdom ?? 10),
        cha: Number(row.charisma ?? 10),
      };

      const pokeMoves = (movesByPokemon.get(row.id) ?? []).map((mv) =>
        mapSupabaseMove(mv, row.level, abilities, refData.movesById)
      );

      const types =
        Array.isArray(row.type) && row.type.length > 0
          ? row.type.map(normalizePokemonType).slice(0, 2)
          : spRef?.type && spRef.type.length > 0
            ? spRef.type.map(normalizePokemonType).slice(0, 2)
            : fakemonRef?.type && fakemonRef.type.length > 0
              ? fakemonRef.type.map(normalizePokemonType).slice(0, 2)
              : (['Normal'] as PokemonType[]);

      const customAvatarUrl = resolveUserAssetUrl(row.avatar_filename);
      const fakemonMediaFilename = row.is_shiny
        ? fakemonRef?.shiny_portrait_filename ||
          fakemonRef?.normal_portrait_filename ||
          fakemonRef?.shiny_sprite_filename ||
          fakemonRef?.normal_sprite_filename
        : fakemonRef?.normal_portrait_filename ||
          fakemonRef?.normal_sprite_filename ||
          fakemonRef?.shiny_portrait_filename ||
          fakemonRef?.shiny_sprite_filename;
      const fakemonArtworkUrl = resolveUserAssetUrl(fakemonMediaFilename);

      const mediaPath = row.is_shiny
        ? spRef?.media?.mainShiny || spRef?.media?.main
        : spRef?.media?.main;
      const speciesArtworkUrl =
        customAvatarUrl ||
        fakemonArtworkUrl ||
        (mediaPath
          ? mediaPath.startsWith('http')
            ? mediaPath
            : `https://poke5e.app${mediaPath}`
          : !isFakemon && rawSpecies
            ? `https://poke5e.app/assets/pokemon/${encodeURIComponent(
                rawSpecies.toLowerCase().replace(/\s+/g, '-')
              )}/main.png`
            : undefined);

      const resolvedSpecies =
        spRef?.name ||
        fakemonRef?.species_name ||
        (isFakemon ? 'Fakémon' : rawSpecies) ||
        'Unknown';
      const resolvedSr =
        spRef?.sr !== undefined
          ? String(spRef.sr)
          : fakemonRef?.sr !== undefined && fakemonRef.sr !== null
            ? String(fakemonRef.sr)
            : '1';

      const stabBaseRaw = String(row.stab_base || '').trim().toLowerCase();
      const stabMode: StabMode =
        stabBaseRaw === 'power' || stabBaseRaw === 'move' || stabBaseRaw === 'move_power'
          ? 'move-power'
          : stabBaseRaw === 'level' || stabBaseRaw === 'legacy'
            ? 'legacy-level'
            : 'proficiency';
      const stabFlatBonus =
        typeof row.stab_bonus === 'number' && Number.isFinite(row.stab_bonus)
          ? row.stab_bonus
          : 0;

      return {
        id: `poke5e-${row.id}`,
        kind: 'pokemon',
        name: row.nickname || resolvedSpecies || 'Pokémon',
        species: resolvedSpecies,
        level: Math.max(1, Math.min(20, Number(row.level ?? 1))),
        sr: resolvedSr,
        types,
        nature: row.nature
          ? row.nature.charAt(0).toUpperCase() + row.nature.slice(1)
          : 'Hardy',
        ability: primaryAbilityName,
        abilityDescription: primaryAbilityDescription,
        ...(extraAbilities.length > 0 ? { extraAbilities } : {}),
        feats: pokemonFeats,
        hpCurrent: Number(row.hp_cur ?? 20),
        hpMax: Number(row.hp_max ?? 20),
        tempHp: 0,
        ac: Number(row.ac ?? 12),
        speed: Number(row.speed_walking ?? 30),
        hitDice: `${Math.max(1, Number(row.level ?? 1))}${row.hit_dice_size || 'd8'}`,
        stabMode,
        stabFlatBonus: stabFlatBonus !== 0 ? stabFlatBonus : undefined,
        abilities,
        savingThrows: {
          str: Boolean(row.save_str),
          dex: Boolean(row.save_dex),
          con: Boolean(row.save_con),
          int: Boolean(row.save_int),
          wis: Boolean(row.save_wis),
          cha: Boolean(row.save_cha),
        },
        skills: mapSupabaseSkills(row),
        moves: pokeMoves,
        heldItem: row.held_item || heldByPokemon.get(row.id) || '',
        statusCondition: row.status || 'Healthy',
        notes: row.notes || '',
        avatarUrl: speciesArtworkUrl,
      };
    });

    return {
      success: true,
      tier: 'link-fetch',
      message: `Imported "${trainer.name}" and ${pokemon.length} Pokémon directly from poke5e.app.`,
      warnings,
      workspace: { trainer, pokemon },
    };
  } catch (err) {
    const detail = err instanceof Error ? err.message : 'Network error';
    return {
      success: false,
      tier: 'link-fetch',
      message: `Could not fetch trainer "${parsed.readKey}" from poke5e.app (${detail}).`,
      warnings: [
        'Verify your internet connection and ensure the link includes a valid ?id=... parameter.',
      ],
    };
  }
}

/**
 * Extracts Trainer IDs and Read/Access Keys from a `.poke5e` backup file.
 */
export function extractPoke5eKeys(rawJson: unknown): Poke5eFileEntry[] {
  const entries: Poke5eFileEntry[] = [];
  if (!rawJson || typeof rawJson !== 'object') return entries;

  const obj = rawJson as Record<string, unknown>;
  const candidates = Array.isArray(rawJson)
    ? rawJson
    : Array.isArray(obj.trainers)
      ? obj.trainers
      : obj.trainer
        ? [obj.trainer]
        : [obj];

  for (const item of candidates) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const readKey =
      typeof rec.readKey === 'string'
        ? rec.readKey
        : typeof rec.read_key === 'string'
          ? rec.read_key
          : undefined;
    const accessKey =
      typeof rec.accessKey === 'string'
        ? rec.accessKey
        : typeof rec.access_key === 'string'
          ? rec.access_key
          : typeof rec.writeKey === 'string'
            ? rec.writeKey
            : undefined;
    const trainerId =
      typeof rec.id === 'string'
        ? rec.id
        : typeof rec.trainerId === 'string'
          ? rec.trainerId
          : undefined;

    if (readKey || accessKey || trainerId) {
      entries.push({
        id: trainerId,
        trainerId,
        readKey,
        accessKey,
        name: typeof rec.name === 'string' ? rec.name : undefined,
      });
    }
  }
  return entries;
}

/**
 * Attempts to convert any full JSON exported from either this sheet or poke5e.app.
 */
export function normalizeJsonToWorkspace(rawJson: unknown): PartyWorkspace | null {
  if (!rawJson || typeof rawJson !== 'object') return null;
  const obj = rawJson as Record<string, unknown>;

  if (
    obj.trainer &&
    typeof obj.trainer === 'object' &&
    Array.isArray(obj.pokemon)
  ) {
    const t = obj.trainer as Record<string, unknown>;
    const hpObj = t.hp as Record<string, unknown> | undefined;
    const hpMax = Number(t.hpMax ?? hpObj?.max ?? 20);
    const hpCurrent = Number(t.hpCurrent ?? hpObj?.current ?? hpMax);

    const trainer: TrainerSheet = {
      id: 'trainer',
      kind: 'trainer',
      name: String(t.name || 'Imported Trainer'),
      level: Math.max(1, Math.min(20, Number(t.level ?? 1))),
      trainerClass: String(t.trainerClass || 'Pokémon Trainer'),
      origin: String(t.origin || ''),
      hpCurrent,
      hpMax,
      tempHp: Number(t.tempHp ?? 0),
      ac: Number(t.ac ?? 12),
      speed: Number(t.speed ?? 30),
      hitDice: String(t.hitDice || `${Math.max(1, Number(t.level ?? 1))}d8`),
      abilities: parseAttributes(
        (t.abilities ?? t.attributes) as Record<string, unknown> | undefined
      ),
      savingThrows: parseSaves(t.savingThrows ?? t.saves),
      skills: parseSkills(t.skills ?? t.proficientSkills),
      pokeballs: {
        pokeBall: Number((t.pokeballs as Record<string, unknown> | undefined)?.pokeBall ?? 5),
        greatBall: Number((t.pokeballs as Record<string, unknown> | undefined)?.greatBall ?? 0),
        ultraBall: Number((t.pokeballs as Record<string, unknown> | undefined)?.ultraBall ?? 0),
        other: String((t.pokeballs as Record<string, unknown> | undefined)?.other ?? ''),
      },
      items: normalizeTrainerItems(t as Partial<TrainerSheet>),
      ...(Array.isArray(t.feats) ? { feats: parseFeatListFromJson(t.feats) } : {}),
      money: Number(t.money ?? 0),
      badges: Number(t.badges ?? 0),
      trainerPaths: String(t.trainerPaths || ''),
      notes: String(t.notes || ''),
      avatarUrl:
        typeof t.avatarUrl === 'string' && t.avatarUrl.trim()
          ? t.avatarUrl.trim()
          : typeof (t.avatar as { href?: unknown } | undefined)?.href === 'string'
            ? String((t.avatar as { href: string }).href)
            : undefined,
      poke5eMeta:
        t.poke5eMeta && typeof t.poke5eMeta === 'object'
          ? (t.poke5eMeta as TrainerSheet['poke5eMeta'])
          : undefined,
    };

    const pokemon = obj.pokemon
      .filter((p): p is Record<string, unknown> => Boolean(p && typeof p === 'object'))
      .slice(0, 6)
      .map(parsePokemon);

    return { trainer, pokemon };
  }

  const trainerCandidate = Array.isArray(obj.trainers)
    ? (obj.trainers[0] as Record<string, unknown> | undefined)
    : obj;

  if (!trainerCandidate || typeof trainerCandidate !== 'object') return null;

  const hasFullStats =
    Boolean(trainerCandidate.attributes) ||
    Boolean(trainerCandidate.abilities) ||
    Array.isArray(trainerCandidate.pokemon) ||
    Array.isArray(trainerCandidate.party) ||
    trainerCandidate.hp !== undefined;

  if (!hasFullStats) return null;

  const hpObj = trainerCandidate.hp as Record<string, unknown> | undefined;
  const hpMax = Number(trainerCandidate.hpMax ?? hpObj?.max ?? 20);
  const hpCurrent = Number(trainerCandidate.hpCurrent ?? hpObj?.current ?? hpMax);

  const inventory = trainerCandidate.inventory as Record<string, unknown> | undefined;
  const partyList = Array.isArray(trainerCandidate.pokemon)
    ? trainerCandidate.pokemon
    : Array.isArray(trainerCandidate.party)
      ? trainerCandidate.party
      : [];

  const trainer: TrainerSheet = {
    id: 'trainer',
    kind: 'trainer',
    name: String(trainerCandidate.name || 'Imported Trainer'),
    level: Math.max(1, Math.min(20, Number(trainerCandidate.level ?? 1))),
    trainerClass: String(
      trainerCandidate.trainerClass ||
        trainerCandidate.class ||
        'Pokémon Trainer'
    ),
    origin: String(trainerCandidate.origin || trainerCandidate.homeRegion || ''),
    hpCurrent: Number.isFinite(hpCurrent) ? hpCurrent : 20,
    hpMax: Number.isFinite(hpMax) ? hpMax : 20,
    tempHp: Number(trainerCandidate.tempHp ?? 0),
    ac: Number(trainerCandidate.ac ?? 12),
    speed: Number(trainerCandidate.speed ?? 30),
    hitDice: String(
      trainerCandidate.hitDice || `${Math.max(1, Number(trainerCandidate.level ?? 1))}d8`
    ),
    abilities: parseAttributes(
      (trainerCandidate.abilities ?? trainerCandidate.attributes) as
        | Record<string, unknown>
        | undefined
    ),
    savingThrows: parseSaves(trainerCandidate.savingThrows ?? trainerCandidate.saves),
    skills: parseSkills(
      trainerCandidate.skills ??
        trainerCandidate.proficientSkills ??
        trainerCandidate.proficiencies
    ),
    pokeballs: {
      pokeBall: Number(inventory?.pokeBalls ?? 5),
      greatBall: Number(inventory?.greatBalls ?? 0),
      ultraBall: Number(inventory?.ultraBalls ?? 0),
      other: '',
    },
    items: normalizeTrainerItems({
      items: Array.isArray(inventory?.items)
        ? (inventory.items as TrainerItem[])
        : undefined,
      pokeballs: {
        pokeBall: Number(inventory?.pokeBalls ?? 5),
        greatBall: Number(inventory?.greatBalls ?? 0),
        ultraBall: Number(inventory?.ultraBalls ?? 0),
        other: '',
      },
    }),
    money: Number(trainerCandidate.money ?? inventory?.money ?? 0),
    badges: Number(trainerCandidate.badges ?? 0),
    trainerPaths: Array.isArray(trainerCandidate.specializations)
      ? trainerCandidate.specializations.join(', ')
      : String(trainerCandidate.trainerPaths || ''),
    notes: String(trainerCandidate.biography || trainerCandidate.notes || ''),
    avatarUrl:
      typeof trainerCandidate.avatarUrl === 'string' && trainerCandidate.avatarUrl.trim()
        ? trainerCandidate.avatarUrl.trim()
        : typeof (trainerCandidate.avatar as { href?: unknown } | undefined)?.href === 'string'
          ? String((trainerCandidate.avatar as { href: string }).href)
          : resolveTrainerAvatarUrl(
              typeof trainerCandidate.avatar_filename === 'string'
                ? trainerCandidate.avatar_filename
                : undefined
            ),
    poke5eMeta:
      trainerCandidate.id || trainerCandidate.readKey
        ? {
            trainerId: String(trainerCandidate.id || ''),
            readKey:
              typeof trainerCandidate.readKey === 'string'
                ? trainerCandidate.readKey
                : undefined,
            accessKey:
              typeof trainerCandidate.accessKey === 'string'
                ? trainerCandidate.accessKey
                : typeof trainerCandidate.writeKey === 'string'
                  ? trainerCandidate.writeKey
                  : undefined,
            importedAt: new Date().toISOString(),
          }
        : undefined,
  };

  const pokemon = partyList
    .filter((p): p is Record<string, unknown> => Boolean(p && typeof p === 'object'))
    .slice(0, 6)
    .map(parsePokemon);

  return { trainer, pokemon };
}

/**
 * Tier A: Import from a `.poke5e` backup file.
 * Extracts readKeys and fetches full Trainer + Pokémon data from poke5e.app.
 */
export async function importFromPoke5eFile(
  fileText: string
): Promise<Poke5eImportResult> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(fileText);
  } catch {
    return {
      success: false,
      tier: 'auto-fetch',
      message:
        'Could not parse file as JSON. Make sure you selected a valid .poke5e or .json backup file.',
      warnings: [],
    };
  }

  const directWorkspace = normalizeJsonToWorkspace(parsed);
  if (directWorkspace) {
    return {
      success: true,
      tier: 'json-parse',
      message: `Imported "${directWorkspace.trainer.name}" and ${directWorkspace.pokemon.length} Pokémon from backup file.`,
      warnings: [],
      workspace: directWorkspace,
    };
  }

  const keys = extractPoke5eKeys(parsed);
  if (keys.length === 0) {
    return {
      success: false,
      tier: 'auto-fetch',
      message:
        'No trainer records or poke5e.app access keys were found inside this file.',
      warnings: [],
    };
  }

  const first = keys[0];
  const lookupKey = first.readKey || first.id || first.trainerId;

  if (lookupKey) {
    const lookupTarget = first.accessKey
      ? `https://poke5e.app/trainers?id=${encodeURIComponent(lookupKey)}&access_key=${encodeURIComponent(first.accessKey)}`
      : lookupKey;
    const linkResult = await importFromPoke5eLink(lookupTarget);
    if (linkResult.success) {
      return {
        ...linkResult,
        extractedKeys: keys,
      };
    }
  }

  return {
    success: false,
    tier: 'auto-fetch',
    message: `Extracted ${keys.length} Trainer key(s) from your .poke5e file, but could not fetch remote data automatically.`,
    warnings: [
      'Your Trainer ID / Read Key has been extracted below. You can try pasting the poke5e.app link or using JSON / Quick Map.',
    ],
    extractedKeys: keys,
  };
}

export async function pullTrainerBagFromPoke5e(readKey: string): Promise<{
  trainerId: string;
  readKey: string;
  money?: number;
  items: TrainerItem[];
  pokeballs: TrainerSheet['pokeballs'];
  syncedAt: string;
}> {
  const [trainerRow, inventoryRows, refData] = await Promise.all([
    callPoke5eRpc<SupabaseTrainerRow | null>(
      'get_trainer',
      { _read_key: readKey },
      true
    ),
    callPoke5eRpc<SupabaseInventoryRow[]>('get_inventory_items', {
      _read_key: readKey,
    }),
    getPoke5eReferenceData(),
  ]);

  if (!trainerRow || !trainerRow.id) {
    throw new Error('Trainer not found on poke5e.app for this Read Key.');
  }

  const mappedBag = mapSupabaseInventoryRowsToBag(
    inventoryRows ?? [],
    refData.itemsById
  );

  return {
    trainerId: trainerRow.id,
    readKey: trainerRow.read_key || readKey,
    money: typeof trainerRow.money === 'number' ? trainerRow.money : undefined,
    items: mappedBag.items,
    pokeballs: mappedBag.pokeballs,
    syncedAt: new Date().toISOString(),
  };
}

export async function verifyPoke5eWriteKey(
  trainerId: string,
  writeKey: string
): Promise<boolean> {
  const count = await callPoke5eRpc<number>(
    'verify_write_key',
    {
      _id: trainerId,
      _write_key: writeKey,
    },
    true
  );
  return Number(count) > 0;
}

export async function addInventoryItemToPoke5e(
  writeKey: string,
  item: TrainerItem,
  rank: number
): Promise<{ poke5eId: number; poke5eItemId: string | null }> {
  let resolvedItemId = item.poke5eItemId;
  if (resolvedItemId === undefined) {
    const matched = await findPoke5eCatalogItem(item.name);
    resolvedItemId = matched ? matched.id : null;
  }

  const isStandard = Boolean(resolvedItemId);
  const newId = await callPoke5eRpc<number>(
    'add_inventory_item',
    {
      _write_key: writeKey,
      _item_id: isStandard ? resolvedItemId : null,
      _quantity: Math.max(0, Math.floor(item.quantity || 0)),
      _custom_name: isStandard ? null : item.name.trim(),
      _description: isStandard ? null : item.description?.trim() || null,
      _rank: Math.max(0, Math.floor(rank)),
    },
    true
  );

  const numericId = Number(newId);
  if (!Number.isFinite(numericId) || numericId <= 0) {
    throw new Error('Invalid write key or permission denied on poke5e.app.');
  }

  return {
    poke5eId: numericId,
    poke5eItemId: resolvedItemId ?? null,
  };
}

export async function updateInventoryItemInPoke5e(
  writeKey: string,
  item: TrainerItem,
  rank: number
): Promise<boolean> {
  if (typeof item.poke5eId !== 'number') return false;
  const isStandard = Boolean(item.poke5eItemId);
  const affected = await callPoke5eRpc<number>(
    'update_inventory_item',
    {
      _write_key: writeKey,
      _id: item.poke5eId,
      _item_id: isStandard ? item.poke5eItemId : null,
      _quantity: Math.max(0, Math.floor(item.quantity || 0)),
      _custom_name: isStandard ? null : item.name.trim(),
      _description: isStandard ? null : item.description?.trim() || null,
      _rank: Math.max(0, Math.floor(rank)),
    },
    true
  );

  if (Number(affected) <= 0) {
    throw new Error('Could not update item on poke5e.app (check access key or item ID).');
  }
  return true;
}

export async function removeInventoryItemFromPoke5e(
  writeKey: string,
  poke5eId: number
): Promise<boolean> {
  const affected = await callPoke5eRpc<number>(
    'remove_inventory_item',
    {
      _write_key: writeKey,
      _id: poke5eId,
    },
    true
  );
  return Number(affected) > 0;
}

/**
 * Parses plain-text statblocks copied from poke5e.app or Markdown/PDF sheets.
 */
export function parseQuickTextPokemon(text: string): PokemonSheet {
  const lines = text
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  const nameLine = lines[0] || 'Imported Pokémon';
  const levelMatch = text.match(/level\s*[:#]?\s*(\d+)/i) || text.match(/\bLv\.?\s*(\d+)/i);
  const hpMatch = text.match(/\bHP\s*[:#]?\s*(\d+)(?:\s*\/\s*(\d+))?/i);
  const acMatch = text.match(/\bAC\s*[:#]?\s*(\d+)/i);
  const speedMatch = text.match(/\bSpeed\s*[:#]?\s*(\d+)/i);
  const srMatch = text.match(/\bSR\s*[:#]?\s*([0-9./]+)/i);
  const natureMatch = text.match(/\bNature\s*[:#]?\s*([A-Za-z]+)/i);
  const abilityMatch = text.match(/\bAbility\s*[:#]?\s*([^\n·|]+)/i);

  const detectedTypes: PokemonType[] = [];
  for (const t of POKEMON_TYPES) {
    if (new RegExp(`\\b${t}\\b`, 'i').test(text)) {
      detectedTypes.push(t);
    }
  }

  const abilities = { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 };
  for (const key of ABILITY_KEYS) {
    const m = text.match(new RegExp(`\\b${key.toUpperCase()}\\s*[:\\s]+(\\d{1,2})`, 'i'));
    if (m) {
      abilities[key] = parseInt(m[1], 10);
    }
  }

  const level = levelMatch ? Math.max(1, Math.min(20, parseInt(levelMatch[1], 10))) : 3;
  const hpCurrent = hpMatch ? parseInt(hpMatch[1], 10) : 30;
  const hpMax = hpMatch && hpMatch[2] ? parseInt(hpMatch[2], 10) : hpCurrent;

  const moves: Move[] = [];
  for (const line of lines) {
    const mvMatch = line.match(/^(?:[-*•]\s*)?([A-Za-z0-9\s'-]{2,28})\s*[:(]\s*([^)]+)\)?$/);
    if (mvMatch && /\d+d\d+/i.test(mvMatch[2])) {
      const diceMatch = mvMatch[2].match(/(\d+d\d+)/i);
      const typeFound = POKEMON_TYPES.find((t) =>
        new RegExp(`\\b${t}\\b`, 'i').test(mvMatch[2])
      );
      const powerFound = ABILITY_KEYS.find((k) =>
        new RegExp(`\\b${k}\\b`, 'i').test(mvMatch[2])
      );
      moves.push({
        id: createId('mv'),
        name: mvMatch[1].trim(),
        type: typeFound ?? detectedTypes[0] ?? 'Normal',
        ppCurrent: 15,
        ppMax: 15,
        movePower: powerFound ?? 'str',
        damageDice: diceMatch ? diceMatch[1] : '1d6',
        isAttack: true,
        stabEligible: true,
        range: 'Melee (5 ft)',
        castingTime: '1 Action',
        description: '',
      });
    }
  }

  const skills = createEmptySkills();
  for (const skill of ALL_SKILLS) {
    if (new RegExp(`\\b${skill}\\b`, 'i').test(text)) {
      skills[skill as SkillName] = 'proficient';
    }
  }

  return {
    id: createId('poke'),
    kind: 'pokemon',
    name: nameLine.slice(0, 32),
    species: nameLine.slice(0, 32),
    level,
    sr: srMatch ? srMatch[1] : '1',
    types: detectedTypes.length > 0 ? detectedTypes.slice(0, 2) : ['Normal'],
    nature: natureMatch ? natureMatch[1] : 'Hardy',
    ability: abilityMatch ? abilityMatch[1].trim() : 'None',
    abilityDescription: '',
    hpCurrent,
    hpMax,
    tempHp: 0,
    ac: acMatch ? parseInt(acMatch[1], 10) : 13,
    speed: speedMatch ? parseInt(speedMatch[1], 10) : 30,
    hitDice: `${level}d8`,
    abilities,
    savingThrows: createEmptySaves(),
    skills,
    moves,
    heldItem: '',
    statusCondition: 'Healthy',
    notes: 'Imported via quick statblock parser.',
  };
}
