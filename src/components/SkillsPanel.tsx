import { Search } from 'lucide-react';
import { useState } from 'react';
import {
  AbilityScores,
  SkillName,
  SkillProficiencies,
  SkillProficiencyLevel,
} from '../types/pokemon5e';
import {
  ABILITY_LABELS,
  ALL_SKILLS,
  SKILL_ABILITY_MAP,
  formatSignedModifier,
  getSkillModifier,
} from '../utils/pokemon5eRules';

interface SkillsPanelProps {
  abilities: AbilityScores;
  skills: SkillProficiencies;
  profBonus: number;
  isEditing: boolean;
  onCycleSkillProf: (skill: SkillName) => void;
  onRollSkill: (skill: SkillName) => void;
}

const PROF_LABEL: Record<SkillProficiencyLevel, string> = {
  none: '—',
  proficient: 'Prof',
  expertise: 'Exp',
};

export function SkillsPanel({
  abilities,
  skills,
  profBonus,
  isEditing,
  onCycleSkillProf,
  onRollSkill,
}: SkillsPanelProps) {
  const [query, setQuery] = useState('');

  const filtered = ALL_SKILLS.filter((skill) => {
    if (!query.trim()) return true;
    const q = query.toLowerCase();
    const ab = ABILITY_LABELS[SKILL_ABILITY_MAP[skill]].short.toLowerCase();
    return skill.toLowerCase().includes(q) || ab.includes(q);
  });

  return (
    <section className="gba-panel p-3 sm:p-3.5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-2.5">
        <div className="flex items-center gap-2 min-w-0">
          <h3 className="font-display text-sm font-bold text-[#231B15] dark:text-[#F3ECE1]">
            Skills
          </h3>
          {isEditing && (
            <span className="text-xs text-[#6D5848] dark:text-[#A89786]">
              · Tap Prof/Exp untuk ubah
            </span>
          )}
        </div>

        <div className="relative w-full sm:w-44">
          <Search className="w-3.5 h-3.5 text-[#8C7664] dark:text-[#A89786] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter skills..."
            aria-label="Filter skills"
            className="gba-well pl-8 pr-3 py-1.5 text-xs text-[#231B15] dark:text-[#F3ECE1] placeholder:text-[#8C7664] dark:placeholder:text-[#8C7B6B] focus:outline-none w-full"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 sm:gap-1.5">
        {filtered.map((skill) => {
          const abilityKey = SKILL_ABILITY_MAP[skill];
          const profState = skills[skill] ?? 'none';
          const mod = getSkillModifier(abilities, skills, skill, profBonus);

          return (
            <div
              key={skill}
              className="flex items-center justify-between gap-2 px-2.5 min-h-[44px] sm:min-h-[38px] py-1 rounded-lg border border-[#DFD2C0] dark:border-[#3E342D] bg-[#FFFDF9] dark:bg-[#1E1A17] hover:bg-[#F7F1E4] dark:hover:bg-[#26211D] transition-colors"
            >
              <div className="flex items-center gap-2 min-w-0 flex-1">
                <button
                  type="button"
                  onClick={() => (isEditing ? onCycleSkillProf(skill) : onRollSkill(skill))}
                  title={
                    isEditing
                      ? 'Cycle None / Proficient / Expertise'
                      : `Roll ${skill}`
                  }
                  className={`px-2 py-1 sm:py-0.5 rounded font-mono text-[11px] font-bold border shrink-0 cursor-pointer ${
                    profState === 'expertise'
                      ? 'bg-[#FEF3C7] dark:bg-amber-950/70 text-[#92400E] dark:text-amber-300 border-[#D97706] dark:border-amber-700'
                      : profState === 'proficient'
                        ? 'bg-emerald-50 dark:bg-emerald-950/60 text-[#15803D] dark:text-emerald-300 border-emerald-400 dark:border-emerald-700'
                        : 'bg-[#F7F1E4] dark:bg-[#26211D] text-[#8C7664] dark:text-[#A89786] border-[#D5C2AE] dark:border-[#453A32] hover:text-[#231B15] dark:hover:text-[#F3ECE1]'
                  }`}
                >
                  {PROF_LABEL[profState]}
                </button>
                <button
                  type="button"
                  onClick={() => onRollSkill(skill)}
                  className="text-left min-w-0 flex-1 flex items-center gap-1.5 cursor-pointer truncate min-h-[36px]"
                >
                  <span className="text-xs sm:text-[13px] font-medium text-[#231B15] dark:text-[#F3ECE1] truncate">
                    {skill}
                  </span>
                  <span className="text-[11px] text-[#6D5848] dark:text-[#A89786] shrink-0">
                    ({ABILITY_LABELS[abilityKey].short})
                  </span>
                </button>
              </div>

              <button
                type="button"
                onClick={() => onRollSkill(skill)}
                className="gba-btn font-mono tabular-nums text-xs font-bold text-[#231B15] dark:text-[#F3ECE1] bg-[#F7F1E4] dark:bg-[#26211D] hover:bg-[#EDE3D2] dark:hover:bg-[#322B26] px-3 py-1.5 sm:py-1 shrink-0 cursor-pointer"
              >
                {formatSignedModifier(mod)}
              </button>
            </div>
          );
        })}
      </div>
    </section>
  );
}
