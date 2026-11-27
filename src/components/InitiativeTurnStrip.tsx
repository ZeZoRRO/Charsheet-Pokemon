import {
  ArrowLeftRight,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Lock,
  User,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { InitiativeEntry } from '../types/pokemon5e';
import { HudPlacement } from '../utils/obrBridge';
import {
  getPokemonArtworkUrl,
  getStatusConditionMeta,
  isStatusConditionActive,
} from '../utils/pokemon5eRules';
import { PokeballIcon } from './PokemonAccessories';

export interface InitiativeTurnStripProps {
  entries: InitiativeEntry[];
  turnIndex: number;
  round: number;
  currentPlayerId?: string;
  playerRole?: 'GM' | 'PLAYER';
  isObrConnected?: boolean;
  floating?: boolean;
  collapsed?: boolean;
  placement?: HudPlacement;
  onToggleCollapse?: () => void;
  onEndTurn: () => void;
  onSelectTurn?: (index: number) => void;
  onPrevTurn?: () => void;
  onNextTurn?: () => void;
  onTogglePlacement?: () => void;
  onCloseHud?: () => void;
}

function parseHpRatio(
  hpText?: string
): { current: number; max: number; pct: number } | null {
  if (!hpText) return null;
  const match = hpText.match(/(-?\d+)\s*\/\s*(\d+)/);
  if (!match) return null;
  const current = parseInt(match[1], 10);
  const max = parseInt(match[2], 10);
  if (Number.isNaN(current) || Number.isNaN(max) || max <= 0) return null;
  const pct = Math.max(0, Math.min(100, (current / max) * 100));
  return { current, max, pct };
}

function getFallbackArtworkCandidate(entry: InitiativeEntry): string | undefined {
  if (entry.avatarUrl?.trim()) {
    return entry.avatarUrl.trim();
  }
  if (entry.characterId === 'trainer') {
    return undefined;
  }
  const cleanedName = entry.characterName
    .replace(/^wild\s+/i, '')
    .replace(/\s+#?\d+$/, '')
    .trim();
  if (!cleanedName) return undefined;
  return getPokemonArtworkUrl(cleanedName);
}

function CombatantPortrait({
  entry,
  isFainted,
  compact = false,
}: {
  entry: InitiativeEntry;
  isFainted: boolean;
  compact?: boolean;
}) {
  const src = getFallbackArtworkCandidate(entry);
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  useEffect(() => {
    setFailedSrc(null);
  }, [src]);
  const showImage = Boolean(src) && failedSrc !== src;
  const initials = entry.characterName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('');

  if (showImage && src) {
    return (
      <img
        src={src}
        alt={entry.characterName}
        referrerPolicy="no-referrer"
        onError={() => setFailedSrc(src)}
        className={`w-full h-full object-cover object-top select-none transition-opacity ${
          isFainted ? 'grayscale opacity-50' : ''
        }`}
      />
    );
  }

  return (
    <div className="w-full h-full flex flex-col items-center justify-center bg-[#F7F1E4] dark:bg-[#26211D] px-1">
      {entry.characterId === 'trainer' ? (
        <User className={compact ? 'w-4 h-4 text-[#B45309] dark:text-amber-400' : 'w-5 h-5 text-[#B45309] dark:text-amber-400'} />
      ) : (
        <PokeballIcon
          variant={isFainted ? 'fainted' : 'poke'}
          className={compact ? 'w-4 h-4' : 'w-5 h-5'}
        />
      )}
      {!compact && (
        <span className="mt-0.5 font-display text-[9px] font-bold text-[#231B15] dark:text-[#F3ECE1] tracking-wider leading-none">
          {initials || '?'}
        </span>
      )}
    </div>
  );
}

export function InitiativeTurnStrip({
  entries,
  turnIndex,
  round,
  currentPlayerId,
  playerRole = 'PLAYER',
  isObrConnected = false,
  floating = false,
  collapsed = false,
  placement = 'right-of-tabs',
  onToggleCollapse,
  onEndTurn,
  onSelectTurn,
  onPrevTurn,
  onNextTurn,
  onTogglePlacement,
  onCloseHud,
}: InitiativeTurnStripProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const activeEntry = entries[turnIndex];
  const formattedRound = String(Math.max(1, round)).padStart(2, '0');

  const isOwnerOfActive = Boolean(
    activeEntry &&
      (activeEntry.ownerId === currentPlayerId ||
        activeEntry.ownerId === 'local-player' ||
        !isObrConnected)
  );
  const canEndTurn = Boolean(activeEntry && (playerRole === 'GM' || isOwnerOfActive));
  const canReorderOrJump = Boolean(onSelectTurn && (playerRole === 'GM' || !isObrConnected));

  useEffect(() => {
    if (!floating) return;
    const container = scrollRef.current;
    if (!container) return;
    const activeEl = container.querySelector<HTMLElement>(
      `[data-turn-card-index="${turnIndex}"]`
    );
    if (!activeEl) return;

    const containerRect = container.getBoundingClientRect();
    const elRect = activeEl.getBoundingClientRect();
    const targetLeft =
      container.scrollLeft +
      (elRect.left - containerRect.left) -
      (container.clientWidth - elRect.width) / 2;

    container.scrollTo({
      left: Math.max(0, targetLeft),
      behavior: 'smooth',
    });
  }, [floating, turnIndex, entries.length]);

  useEffect(() => {
    if (!floating) return;
    const el = scrollRef.current;
    if (!el) return;
    const handleWheel = (e: WheelEvent) => {
      if (el.scrollWidth <= el.clientWidth) return;
      if (Math.abs(e.deltaY) > Math.abs(e.deltaX) && e.deltaY !== 0) {
        e.preventDefault();
        el.scrollLeft += e.deltaY;
      }
    };
    el.addEventListener('wheel', handleWheel, { passive: false });
    return () => el.removeEventListener('wheel', handleWheel);
  }, [floating, entries.length]);

  if (entries.length === 0) {
    if (!floating) return null;
    return (
      <div className="inline-flex items-center gap-1.5 max-w-full bg-[#FFFDF9]/95 dark:bg-[#1E1A17]/95 border border-[#CBB59D] dark:border-[#3E342D] rounded-lg px-2.5 py-1 shadow-md">
        <span className="font-mono tabular-nums text-[10px] font-bold text-[#C62828] dark:text-red-400 uppercase shrink-0">
          R{formattedRound}
        </span>
        <span className="text-[11px] sm:text-xs text-[#4B3B2E] dark:text-[#CFC1B2] truncate min-w-0">
          {collapsed ? 'Idle' : 'Menunggu roll Initiative...'}
        </span>
        {onCloseHud && (
          <button
            type="button"
            onClick={onCloseHud}
            title="Tutup Initiative HUD"
            aria-label="Tutup Initiative HUD"
            className="p-0.5 text-[#6D5848] dark:text-[#A89786] hover:text-[#231B15] dark:hover:text-[#F3ECE1] cursor-pointer shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
    );
  }

  if (collapsed) {
    return (
      <div className="inline-flex items-center gap-1 sm:gap-1.5 h-[42px] sm:h-[44px] max-w-full min-w-0 bg-[#FFFDF9]/95 dark:bg-[#1E1A17]/95 border border-[#CBB59D] dark:border-[#3E342D] rounded-lg px-1.5 py-1 sm:px-2 shadow-lg">
        {onToggleCollapse && (
          <button
            type="button"
            onClick={onToggleCollapse}
            title="Perluas Initiative Strip"
            aria-label="Perluas Initiative Strip"
            className="gba-btn inline-flex items-center justify-center w-6 h-6 bg-[#C62828] hover:bg-[#B71C1C] border-[#991B1B] text-white cursor-pointer shrink-0"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        )}
        <span className="font-mono tabular-nums text-[10px] font-bold bg-[#F7F1E4] dark:bg-[#26211D] text-[#92400E] dark:text-amber-300 px-1.5 py-0.5 rounded border border-[#CBB59D] dark:border-[#453A32] shrink-0 leading-none">
          R{formattedRound}
        </span>
        {activeEntry && (
          <span className="hidden min-[142px]:inline text-[11px] sm:text-xs font-semibold text-[#231B15] dark:text-[#F3ECE1] truncate min-w-0 flex-1">
            {activeEntry.characterName}
          </span>
        )}
        <button
          type="button"
          onClick={onEndTurn}
          disabled={!canEndTurn}
          title={
            canEndTurn
              ? 'Selesaikan giliran saat ini'
              : `Menunggu ${activeEntry?.playerName || 'player'} menyelesaikan giliran`
          }
          className="gba-btn inline-flex items-center gap-1 px-1.5 sm:px-2 py-1 text-[10px] font-display font-bold uppercase bg-[#C62828] hover:bg-[#B71C1C] border-[#991B1B] disabled:opacity-45 disabled:cursor-not-allowed text-white cursor-pointer whitespace-nowrap shrink-0 leading-none"
        >
          <CheckCircle2 className="w-3 h-3" />
          <span>End</span>
        </button>
      </div>
    );
  }

  // Non-floating vertical combatant stack with clean square portraits
  if (!floating) {
    return (
      <div className="flex flex-col gap-2 w-full bg-[#F5EFE2] dark:bg-[#1A1613] border border-[#CBB59D] dark:border-[#3E342D] rounded-lg p-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#D5C2AE] dark:border-[#3E342D]">
          <div className="flex items-center gap-2 min-w-0">
            <span className="font-mono tabular-nums text-[11px] font-bold bg-[#FFFDF9] dark:bg-[#26211D] text-[#C62828] dark:text-red-400 px-2 py-0.5 rounded border border-[#CBB59D] dark:border-[#453A32]">
              R{formattedRound}
            </span>
            <span className="text-xs font-semibold text-[#231B15] dark:text-[#F3ECE1] break-words">
              {activeEntry ? activeEntry.characterName : 'Turn Order'}
            </span>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {onPrevTurn && (
              <button
                type="button"
                onClick={onPrevTurn}
                title="Giliran Sebelumnya"
                aria-label="Giliran Sebelumnya"
                className="gba-btn inline-flex items-center justify-center px-2 py-1.5 bg-[#FFFDF9] dark:bg-[#26211D] hover:bg-[#EFE5D6] dark:hover:bg-[#322B26] text-[#231B15] dark:text-[#F3ECE1] cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={onEndTurn}
              disabled={!canEndTurn}
              className={`gba-btn inline-flex items-center justify-center gap-1 px-2.5 py-1.5 font-display text-[11px] font-bold whitespace-nowrap ${
                canEndTurn
                  ? 'bg-[#C62828] hover:bg-[#B71C1C] border-[#991B1B] text-white cursor-pointer'
                  : 'bg-[#E6DAC8] dark:bg-[#2B241F] text-[#6D5848] dark:text-[#A89786] opacity-75 cursor-not-allowed'
              }`}
            >
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              <span>{canEndTurn ? 'End Turn' : 'Wait'}</span>
            </button>
            {onNextTurn && (
              <button
                type="button"
                onClick={onNextTurn}
                title="Giliran Berikutnya"
                aria-label="Giliran Berikutnya"
                className="gba-btn inline-flex items-center justify-center px-2 py-1.5 bg-[#FFFDF9] dark:bg-[#26211D] hover:bg-[#EFE5D6] dark:hover:bg-[#322B26] text-[#231B15] dark:text-[#F3ECE1] cursor-pointer"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-col gap-1.5">
          {entries.map((entry, idx) => {
            const isTurn = idx === turnIndex;
            const isActed = Boolean(entry.hasActed) && !isTurn;
            const hasStatus = isStatusConditionActive(entry.statusCondition);
            const statusMeta = getStatusConditionMeta(entry.statusCondition);
            const hp = parseHpRatio(entry.hpText);
            const isFainted = Boolean(hp && hp.current <= 0);
            const hpColor = hp
              ? hp.pct > 50
                ? 'bg-[#16A34A]'
                : hp.pct > 20
                  ? 'bg-[#D97706]'
                  : 'bg-[#DC2626]'
              : 'bg-[#CBB59D] dark:bg-[#52453B]';

            return (
              <button
                key={entry.id}
                type="button"
                data-turn-card-index={idx}
                disabled={!canReorderOrJump}
                onClick={() => canReorderOrJump && onSelectTurn?.(idx)}
                className={`w-full text-left rounded-lg border p-2 flex items-center gap-2.5 transition-colors ${
                  canReorderOrJump ? 'cursor-pointer' : 'cursor-default'
                } ${
                  isTurn
                    ? 'bg-[#FEF9E7] dark:bg-amber-950/35 border-[#D97706] dark:border-amber-500 ring-1 ring-[#D97706]/50 dark:ring-amber-500/40'
                    : isActed
                      ? 'bg-[#F5EFE2] dark:bg-[#191512] border-[#D5C2AE] dark:border-[#362D27] opacity-80'
                      : 'bg-[#FFFDF9] dark:bg-[#1E1A17] border-[#D5C2AE] dark:border-[#3E342D] hover:border-[#B45309] dark:hover:border-amber-600'
                }`}
              >
                <div className="relative w-11 h-11 rounded-lg overflow-hidden border border-[#CBB59D] dark:border-[#453A32] bg-[#F7F1E4] dark:bg-[#26211D] shrink-0">
                  <CombatantPortrait entry={entry} isFainted={isFainted} />
                </div>

                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {entry.visibility === 'hidden' && (
                      <Lock className="w-3 h-3 text-[#6B21A8] dark:text-purple-400 shrink-0" />
                    )}
                    <span className="font-display text-xs font-bold text-[#231B15] dark:text-[#F3ECE1] break-words">
                      {entry.characterName}
                    </span>
                    {isTurn && (
                      <span className="font-mono text-[9px] font-bold px-1 py-0.5 rounded bg-[#C62828] text-white leading-none">
                        TURN
                      </span>
                    )}
                    {isActed && (
                      <span className="font-mono text-[9px] font-bold px-1 py-0.5 rounded bg-[#E6DAC8] dark:bg-[#322B26] text-[#4B3B2E] dark:text-[#CFC1B2] leading-none">
                        DONE
                      </span>
                    )}
                    {hasStatus && (
                      <span
                        className={`px-1 py-0.5 rounded border font-mono text-[9px] font-bold leading-none ${statusMeta.badgeBg} ${statusMeta.badgeText} ${statusMeta.badgeBorder}`}
                      >
                        {statusMeta.shortCode}
                      </span>
                    )}
                  </div>

                  {hp && (
                    <div className="flex items-center gap-2">
                      <div className="flex-1 h-1.5 rounded-full bg-[#E7DAC9] dark:bg-[#3A312A] overflow-hidden">
                        <div
                          className={`h-full ${hpColor}`}
                          style={{ width: `${hp.pct}%` }}
                        />
                      </div>
                      <span className="font-mono tabular-nums text-[10px] text-[#4B3B2E] dark:text-[#CFC1B2] shrink-0">
                        {hp.current}/{hp.max}
                      </span>
                    </div>
                  )}
                </div>

                <span
                  className={`px-1.5 py-1 rounded border font-mono tabular-nums text-xs font-bold shrink-0 ${
                    isTurn
                      ? 'bg-[#FEF3C7] dark:bg-amber-950/70 border-[#D97706] dark:border-amber-600 text-[#92400E] dark:text-amber-300'
                      : 'bg-[#F7F1E4] dark:bg-[#26211D] border-[#D5C2AE] dark:border-[#453A32] text-[#231B15] dark:text-[#F3ECE1]'
                  }`}
                >
                  {entry.initiative}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  // Floating HUD strip (Owlbear canvas overlay) with clean square portraits
  return (
    <div className="inline-flex items-stretch gap-1.5 w-full max-w-full select-none bg-[#FFFDF9]/95 dark:bg-[#1E1A17]/95 border border-[#CBB59D] dark:border-[#3E342D] rounded-lg p-1.5 shadow-lg">
      {/* Left Control Rail */}
      <div className="flex flex-col justify-between gap-1 shrink-0 py-0.5">
        <div className="flex flex-col gap-1">
          {onToggleCollapse ? (
            <button
              type="button"
              onClick={onToggleCollapse}
              title="Ciutkan Initiative Strip"
              aria-label="Ciutkan Initiative Strip"
              className="gba-btn w-6 h-7 bg-[#C62828] hover:bg-[#B71C1C] border-[#991B1B] flex items-center justify-center text-white cursor-pointer"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
          ) : (
            <div className="w-6 h-7 rounded bg-[#F7F1E4] dark:bg-[#26211D] border border-[#CBB59D] dark:border-[#453A32] flex items-center justify-center">
              <span className="font-mono text-[8px] font-bold text-[#92400E] dark:text-amber-300">
                INIT
              </span>
            </div>
          )}

          <div
            title={`Round ${round}`}
            className="w-6 py-0.5 rounded bg-[#F7F1E4] dark:bg-[#26211D] border border-[#D5C2AE] dark:border-[#453A32] flex items-center justify-center"
          >
            <span className="font-mono tabular-nums text-[9px] font-bold text-[#92400E] dark:text-amber-300">
              R{formattedRound}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-0.5">
          {onTogglePlacement && (
            <button
              type="button"
              onClick={onTogglePlacement}
              title={
                placement === 'right-of-tabs'
                  ? 'Pindah HUD ke bawah tab'
                  : 'Pindah HUD ke kanan tab'
              }
              aria-label="Ganti posisi Initiative HUD"
              className="hidden sm:flex w-5 h-5 rounded bg-[#F7F1E4] dark:bg-[#26211D] hover:bg-[#EFE5D6] dark:hover:bg-[#322B26] border border-[#CBB59D] dark:border-[#453A32] items-center justify-center text-[#4B3B2E] dark:text-[#CFC1B2] hover:text-[#231B15] dark:hover:text-[#F3ECE1] cursor-pointer"
            >
              <ArrowLeftRight className="w-2.5 h-2.5" />
            </button>
          )}
          {onCloseHud && (
            <button
              type="button"
              onClick={onCloseHud}
              title="Sembunyikan HUD"
              aria-label="Sembunyikan HUD"
              className="w-5 h-5 rounded bg-[#F7F1E4] dark:bg-[#26211D] hover:bg-rose-100 dark:hover:bg-rose-950/60 border border-[#CBB59D] dark:border-[#453A32] flex items-center justify-center text-[#4B3B2E] dark:text-[#CFC1B2] hover:text-[#B91C1C] dark:hover:text-red-400 cursor-pointer"
            >
              <X className="w-2.5 h-2.5" />
            </button>
          )}
        </div>
      </div>

      {/* Scrollable Square Portrait Cards */}
      <div
        ref={scrollRef}
        className="flex-1 min-w-0 flex items-stretch gap-1.5 overflow-x-auto no-scrollbar px-0.5 py-0.5"
      >
        {entries.map((entry, idx) => {
          const isTurn = idx === turnIndex;
          const isActed = Boolean(entry.hasActed) && !isTurn;
          const hasStatus = isStatusConditionActive(entry.statusCondition);
          const statusMeta = getStatusConditionMeta(entry.statusCondition);
          const hp = parseHpRatio(entry.hpText);
          const isFainted = Boolean(hp && hp.current <= 0);
          const hpColor = hp
            ? hp.pct > 50
              ? 'bg-[#16A34A]'
              : hp.pct > 20
                ? 'bg-[#D97706]'
                : 'bg-[#DC2626]'
            : entry.isNpc
              ? 'bg-[#8C7664]'
              : 'bg-[#0284C7]';

          return (
            <button
              key={entry.id}
              type="button"
              data-turn-card-index={idx}
              disabled={!canReorderOrJump}
              onClick={() => canReorderOrJump && onSelectTurn?.(idx)}
              title={`${entry.characterName} (${entry.playerName}) · Init ${entry.initiative}${
                entry.hpText ? ` · HP ${entry.hpText}` : ''
              }${entry.ac !== undefined ? ` · AC ${entry.ac}` : ''}${
                hasStatus ? ` · ${statusMeta.label}` : ''
              }${isActed ? ' · DONE' : ''}`}
              className={`group shrink-0 w-[62px] sm:w-[70px] rounded-lg border p-1 flex flex-col items-center gap-1 transition-all text-center ${
                canReorderOrJump ? 'cursor-pointer' : 'cursor-default'
              } ${
                isTurn
                  ? 'bg-[#FEF9E7] dark:bg-amber-950/40 border-[#C62828] dark:border-red-500 ring-1 ring-[#C62828]/40 dark:ring-red-500/40 shadow-sm'
                  : isActed
                    ? 'bg-[#F5EFE2] dark:bg-[#191512] border-[#CBB59D] dark:border-[#362D27] opacity-75 hover:opacity-100'
                    : 'bg-[#FFFDF9] dark:bg-[#26211D] border-[#D5C2AE] dark:border-[#453A32] hover:border-[#B45309] dark:hover:border-amber-500'
              }`}
            >
              {/* Clean Square Portrait */}
              <div className="relative w-10 h-10 sm:w-11 sm:h-11 rounded-md overflow-hidden border border-[#CBB59D] dark:border-[#453A32] bg-[#F7F1E4] dark:bg-[#1E1A17] shrink-0">
                <div className={`w-full h-full ${isActed ? 'opacity-65' : ''}`}>
                  <CombatantPortrait entry={entry} isFainted={isFainted} compact />
                </div>

                {entry.visibility === 'hidden' && (
                  <div className="absolute top-0.5 left-0.5 rounded bg-[#F5F0FA]/95 dark:bg-[#241B30]/95 border border-[#7E22CE] dark:border-purple-500 p-[1px]">
                    <Lock className="w-2 h-2 text-[#6B21A8] dark:text-purple-300" />
                  </div>
                )}

                {hasStatus && (
                  <div
                    className={`absolute top-0.5 right-0.5 rounded px-1 py-[1px] font-mono text-[7px] font-bold leading-none border border-[#231B15]/30 ${statusMeta.solidBg} ${statusMeta.solidText}`}
                  >
                    {statusMeta.shortCode}
                  </div>
                )}

                {isActed && (
                  <div className="absolute inset-x-0 bottom-1 bg-[#231B15]/80 py-[1px] text-center">
                    <span className="font-mono text-[7px] font-bold tracking-wider text-[#FFFDF9] block leading-none">
                      DONE
                    </span>
                  </div>
                )}

                {/* Bottom HP Track */}
                <div className="absolute inset-x-0 bottom-0 h-1 bg-[#E7DAC9] dark:bg-[#3A312A]">
                  <div
                    className={`h-full ${hpColor} transition-all duration-150`}
                    style={{ width: `${hp ? hp.pct : 100}%` }}
                  />
                </div>
              </div>

              {/* Clean Non-Clipped Init + Name */}
              <div className="w-full min-w-0 flex flex-col items-center leading-tight">
                <span
                  className={`font-mono tabular-nums text-[9px] font-bold leading-none ${
                    isTurn ? 'text-[#C62828] dark:text-red-400' : 'text-[#6D5848] dark:text-[#A89786]'
                  }`}
                >
                  #{entry.initiative}
                </span>
                <span className="mt-0.5 w-full truncate text-[10px] font-semibold text-[#231B15] dark:text-[#F3ECE1]">
                  {entry.characterName}
                </span>
              </div>
            </button>
          );
        })}
      </div>

      {/* Right Action Block */}
      <div className="shrink-0 flex flex-col justify-between items-stretch gap-1 pl-1.5 border-l border-[#D5C2AE] dark:border-[#3E342D] py-0.5 w-[88px] sm:w-[104px]">
        <div className="bg-[#F7F1E4] dark:bg-[#26211D] border border-[#D5C2AE] dark:border-[#453A32] rounded px-1.5 py-1">
          <div className="font-mono tabular-nums text-[8px] sm:text-[9px] font-bold uppercase text-[#92400E] dark:text-amber-300 leading-tight truncate">
            {isOwnerOfActive ? 'Giliranmu' : `T${turnIndex + 1}/${entries.length}`}
          </div>
          <div className="text-[10px] sm:text-[11px] font-bold text-[#231B15] dark:text-[#F3ECE1] truncate leading-tight mt-0.5">
            {activeEntry?.characterName}
          </div>
        </div>

        <button
          type="button"
          onClick={onEndTurn}
          disabled={!canEndTurn}
          title={
            canEndTurn
              ? 'Tandai selesai & lanjut ke giliran berikutnya'
              : `Menunggu ${activeEntry?.playerName || 'player lain'} menyelesaikan giliran`
          }
          className={`gba-btn inline-flex items-center justify-center gap-1 px-2 py-1.5 font-display text-[10px] sm:text-[11px] font-bold whitespace-nowrap shrink-0 transition-colors ${
            canEndTurn
              ? 'bg-[#C62828] hover:bg-[#B71C1C] border-[#991B1B] text-white cursor-pointer'
              : 'bg-[#E6DAC8] dark:bg-[#2B241F] text-[#6D5848] dark:text-[#A89786] opacity-75 cursor-not-allowed'
          }`}
        >
          <CheckCircle2 className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" />
          <span>{canEndTurn ? 'End Turn' : 'Wait'}</span>
        </button>
      </div>
    </div>
  );
}
