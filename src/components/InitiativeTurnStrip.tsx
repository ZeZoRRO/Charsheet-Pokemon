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
}: {
  entry: InitiativeEntry;
  isFainted: boolean;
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
    <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-b from-[#233142] to-[#111821] px-1">
      {entry.characterId === 'trainer' ? (
        <User className="w-6 h-6 text-[#F6C445]" />
      ) : (
        <PokeballIcon
          variant={isFainted ? 'fainted' : 'poke'}
          className="w-6 h-6"
        />
      )}
      <span className="mt-1 font-display text-[10px] font-bold text-slate-200 tracking-wider">
        {initials || '?'}
      </span>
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
  }, [turnIndex, entries.length]);

  useEffect(() => {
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
  }, [entries.length]);

  if (entries.length === 0) {
    if (!floating) return null;
    return (
      <div className="inline-flex items-center gap-1.5 max-w-full bg-[#141A21]/95 border-2 border-[#090D12] px-2 py-1 shadow-xl">
        <span className="font-mono tabular-nums text-[10px] font-bold text-[#F6C445] uppercase shrink-0">
          R{formattedRound}
        </span>
        <span className="text-[11px] sm:text-xs text-slate-300 truncate min-w-0">
          {collapsed ? 'Idle' : 'Menunggu roll Initiative...'}
        </span>
        {onCloseHud && (
          <button
            type="button"
            onClick={onCloseHud}
            title="Tutup Initiative HUD"
            aria-label="Tutup Initiative HUD"
            className="p-0.5 text-slate-400 hover:text-white cursor-pointer shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
    );
  }

  if (collapsed) {
    return (
      <div className="inline-flex items-center gap-1 sm:gap-1.5 h-[42px] sm:h-[44px] max-w-full min-w-0 bg-[#141A21]/95 border-2 border-[#090D12] px-1.5 py-1 sm:px-2 shadow-2xl">
        {onToggleCollapse && (
          <button
            type="button"
            onClick={onToggleCollapse}
            title="Perluas Initiative Strip"
            aria-label="Perluas Initiative Strip"
            className="gba-btn inline-flex items-center justify-center w-6 h-6 bg-[#B45309] hover:bg-[#D97706] text-white cursor-pointer shrink-0"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        )}
        <span className="font-mono tabular-nums text-[10px] font-bold bg-[#F6C445] text-[#090D12] px-1 py-0.5 border border-[#090D12] shrink-0 leading-none">
          R{formattedRound}
        </span>
        {activeEntry && (
          <span className="hidden min-[142px]:inline text-[11px] sm:text-xs font-semibold text-white truncate min-w-0 flex-1">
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
          className="gba-btn inline-flex items-center gap-1 px-1.5 sm:px-2 py-1 text-[10px] font-display font-bold uppercase bg-[#D62839] hover:bg-[#E63946] disabled:opacity-45 disabled:cursor-not-allowed text-white cursor-pointer whitespace-nowrap shrink-0 leading-none"
        >
          <CheckCircle2 className="w-3 h-3" />
          <span>End</span>
        </button>
      </div>
    );
  }

  return (
    <div
      className={
        floating
          ? 'inline-flex items-stretch gap-1 sm:gap-1.5 w-full max-w-full select-none'
          : 'flex items-stretch gap-1.5 sm:gap-2 w-full bg-[#10161D]/90 border border-[#253241] rounded-lg p-1.5 sm:p-2'
      }
    >
      {/* Left Slanted Control Rail */}
      <div className="flex flex-col justify-between gap-1 shrink-0 py-0.5">
        <div className="flex flex-col gap-1">
          {onToggleCollapse ? (
            <button
              type="button"
              onClick={onToggleCollapse}
              title="Ciutkan Initiative Strip"
              aria-label="Ciutkan Initiative Strip"
              className={`-skew-x-10 bg-[#B45309] hover:bg-[#D97706] border-2 border-[#090D12] shadow-[inset_1px_1px_0_rgba(255,255,255,0.28)] flex items-center justify-center text-white cursor-pointer ${
                floating ? 'w-6 h-7 sm:h-8' : 'w-6 h-8 sm:w-7 sm:h-11'
              }`}
            >
              <ChevronLeft className="w-3.5 h-3.5 sm:w-4 sm:h-4 skew-x-10" />
            </button>
          ) : (
            <div className="w-6 h-7 sm:w-7 sm:h-9 -skew-x-10 bg-[#243242] border-2 border-[#090D12] flex items-center justify-center">
              <span className="skew-x-10 font-mono text-[8px] sm:text-[9px] font-bold text-[#F6C445]">
                INIT
              </span>
            </div>
          )}

          <div
            title={`Round ${round}`}
            className={`-skew-x-10 bg-[#1B2531] border-2 border-[#090D12] flex items-center justify-center ${
              floating ? 'w-6 py-0.5' : 'w-6 py-0.5 sm:w-7 sm:py-1'
            }`}
          >
            <span className="skew-x-10 font-mono tabular-nums text-[9px] font-bold text-[#F6C445]">
              R{formattedRound}
            </span>
          </div>
        </div>

        {/* Optional Floating HUD Controls (Placement & Close) */}
        {floating && (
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
                className="hidden sm:flex w-5 h-5 bg-[#18212C]/95 hover:bg-[#263547] border border-[#090D12] items-center justify-center text-slate-300 hover:text-white cursor-pointer"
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
                className="w-5 h-5 bg-[#18212C]/95 hover:bg-[#5E1A22] border border-[#090D12] flex items-center justify-center text-slate-300 hover:text-white cursor-pointer"
              >
                <X className="w-2.5 h-2.5" />
              </button>
            )}
          </div>
        )}
      </div>

      {/* Horizontal Slanted Portrait Strip */}
      <div
        ref={scrollRef}
        className="flex-1 min-w-0 flex items-center gap-1 sm:gap-1.5 overflow-x-auto no-scrollbar px-1 sm:px-1.5 py-1"
      >
        {entries.map((entry, idx) => {
          const isTurn = idx === turnIndex;
          const isActed = Boolean(entry.hasActed);
          const hasStatus = isStatusConditionActive(entry.statusCondition);
          const statusMeta = getStatusConditionMeta(entry.statusCondition);
          const hp = parseHpRatio(entry.hpText);
          const isFainted = Boolean(hp && hp.current <= 0);
          const hpColor = hp
            ? hp.pct > 50
              ? 'bg-[#38D46A]'
              : hp.pct > 20
                ? 'bg-[#F8B828]'
                : 'bg-[#F04848]'
            : entry.isNpc
              ? 'bg-[#64748B]'
              : 'bg-[#3B82F6]';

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
              className={`group relative shrink-0 -skew-x-10 overflow-hidden border-2 transition-all text-left ${
                floating
                  ? 'w-[48px] h-[72px] sm:w-[56px] sm:h-[80px]'
                  : 'w-[58px] h-[86px] sm:w-[74px] sm:h-[104px]'
              } ${canReorderOrJump ? 'cursor-pointer' : 'cursor-default'} ${
                isTurn
                  ? 'border-[#F6C445] ring-1 ring-[#F6C445]/75 shadow-[0_0_12px_rgba(246,196,69,0.32)] -translate-y-0.5 z-10'
                  : isActed
                    ? 'border-[#5A3E24] opacity-80 hover:opacity-100'
                    : 'border-[#8D5524] hover:border-[#D99B52]'
              }`}
            >
              {/* Counter-skewed portrait & overlay layer */}
              <div className="absolute inset-0 -left-2 -right-2 skew-x-10">
                <div className={`w-full h-full ${isActed && !isTurn ? 'opacity-65' : ''}`}>
                  <CombatantPortrait entry={entry} isFainted={isFainted} />
                </div>
              </div>

              {/* Active Turn Top-Right Crimson Ribbon */}
              {isTurn && (
                <div
                  aria-hidden="true"
                  className="absolute top-0 right-0 w-0 h-0 border-t-[12px] sm:border-t-[15px] border-t-[#E63946] border-l-[12px] sm:border-l-[15px] border-l-transparent z-20"
                />
              )}

              {/* Hidden GM Lock Indicator */}
              {entry.visibility === 'hidden' && (
                <div className="absolute top-1 left-1 z-20 skew-x-10 bg-[#2A1D3D]/90 border border-[#090D12] p-0.5">
                  <Lock className="w-2.5 h-2.5 text-[#C084FC]" />
                </div>
              )}

              {/* Active Status Condition Micro-Badge */}
              {hasStatus && (
                <div
                  className={`absolute z-20 skew-x-10 px-1 py-[1px] border border-[#090D12] font-mono text-[7px] sm:text-[8px] font-bold leading-none shadow-sm ${
                    isActed && !isTurn
                      ? 'top-5 sm:top-6 left-1'
                      : entry.visibility === 'hidden'
                        ? 'top-1 left-6'
                        : 'top-1 left-1'
                  } ${statusMeta.solidBg} ${statusMeta.solidText}`}
                >
                  {statusMeta.shortCode}
                </div>
              )}

              {/* DONE Banner across top */}
              {isActed && !isTurn && (
                <div className="absolute top-1 sm:top-1.5 inset-x-0 z-20 bg-[#090D12]/90 py-0.5 text-center border-y border-[#334155]/70">
                  <span className="block skew-x-10 font-mono text-[8px] sm:text-[9px] font-bold tracking-wider sm:tracking-widest text-slate-100">
                    DONE
                  </span>
                </div>
              )}

              {/* Bottom Scrim + Initiative Badge + Name */}
              <div className="absolute inset-x-0 bottom-1 sm:bottom-1.5 z-10 bg-gradient-to-t from-[#090D12] via-[#090D12]/80 to-transparent pt-3 sm:pt-5 pb-0.5 sm:pb-1 px-1 sm:px-1.5">
                <div className="skew-x-10 flex items-center justify-between gap-0.5 sm:gap-1">
                  <span
                    className={`inline-flex items-center px-1 py-[1px] sm:py-0.5 font-mono tabular-nums text-[8px] sm:text-[9px] font-bold leading-none border border-[#090D12] ${
                      isTurn
                        ? 'bg-[#F6C445] text-[#090D12]'
                        : 'bg-[#1D6B3B] text-white'
                    }`}
                  >
                    ▲{entry.initiative}
                  </span>
                  {isTurn && !floating && (
                    <span className="hidden sm:inline font-mono text-[8px] font-bold text-[#F6C445] uppercase tracking-tight">
                      TURN
                    </span>
                  )}
                </div>
                <div className="skew-x-10 mt-0.5 text-[9px] sm:text-[10px] font-semibold text-white truncate drop-shadow-[0_1px_1px_#000]">
                  {entry.characterName}
                </div>
              </div>

              {/* Bottom HP / Status Track */}
              <div className="absolute inset-x-0 bottom-0 h-1 sm:h-1.5 bg-[#0B1016] border-t border-[#090D12] z-20">
                <div
                  className={`h-full ${hpColor} transition-all duration-150`}
                  style={{ width: `${hp ? hp.pct : 100}%` }}
                />
              </div>
            </button>
          );
        })}
      </div>

      {/* Right Action Block: Active Turn Status + End Turn Button */}
      <div
        className={`shrink-0 flex flex-col justify-between items-stretch gap-1 pl-1.5 border-l border-[#233142]/70 py-0.5 ${
          floating ? 'w-[86px] sm:w-[106px]' : 'w-[96px] sm:w-[132px]'
        }`}
      >
        <div className="bg-[#141C25]/95 border border-[#253241] rounded px-1.5 py-0.5 sm:px-2 sm:py-1">
          <div className="font-mono tabular-nums text-[8px] sm:text-[9px] uppercase text-[#F6C445] leading-tight truncate">
            {isOwnerOfActive ? 'Giliranmu' : `T${turnIndex + 1}/${entries.length}`}
          </div>
          <div className="text-[10px] sm:text-[11px] font-bold text-white truncate leading-tight mt-0.5">
            {activeEntry?.characterName}
          </div>
        </div>

        <div className="flex items-center gap-1">
          {!floating && onPrevTurn && (
            <button
              type="button"
              onClick={onPrevTurn}
              title="Giliran Sebelumnya"
              aria-label="Giliran Sebelumnya"
              className="gba-btn hidden sm:inline-flex px-1.5 py-2 bg-[#18222D] hover:bg-[#243242] text-slate-200 cursor-pointer"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={onEndTurn}
            disabled={!canEndTurn}
            title={
              canEndTurn
                ? 'Tandai selesai & lanjut ke giliran berikutnya'
                : `Menunggu ${activeEntry?.playerName || 'player lain'} menyelesaikan giliran`
            }
            className={`gba-btn flex-1 inline-flex items-center justify-center gap-1 px-1.5 py-1.5 sm:px-2.5 sm:py-2 font-display text-[10px] sm:text-[11px] font-bold whitespace-nowrap shrink-0 transition-colors ${
              canEndTurn
                ? 'bg-[#D62839] hover:bg-[#E63946] text-white cursor-pointer'
                : 'bg-[#1A232E] text-slate-400 opacity-70 cursor-not-allowed'
            }`}
          >
            <CheckCircle2 className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" />
            {canEndTurn ? (
              <>
                <span className="sm:hidden">End</span>
                <span className="hidden sm:inline">End Turn</span>
              </>
            ) : (
              <span>Wait</span>
            )}
          </button>
          {!floating && onNextTurn && (
            <button
              type="button"
              onClick={onNextTurn}
              title="Lewati tanpa tanda DONE"
              aria-label="Giliran Berikutnya"
              className="gba-btn hidden sm:inline-flex px-1.5 py-2 bg-[#18222D] hover:bg-[#243242] text-slate-200 cursor-pointer"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
