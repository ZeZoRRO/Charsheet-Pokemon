import { PokemonType } from '../types/pokemon5e';
import { POKEMON_TYPES } from './pokemon5eRules';

export type TypeMultiplier = 0 | 0.25 | 0.5 | 1 | 2 | 4;
export type TypeRuleMode = '5e' | 'stacked';

/**
 * Sparse Gen 6+ Pokémon Type Effectiveness chart (Attacking -> Defending -> Multiplier).
 * Entries omitted from a row default to 1 (neutral).
 */
const SPARSE_CHART: Record<PokemonType, Partial<Record<PokemonType, 0 | 0.5 | 2>>> = {
  Normal: {
    Rock: 0.5,
    Steel: 0.5,
    Ghost: 0,
  },
  Fire: {
    Grass: 2,
    Ice: 2,
    Bug: 2,
    Steel: 2,
    Fire: 0.5,
    Water: 0.5,
    Rock: 0.5,
    Dragon: 0.5,
  },
  Water: {
    Fire: 2,
    Ground: 2,
    Rock: 2,
    Water: 0.5,
    Grass: 0.5,
    Dragon: 0.5,
  },
  Electric: {
    Water: 2,
    Flying: 2,
    Electric: 0.5,
    Grass: 0.5,
    Dragon: 0.5,
    Ground: 0,
  },
  Grass: {
    Water: 2,
    Ground: 2,
    Rock: 2,
    Fire: 0.5,
    Grass: 0.5,
    Poison: 0.5,
    Flying: 0.5,
    Bug: 0.5,
    Dragon: 0.5,
    Steel: 0.5,
  },
  Ice: {
    Grass: 2,
    Ground: 2,
    Flying: 2,
    Dragon: 2,
    Fire: 0.5,
    Water: 0.5,
    Ice: 0.5,
    Steel: 0.5,
  },
  Fighting: {
    Normal: 2,
    Ice: 2,
    Rock: 2,
    Dark: 2,
    Steel: 2,
    Poison: 0.5,
    Flying: 0.5,
    Psychic: 0.5,
    Bug: 0.5,
    Fairy: 0.5,
    Ghost: 0,
  },
  Poison: {
    Grass: 2,
    Fairy: 2,
    Poison: 0.5,
    Ground: 0.5,
    Rock: 0.5,
    Ghost: 0.5,
    Steel: 0,
  },
  Ground: {
    Fire: 2,
    Electric: 2,
    Poison: 2,
    Rock: 2,
    Steel: 2,
    Grass: 0.5,
    Bug: 0.5,
    Flying: 0,
  },
  Flying: {
    Grass: 2,
    Fighting: 2,
    Bug: 2,
    Electric: 0.5,
    Rock: 0.5,
    Steel: 0.5,
  },
  Psychic: {
    Fighting: 2,
    Poison: 2,
    Psychic: 0.5,
    Steel: 0.5,
    Dark: 0,
  },
  Bug: {
    Grass: 2,
    Psychic: 2,
    Dark: 2,
    Fire: 0.5,
    Fighting: 0.5,
    Poison: 0.5,
    Flying: 0.5,
    Ghost: 0.5,
    Steel: 0.5,
    Fairy: 0.5,
  },
  Rock: {
    Fire: 2,
    Ice: 2,
    Flying: 2,
    Bug: 2,
    Fighting: 0.5,
    Ground: 0.5,
    Steel: 0.5,
  },
  Ghost: {
    Psychic: 2,
    Ghost: 2,
    Dark: 0.5,
    Normal: 0,
  },
  Dragon: {
    Dragon: 2,
    Steel: 0.5,
    Fairy: 0,
  },
  Dark: {
    Psychic: 2,
    Ghost: 2,
    Fighting: 0.5,
    Dark: 0.5,
    Fairy: 0.5,
  },
  Steel: {
    Ice: 2,
    Rock: 2,
    Fairy: 2,
    Fire: 0.5,
    Water: 0.5,
    Electric: 0.5,
    Steel: 0.5,
  },
  Fairy: {
    Fighting: 2,
    Dragon: 2,
    Dark: 2,
    Fire: 0.5,
    Poison: 0.5,
    Steel: 0.5,
  },
};

export const TYPE_SHORT_LABELS: Record<PokemonType, string> = {
  Normal: 'NRM',
  Fire: 'FIR',
  Water: 'WTR',
  Electric: 'ELC',
  Grass: 'GRS',
  Ice: 'ICE',
  Fighting: 'FGT',
  Poison: 'PSN',
  Ground: 'GRD',
  Flying: 'FLY',
  Psychic: 'PSY',
  Bug: 'BUG',
  Rock: 'RCK',
  Ghost: 'GHT',
  Dragon: 'DRG',
  Dark: 'DRK',
  Steel: 'STL',
  Fairy: 'FRY',
};

export function getSingleTypeMultiplier(
  attackType: PokemonType,
  defendType: PokemonType
): 0 | 0.5 | 1 | 2 {
  return SPARSE_CHART[attackType][defendType] ?? 1;
}

export interface MatchupBreakdown {
  multiplier: TypeMultiplier;
  rawProduct: TypeMultiplier;
  wasCappedBy5e: boolean;
  perType: Array<{ type: PokemonType; mult: 0 | 0.5 | 1 | 2 }>;
  label: string;
  term5e: string;
}

export function formatMultiplier(mult: TypeMultiplier): string {
  switch (mult) {
    case 0:
      return '0×';
    case 0.25:
      return '¼×';
    case 0.5:
      return '½×';
    case 1:
      return '1×';
    case 2:
      return '2×';
    case 4:
      return '4×';
  }
}

export function getMultiplierMeta(
  mult: TypeMultiplier,
  ruleMode: TypeRuleMode
): { label: string; term5e: string } {
  if (mult === 0) {
    return { label: 'Immune', term5e: 'No damage or damaging secondary effects' };
  }
  if (mult === 4) {
    return { label: 'Double Vulnerable', term5e: '4× damage (stacked weakness)' };
  }
  if (mult === 2) {
    return {
      label: 'Vulnerable',
      term5e: ruleMode === '5e' ? '2× damage (Super Effective)' : '2× damage',
    };
  }
  if (mult === 0.5) {
    return {
      label: 'Resistant',
      term5e: ruleMode === '5e' ? '½× damage, rounded down' : '½× damage',
    };
  }
  if (mult === 0.25) {
    return { label: 'Double Resistant', term5e: '¼× damage (stacked resistance)' };
  }
  return { label: 'Neutral', term5e: 'Normal damage (1×)' };
}

export function evaluateMatchup(
  attackType: PokemonType,
  defendTypes: PokemonType[],
  ruleMode: TypeRuleMode = '5e'
): MatchupBreakdown {
  const uniqueDefendTypes = Array.from(new Set(defendTypes)).slice(0, 2);
  const perType = uniqueDefendTypes.map((type) => ({
    type,
    mult: getSingleTypeMultiplier(attackType, type),
  }));

  let product = 1;
  for (const item of perType) {
    product *= item.mult;
  }

  const rawProduct = (
    product === 0
      ? 0
      : product === 0.25
        ? 0.25
        : product === 0.5
          ? 0.5
          : product === 2
            ? 2
            : product === 4
              ? 4
              : 1
  ) as TypeMultiplier;

  let effective: TypeMultiplier = rawProduct;
  let wasCappedBy5e = false;

  if (ruleMode === '5e') {
    if (rawProduct === 4) {
      effective = 2;
      wasCappedBy5e = true;
    } else if (rawProduct === 0.25) {
      effective = 0.5;
      wasCappedBy5e = true;
    }
  }

  const meta = getMultiplierMeta(effective, ruleMode);

  return {
    multiplier: effective,
    rawProduct,
    wasCappedBy5e,
    perType,
    label: meta.label,
    term5e: meta.term5e,
  };
}

export interface DefenderProfile {
  doubleVulnerable: PokemonType[];
  vulnerable: PokemonType[];
  neutral: PokemonType[];
  resistant: PokemonType[];
  doubleResistant: PokemonType[];
  immune: PokemonType[];
}

export function getDefenderProfile(
  defendTypes: PokemonType[],
  ruleMode: TypeRuleMode = '5e'
): DefenderProfile {
  const profile: DefenderProfile = {
    doubleVulnerable: [],
    vulnerable: [],
    neutral: [],
    resistant: [],
    doubleResistant: [],
    immune: [],
  };

  for (const atk of POKEMON_TYPES) {
    const res = evaluateMatchup(atk, defendTypes, ruleMode);
    if (res.multiplier === 0) profile.immune.push(atk);
    else if (res.multiplier === 4) profile.doubleVulnerable.push(atk);
    else if (res.multiplier === 2) profile.vulnerable.push(atk);
    else if (res.multiplier === 0.5) profile.resistant.push(atk);
    else if (res.multiplier === 0.25) profile.doubleResistant.push(atk);
    else profile.neutral.push(atk);
  }

  return profile;
}

export interface AttackerProfile {
  superEffective: PokemonType[];
  normal: PokemonType[];
  notVeryEffective: PokemonType[];
  immune: PokemonType[];
}

export function getAttackerProfile(attackType: PokemonType): AttackerProfile {
  const profile: AttackerProfile = {
    superEffective: [],
    normal: [],
    notVeryEffective: [],
    immune: [],
  };

  for (const def of POKEMON_TYPES) {
    const mult = getSingleTypeMultiplier(attackType, def);
    if (mult === 2) profile.superEffective.push(def);
    else if (mult === 0.5) profile.notVeryEffective.push(def);
    else if (mult === 0) profile.immune.push(def);
    else profile.normal.push(def);
  }

  return profile;
}

export function calculateTypeDamage(
  rawDamage: number,
  multiplier: TypeMultiplier
): number {
  const cleanRaw = Math.max(0, Math.floor(Number.isFinite(rawDamage) ? rawDamage : 0));
  if (multiplier === 0) return 0;
  return Math.floor(cleanRaw * multiplier);
}
