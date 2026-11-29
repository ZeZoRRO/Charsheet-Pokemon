import { Minus, Plus, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { formatSignedModifier } from '../utils/pokemon5eRules';

interface CustomModifierControlProps {
  value: number;
  onChange: (next: number) => void;
  compact?: boolean;
}

const MIN_MOD = -99;
const MAX_MOD = 99;

function clampModifier(val: number): number {
  if (!Number.isFinite(val)) return 0;
  return Math.max(MIN_MOD, Math.min(MAX_MOD, Math.trunc(val)));
}

export function CustomModifierControl({
  value,
  onChange,
  compact = false,
}: CustomModifierControlProps) {
  const [isFocused, setIsFocused] = useState(false);
  const [draft, setDraft] = useState(String(value));
  const prevValueRef = useRef(value);

  useEffect(() => {
    if (!isFocused) {
      setDraft(String(value));
    } else if (value === 0 && prevValueRef.current !== 0) {
      setDraft('0');
      setIsFocused(false);
    }
    prevValueRef.current = value;
  }, [value, isFocused]);

  const handleStep = (delta: number) => {
    const next = clampModifier(value + delta);
    onChange(next);
    setDraft(String(next));
  };

  const handleInputChange = (raw: string) => {
    setDraft(raw);
    if (raw === '' || raw === '-' || raw === '+') return;
    if (/^[+-]?\d+$/.test(raw.trim())) {
      onChange(clampModifier(parseInt(raw.trim(), 10)));
    }
  };

  const handleBlur = () => {
    setIsFocused(false);
    const trimmed = draft.trim();
    if (trimmed === '' || trimmed === '-' || trimmed === '+') {
      onChange(0);
      setDraft('0');
      return;
    }
    const parsed = parseInt(trimmed, 10);
    const next = Number.isNaN(parsed) ? 0 : clampModifier(parsed);
    onChange(next);
    setDraft(String(next));
  };

  const isPositive = value > 0;
  const isNegative = value < 0;
  const displayValue = isFocused
    ? draft
    : value === 0
      ? '0'
      : formatSignedModifier(value);

  return (
    <div
      title="Custom Modifier untuk Attack, Damage & semua roll (mis. Helping Hand / Bless) — otomatis reset ke 0 setelah 1× roll"
      className={`inline-flex items-center rounded-lg border bg-[#FFFDF9] dark:bg-[#26211D] p-0.5 shrink-0 transition-colors ${
        isPositive
          ? 'border-[#D97706] dark:border-amber-500'
          : isNegative
            ? 'border-[#C62828] dark:border-red-500'
            : 'border-[#CBB59D] dark:border-[#453A32]'
      }`}
    >
      {!compact && (
        <span
          className={`font-display text-[10px] font-bold uppercase tracking-wider px-1 select-none whitespace-nowrap ${
            isPositive
              ? 'text-[#B45309] dark:text-amber-400'
              : isNegative
                ? 'text-[#C62828] dark:text-red-400'
                : 'text-[#6D5848] dark:text-[#A89786]'
          }`}
        >
          Mod
        </span>
      )}

      <button
        type="button"
        onClick={() => handleStep(-1)}
        aria-label="Kurangi custom modifier"
        title="Kurangi 1"
        className={`inline-flex items-center justify-center rounded text-[#6D5848] dark:text-[#A89786] hover:text-[#231B15] dark:hover:text-[#F3ECE1] hover:bg-[#F5EFE2] dark:hover:bg-[#322B26] cursor-pointer transition-colors ${
          compact ? 'w-6 h-6' : 'w-6 h-7'
        }`}
      >
        <Minus className="w-3 h-3" />
      </button>

      <input
        type="text"
        inputMode="numeric"
        aria-label="Custom Roll Modifier"
        value={displayValue}
        onFocus={(e) => {
          setIsFocused(true);
          setDraft(value === 0 ? '' : String(value));
          window.requestAnimationFrame(() => e.target.select());
        }}
        onChange={(e) => handleInputChange(e.target.value)}
        onBlur={handleBlur}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            (e.target as HTMLInputElement).blur();
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            handleStep(1);
          } else if (e.key === 'ArrowDown') {
            e.preventDefault();
            handleStep(-1);
          }
        }}
        placeholder="0"
        className={`w-8 text-center font-mono tabular-nums text-xs font-bold bg-transparent focus:outline-none ${
          isPositive
            ? 'text-[#B45309] dark:text-amber-400'
            : isNegative
              ? 'text-[#C62828] dark:text-red-400'
              : 'text-[#231B15] dark:text-[#F3ECE1]'
        } ${compact ? 'h-6' : 'h-7'}`}
      />

      <button
        type="button"
        onClick={() => handleStep(1)}
        aria-label="Tambah custom modifier"
        title="Tambah 1"
        className={`inline-flex items-center justify-center rounded text-[#6D5848] dark:text-[#A89786] hover:text-[#231B15] dark:hover:text-[#F3ECE1] hover:bg-[#F5EFE2] dark:hover:bg-[#322B26] cursor-pointer transition-colors ${
          compact ? 'w-6 h-6' : 'w-6 h-7'
        }`}
      >
        <Plus className="w-3 h-3" />
      </button>

      {value !== 0 && (
        <button
          type="button"
          onClick={() => {
            onChange(0);
            setDraft('0');
          }}
          aria-label="Reset custom modifier"
          title="Reset modifier ke 0"
          className={`inline-flex items-center justify-center rounded text-[#6D5848] dark:text-[#A89786] hover:text-[#B91C1C] dark:hover:text-red-400 hover:bg-rose-50 dark:hover:bg-rose-950/60 cursor-pointer transition-colors ${
            compact ? 'w-5 h-6' : 'w-5 h-7'
          }`}
        >
          <X className="w-3 h-3" />
        </button>
      )}
    </div>
  );
}
