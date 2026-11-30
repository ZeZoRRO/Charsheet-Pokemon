import {
  ChevronDown,
  ChevronUp,
  Link2,
  Minus,
  Plus,
  Shield,
  Sparkles,
  Trash2,
  User,
} from 'lucide-react';
import { useState } from 'react';
import { useCharacterStore } from '../store/useCharacterStore';
import {
  TYPE_STYLES,
  getStatusConditionMeta,
  isStatusConditionActive,
} from '../utils/pokemon5eRules';
import { LeagueBadgeIcon, PixelCursor, PokeballIcon } from './PokemonAccessories';

interface PartySidebarProps {
  onOpenAddPokemon: () => void;
  onSelectCallback?: () => void;
  showMobileStrip?: boolean;
}

function getGbaHpBarColor(hpPct: number): string {
  if (hpPct > 50) return 'bg-[#16A34A]';
  if (hpPct > 20) return 'bg-[#D97706]';
  return 'bg-[#DC2626]';
}

export function PartySidebar({
  onOpenAddPokemon,
  onSelectCallback,
  showMobileStrip = true,
}: PartySidebarProps) {
  const party = useCharacterStore((s) => s.party);
  const activeCharacterId = useCharacterStore((s) => s.activeCharacterId);
  const setActiveCharacter = useCharacterStore((s) => s.setActiveCharacter);
  const adjustHp = useCharacterStore((s) => s.adjustHp);
  const removePokemon = useCharacterStore((s) => s.removePokemon);
  const longRestParty = useCharacterStore((s) => s.longRestParty);
  const obrAvailable = useCharacterStore((s) => s.obrState.isAvailable);

  const [isMobileExpanded, setIsMobileExpanded] = useState(false);
  const [isTrainerExpanded, setIsTrainerExpanded] = useState(true);
  const [isPartyExpanded, setIsPartyExpanded] = useState(true);

  const selectCharacter = (id: 'trainer' | string, collapseMobile = false) => {
    setActiveCharacter(id);
    if (collapseMobile) {
      setIsMobileExpanded(false);
    }
    onSelectCallback?.();
  };

  const trainerHpPct =
    party.trainer.hpMax > 0
      ? Math.max(0, Math.min(100, (party.trainer.hpCurrent / party.trainer.hpMax) * 100))
      : 0;

  const activePokemon = party.pokemon.find((m) => m.id === activeCharacterId);
  const activeSummaryName = activePokemon ? activePokemon.name : party.trainer.name;
  const activeSummaryHp = activePokemon
    ? `${activePokemon.hpCurrent}/${activePokemon.hpMax}`
    : `${party.trainer.hpCurrent}/${party.trainer.hpMax}`;
  const activeSummaryTempHp = Math.max(
    0,
    Math.floor((activePokemon ? activePokemon.tempHp : party.trainer.tempHp) || 0)
  );

  const renderTrainerCard = (isMobileContext: boolean) => {
    const isActive = activeCharacterId === 'trainer';
    return (
      <div
        role="button"
        tabIndex={0}
        onClick={() => selectCharacter('trainer', isMobileContext)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            selectCharacter('trainer', isMobileContext);
          }
        }}
        className={`w-full text-left p-2.5 rounded-lg border cursor-pointer transition-colors space-y-2 ${
          isActive
            ? 'bg-[#FFFDF9] dark:bg-[#26211D] border-[#C62828] dark:border-red-500 ring-1 ring-[#C62828]/25 dark:ring-red-500/30'
            : 'bg-[#FFFDF9]/90 dark:bg-[#1E1A17] border-[#CBB59D] dark:border-[#3E342D] hover:bg-[#FFFDF9] dark:hover:bg-[#26211D]'
        }`}
      >
        {/* Row 1: Name & Role */}
        <div className="min-w-0 space-y-0.5">
          <div className="flex items-center gap-1.5 min-w-0">
            {isActive ? (
              <PixelCursor className="w-2.5 h-2.5 text-[#C62828] dark:text-red-400 shrink-0" />
            ) : (
              <User className="w-3.5 h-3.5 text-[#B91C1C] dark:text-red-400 shrink-0" />
            )}
            <span className="font-display font-bold text-xs text-[#231B15] dark:text-[#F3ECE1] break-words">
              {party.trainer.name}
            </span>
          </div>
          <p className="text-xs text-[#6D5848] dark:text-[#A89786] leading-snug">
            {party.trainer.trainerClass} · Lv {party.trainer.level} · AC {party.trainer.ac}
          </p>
        </div>

        {/* Row 2: HP Bar + Value + Temp HP */}
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <span className="font-mono text-[10px] font-bold text-[#6D5848] dark:text-[#A89786] leading-none shrink-0">
              HP
            </span>
            <div className="flex-1 h-2 rounded-full bg-[#E7DAC9] dark:bg-[#3A312A] overflow-hidden">
              <div
                className={`h-full rounded-full ${getGbaHpBarColor(trainerHpPct)} transition-all duration-150`}
                style={{ width: `${trainerHpPct}%` }}
              />
            </div>
            <span className="font-mono tabular-nums text-[11px] font-semibold text-[#231B15] dark:text-[#F3ECE1] shrink-0">
              {party.trainer.hpCurrent}/{party.trainer.hpMax}
            </span>
            {party.trainer.tempHp > 0 && (
              <span
                title={`Temporary HP: +${party.trainer.tempHp}`}
                className="inline-flex items-center gap-0.5 px-1 py-[1px] rounded bg-sky-50 dark:bg-sky-950/60 border border-sky-300 dark:border-sky-700/70 font-mono tabular-nums text-[10px] font-bold text-sky-700 dark:text-sky-300 leading-none shrink-0"
              >
                <Shield className="w-2.5 h-2.5 shrink-0" />
                +{party.trainer.tempHp}
              </span>
            )}
          </div>
          {party.trainer.tempHp > 0 && (
            <div className="h-1 rounded-full bg-sky-100 dark:bg-sky-950/60 overflow-hidden">
              <div
                className="h-full rounded-full bg-sky-500 dark:bg-sky-400 transition-all duration-150"
                style={{
                  width: `${
                    party.trainer.hpMax > 0
                      ? Math.min(100, (party.trainer.tempHp / party.trainer.hpMax) * 100)
                      : 100
                  }%`,
                }}
              />
            </div>
          )}
        </div>

        {/* Row 3: Badges/Money + HP Steppers */}
        <div
          className="pt-1.5 border-t border-[#EFE5D6] dark:border-[#362D27] flex items-center justify-between gap-2"
          onClick={(e) => e.stopPropagation()}
        >
          <span className="inline-flex items-center gap-1 text-[11px] text-[#6D5848] dark:text-[#A89786] min-w-0 truncate">
            <LeagueBadgeIcon className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">
              {party.trainer.badges} Badges · ¥{party.trainer.money.toLocaleString()}
            </span>
          </span>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              aria-label="Decrease Trainer HP"
              onClick={() => adjustHp('trainer', -1)}
              className="gba-btn w-7 h-7 inline-flex items-center justify-center bg-[#FFFDF9] dark:bg-[#26211D] hover:bg-[#F5EFE2] dark:hover:bg-[#322B26] text-[#231B15] dark:text-[#F3ECE1] cursor-pointer"
            >
              <Minus className="w-3 h-3" />
            </button>
            <button
              type="button"
              aria-label="Increase Trainer HP"
              onClick={() => adjustHp('trainer', 1)}
              className="gba-btn w-7 h-7 inline-flex items-center justify-center bg-[#FFFDF9] dark:bg-[#26211D] hover:bg-[#F5EFE2] dark:hover:bg-[#322B26] text-[#231B15] dark:text-[#F3ECE1] cursor-pointer"
            >
              <Plus className="w-3 h-3" />
            </button>
          </div>
        </div>
      </div>
    );
  };

  const renderPokemonCard = (
    mon: (typeof party.pokemon)[number],
    isMobileContext: boolean
  ) => {
    const isActive = activeCharacterId === mon.id;
    const hpPct =
      mon.hpMax > 0
        ? Math.max(0, Math.min(100, (mon.hpCurrent / mon.hpMax) * 100))
        : 0;
    const primaryType = mon.types[0] ?? 'Normal';
    const typeStyle = TYPE_STYLES[primaryType];
    const hasStatus = isStatusConditionActive(mon.statusCondition);
    const statusMeta = getStatusConditionMeta(mon.statusCondition);

    return (
      <div
        key={mon.id}
        role="button"
        tabIndex={0}
        onClick={() => selectCharacter(mon.id, isMobileContext)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            selectCharacter(mon.id, isMobileContext);
          }
        }}
        style={
          isActive
            ? {
                borderColor: typeStyle.hex,
                boxShadow: `0 0 0 1px ${typeStyle.hex}44`,
              }
            : undefined
        }
        className={`w-full text-left p-2.5 rounded-lg border cursor-pointer transition-colors space-y-2 ${
          isActive
            ? 'bg-[#FFFDF9] dark:bg-[#26211D]'
            : 'bg-[#FFFDF9]/90 dark:bg-[#1E1A17] border-[#CBB59D] dark:border-[#3E342D] hover:bg-[#FFFDF9] dark:hover:bg-[#26211D]'
        }`}
      >
        {/* Row 1: Name, Icons, Status & Species/Type stacked */}
        <div className="min-w-0 space-y-0.5">
          <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
            {isActive && <PixelCursor className="w-2.5 h-2.5 text-[#C62828] dark:text-red-400 shrink-0" />}
            <PokeballIcon
              variant={mon.hpCurrent <= 0 ? 'fainted' : 'poke'}
              className="w-3.5 h-3.5 shrink-0"
            />
            <span className="font-display font-bold text-xs text-[#231B15] dark:text-[#F3ECE1] break-words">
              {mon.name}
            </span>
            {obrAvailable && mon.linkedTokenId && (
              <span
                title={`Linked Token: ${mon.linkedTokenName || 'Map Token'}`}
                className="inline-flex shrink-0"
              >
                <Link2
                  className="w-3 h-3 text-[#0284C7] dark:text-sky-400"
                  aria-label="Linked to map token"
                />
              </span>
            )}
            {hasStatus && (
              <span
                title={statusMeta.label}
                className={`px-1 py-[1px] rounded border font-mono text-[9px] font-bold leading-none shrink-0 ${statusMeta.badgeBg} ${statusMeta.badgeText} ${statusMeta.badgeBorder}`}
              >
                {statusMeta.shortCode}
              </span>
            )}
          </div>
          <p className="text-xs text-[#6D5848] dark:text-[#A89786] leading-snug">
            {mon.species !== mon.name ? `${mon.species} · ` : ''}Lv {mon.level} ·{' '}
            {mon.types.join(' / ')}
          </p>
        </div>

        {/* Row 2: HP Bar + Value + Temp HP */}
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <span className="font-mono text-[10px] font-bold text-[#6D5848] dark:text-[#A89786] leading-none shrink-0">
              HP
            </span>
            <div className="flex-1 h-2 rounded-full bg-[#E7DAC9] dark:bg-[#3A312A] overflow-hidden">
              <div
                className={`h-full rounded-full ${getGbaHpBarColor(hpPct)} transition-all duration-150`}
                style={{ width: `${hpPct}%` }}
              />
            </div>
            <span className="font-mono tabular-nums text-[11px] font-semibold text-[#231B15] dark:text-[#F3ECE1] shrink-0">
              {mon.hpCurrent}/{mon.hpMax}
            </span>
            {mon.tempHp > 0 && (
              <span
                title={`Temporary HP: +${mon.tempHp}`}
                className="inline-flex items-center gap-0.5 px-1 py-[1px] rounded bg-sky-50 dark:bg-sky-950/60 border border-sky-300 dark:border-sky-700/70 font-mono tabular-nums text-[10px] font-bold text-sky-700 dark:text-sky-300 leading-none shrink-0"
              >
                <Shield className="w-2.5 h-2.5 shrink-0" />
                +{mon.tempHp}
              </span>
            )}
          </div>
          {mon.tempHp > 0 && (
            <div className="h-1 rounded-full bg-sky-100 dark:bg-sky-950/60 overflow-hidden">
              <div
                className="h-full rounded-full bg-sky-500 dark:bg-sky-400 transition-all duration-150"
                style={{
                  width: `${
                    mon.hpMax > 0
                      ? Math.min(100, (mon.tempHp / mon.hpMax) * 100)
                      : 100
                  }%`,
                }}
              />
            </div>
          )}
        </div>

        {/* Row 3: AC/SR + Controls */}
        <div
          className="pt-1.5 border-t border-[#EFE5D6] dark:border-[#362D27] flex items-center justify-between gap-2"
          onClick={(e) => e.stopPropagation()}
        >
          <span className="inline-flex items-center gap-1 text-[11px] text-[#6D5848] dark:text-[#A89786] shrink-0">
            <Shield className="w-3 h-3" />
            AC {mon.ac} · SR {mon.sr}
          </span>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              aria-label={`Decrease ${mon.name} HP`}
              onClick={() => adjustHp(mon.id, -1)}
              className="gba-btn w-7 h-7 inline-flex items-center justify-center bg-[#FFFDF9] dark:bg-[#26211D] hover:bg-[#F5EFE2] dark:hover:bg-[#322B26] text-[#231B15] dark:text-[#F3ECE1] cursor-pointer"
            >
              <Minus className="w-3 h-3" />
            </button>
            <button
              type="button"
              aria-label={`Increase ${mon.name} HP`}
              onClick={() => adjustHp(mon.id, 1)}
              className="gba-btn w-7 h-7 inline-flex items-center justify-center bg-[#FFFDF9] dark:bg-[#26211D] hover:bg-[#F5EFE2] dark:hover:bg-[#322B26] text-[#231B15] dark:text-[#F3ECE1] cursor-pointer"
            >
              <Plus className="w-3 h-3" />
            </button>
            <button
              type="button"
              aria-label={`Remove ${mon.name}`}
              onClick={() => removePokemon(mon.id)}
              className="gba-btn w-7 h-7 inline-flex items-center justify-center bg-[#FFFDF9] dark:bg-[#26211D] hover:bg-rose-50 dark:hover:bg-rose-950/60 hover:border-rose-300 dark:hover:border-rose-700 text-[#6D5848] dark:text-[#A89786] hover:text-[#B91C1C] dark:hover:text-red-400 cursor-pointer"
            >
              <Trash2 className="w-3 h-3" />
            </button>
          </div>
        </div>
      </div>
    );
  };

  return (
    <>
      {/* Collapsible Vertical Party Bar for Mobile & Medium Popover (< lg) */}
      {showMobileStrip && (
        <div className="lg:hidden border-b border-[#D5C2AE] dark:border-[#3E342D] bg-[#F4ECE0] dark:bg-[#1A1613] shrink-0">
          <div className="px-3 py-2 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setIsMobileExpanded((prev) => !prev)}
              aria-expanded={isMobileExpanded}
              className="gba-btn flex-1 min-w-0 px-2.5 h-10 bg-[#FFFDF9] dark:bg-[#26211D] hover:bg-[#FBF7EE] dark:hover:bg-[#322B26] flex items-center justify-between gap-2 text-left cursor-pointer"
            >
              <div className="flex items-center gap-2 min-w-0">
                {activePokemon ? (
                  <PokeballIcon
                    variant={activePokemon.hpCurrent <= 0 ? 'fainted' : 'poke'}
                    className="w-3.5 h-3.5 shrink-0"
                  />
                ) : (
                  <User className="w-3.5 h-3.5 text-[#B91C1C] dark:text-red-400 shrink-0" />
                )}
                <span className="font-display text-xs font-bold text-[#231B15] dark:text-[#F3ECE1] truncate">
                  {activeSummaryName}
                </span>
                <span className="font-mono tabular-nums text-[11px] text-[#6D5848] dark:text-[#A89786] shrink-0">
                  {activeSummaryHp}
                </span>
                {activeSummaryTempHp > 0 && (
                  <span className="inline-flex items-center gap-0.5 font-mono tabular-nums text-[10px] font-bold text-sky-700 dark:text-sky-300 shrink-0">
                    <Shield className="w-2.5 h-2.5 shrink-0" />
                    +{activeSummaryTempHp}
                  </span>
                )}
              </div>
              <div className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#6D5848] dark:text-[#A89786] shrink-0">
                <span>Party ({party.pokemon.length}/6)</span>
                {isMobileExpanded ? (
                  <ChevronUp className="w-3.5 h-3.5" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" />
                )}
              </div>
            </button>

            <div className="flex items-center gap-1.5 shrink-0">
              {party.pokemon.length < 6 && (
                <button
                  type="button"
                  onClick={onOpenAddPokemon}
                  title="Add Pokémon to Party"
                  aria-label="Add Pokémon to Party"
                  className="gba-btn h-10 px-2.5 bg-[#FFFDF9] dark:bg-[#26211D] hover:bg-[#F7F1E4] dark:hover:bg-[#322B26] text-xs font-semibold text-[#B91C1C] dark:text-red-400 inline-flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Add</span>
                </button>
              )}

              <button
                type="button"
                onClick={longRestParty}
                title="Pokémon Center Rest (Restore Full HP & PP)"
                aria-label="Pokémon Center Rest"
                className="gba-btn h-10 px-2.5 bg-[#15803D] hover:bg-[#166534] border-[#14532D] text-xs font-semibold text-white inline-flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <Sparkles className="w-3.5 h-3.5 text-emerald-100" />
                <span className="hidden sm:inline">Rest</span>
              </button>
            </div>
          </div>

          {isMobileExpanded && (
            <div className="px-3 pb-3 pt-1 max-h-[46vh] overflow-y-auto space-y-2 border-t border-[#E6DAC8] dark:border-[#3E342D] bg-[#F5EFE2] dark:bg-[#1A1613]">
              {renderTrainerCard(true)}
              {party.pokemon.length === 0 ? (
                <div className="gba-panel p-3 text-center space-y-2">
                  <p className="text-xs text-[#6D5848] dark:text-[#A89786]">No Pokémon in active party.</p>
                </div>
              ) : (
                party.pokemon.map((mon) => renderPokemonCard(mon, true))
              )}
            </div>
          )}
        </div>
      )}

      {/* Collapsible Left Vertical Party Menu for Wide Desktop (lg+) */}
      <aside className="hidden lg:flex w-[264px] h-full min-h-0 shrink-0 border-r border-[#D5C2AE] dark:border-[#3E342D] bg-[#F5EFE2] dark:bg-[#1A1613] flex-col">
        <div className="p-3 flex-1 min-h-0 overflow-y-auto space-y-3">
          {/* Collapsible Trainer Section */}
          <section className="space-y-1.5">
            <button
              type="button"
              onClick={() => setIsTrainerExpanded((prev) => !prev)}
              aria-expanded={isTrainerExpanded}
              className="w-full flex items-center justify-between gap-2 text-left cursor-pointer py-0.5"
            >
              <div className="flex items-center gap-1.5 min-w-0">
                {isTrainerExpanded ? (
                  <ChevronDown className="w-3.5 h-3.5 text-[#6D5848] dark:text-[#A89786] shrink-0" />
                ) : (
                  <ChevronUp className="w-3.5 h-3.5 text-[#6D5848] dark:text-[#A89786] shrink-0" />
                )}
                <h2 className="font-display text-xs font-bold text-[#231B15] dark:text-[#F3ECE1]">
                  Trainer
                </h2>
              </div>
              <span className="font-mono tabular-nums text-[11px] font-semibold text-[#9A3412] dark:text-amber-400 shrink-0">
                Lv {party.trainer.level}
              </span>
            </button>

            {isTrainerExpanded && renderTrainerCard(false)}
          </section>

          {/* Collapsible Pokémon Party Section (Max 6) */}
          <section className="space-y-1.5">
            <div className="flex items-center justify-between gap-2 py-0.5">
              <button
                type="button"
                onClick={() => setIsPartyExpanded((prev) => !prev)}
                aria-expanded={isPartyExpanded}
                className="flex items-center gap-1.5 text-left cursor-pointer min-w-0"
              >
                {isPartyExpanded ? (
                  <ChevronDown className="w-3.5 h-3.5 text-[#6D5848] dark:text-[#A89786] shrink-0" />
                ) : (
                  <ChevronUp className="w-3.5 h-3.5 text-[#6D5848] dark:text-[#A89786] shrink-0" />
                )}
                <h2 className="font-display text-xs font-bold text-[#231B15] dark:text-[#F3ECE1]">
                  Party ({party.pokemon.length}/6)
                </h2>
              </button>

              {party.pokemon.length < 6 && (
                <button
                  type="button"
                  onClick={onOpenAddPokemon}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#B91C1C] dark:text-red-400 hover:text-[#991B1B] dark:hover:text-red-300 cursor-pointer shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add</span>
                </button>
              )}
            </div>

            {isPartyExpanded && (
              party.pokemon.length === 0 ? (
                <div className="gba-panel p-4 text-center space-y-2">
                  <p className="text-xs text-[#6D5848] dark:text-[#A89786]">No Pokémon in active party.</p>
                  <button
                    type="button"
                    onClick={onOpenAddPokemon}
                    className="gba-btn inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#C62828] hover:bg-[#B71C1C] border-[#991B1B] cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Pokémon</span>
                  </button>
                </div>
              ) : (
                <div className="space-y-2">
                  {party.pokemon.map((mon) => renderPokemonCard(mon, false))}
                </div>
              )
            )}
          </section>
        </div>

        {/* Party Utility Footer */}
        <div className="p-3 border-t border-[#D5C2AE] dark:border-[#3E342D] bg-[#EFE5D6] dark:bg-[#1E1A17] flex items-center gap-2">
          <button
            type="button"
            onClick={longRestParty}
            className="gba-btn flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-[#15803D] hover:bg-[#166534] border-[#14532D] cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5 text-emerald-100" />
            <span>Pokémon Center Rest</span>
          </button>
        </div>
      </aside>
    </>
  );
}
