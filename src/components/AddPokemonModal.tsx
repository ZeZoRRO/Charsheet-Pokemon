import { X } from 'lucide-react';
import { useEffect, useState } from 'react';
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

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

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
      onClick={onClose}
      className="fixed inset-0 z-50 bg-[#231B15]/45 dark:bg-black/70 backdrop-blur-[1px] flex items-center justify-center p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-pokemon-title"
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="gba-panel w-full max-w-lg max-h-[88vh] flex flex-col overflow-hidden shadow-xl"
      >
        <div className="shrink-0 px-4 sm:px-5 py-3 bg-[#B91C1C] dark:bg-[#7F1D1D] border-b border-[#8C1D1D] dark:border-[#5C1414] flex items-center justify-between">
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
            title="Tutup"
            className="gba-btn p-1.5 bg-[#FFFDF9] dark:bg-[#26211D] hover:bg-[#F4ECE0] dark:hover:bg-[#322B26] border-[#8C1D1D] dark:border-[#4A3F35] text-[#231B15] dark:text-[#F3ECE1] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-5 space-y-3.5 bg-[#FFFDF9] dark:bg-[#1E1A17]">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#4B3B2E] dark:text-[#CFC1B2] mb-1">Nickname</label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Nimbus"
                className="gba-well w-full px-2.5 py-1.5 text-xs text-[#231B15] dark:text-[#F3ECE1] placeholder:text-[#8C7664] dark:placeholder:text-[#8C7B6B]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#4B3B2E] dark:text-[#CFC1B2] mb-1">Species</label>
              <input
                type="text"
                required
                value={species}
                onChange={(e) => setSpecies(e.target.value)}
                placeholder="e.g. Eevee"
                className="gba-well w-full px-2.5 py-1.5 text-xs text-[#231B15] dark:text-[#F3ECE1] placeholder:text-[#8C7664] dark:placeholder:text-[#8C7B6B]"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#4B3B2E] dark:text-[#CFC1B2] mb-1">Level</label>
              <input
                type="number"
                min={1}
                max={20}
                value={level}
                onChange={(e) =>
                  setLevel(Math.max(1, Math.min(20, parseInt(e.target.value || '1', 10))))
                }
                className="gba-well w-full px-2.5 py-1.5 text-xs font-mono text-[#231B15] dark:text-[#F3ECE1]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#4B3B2E] dark:text-[#CFC1B2] mb-1">SR</label>
              <input
                type="text"
                value={sr}
                onChange={(e) => setSr(e.target.value)}
                className="gba-well w-full px-2.5 py-1.5 text-xs font-mono text-[#231B15] dark:text-[#F3ECE1]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#4B3B2E] dark:text-[#CFC1B2] mb-1">Max HP</label>
              <input
                type="number"
                min={1}
                value={hpMax}
                onChange={(e) =>
                  setHpMax(Math.max(1, parseInt(e.target.value || '20', 10)))
                }
                className="gba-well w-full px-2.5 py-1.5 text-xs font-mono text-[#231B15] dark:text-[#F3ECE1]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#4B3B2E] dark:text-[#CFC1B2] mb-1">AC</label>
              <input
                type="number"
                min={1}
                value={ac}
                onChange={(e) =>
                  setAc(Math.max(1, parseInt(e.target.value || '12', 10)))
                }
                className="gba-well w-full px-2.5 py-1.5 text-xs font-mono text-[#231B15] dark:text-[#F3ECE1]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#4B3B2E] dark:text-[#CFC1B2] mb-1">Primary Type</label>
              <select
                value={primaryType}
                onChange={(e) => setPrimaryType(e.target.value as PokemonType)}
                className="gba-well w-full px-2.5 py-1.5 text-xs text-[#231B15] dark:text-[#F3ECE1]"
              >
                {POKEMON_TYPES.map((t) => (
                  <option key={t} value={t} className="bg-[#FFFDF9] dark:bg-[#1E1A17] text-[#231B15] dark:text-[#F3ECE1]">
                    {t}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#4B3B2E] dark:text-[#CFC1B2] mb-1">Secondary Type</label>
              <select
                value={secondaryType}
                onChange={(e) => setSecondaryType(e.target.value as PokemonType | '')}
                className="gba-well w-full px-2.5 py-1.5 text-xs text-[#231B15] dark:text-[#F3ECE1]"
              >
                <option value="" className="bg-[#FFFDF9] dark:bg-[#1E1A17] text-[#231B15] dark:text-[#F3ECE1]">None</option>
                {POKEMON_TYPES.map((t) => (
                  <option key={t} value={t} className="bg-[#FFFDF9] dark:bg-[#1E1A17] text-[#231B15] dark:text-[#F3ECE1]">
                    {t}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#4B3B2E] dark:text-[#CFC1B2] mb-1">Nature</label>
              <input
                type="text"
                value={nature}
                onChange={(e) => setNature(e.target.value)}
                className="gba-well w-full px-2.5 py-1.5 text-xs text-[#231B15] dark:text-[#F3ECE1]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#4B3B2E] dark:text-[#CFC1B2] mb-1">Ability</label>
              <input
                type="text"
                value={ability}
                onChange={(e) => setAbility(e.target.value)}
                className="gba-well w-full px-2.5 py-1.5 text-xs text-[#231B15] dark:text-[#F3ECE1]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#4B3B2E] dark:text-[#CFC1B2] mb-1">Speed (ft)</label>
              <input
                type="number"
                min={0}
                value={speed}
                onChange={(e) =>
                  setSpeed(Math.max(0, parseInt(e.target.value || '30', 10)))
                }
                className="gba-well w-full px-2.5 py-1.5 text-xs font-mono text-[#231B15] dark:text-[#F3ECE1]"
              />
            </div>
          </div>
        </div>

        <div className="shrink-0 px-4 sm:px-5 py-3 border-t border-[#D5C2AE] dark:border-[#3E342D] bg-[#F4ECE0] dark:bg-[#1A1613] flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="gba-btn px-3.5 py-1.5 text-xs font-semibold text-[#231B15] dark:text-[#F3ECE1] bg-[#FFFDF9] dark:bg-[#26211D] hover:bg-[#EFE5D6] dark:hover:bg-[#322B26] cursor-pointer"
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
