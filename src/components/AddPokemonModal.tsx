import { X } from 'lucide-react';
import { useState } from 'react';
import { useCharacterStore } from '../store/useCharacterStore';
import { PokemonType } from '../types/pokemon5e';
import {
  POKEMON_TYPES,
  createEmptySaves,
  createEmptySkills,
  createId,
} from '../utils/pokemon5eRules';

interface AddPokemonModalProps {
  onClose: () => void;
}

export function AddPokemonModal({ onClose }: AddPokemonModalProps) {
  const addPokemon = useCharacterStore((s) => s.addPokemon);

  const [name, setName] = useState('');
  const [species, setSpecies] = useState('');
  const [level, setLevel] = useState(1);
  const [sr, setSr] = useState('1/2');
  const [primaryType, setPrimaryType] = useState<PokemonType>('Normal');
  const [secondaryType, setSecondaryType] = useState<PokemonType | ''>('');
  const [nature, setNature] = useState('Hardy');
  const [ability, setAbility] = useState('Run Away');
  const [hpMax, setHpMax] = useState(20);
  const [ac, setAc] = useState(13);
  const [speed, setSpeed] = useState(30);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanSpecies = species.trim() || name.trim() || 'Eevee';
    const cleanName = name.trim() || cleanSpecies;
    const types: PokemonType[] =
      secondaryType && secondaryType !== primaryType
        ? [primaryType, secondaryType]
        : [primaryType];

    addPokemon({
      name: cleanName,
      species: cleanSpecies,
      level,
      sr,
      types,
      nature,
      ability,
      abilityDescription: '',
      hpCurrent: hpMax,
      hpMax,
      tempHp: 0,
      ac,
      speed,
      hitDice: `${level}d8`,
      abilities: { str: 12, dex: 14, con: 12, int: 8, wis: 10, cha: 12 },
      savingThrows: createEmptySaves(),
      skills: createEmptySkills(),
      moves: [
        {
          id: createId('mv'),
          name: 'Tackle',
          type: 'Normal',
          ppCurrent: 20,
          ppMax: 20,
          movePower: 'dex',
          powerOptions: ['str', 'dex'],
          damageDice:
            level >= 17 ? '5d4' : level >= 10 ? '2d8' : level >= 5 ? '1d10' : '1d6',
          damageByLevel: { 1: '1d6', 5: '1d10', 10: '2d8', 17: '5d4' },
          damageModifierRule: 'move',
          isAttack: true,
          stabEligible: true,
          range: 'Melee (5 ft)',
          castingTime: '1 Action',
          description:
            'Make a melee attack roll against a target, doing 1d6 + MOVE normal damage on a hit (scales at Lv 5/10/17).',
        },
      ],
      heldItem: '',
      statusCondition: 'Healthy',
      notes: '',
    });

    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#231B15]/45 backdrop-blur-[1px] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-pokemon-title"
    >
      <form onSubmit={handleSubmit} className="gba-panel w-full max-w-lg overflow-hidden shadow-xl">
        <div className="px-5 py-3.5 bg-[#B91C1C] border-b border-[#8C1D1D] flex items-center justify-between">
          <h2
            id="add-pokemon-title"
            className="font-display text-sm font-bold text-white uppercase tracking-wide"
          >
            Add Pokémon to Party
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Modal"
            className="gba-btn p-1.5 bg-[#FFFDF9] hover:bg-[#F4ECE0] border-[#8C1D1D] text-[#231B15] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 bg-[#FFFDF9]">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#4B3B2E] mb-1">Nickname</label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Nimbus"
                className="gba-well w-full px-2.5 py-1.5 text-xs text-[#231B15] placeholder:text-[#8C7664]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#4B3B2E] mb-1">Species</label>
              <input
                type="text"
                required
                value={species}
                onChange={(e) => setSpecies(e.target.value)}
                placeholder="e.g. Eevee"
                className="gba-well w-full px-2.5 py-1.5 text-xs text-[#231B15] placeholder:text-[#8C7664]"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#4B3B2E] mb-1">Level</label>
              <input
                type="number"
                min={1}
                max={20}
                value={level}
                onChange={(e) =>
                  setLevel(Math.max(1, Math.min(20, parseInt(e.target.value || '1', 10))))
                }
                className="gba-well w-full px-2.5 py-1.5 text-xs font-mono text-[#231B15]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#4B3B2E] mb-1">SR</label>
              <input
                type="text"
                value={sr}
                onChange={(e) => setSr(e.target.value)}
                className="gba-well w-full px-2.5 py-1.5 text-xs font-mono text-[#231B15]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#4B3B2E] mb-1">Max HP</label>
              <input
                type="number"
                min={1}
                value={hpMax}
                onChange={(e) =>
                  setHpMax(Math.max(1, parseInt(e.target.value || '20', 10)))
                }
                className="gba-well w-full px-2.5 py-1.5 text-xs font-mono text-[#231B15]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#4B3B2E] mb-1">AC</label>
              <input
                type="number"
                min={1}
                value={ac}
                onChange={(e) =>
                  setAc(Math.max(1, parseInt(e.target.value || '12', 10)))
                }
                className="gba-well w-full px-2.5 py-1.5 text-xs font-mono text-[#231B15]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#4B3B2E] mb-1">Primary Type</label>
              <select
                value={primaryType}
                onChange={(e) => setPrimaryType(e.target.value as PokemonType)}
                className="gba-well w-full px-2.5 py-1.5 text-xs text-[#231B15]"
              >
                {POKEMON_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#4B3B2E] mb-1">Secondary Type</label>
              <select
                value={secondaryType}
                onChange={(e) => setSecondaryType(e.target.value as PokemonType | '')}
                className="gba-well w-full px-2.5 py-1.5 text-xs text-[#231B15]"
              >
                <option value="">None</option>
                {POKEMON_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#4B3B2E] mb-1">Nature</label>
              <input
                type="text"
                value={nature}
                onChange={(e) => setNature(e.target.value)}
                className="gba-well w-full px-2.5 py-1.5 text-xs text-[#231B15]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#4B3B2E] mb-1">Ability</label>
              <input
                type="text"
                value={ability}
                onChange={(e) => setAbility(e.target.value)}
                className="gba-well w-full px-2.5 py-1.5 text-xs text-[#231B15]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#4B3B2E] mb-1">Speed (ft)</label>
              <input
                type="number"
                min={0}
                value={speed}
                onChange={(e) =>
                  setSpeed(Math.max(0, parseInt(e.target.value || '30', 10)))
                }
                className="gba-well w-full px-2.5 py-1.5 text-xs font-mono text-[#231B15]"
              />
            </div>
          </div>
        </div>

        <div className="px-5 py-3 border-t border-[#D5C2AE] bg-[#F4ECE0] flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="gba-btn px-3.5 py-1.5 text-xs font-semibold text-[#231B15] bg-[#FFFDF9] hover:bg-[#EFE5D6] cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="gba-btn px-4 py-1.5 text-xs font-semibold text-white bg-[#C62828] hover:bg-[#B71C1C] border-[#991B1B] cursor-pointer"
          >
            Add Pokémon
          </button>
        </div>
      </form>
    </div>
  );
}
