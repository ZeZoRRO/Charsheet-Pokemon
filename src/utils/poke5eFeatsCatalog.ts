export interface PokemonFeatPreset {
  id: string;
  name: string;
  category: 'pokemon' | 'dnd';
  qualifier?: string;
  description: string;
  aliases?: string[];
}

export const POKEMON_FEAT_PRESETS: PokemonFeatPreset[] = [
  // Official poke5e.app Pokémon Feats (2024 rules)
  {
    id: 'able-bodied',
    name: 'Able-Bodied',
    category: 'pokemon',
    description:
      'Your Pokémon’s body is trained to learn from and fight off ailments for long periods of time. The status "grace period" for this Pokémon is extended by two rounds.',
  },
  {
    id: 'ac-up',
    name: 'AC Up',
    category: 'pokemon',
    description:
      'Your Pokémon’s AC increases by 2. This bonus is included through a Pokémon’s evolutions. (2018 legacy rules: +1 AC.)',
  },
  {
    id: 'ambidextrous',
    name: 'Ambidextrous',
    category: 'pokemon',
    description: 'Your Pokémon can hold an additional held item.',
  },
  {
    id: 'combo-master',
    name: 'Combo Master',
    category: 'pokemon',
    description:
      'Your Pokémon is an expert in combining strikes against a foe. For moves that can strike multiple times on a single attack roll (Fury Swipes, Double Slap, Water Shuriken, etc.), the first additional strike is guaranteed on a hit.',
  },
  {
    id: 'extra-move',
    name: 'Extra Move',
    category: 'pokemon',
    description:
      'Your Pokémon can know one more move (five total moves instead of four). You may later take this feat again to gain the ability to know one more move (to a maximum of six moves total).',
  },
  {
    id: 'gifted',
    name: 'Gifted',
    category: 'pokemon',
    qualifier: 'Prerequisite: Level 10+',
    description:
      'Increase one ability score of your choice by 1, to a maximum of 22. This ability score’s maximum is now 22. As a prerequisite, the Pokémon taking this feat must be at least level 10.',
  },
  {
    id: 'hidden-ability',
    name: 'Hidden Ability',
    category: 'pokemon',
    description:
      'Your Pokémon reaches inside itself to discover a new ability. It gains access to the Hidden Ability in its stat block in addition to its current standard ability.',
  },
  {
    id: 'melee-master',
    name: 'Melee Master',
    category: 'pokemon',
    description:
      'Your Pokémon is a master of close combat. Gain advantage on all attacks of opportunity. When you use an attack roll to hit a creature with a melee move that uses STR as its move power as part of the Attack action on your turn, you can cause the attack to deal extra damage equal to your Proficiency Bonus (once per move). (2018 legacy rules: -5 to hit / +10 damage.)',
  },
  {
    id: 'natural-mount',
    name: 'Natural Mount',
    category: 'pokemon',
    description:
      'While this Pokémon is mounted, if the creature mounting it is attacked, it can force the attack to target itself instead. Additionally, if this Pokémon or its mounter are forced to make a Dexterity saving throw that would result in half damage on success, it can choose either itself or its mounter to take no damage on success and half damage on failure.',
  },
  {
    id: 'power-sculpter',
    name: 'Power Sculpter',
    category: 'pokemon',
    aliases: ['power-sculptor', 'Power Sculptor'],
    description:
      'Your Pokémon is able to sculpt the power of their moves around their allies. For area of effect moves your Pokémon activates, choose 1 + MOVE allies in range to automatically succeed on their saving throw against taking damage or an effect. If the damage is halved for a successful save, they take no damage instead.',
  },
  {
    id: 'ranged-master',
    name: 'Ranged Master',
    category: 'pokemon',
    description:
      'Your Pokémon is a sharpshooter. Your ranged attacks ignore half and three-fourths cover, and being within 5 feet of an enemy doesn’t impose Disadvantage on your ranged move attack rolls.',
  },
  {
    id: 'terrain-adept',
    name: 'Terrain Adept',
    category: 'pokemon',
    description:
      'Your Pokémon is especially skilled when fighting on a specific terrain (Coastal, Swamp, Forest, Arctic, Desert, Grassland, Hill, Mountain, Underwater). Your Pokémon gains +3 to attack rolls when in this terrain.',
  },
  {
    id: 'tireless',
    name: 'Tireless',
    category: 'pokemon',
    description:
      'Your Pokémon endures hours of rigorous training which keep it in battle longer than the average Pokémon. Gain +1 PP on all current moves (and any replacement moves).',
  },
  {
    id: 'wrangler',
    name: 'Wrangler',
    category: 'pokemon',
    description:
      'You have advantage on attack rolls against a creature you are grappling, and moving a grappled creature of your size or smaller costs no extra movement. Once per turn, when you hit with a single-target STR melee move as part of the Attack action, you can simultaneously attempt to Grapple the target.',
  },

  // D&D 5e Feats Applicable to Pokémon (poke5e.app)
  {
    id: 'alert',
    name: 'Alert',
    category: 'dnd',
    qualifier: 'D&D Feat',
    description:
      'You gain a +5 bonus to Initiative (or add Proficiency Bonus in 2024 rules), cannot be surprised while conscious, and creatures hidden from you do not gain Advantage on attack rolls against you.',
  },
  {
    id: 'athlete',
    name: 'Athlete',
    category: 'dnd',
    qualifier: 'D&D Feat',
    description:
      'Increase STR or DEX by 1 (max 20). Standing up from prone uses only 5 ft of movement, climbing costs no extra movement, and you can make a running long or high jump after moving only 5 ft.',
  },
  {
    id: 'charger',
    name: 'Charger',
    category: 'dnd',
    qualifier: 'D&D Feat · Melee moves',
    description:
      'When you use your action to Dash, you can use a bonus action to make one melee move attack or shove a creature. If you move at least 10 ft in a straight line first, gain +5 damage (or push 10 ft).',
  },
  {
    id: 'durable',
    name: 'Durable',
    category: 'dnd',
    qualifier: 'D&D Feat',
    description:
      'Increase CON by 1 (max 20). Whenever you roll Hit Dice to regain HP, the minimum number of HP you regain from each die equals twice your CON modifier (minimum 2).',
  },
  {
    id: 'elemental-adept',
    name: 'Elemental Adept',
    category: 'dnd',
    qualifier: 'D&D Feat · Choose a Pokémon type',
    description:
      'Choose a Pokémon type when you gain this feat. Moves of that type ignore Resistance, and when rolling damage for a move of that type, treat any 1 on a damage die as a 2.',
  },
  {
    id: 'mobile',
    name: 'Mobile',
    category: 'dnd',
    qualifier: 'D&D Feat',
    description:
      'Your speed increases by 10 ft. When you Dash, difficult terrain does not cost extra movement. When you make a melee attack against a creature, it cannot make opportunity attacks against you for the rest of your turn.',
  },
  {
    id: 'observant',
    name: 'Observant',
    category: 'dnd',
    qualifier: 'D&D Feat',
    description:
      'Increase INT or WIS by 1 (max 20), and you gain a +5 bonus to your Passive Perception and Passive Investigation scores.',
  },
  {
    id: 'resilient',
    name: 'Resilient',
    category: 'dnd',
    qualifier: 'D&D Feat',
    description:
      'Choose one ability score. Increase that ability score by 1 (max 20) and gain proficiency in saving throws using that ability.',
  },
  {
    id: 'savage-attacker',
    name: 'Savage Attacker',
    category: 'dnd',
    qualifier: 'D&D Feat',
    description:
      'Once per turn when you roll damage for a melee attack, you can reroll the move’s damage dice and use either total.',
  },
  {
    id: 'sentinel',
    name: 'Sentinel',
    category: 'dnd',
    qualifier: 'D&D Feat',
    description:
      'When you hit a creature with an opportunity attack, its speed becomes 0 for the rest of the turn. Enemies provoke opportunity attacks even if they Disengage, and you can use your Reaction to strike an adjacent foe attacking an ally.',
  },
  {
    id: 'skill-expert',
    name: 'Skill Expert',
    category: 'dnd',
    qualifier: 'D&D Feat · Excludes Animal Handling',
    description:
      'Increase one ability score by 1 (max 20), gain proficiency in one skill (cannot choose Animal Handling), and gain Expertise in one proficient skill.',
  },
  {
    id: 'skilled',
    name: 'Skilled',
    category: 'dnd',
    qualifier: 'D&D Feat · Excludes Animal Handling',
    description:
      'Gain proficiency in any combination of three skills (cannot choose Animal Handling).',
  },
  {
    id: 'skulker',
    name: 'Skulker',
    category: 'dnd',
    qualifier: 'D&D Feat',
    description:
      'You can try to hide when lightly obscured. Missing with a ranged attack from hiding does not reveal your position, and dim light does not impose Disadvantage on Perception checks relying on sight.',
  },
  {
    id: 'speedy',
    name: 'Speedy',
    category: 'dnd',
    qualifier: 'D&D Feat',
    description:
      'Increase DEX or CON by 1 (max 20) and your walking speed increases by 10 ft. Opportunity attacks against you have Disadvantage, and difficult terrain costs no extra movement when Dashing.',
  },
  {
    id: 'tough',
    name: 'Tough',
    category: 'dnd',
    qualifier: 'D&D Feat · +2 × Level Max HP',
    description:
      'Your hit point maximum increases by an amount equal to twice your level when you gain this feat, and increases by 2 additional hit points every time you gain a level.',
  },
];

function normalizeKey(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function findPokemonFeatPreset(
  nameOrId: string
): PokemonFeatPreset | undefined {
  const key = normalizeKey(nameOrId);
  if (!key) return undefined;
  return POKEMON_FEAT_PRESETS.find((preset) => {
    if (normalizeKey(preset.id) === key || normalizeKey(preset.name) === key) {
      return true;
    }
    return Boolean(preset.aliases?.some((a) => normalizeKey(a) === key));
  });
}
