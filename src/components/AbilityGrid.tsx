import { Dices, ShieldCheck } from 'lucide-react';
import { AbilityKey, AbilityScores, SavingThrowProficiencies } from '../types/pokemon5e';
import {
  ABILITY_KEYS,
  ABILITY_LABELS,
  formatSignedModifier,
  getAbilityModifier,
  getSavingThrowModifier,
} from '../utils/pokemon5eRules';

interface AbilityGridProps {
  abilities: AbilityScores;
  savingThrows: SavingThrowProficiencies;
  profBonus: number;
  isEditing: boolean;
  onUpdateAbility: (key: AbilityKey, score: number) => void;
  onToggleSaveProf: (key: AbilityKey) => void;
  onRollAbility: (key: AbilityKey) => void;
  onRollSave: (key: AbilityKey) => void;
}

export function AbilityGrid({
  abilities,
  savingThrows,
  profBonus,
  isEditing,
  onUpdateAbility,
  onToggleSaveProf,
  onRollAbility,
  onRollSave,
}: AbilityGridProps) {
  return (
    <section>
      <div className="flex flex-wrap items-center justify-between gap-1.5 mb-2.5">
        <h3 className="font-display text-sm font-bold text-[#231B15]">
          Stats &amp; Saving Throws
        </h3>
        <span className="text-xs text-[#6D5848]">
          Tap Check atau Save untuk roll
        </span>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 sm:gap-2.5">
        {ABILITY_KEYS.map((key) => {
          const score = abilities[key];
          const mod = getAbilityModifier(score);
          const saveMod = getSavingThrowModifier(abilities, savingThrows, key, profBonus);
          const isProficientSave = savingThrows[key];
          const label = ABILITY_LABELS[key];

          return (
            <div
              key={key}
              className="gba-panel overflow-hidden flex flex-col justify-between"
            >
              <div className="px-2.5 pt-2.5 pb-1.5 flex items-center justify-between">
                <span className="font-display text-xs font-bold text-[#B91C1C]">
                  {label.short}
                </span>
                {isEditing ? (
                  <input
                    type="number"
                    min={1}
                    max={30}
                    value={score}
                    onChange={(e) =>
                      onUpdateAbility(
                        key,
                        Math.max(1, Math.min(30, parseInt(e.target.value || '10', 10)))
                      )
                    }
                    className="gba-well w-12 px-1.5 py-0.5 text-right font-mono tabular-nums text-xs text-[#231B15]"
                    aria-label={`${label.full} score`}
                  />
                ) : (
                  <span className="font-mono tabular-nums text-xs text-[#6D5848]">
                    ({score})
                  </span>
                )}
              </div>

              <button
                type="button"
                onClick={() => onRollAbility(key)}
                className="w-full min-h-[52px] py-2 px-2 hover:bg-[#F7F1E4] flex flex-col items-center justify-center gap-0.5 cursor-pointer group transition-colors"
                title={`Roll ${label.full} Check (${formatSignedModifier(mod)})`}
              >
                <span className="font-mono tabular-nums text-lg font-bold text-[#231B15] leading-none">
                  {formatSignedModifier(mod)}
                </span>
                <span className="inline-flex items-center gap-1 text-[11px] text-[#6D5848] group-hover:text-[#B91C1C]">
                  <Dices className="w-3 h-3" />
                  <span>Check</span>
                </span>
              </button>

              <div className="border-t border-[#E6DAC8] flex items-center">
                {isEditing && (
                  <button
                    type="button"
                    onClick={() => onToggleSaveProf(key)}
                    title="Toggle Saving Throw Proficiency"
                    className={`min-h-[44px] sm:min-h-[32px] px-2.5 sm:px-2 text-xs border-r border-[#E6DAC8] cursor-pointer transition-colors ${
                      isProficientSave
                        ? 'bg-emerald-50 text-[#15803D]'
                        : 'bg-[#FFFDF9] text-[#8C7664] hover:text-[#231B15]'
                    }`}
                  >
                    <ShieldCheck className="w-3.5 h-3.5" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onRollSave(key)}
                  className={`flex-1 min-h-[44px] sm:min-h-[32px] py-1.5 sm:py-1 px-2.5 text-xs font-medium flex items-center justify-between cursor-pointer transition-colors ${
                    isProficientSave
                      ? 'bg-emerald-50/70 hover:bg-emerald-100/70 text-[#15803D]'
                      : 'bg-[#FFFDF9] hover:bg-[#F7F1E4] text-[#4B3B2E]'
                  }`}
                  title={`Roll ${label.full} Saving Throw`}
                >
                  <span>Save</span>
                  <span className="font-mono tabular-nums text-xs font-bold">
                    {formatSignedModifier(saveMod)}
                  </span>
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
