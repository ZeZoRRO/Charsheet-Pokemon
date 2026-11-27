import { RollMode } from '../types/pokemon5e';

interface RollModeToggleProps {
  value: RollMode;
  onChange: (next: RollMode) => void;
  size?: 'xs' | 'sm';
}

const ROLL_MODE_OPTIONS: Array<{ id: RollMode; label: string; title: string }> = [
  { id: 'disadvantage', label: 'Dis', title: 'Disadvantage (2d20 ambil terendah)' },
  { id: 'normal', label: 'N', title: 'Normal (1d20)' },
  { id: 'advantage', label: 'Adv', title: 'Advantage (2d20 ambil tertinggi)' },
];

export function RollModeToggle({
  value,
  onChange,
  size = 'sm',
}: RollModeToggleProps) {
  const btnHeight = size === 'xs' ? 'h-6 px-2 text-[11px]' : 'h-7 px-2.5 text-xs';

  return (
    <div
      role="group"
      aria-label="Roll Mode"
      className="inline-flex items-center gap-0.5 p-0.5 rounded-lg border border-[#CBB59D] dark:border-[#453A32] bg-[#FFFDF9] dark:bg-[#26211D] shrink-0"
    >
      {ROLL_MODE_OPTIONS.map((opt) => {
        const active = value === opt.id;
        return (
          <button
            key={opt.id}
            type="button"
            onClick={() => onChange(opt.id)}
            title={opt.title}
            aria-pressed={active}
            className={`${btnHeight} rounded font-semibold cursor-pointer transition-colors whitespace-nowrap shrink-0 inline-flex items-center justify-center ${
              active
                ? opt.id === 'advantage'
                  ? 'bg-[#15803D] text-white'
                  : opt.id === 'disadvantage'
                    ? 'bg-[#B45309] text-white'
                    : 'bg-[#231B15] dark:bg-[#EFE5D6] text-white dark:text-[#151210]'
                : 'text-[#6D5848] dark:text-[#A89786] hover:text-[#231B15] dark:hover:text-[#F3ECE1] hover:bg-[#F5EFE2] dark:hover:bg-[#322B26]'
            }`}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}
