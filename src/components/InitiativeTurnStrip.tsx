import {
  ArrowLeftRight,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  GripHorizontal,
  GripVertical,
  Lock,
  RotateCcw,
  Shield,
  User,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { DeployedPokemonSummary, InitiativeEntry } from '../types/pokemon5e';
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
  spotlightOnly?: boolean;
  collapsed?: boolean;
  placement?: HudPlacement;
  onToggleCollapse?: () => void;
  onEndTurn: () => void;
  onSelectTurn?: (index: number) => void;
  onPrevTurn?: () => void;
  onNextTurn?: () => void;
  onTogglePlacement?: () => void;
  onMoveHud?: (deltaX: number, deltaY: number) => void;
  onResetHudPosition?: () => void;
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

function DeployedPokemonMiniAvatar({
  mon,
  sizeClass = 'w-4 h-4 rounded-full',
}: {
  mon: DeployedPokemonSummary;
  sizeClass?: string;
}) {
  const src = mon.avatarUrl?.trim() || getPokemonArtworkUrl(mon.species);
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  useEffect(() => {
    setFailedSrc(null);
  }, [src]);
  const showImage = Boolean(src) && failedSrc !== src;
  const isFainted = mon.hpCurrent <= 0;
  const hasStatus = isStatusConditionActive(mon.statusCondition);
  const statusMeta = getStatusConditionMeta(mon.statusCondition);
  const monTempHp = Math.max(0, Math.floor(mon.tempHp || 0));

  return (
    <span
      title={`${mon.name} (${mon.species}) · HP ${mon.hpCurrent}/${mon.hpMax}${
        monTempHp > 0 ? ` (+${monTempHp} Temp)` : ''
      }${hasStatus ? ` · ${statusMeta.shortCode} (${statusMeta.label})` : ''}`}
      style={hasStatus ? { borderColor: statusMeta.hex } : undefined}
      className={`relative inline-flex items-center justify-center ${sizeClass} overflow-hidden border bg-[#FFFDF9] dark:bg-[#26211D] shrink-0 shadow-xs ${
        hasStatus
          ? 'border-[1.5px]'
          : 'border-[#CBB59D] dark:border-[#4A3E36]'
      }`}
    >
      {showImage && src ? (
        <img
          src={src}
          alt={mon.name}
          referrerPolicy="no-referrer"
          onError={() => setFailedSrc(src)}
          className={`w-full h-full object-cover object-top select-none ${
            isFainted ? 'grayscale opacity-50' : ''
          }`}
        />
      ) : (
        <PokeballIcon
          variant={isFainted ? 'fainted' : 'poke'}
          className="w-2.5 h-2.5"
        />
      )}
    </span>
  );
}

type FloatingSlotRole = 'prev' | 'active' | 'next' | 'queue';

interface FloatingPortraitSlot {
  entry: InitiativeEntry;
  index: number;
  role: FloatingSlotRole;
}

function buildFloatingPortraitSlots(
  entries: InitiativeEntry[],
  turnIndex: number,
  browseOffset: number
): FloatingPortraitSlot[] {
  const n = entries.length;
  if (n === 0) return [];
  if (n === 1) {
    return [{ entry: entries[0], index: 0, role: 'active' }];
  }
  if (n === 2) {
    const activeIdx = Math.max(0, Math.min(turnIndex, 1));
    const otherIdx = (activeIdx + 1) % 2;
    const otherHasActed = Boolean(entries[otherIdx]?.hasActed);
    const showOtherFirst = otherHasActed ? browseOffset % 2 === 0 : browseOffset % 2 !== 0;

    if (showOtherFirst) {
      return [
        { entry: entries[otherIdx], index: otherIdx, role: otherHasActed ? 'prev' : 'next' },
        { entry: entries[activeIdx], index: activeIdx, role: 'active' },
      ];
    }
    return [
      { entry: entries[activeIdx], index: activeIdx, role: 'active' },
      { entry: entries[otherIdx], index: otherIdx, role: otherHasActed ? 'prev' : 'next' },
    ];
  }

  const safeTurnIndex = Math.max(0, Math.min(turnIndex, n - 1));
  const anyHasActed = entries.some((entry) => Boolean(entry.hasActed));

  // Start of every round before anyone has ended turn: begin from the left
  // [TURN (#1), NEXT (#2), clean 3rd (#3)], then center [DONE, TURN, NEXT] afterwards.
  if (safeTurnIndex === 0 && !anyHasActed) {
    const startIdx = (((safeTurnIndex + browseOffset) % n) + n) % n;
    const secondIdx = (startIdx + 1) % n;
    const thirdIdx = (startIdx + 2) % n;

    return [startIdx, secondIdx, thirdIdx].map((idx) => {
      let role: FloatingSlotRole = 'queue';
      if (idx === safeTurnIndex) {
        role = 'active';
      } else if (idx === (safeTurnIndex + 1) % n) {
        role = 'next';
      }
      return {
        entry: entries[idx],
        index: idx,
        role,
      };
    });
  }

  const centerIdx = (((safeTurnIndex + browseOffset) % n) + n) % n;
  const prevIdx = (centerIdx - 1 + n) % n;
  const nextIdx = (centerIdx + 1) % n;
  const isCenteredOnActive = browseOffset === 0;

  return [prevIdx, centerIdx, nextIdx].map((idx, slotPos) => {
    let role: FloatingSlotRole = 'queue';
    if (idx === safeTurnIndex) {
      role = 'active';
    } else if (
      slotPos === 0 &&
      (entries[idx]?.hasActed || (isCenteredOnActive && idx < safeTurnIndex))
    ) {
      role = 'prev';
    } else if (slotPos === 2 && isCenteredOnActive) {
      role = 'next';
    }
    return {
      entry: entries[idx],
      index: idx,
      role,
    };
  });
}

export function InitiativeTurnStrip({
  entries,
  turnIndex,
  round,
  currentPlayerId,
  playerRole = 'PLAYER',
  isObrConnected = false,
  floating = false,
  spotlightOnly = false,
  collapsed = false,
  placement = 'right-of-tabs',
  onToggleCollapse,
  onEndTurn,
  onSelectTurn,
  onPrevTurn,
  onNextTurn,
  onTogglePlacement,
  onMoveHud,
  onResetHudPosition,
  onCloseHud,
}: InitiativeTurnStripProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [browseOffset, setBrowseOffset] = useState(0);
  const [scrubDragPx, setScrubDragPx] = useState(0);
  const [isScrubbing, setIsScrubbing] = useState(false);
  const [hudDragging, setHudDragging] = useState(false);
  const [hudDragDelta, setHudDragDelta] = useState<{ x: number; y: number } | null>(null);
  const suppressClickUntilRef = useRef(0);
  const hudDragCleanupRef = useRef<(() => void) | null>(null);
  const scrubCleanupRef = useRef<(() => void) | null>(null);

  const activeEntry = entries[turnIndex];
  const formattedRound = String(Math.max(1, round)).padStart(2, '0');

  const isOwnerOfActive = Boolean(
    activeEntry &&
      (activeEntry.ownerId === currentPlayerId ||
        activeEntry.ownerId === 'local-player' ||
        !isObrConnected)
  );
  const canControlTurns = playerRole === 'GM' || !isObrConnected;
  const canEndTurn = Boolean(activeEntry && canControlTurns);
  const canReorderOrJump = Boolean(onSelectTurn && canControlTurns);

  useEffect(() => {
    setBrowseOffset(0);
    setScrubDragPx(0);
    setIsScrubbing(false);
  }, [turnIndex, entries.length]);

  useEffect(() => {
    return () => {
      hudDragCleanupRef.current?.();
      scrubCleanupRef.current?.();
    };
  }, []);

  const handleStartHudDrag = (e: React.PointerEvent<HTMLElement>) => {
    if (!floating || !onMoveHud) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();

    const targetEl = e.currentTarget;
    const pointerId = e.pointerId;
    const startClientX = e.clientX;
    const startClientY = e.clientY;

    try {
      targetEl.setPointerCapture(pointerId);
    } catch {
      // Ignore if pointer capture is unsupported
    }

    setHudDragging(true);
    setHudDragDelta({ x: 0, y: 0 });

    const handleMove = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      setHudDragDelta({
        x: ev.clientX - startClientX,
        y: ev.clientY - startClientY,
      });
    };

    const finishDrag = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', finishDrag);
      window.removeEventListener('pointercancel', finishDrag);
      hudDragCleanupRef.current = null;
      setHudDragging(false);
      setHudDragDelta(null);

      try {
        if (targetEl.hasPointerCapture(pointerId)) {
          targetEl.releasePointerCapture(pointerId);
        }
      } catch {
        // Ignore
      }

      const dx = ev.clientX - startClientX;
      const dy = ev.clientY - startClientY;
      if (Math.abs(dx) >= 4 || Math.abs(dy) >= 4) {
        onMoveHud(dx, dy);
      }
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', finishDrag);
    window.addEventListener('pointercancel', finishDrag);
    hudDragCleanupRef.current = () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', finishDrag);
      window.removeEventListener('pointercancel', finishDrag);
    };
  };

  const handleStartPortraitScrub = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((!floating && !spotlightOnly) || entries.length <= 1) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;

    const pointerId = e.pointerId;
    const startX = e.clientX;
    const baseOffset = browseOffset;
    let didDrag = false;
    const stepPx = 44;

    const handleMove = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      const dx = ev.clientX - startX;
      if (!didDrag && Math.abs(dx) > 5) {
        didDrag = true;
        setIsScrubbing(true);
      }
      if (!didDrag) return;

      const stepDelta = Math.trunc(-dx / stepPx);
      setBrowseOffset(baseOffset + stepDelta);
      const remainder = dx + stepDelta * stepPx;
      setScrubDragPx(Math.max(-16, Math.min(16, remainder * 0.45)));
    };

    const handleEnd = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleEnd);
      window.removeEventListener('pointercancel', handleEnd);
      scrubCleanupRef.current = null;
      setIsScrubbing(false);
      setScrubDragPx(0);
      if (didDrag) {
        suppressClickUntilRef.current = Date.now() + 200;
      }
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleEnd);
    window.addEventListener('pointercancel', handleEnd);
    scrubCleanupRef.current = () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleEnd);
      window.removeEventListener('pointercancel', handleEnd);
    };
  };

  if (entries.length === 0) {
    if (!floating) return null;
    return (
      <div
        className={`inline-flex items-center gap-1.5 max-w-full bg-[#FFFDF9]/95 dark:bg-[#1E1A17]/95 border rounded-lg px-2 py-1 shadow-md ${
          hudDragging
            ? 'border-[#C62828] dark:border-red-400 ring-2 ring-[#C62828]/35'
            : 'border-[#CBB59D] dark:border-[#3E342D]'
        }`}
      >
        {onMoveHud && (
          <button
            type="button"
            onPointerDown={handleStartHudDrag}
            onDoubleClick={onResetHudPosition}
            title="Tahan & geser untuk pindah posisi HUD (klik 2× untuk reset)"
            aria-label="Geser posisi Initiative HUD"
            className="touch-none p-0.5 text-[#8C7664] dark:text-[#8C7B6B] hover:text-[#231B15] dark:hover:text-[#F3ECE1] cursor-grab active:cursor-grabbing shrink-0"
          >
            <GripVertical className="w-3.5 h-3.5" />
          </button>
        )}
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

  if (collapsed && floating) {
    return (
      <div
        onPointerDown={handleStartHudDrag}
        onDoubleClick={onResetHudPosition}
        title={
          onMoveHud
            ? 'Tahan & geser untuk pindah posisi HUD (klik 2× untuk reset)'
            : undefined
        }
        className={`touch-none select-none inline-flex items-center gap-1 sm:gap-1.5 h-[42px] sm:h-[44px] max-w-full min-w-0 bg-[#FFFDF9]/95 dark:bg-[#1E1A17]/95 border rounded-lg px-1.5 py-1 sm:px-2 shadow-lg ${
          onMoveHud ? 'cursor-grab active:cursor-grabbing' : ''
        } ${
          hudDragging
            ? 'border-[#C62828] dark:border-red-400 ring-2 ring-[#C62828]/35'
            : 'border-[#CBB59D] dark:border-[#3E342D]'
        }`}
      >
        {onMoveHud && (
          <span className="inline-flex items-center justify-center w-4 h-6 text-[#8C7664] dark:text-[#8C7B6B] shrink-0">
            <GripVertical className="w-3.5 h-3.5" />
          </span>
        )}
        {onToggleCollapse && (
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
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
          onPointerDown={(e) => e.stopPropagation()}
          onClick={onEndTurn}
          disabled={!canEndTurn}
          title={
            canEndTurn
              ? 'Selesaikan giliran saat ini'
              : 'Hanya DM yang dapat mengakhiri atau memajukan giliran'
          }
          className={`gba-btn inline-flex items-center gap-1 px-1.5 sm:px-2 py-1 text-[10px] font-display font-bold uppercase whitespace-nowrap shrink-0 leading-none ${
            canEndTurn
              ? 'bg-[#C62828] hover:bg-[#B71C1C] border-[#991B1B] text-white cursor-pointer'
              : 'bg-[#E6DAC8] dark:bg-[#2B241F] border-[#CBB59D] dark:border-[#453A32] text-[#6D5848] dark:text-[#A89786] opacity-75 cursor-not-allowed'
          }`}
        >
          {canEndTurn ? (
            <CheckCircle2 className="w-3 h-3" />
          ) : (
            <Lock className="w-3 h-3" />
          )}
          <span>{canEndTurn ? 'End' : 'DM'}</span>
        </button>
      </div>
    );
  }

  const floatingSlots = buildFloatingPortraitSlots(entries, turnIndex, browseOffset);

  const renderThreePortraitWindow = (compactCard = false) => (
    <div
      ref={scrollRef}
      onPointerDown={handleStartPortraitScrub}
      title={
        entries.length > 1
          ? 'Klik & geser horizontal untuk melihat atau memilih giliran'
          : undefined
      }
      className={`flex-1 min-w-0 overflow-hidden px-0.5 py-0.5 touch-none select-none ${
        entries.length > 1
          ? isScrubbing
            ? 'cursor-grabbing'
            : 'cursor-grab'
          : ''
      }`}
    >
      <div
        style={{
          transform: `translate3d(${scrubDragPx}px, 0, 0)`,
          transition: isScrubbing ? 'none' : 'transform 160ms cubic-bezier(0.16, 1, 0.3, 1)',
        }}
        className="flex items-stretch justify-center gap-1.5"
      >
        {floatingSlots.map(({ entry, index: idx, role }) => {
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

          const roleTag = isTurn
            ? 'TURN'
            : isActed || role === 'prev'
              ? 'DONE'
              : role === 'next'
                ? 'NEXT'
                : null;

          const deployedPokemon =
            entry.characterId === 'trainer' ? (entry.deployedPokemon ?? []) : [];
          const hasDeployed = deployedPokemon.length > 0;
          const visibleDeployed = deployedPokemon.slice(0, 2);
          const extraDeployedCount = Math.max(0, deployedPokemon.length - visibleDeployed.length);
          const entryTempHp = Math.max(0, Math.floor(entry.tempHp || 0));
          const deployedTooltip = hasDeployed
            ? ` · Pokémon: ${deployedPokemon
                .map((m) => {
                  const st = isStatusConditionActive(m.statusCondition)
                    ? ` [${getStatusConditionMeta(m.statusCondition).shortCode}]`
                    : '';
                  const mTemp =
                    (m.tempHp ?? 0) > 0 ? ` +${Math.floor(m.tempHp || 0)} Temp` : '';
                  return `${m.name} (${m.hpCurrent}/${m.hpMax}${mTemp}${st})`;
                })
                .join(', ')}`
            : '';

          return (
            <button
              key={`${entry.id}-${idx}`}
              type="button"
              data-turn-card-index={idx}
              disabled={!canReorderOrJump}
              onClick={() => {
                if (Date.now() < suppressClickUntilRef.current) return;
                if (canReorderOrJump) {
                  onSelectTurn?.(idx);
                }
              }}
              title={`${entry.characterName} (${entry.playerName}) · Init ${entry.initiative}${
                entry.hpText ? ` · HP ${entry.hpText}` : ''
              }${entryTempHp > 0 ? ` (+${entryTempHp} Temp)` : ''}${
                entry.ac !== undefined ? ` · AC ${entry.ac}` : ''
              }${hasStatus ? ` · ${statusMeta.label}` : ''}${
                isActed ? ' · DONE' : ''
              }${deployedTooltip}`}
              className={`group shrink-0 ${
                compactCard
                  ? hasDeployed
                    ? 'w-[66px] sm:w-[72px]'
                    : 'w-[60px] sm:w-[66px]'
                  : hasDeployed
                    ? 'w-[74px] sm:w-[82px]'
                    : 'w-[68px] sm:w-[74px]'
              } rounded-lg border p-1 flex flex-col items-center gap-1 transition-all text-center ${
                canReorderOrJump ? 'cursor-pointer' : 'cursor-default'
              } ${
                isTurn
                  ? 'bg-[#FEF9E7] dark:bg-amber-950/40 border-[#C62828] dark:border-red-500 ring-1 ring-[#C62828]/40 dark:ring-red-500/40 shadow-sm'
                  : isActed || role === 'prev'
                    ? 'bg-[#F5EFE2] dark:bg-[#191512] border-[#CBB59D] dark:border-[#362D27] opacity-80 hover:opacity-100'
                    : 'bg-[#FFFDF9] dark:bg-[#26211D] border-[#D5C2AE] dark:border-[#453A32] hover:border-[#B45309] dark:hover:border-amber-500'
              }`}
            >
              {/* Clean Square Portrait (+ Linked Pokémon Mini Stack for Trainers) */}
              <div className="flex items-center justify-center gap-0.5 shrink-0">
                <div
                  className={`relative ${
                    hasDeployed
                      ? 'w-9 h-9 sm:w-10 sm:h-10'
                      : 'w-10 h-10 sm:w-11 sm:h-11'
                  } rounded-md overflow-hidden border border-[#CBB59D] dark:border-[#453A32] bg-[#F7F1E4] dark:bg-[#1E1A17] shrink-0`}
                >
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

                  {roleTag && (
                    <div
                      className={`absolute inset-x-0 bottom-1 py-[1px] text-center ${
                        roleTag === 'TURN'
                          ? 'bg-[#C62828]/90'
                          : roleTag === 'DONE'
                            ? 'bg-[#231B15]/80'
                            : 'bg-[#92400E]/85'
                      }`}
                    >
                      <span className="font-mono text-[7px] font-bold tracking-wider text-[#FFFDF9] block leading-none">
                        {roleTag}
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

                {hasDeployed && (
                  <div className="flex flex-col items-center justify-center -space-y-0.5 shrink-0">
                    {visibleDeployed.map((mon) => (
                      <DeployedPokemonMiniAvatar
                        key={mon.id}
                        mon={mon}
                        sizeClass="w-4 h-4 rounded-full"
                      />
                    ))}
                    {extraDeployedCount > 0 && (
                      <span className="font-mono text-[8px] font-bold leading-none px-1 py-[1px] rounded-full bg-[#EFE5D6] dark:bg-[#322B26] border border-[#CBB59D] dark:border-[#4A3E36] text-[#4B3B2E] dark:text-[#CFC1B2]">
                        +{extraDeployedCount}
                      </span>
                    )}
                  </div>
                )}
              </div>

              {/* Clean Non-Clipped Init + Temp HP + Name */}
              <div className="w-full min-w-0 flex flex-col items-center leading-tight">
                <div className="flex items-center justify-center gap-1 leading-none">
                  <span
                    className={`font-mono tabular-nums text-[9px] font-bold leading-none ${
                      isTurn ? 'text-[#C62828] dark:text-red-400' : 'text-[#6D5848] dark:text-[#A89786]'
                    }`}
                  >
                    #{entry.initiative}
                  </span>
                  {entryTempHp > 0 && (
                    <span className="inline-flex items-center gap-[1px] font-mono tabular-nums text-[8px] font-bold text-sky-700 dark:text-sky-300 leading-none">
                      <Shield className="w-2 h-2 shrink-0" />
                      +{entryTempHp}
                    </span>
                  )}
                </div>
                <span className="mt-0.5 w-full truncate text-[10px] font-semibold text-[#231B15] dark:text-[#F3ECE1]">
                  {entry.characterName}
                </span>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );

  // Inline 3-Portrait Spotlight for Initiative Tab (persists even when HUD is off)
  if (!floating && spotlightOnly) {
    return (
      <section className="gba-panel p-2.5 space-y-2 select-none">
        <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-[#E6DAC8] dark:border-[#3E342D]">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="font-mono tabular-nums text-[10px] font-bold bg-[#F7F1E4] dark:bg-[#26211D] text-[#92400E] dark:text-amber-300 px-1.5 py-0.5 rounded border border-[#CBB59D] dark:border-[#453A32] shrink-0">
              R{formattedRound}
            </span>
            <span className="font-display text-xs font-bold text-[#231B15] dark:text-[#F3ECE1] truncate">
              Sorotan 3 Giliran
            </span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {entries.length > 1 && (
              <span className="font-mono text-[9px] text-[#6D5848] dark:text-[#A89786] hidden min-[340px]:inline">
                Geser ↔
              </span>
            )}
            {browseOffset !== 0 && (
              <button
                type="button"
                onClick={() => {
                  setBrowseOffset(0);
                  setScrubDragPx(0);
                }}
                title="Kembali ke giliran aktif"
                aria-label="Kembali ke giliran aktif"
                className="gba-btn inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-mono bg-[#FFFDF9] dark:bg-[#26211D] text-[#B45309] dark:text-amber-300 cursor-pointer"
              >
                <RotateCcw className="w-2.5 h-2.5" />
                <span>Fokus</span>
              </button>
            )}
          </div>
        </div>

        <div className="flex items-stretch gap-2 min-w-0">
          {renderThreePortraitWindow(true)}

          <div className="shrink-0 w-[92px] flex flex-col justify-between gap-1 pl-2 border-l border-[#D5C2AE] dark:border-[#3E342D]">
            <div className="bg-[#F7F1E4] dark:bg-[#26211D] border border-[#D5C2AE] dark:border-[#453A32] rounded px-1.5 py-1">
              <div className="font-mono tabular-nums text-[9px] font-bold uppercase text-[#92400E] dark:text-amber-300 leading-tight truncate">
                {isOwnerOfActive ? 'Giliranmu' : `T${turnIndex + 1}/${entries.length}`}
              </div>
              <div className="text-[11px] font-bold text-[#231B15] dark:text-[#F3ECE1] truncate leading-tight mt-0.5">
                {activeEntry?.characterName}
              </div>
            </div>

            <div className="flex items-center gap-1">
              {onPrevTurn && canControlTurns && (
                <button
                  type="button"
                  onClick={onPrevTurn}
                  title="Giliran Sebelumnya"
                  aria-label="Giliran Sebelumnya"
                  className="gba-btn w-6 h-7 inline-flex items-center justify-center bg-[#FFFDF9] dark:bg-[#26211D] hover:bg-[#EFE5D6] dark:hover:bg-[#322B26] text-[#231B15] dark:text-[#F3ECE1] cursor-pointer shrink-0"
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
                    ? 'Selesaikan giliran & lanjut'
                    : 'Hanya DM yang dapat mengakhiri atau memajukan giliran'
                }
                className={`gba-btn flex-1 h-7 inline-flex items-center justify-center gap-1 px-1.5 font-display text-[10px] font-bold whitespace-nowrap ${
                  canEndTurn
                    ? 'bg-[#C62828] hover:bg-[#B71C1C] border-[#991B1B] text-white cursor-pointer'
                    : 'bg-[#E6DAC8] dark:bg-[#2B241F] text-[#6D5848] dark:text-[#A89786] opacity-75 cursor-not-allowed'
                }`}
              >
                {canEndTurn ? (
                  <CheckCircle2 className="w-3 h-3 shrink-0" />
                ) : (
                  <Lock className="w-3 h-3 shrink-0" />
                )}
                <span>{canEndTurn ? 'End' : 'Tunggu DM'}</span>
              </button>
              {onNextTurn && canControlTurns && (
                <button
                  type="button"
                  onClick={onNextTurn}
                  title="Giliran Berikutnya"
                  aria-label="Giliran Berikutnya"
                  className="gba-btn w-6 h-7 inline-flex items-center justify-center bg-[#FFFDF9] dark:bg-[#26211D] hover:bg-[#EFE5D6] dark:hover:bg-[#322B26] text-[#231B15] dark:text-[#F3ECE1] cursor-pointer shrink-0"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        </div>
      </section>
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
            {onPrevTurn && canControlTurns && (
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
              title={
                canEndTurn
                  ? 'Selesaikan giliran & lanjut'
                  : 'Hanya DM yang dapat mengakhiri atau memajukan giliran'
              }
              className={`gba-btn inline-flex items-center justify-center gap-1 px-2.5 py-1.5 font-display text-[11px] font-bold whitespace-nowrap ${
                canEndTurn
                  ? 'bg-[#C62828] hover:bg-[#B71C1C] border-[#991B1B] text-white cursor-pointer'
                  : 'bg-[#E6DAC8] dark:bg-[#2B241F] text-[#6D5848] dark:text-[#A89786] opacity-75 cursor-not-allowed'
              }`}
            >
              {canEndTurn ? (
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <Lock className="w-3.5 h-3.5 shrink-0" />
              )}
              <span>{canEndTurn ? 'End Turn' : 'Menunggu DM'}</span>
            </button>
            {onNextTurn && canControlTurns && (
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

                  {(hp || (entry.tempHp ?? 0) > 0) && (
                    <div className="flex items-center gap-2">
                      {hp && (
                        <>
                          <div className="flex-1 h-1.5 rounded-full bg-[#E7DAC9] dark:bg-[#3A312A] overflow-hidden">
                            <div
                              className={`h-full ${hpColor}`}
                              style={{ width: `${hp.pct}%` }}
                            />
                          </div>
                          <span className="font-mono tabular-nums text-[10px] text-[#4B3B2E] dark:text-[#CFC1B2] shrink-0">
                            {hp.current}/{hp.max}
                          </span>
                        </>
                      )}
                      {(entry.tempHp ?? 0) > 0 && (
                        <span className="inline-flex items-center gap-0.5 px-1 py-[1px] rounded bg-sky-50 dark:bg-sky-950/60 border border-sky-300 dark:border-sky-700/70 font-mono tabular-nums text-[9px] font-bold text-sky-700 dark:text-sky-300 leading-none shrink-0">
                          <Shield className="w-2.5 h-2.5 shrink-0" />
                          +{entry.tempHp}
                        </span>
                      )}
                    </div>
                  )}

                  {entry.characterId === 'trainer' &&
                    entry.deployedPokemon &&
                    entry.deployedPokemon.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1 pt-0.5">
                        {entry.deployedPokemon.map((mon) => {
                          const monHasStatus = isStatusConditionActive(mon.statusCondition);
                          const monStatusMeta = getStatusConditionMeta(mon.statusCondition);
                          const monTempHp = Math.max(0, Math.floor(mon.tempHp || 0));
                          return (
                            <span
                              key={mon.id}
                              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#F7F1E4] dark:bg-[#26211D] border border-[#D5C2AE] dark:border-[#3E342D] text-[10px]"
                            >
                              <DeployedPokemonMiniAvatar
                                mon={mon}
                                sizeClass="w-4 h-4 rounded-sm"
                              />
                              <span className="font-medium text-[#231B15] dark:text-[#F3ECE1] truncate max-w-[76px]">
                                {mon.name}
                              </span>
                              <span className="font-mono tabular-nums text-[9px] text-[#6D5848] dark:text-[#A89786]">
                                {mon.hpCurrent}/{mon.hpMax}
                              </span>
                              {monTempHp > 0 && (
                                <span className="font-mono tabular-nums text-[9px] font-bold text-sky-700 dark:text-sky-300">
                                  +{monTempHp}
                                </span>
                              )}
                              {monHasStatus && (
                                <span
                                  className={`px-1 rounded border font-mono text-[8px] font-bold leading-tight ${monStatusMeta.badgeBg} ${monStatusMeta.badgeText} ${monStatusMeta.badgeBorder}`}
                                >
                                  {monStatusMeta.shortCode}
                                </span>
                              )}
                            </span>
                          );
                        })}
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

  // Floating HUD strip (Owlbear canvas overlay): full-width top drag bar + strictly max 3 portraits + horizontal drag
  return (
    <div
      className={`flex flex-col gap-1 w-full max-w-full select-none bg-[#FFFDF9]/95 dark:bg-[#1E1A17]/95 border rounded-lg p-1.5 shadow-lg transition-shadow ${
        hudDragging
          ? 'border-[#C62828] dark:border-red-400 ring-2 ring-[#C62828]/40'
          : 'border-[#CBB59D] dark:border-[#3E342D]'
      }`}
    >
      {/* Full-Width Top Drag Handle Bar */}
      <div
        onPointerDown={handleStartHudDrag}
        onDoubleClick={onResetHudPosition}
        title={
          onMoveHud
            ? 'Klik tahan & geser untuk pindah posisi HUD (klik 2× untuk reset)'
            : undefined
        }
        className={`h-[20px] px-1.5 rounded bg-[#F7F1E4] dark:bg-[#26211D] border border-[#D5C2AE] dark:border-[#453A32] flex items-center justify-between gap-1.5 touch-none ${
          onMoveHud ? 'cursor-grab active:cursor-grabbing' : ''
        }`}
      >
        <div className="flex items-center gap-1 min-w-0">
          <GripHorizontal
            className={`w-3.5 h-3.5 shrink-0 ${
              hudDragging
                ? 'text-[#C62828] dark:text-red-400'
                : 'text-[#6D5848] dark:text-[#A89786]'
            }`}
          />
          <span
            className={`font-mono text-[9px] font-bold truncate ${
              hudDragging
                ? 'text-[#C62828] dark:text-red-400'
                : 'text-[#6D5848] dark:text-[#A89786]'
            }`}
          >
            {hudDragDelta
              ? `Geser (${hudDragDelta.x >= 0 ? '+' : ''}${Math.round(hudDragDelta.x)}, ${hudDragDelta.y >= 0 ? '+' : ''}${Math.round(hudDragDelta.y)})`
              : 'Geser HUD'}
          </span>
        </div>

        <div
          onPointerDown={(e) => e.stopPropagation()}
          className="flex items-center gap-1 shrink-0"
        >
          <span
            title={`Round ${round}`}
            className="px-1 py-[1px] rounded bg-[#FFFDF9] dark:bg-[#1E1A17] border border-[#CBB59D] dark:border-[#453A32] font-mono tabular-nums text-[9px] font-bold text-[#92400E] dark:text-amber-300 leading-none"
          >
            R{formattedRound}
          </span>

          {onToggleCollapse && (
            <button
              type="button"
              onClick={onToggleCollapse}
              title="Ciutkan Initiative Strip"
              aria-label="Ciutkan Initiative Strip"
              className="w-4 h-4 rounded bg-[#C62828] hover:bg-[#B71C1C] text-white flex items-center justify-center cursor-pointer"
            >
              <ChevronLeft className="w-3 h-3" />
            </button>
          )}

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
              className="hidden sm:flex w-4 h-4 rounded bg-[#FFFDF9] dark:bg-[#1E1A17] hover:bg-[#EFE5D6] dark:hover:bg-[#322B26] border border-[#CBB59D] dark:border-[#453A32] items-center justify-center text-[#4B3B2E] dark:text-[#CFC1B2] cursor-pointer"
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
              className="w-4 h-4 rounded bg-[#FFFDF9] dark:bg-[#1E1A17] hover:bg-rose-100 dark:hover:bg-rose-950/60 border border-[#CBB59D] dark:border-[#453A32] flex items-center justify-center text-[#4B3B2E] dark:text-[#CFC1B2] hover:text-[#B91C1C] dark:hover:text-red-400 cursor-pointer"
            >
              <X className="w-2.5 h-2.5" />
            </button>
          )}
        </div>
      </div>

      {/* Bottom Row: 3 Draggable Portraits + End Turn Block */}
      <div className="flex items-stretch gap-1.5 min-w-0">
        {renderThreePortraitWindow(true)}

        <div className="shrink-0 flex flex-col justify-between items-stretch gap-1 pl-1.5 border-l border-[#D5C2AE] dark:border-[#3E342D] py-0.5 w-[86px] sm:w-[98px]">
          <div className="bg-[#F7F1E4] dark:bg-[#26211D] border border-[#D5C2AE] dark:border-[#453A32] rounded px-1.5 py-1 flex items-start justify-between gap-1">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1 font-mono tabular-nums text-[8px] sm:text-[9px] font-bold uppercase text-[#92400E] dark:text-amber-300 leading-tight truncate">
                <span className="truncate">
                  {isOwnerOfActive ? 'Giliranmu' : `T${turnIndex + 1}/${entries.length}`}
                </span>
                {(activeEntry?.tempHp ?? 0) > 0 && (
                  <span className="text-sky-700 dark:text-sky-300 shrink-0">
                    +{activeEntry.tempHp}
                  </span>
                )}
              </div>
              <div className="text-[10px] sm:text-[11px] font-bold text-[#231B15] dark:text-[#F3ECE1] truncate leading-tight mt-0.5">
                {activeEntry?.characterName}
              </div>
            </div>

            {browseOffset !== 0 && (
              <button
                type="button"
                onClick={() => {
                  setBrowseOffset(0);
                  setScrubDragPx(0);
                }}
                title="Kembali fokus ke giliran aktif"
                aria-label="Kembali fokus ke giliran aktif"
                className="p-0.5 rounded bg-[#FFFDF9] dark:bg-[#1E1A17] border border-[#CBB59D] dark:border-[#453A32] text-[#B45309] dark:text-amber-300 hover:text-[#231B15] dark:hover:text-[#F3ECE1] cursor-pointer shrink-0"
              >
                <RotateCcw className="w-2.5 h-2.5" />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={onEndTurn}
            disabled={!canEndTurn}
            title={
              canEndTurn
                ? 'Tandai selesai & lanjut ke giliran berikutnya'
                : 'Hanya DM yang dapat mengakhiri atau memajukan giliran'
            }
            className={`gba-btn inline-flex items-center justify-center gap-1 px-2 py-1.5 font-display text-[10px] sm:text-[11px] font-bold whitespace-nowrap shrink-0 transition-colors ${
              canEndTurn
                ? 'bg-[#C62828] hover:bg-[#B71C1C] border-[#991B1B] text-white cursor-pointer'
                : 'bg-[#E6DAC8] dark:bg-[#2B241F] text-[#6D5848] dark:text-[#A89786] opacity-75 cursor-not-allowed'
            }`}
          >
            {canEndTurn ? (
              <CheckCircle2 className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" />
            ) : (
              <Lock className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" />
            )}
            <span>{canEndTurn ? 'End Turn' : 'Tunggu DM'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
