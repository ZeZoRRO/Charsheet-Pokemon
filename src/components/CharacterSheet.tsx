import { Check, ChevronDown, ChevronUp, Dices, Edit3, Eye, EyeOff, Heart, Link2, RefreshCw, RotateCcw, Shield, Unlink, User, Zap } from 'lucide-react';
import { useEffect, useState } from 'react';
import { selectActiveCharacter, useCharacterStore } from '../store/useCharacterStore';
import {
  AbilityKey,
  Move,
  PokemonSheet,
  PokemonType,
  SkillName,
  SkillProficiencyLevel,
  StabMode,
} from '../types/pokemon5e';
import {
  ABILITY_LABELS,
  POKEMON_TYPES,
  SKILL_ABILITY_MAP,
  STATUS_CONDITIONS,
  TYPE_STYLES,
  clampRolloutComboStep,
  detectMoveSpecialMechanic,
  formatSignedModifier,
  getAbilityModifier,
  getEffectiveMoveDamageDice,
  getEndOfTurnStatusDamage,
  getMoveAttackBonus,
  getMoveDamageBonus,
  getPokemonArtworkUrl,
  getPokemonStabValue,
  getProficiencyBonus,
  getSavingThrowModifier,
  getSkillModifier,
  getStatusConditionMeta,
  isStatusConditionActive,
  normalizeStatusCondition,
  rollMagnitudeTable,
  scaleDiceCount,
} from '../utils/pokemon5eRules';
import {
  getSceneTokenPresence,
  getSelectedMapTokenInfo,
  MapSelectionTokenState,
  subscribeTokenSelectionAndScene,
  syncPokemonTokenOverlay,
} from '../utils/obrTokenSync';
import { findPoke5eCatalogAbility } from '../utils/poke5eImporter';
import { AbilityGrid } from './AbilityGrid';
import { CustomModifierControl } from './CustomModifierControl';
import { MovesPanel } from './MovesPanel';
import {
  LeagueBadgeIcon,
  PokeballIcon,
} from './PokemonAccessories';
import { PokemonTraitsSummary } from './PokemonTraitsSummary';
import { RollModeToggle } from './RollModeToggle';
import { SkillsPanel } from './SkillsPanel';
import { TrainerBagPanel } from './TrainerBagPanel';

interface CharacterSheetProps {
  onOpenImport?: () => void;
  onOpenTypeChart?: (ctx?: {
    attackType?: PokemonType;
    defenderTypes?: PokemonType[];
  }) => void;
}

type MobileSectionTab = 'stats' | 'moves' | 'bag' | 'notes';

const autoSyncedTrainerTraitKeys = new Set<string>();

export function CharacterSheet({
  onOpenImport,
  onOpenTypeChart,
}: CharacterSheetProps) {
  const activeChar = useCharacterStore(selectActiveCharacter);
  const updateTrainer = useCharacterStore((s) => s.updateTrainer);
  const resetTrainerToBlank = useCharacterStore((s) => s.resetTrainerToBlank);
  const addTrainerItem = useCharacterStore((s) => s.addTrainerItem);
  const updateTrainerItem = useCharacterStore((s) => s.updateTrainerItem);
  const adjustTrainerItemQty = useCharacterStore((s) => s.adjustTrainerItemQty);
  const removeTrainerItem = useCharacterStore((s) => s.removeTrainerItem);
  const updatePokemon = useCharacterStore((s) => s.updatePokemon);
  const adjustHp = useCharacterStore((s) => s.adjustHp);
  const applyTempHp = useCharacterStore((s) => s.applyTempHp);
  const setTempHp = useCharacterStore((s) => s.setTempHp);
  const adjustTempHp = useCharacterStore((s) => s.adjustTempHp);
  const addMove = useCharacterStore((s) => s.addMove);
  const updateMove = useCharacterStore((s) => s.updateMove);
  const removeMove = useCharacterStore((s) => s.removeMove);
  const adjustMovePp = useCharacterStore((s) => s.adjustMovePp);
  const addPokemonFeat = useCharacterStore((s) => s.addPokemonFeat);
  const updatePokemonFeat = useCharacterStore((s) => s.updatePokemonFeat);
  const removePokemonFeat = useCharacterStore((s) => s.removePokemonFeat);
  const addPokemonExtraAbility = useCharacterStore((s) => s.addPokemonExtraAbility);
  const updatePokemonExtraAbility = useCharacterStore(
    (s) => s.updatePokemonExtraAbility
  );
  const removePokemonExtraAbility = useCharacterStore(
    (s) => s.removePokemonExtraAbility
  );
  const trainerPoke5eKey = useCharacterStore(
    (s) => s.party.trainer.poke5eMeta?.readKey || s.party.trainer.poke5eMeta?.trainerId
  );
  const syncTraitsFromPoke5e = useCharacterStore((s) => s.syncTraitsFromPoke5e);
  const performRoll = useCharacterStore((s) => s.performRoll);
  const rollMode = useCharacterStore((s) => s.rollMode);
  const customRollModifier = useCharacterStore((s) => s.customRollModifier);
  const rollVisibility = useCharacterStore((s) => s.rollVisibility);
  const setRollMode = useCharacterStore((s) => s.setRollMode);
  const setCustomRollModifier = useCharacterStore((s) => s.setCustomRollModifier);
  const setRollVisibility = useCharacterStore((s) => s.setRollVisibility);
  const obrState = useCharacterStore((s) => s.obrState);
  const linkPokemonToken = useCharacterStore((s) => s.linkPokemonToken);
  const unlinkPokemonToken = useCharacterStore((s) => s.unlinkPokemonToken);

  const [isEditing, setIsEditing] = useState(false);
  const [hpDeltaInput, setHpDeltaInput] = useState('5');
  const [tempHpInput, setTempHpInput] = useState('5');
  const [failedPortraitSrc, setFailedPortraitSrc] = useState<string | null>(null);
  const [mobileSubTab, setMobileSubTab] = useState<MobileSectionTab>(
    activeChar.kind === 'pokemon' ? 'moves' : 'stats'
  );
  const [selectionState, setSelectionState] = useState<MapSelectionTokenState>({
    sceneReady: false,
    status: 'unavailable',
    count: 0,
  });
  const [tokenInScene, setTokenInScene] = useState<boolean | null>(null);
  const [tokenNotice, setTokenNotice] = useState<string | null>(null);
  const [isSyncingToken, setIsSyncingToken] = useState(false);
  const [isSyncingTrainerFeats, setIsSyncingTrainerFeats] = useState(false);
  const [trainerSyncNotice, setTrainerSyncNotice] = useState<string | null>(null);
  const [isTrainerFeatsOpen, setIsTrainerFeatsOpen] = useState(false);

  const isPokemon = activeChar.kind === 'pokemon';
  const linkedTokenId = isPokemon ? activeChar.linkedTokenId : undefined;

  // Keep mobile sub-tab valid when switching between Trainer and Pokémon
  useEffect(() => {
    setMobileSubTab((prev) => {
      if (prev === 'notes') return 'notes';
      if (isPokemon) {
        return prev === 'bag' ? 'moves' : prev;
      }
      return prev === 'moves' ? 'stats' : prev;
    });
  }, [activeChar.id, isPokemon]);

  useEffect(() => {
    setTokenNotice(null);
    setIsTrainerFeatsOpen(false);
  }, [activeChar.id]);

  useEffect(() => {
    if (!tokenNotice) return;
    const timer = window.setTimeout(() => setTokenNotice(null), 4000);
    return () => window.clearTimeout(timer);
  }, [tokenNotice]);

  useEffect(() => {
    if (!trainerSyncNotice) return;
    const timer = window.setTimeout(() => setTrainerSyncNotice(null), 4000);
    return () => window.clearTimeout(timer);
  }, [trainerSyncNotice]);

  useEffect(() => {
    if (isPokemon || !trainerPoke5eKey || activeChar.feats !== undefined) return;
    if (autoSyncedTrainerTraitKeys.has(trainerPoke5eKey)) return;
    autoSyncedTrainerTraitKeys.add(trainerPoke5eKey);

    let cancelled = false;
    setIsSyncingTrainerFeats(true);
    void syncTraitsFromPoke5e().finally(() => {
      if (!cancelled) setIsSyncingTrainerFeats(false);
    });
    return () => {
      cancelled = true;
    };
  }, [isPokemon, trainerPoke5eKey, activeChar.feats, syncTraitsFromPoke5e]);

  useEffect(() => {
    if (!isPokemon || !obrState.isAvailable || !obrState.isReady) {
      setTokenInScene(null);
      return;
    }

    let cancelled = false;
    const refreshTokenStatus = async () => {
      const info = await getSelectedMapTokenInfo();
      if (!cancelled) {
        setSelectionState(info);
      }
      if (linkedTokenId) {
        const presence = await getSceneTokenPresence([linkedTokenId]);
        if (!cancelled) {
          setTokenInScene(presence ? presence.has(linkedTokenId) : null);
        }
      } else if (!cancelled) {
        setTokenInScene(null);
      }
    };

    void refreshTokenStatus();
    const unsubscribe = subscribeTokenSelectionAndScene(() => {
      void refreshTokenStatus();
    });

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [isPokemon, obrState.isAvailable, obrState.isReady, linkedTokenId]);

  const portraitUrl =
    activeChar.avatarUrl?.trim() ||
    (isPokemon ? getPokemonArtworkUrl(activeChar.species) : undefined);
  const showPortraitImg = Boolean(portraitUrl) && failedPortraitSrc !== portraitUrl;
  const profBonus = getProficiencyBonus(activeChar.level, activeChar.proficiencyOverride);
  const stabValue = isPokemon ? getPokemonStabValue(activeChar) : 0;
  const initBonus = getAbilityModifier(activeChar.abilities.dex);
  const currentStatusId = isPokemon
    ? normalizeStatusCondition(activeChar.statusCondition)
    : 'Healthy';
  const currentStatusMeta = getStatusConditionMeta(
    isPokemon ? activeChar.statusCondition : 'Healthy'
  );
  const hasActiveStatus = isPokemon && isStatusConditionActive(activeChar.statusCondition);

  const primaryTypeHex = isPokemon
    ? TYPE_STYLES[activeChar.types[0] ?? 'Normal'].hex
    : '#C62828';
  const secondaryTypeHex =
    isPokemon && activeChar.types[1]
      ? TYPE_STYLES[activeChar.types[1]].hex
      : primaryTypeHex;

  const hpPct =
    activeChar.hpMax > 0
      ? Math.max(0, Math.min(100, (activeChar.hpCurrent / activeChar.hpMax) * 100))
      : 0;
  const hpBarColor =
    hpPct > 50 ? 'bg-[#16A34A]' : hpPct > 20 ? 'bg-[#D97706]' : 'bg-[#DC2626]';

  const handleUpdateAbility = (key: AbilityKey, score: number) => {
    const nextAbilities = { ...activeChar.abilities, [key]: score };
    if (isPokemon) {
      updatePokemon(activeChar.id, { abilities: nextAbilities });
    } else {
      updateTrainer({ abilities: nextAbilities });
    }
  };

  const handleToggleSaveProf = (key: AbilityKey) => {
    const nextSaves = {
      ...activeChar.savingThrows,
      [key]: !activeChar.savingThrows[key],
    };
    if (isPokemon) {
      updatePokemon(activeChar.id, { savingThrows: nextSaves });
    } else {
      updateTrainer({ savingThrows: nextSaves });
    }
  };

  const handleCycleSkillProf = (skill: SkillName) => {
    const current = activeChar.skills[skill] ?? 'none';
    const next: SkillProficiencyLevel =
      current === 'none'
        ? 'proficient'
        : current === 'proficient'
          ? 'expertise'
          : 'none';
    const nextSkills = { ...activeChar.skills, [skill]: next };
    if (isPokemon) {
      updatePokemon(activeChar.id, { skills: nextSkills });
    } else {
      updateTrainer({ skills: nextSkills });
    }
  };

  const handleRollAbility = (key: AbilityKey) => {
    const mod = getAbilityModifier(activeChar.abilities[key]);
    performRoll({
      characterId: activeChar.id,
      characterName: activeChar.name,
      label: `${ABILITY_LABELS[key].full} (${ABILITY_LABELS[key].short})`,
      category: 'ability',
      abilityKey: key,
      modifier: mod,
      modifierParts: [`${ABILITY_LABELS[key].short}(${formatSignedModifier(mod)})`],
    });
  };

  const handleRollSave = (key: AbilityKey) => {
    const base = getAbilityModifier(activeChar.abilities[key]);
    const isProf = activeChar.savingThrows[key];
    const totalMod = getSavingThrowModifier(
      activeChar.abilities,
      activeChar.savingThrows,
      key,
      profBonus
    );
    const parts = [`${ABILITY_LABELS[key].short}(${formatSignedModifier(base)})`];
    if (isProf) parts.push(`Prof(${formatSignedModifier(profBonus)})`);

    performRoll({
      characterId: activeChar.id,
      characterName: activeChar.name,
      label: `${ABILITY_LABELS[key].full} (${ABILITY_LABELS[key].short})`,
      category: 'save',
      abilityKey: key,
      modifier: totalMod,
      modifierParts: parts,
    });
  };

  const handleRollSkill = (skill: SkillName) => {
    const level = activeChar.skills[skill];
    const abilityKey = SKILL_ABILITY_MAP[skill];
    const baseMod = getAbilityModifier(activeChar.abilities[abilityKey]);
    const totalMod = getSkillModifier(
      activeChar.abilities,
      activeChar.skills,
      skill,
      profBonus
    );
    const parts = [`${ABILITY_LABELS[abilityKey].short}(${formatSignedModifier(baseMod)})`];
    if (level === 'proficient') {
      parts.push(`Prof(${formatSignedModifier(profBonus)})`);
    } else if (level === 'expertise') {
      parts.push(`Exp(${formatSignedModifier(profBonus * 2)})`);
    }

    performRoll({
      characterId: activeChar.id,
      characterName: activeChar.name,
      label: `${skill} (${ABILITY_LABELS[abilityKey].short})`,
      category: 'skill',
      abilityKey,
      modifier: totalMod,
      modifierParts: parts,
    });
  };

  const handleRollInitiative = () => {
    performRoll({
      characterId: activeChar.id,
      characterName: activeChar.name,
      label: 'Initiative (DEX)',
      category: 'initiative',
      modifier: initBonus,
      modifierParts: [`DEX(${formatSignedModifier(initBonus)})`],
    });
  };

  const handleRollMoveAttack = (move: Move) => {
    if (!isPokemon) return;
    const atkBonus = getMoveAttackBonus(activeChar, move);
    const powerMod = getAbilityModifier(activeChar.abilities[move.movePower]);
    const parts = [
      `${ABILITY_LABELS[move.movePower].short}(${formatSignedModifier(powerMod)})`,
      `Prof(${formatSignedModifier(profBonus)})`,
    ];
    if (typeof move.attackBonusOverride === 'number' && move.attackBonusOverride !== 0) {
      parts.push(`Bonus(${formatSignedModifier(move.attackBonusOverride)})`);
    }

    if (move.ppCurrent > 0) {
      adjustMovePp(activeChar.id, move.id, -1);
    }

    const mechanic = move.specialMechanic ?? detectMoveSpecialMechanic(move.name);
    const rolloutStep =
      mechanic === 'rollout' ? clampRolloutComboStep(move.comboStep) : undefined;
    const extraNote =
      rolloutStep !== undefined
        ? `Hit ${rolloutStep}/5 · ${2 ** (rolloutStep - 1)}× dice`
        : undefined;

    performRoll({
      characterId: activeChar.id,
      characterName: activeChar.name,
      label: `${move.name} (${move.type})`,
      category: 'attack',
      modifier: atkBonus,
      modifierParts: parts,
      moveType: move.type,
      critThreshold: move.critRange ?? 20,
      extraNote,
    });
  };

  const handleRollMoveDamage = (
    move: Move,
    isCriticalDamage = false,
    options?: { burrowedDouble?: boolean }
  ) => {
    if (!isPokemon) return;
    const dmgInfo = getMoveDamageBonus(activeChar, move);
    const mechanic = move.specialMechanic ?? detectMoveSpecialMechanic(move.name);

    if (mechanic === 'magnitude') {
      const rolled = rollMagnitudeTable();
      const effectiveDice = options?.burrowedDouble
        ? scaleDiceCount(rolled.dice, 2)
        : rolled.dice;
      const extraNote = `d100(${rolled.roll}) → ${rolled.label}: ${rolled.dice}${
        options?.burrowedDouble ? ' · Burrowed 2×' : ''
      }`;

      if (!move.isAttack && move.ppCurrent > 0) {
        adjustMovePp(activeChar.id, move.id, -1);
      }

      performRoll({
        characterId: activeChar.id,
        characterName: activeChar.name,
        label: `${move.name} (${move.type})`,
        category: 'damage',
        diceExpression: effectiveDice,
        modifier: dmgInfo.totalBonus,
        modifierParts: dmgInfo.parts,
        moveType: move.type,
        isCriticalDamage,
        extraNote,
      });
      return;
    }

    const effectiveDice = getEffectiveMoveDamageDice(activeChar, move) || '1d6';
    const rolloutStep =
      mechanic === 'rollout' ? clampRolloutComboStep(move.comboStep) : undefined;
    const extraNote =
      rolloutStep !== undefined
        ? `Hit ${rolloutStep}/5 · ${2 ** (rolloutStep - 1)}× dice`
        : undefined;

    if (!move.isAttack && move.ppCurrent > 0) {
      adjustMovePp(activeChar.id, move.id, -1);
    }

    performRoll({
      characterId: activeChar.id,
      characterName: activeChar.name,
      label: `${move.name} (${move.type})`,
      category: 'damage',
      diceExpression: effectiveDice,
      modifier: dmgInfo.totalBonus,
      modifierParts: dmgInfo.parts,
      moveType: move.type,
      isCriticalDamage,
      extraNote,
    });

    if (rolloutStep !== undefined) {
      const nextStep = rolloutStep >= 5 ? 1 : rolloutStep + 1;
      updateMove(activeChar.id, move.id, { comboStep: nextStep });
    }
  };

  const applyCustomHpDelta = (sign: 1 | -1) => {
    const val = Math.max(1, parseInt(hpDeltaInput || '1', 10) || 1);
    adjustHp(activeChar.id, sign * val);
  };

  const handleApplyTempHp = () => {
    const val = Math.max(1, parseInt(tempHpInput || '1', 10) || 1);
    applyTempHp(activeChar.id, val);
  };

  const handleLinkMapToken = async () => {
    if (!isPokemon) return;
    setTokenNotice(null);
    const info = await getSelectedMapTokenInfo();
    setSelectionState(info);

    if (info.status === 'unavailable' || info.status === 'scene-not-ready') {
      setTokenNotice('Buka scene peta Owlbear Rodeo terlebih dahulu.');
      return;
    }
    if (info.status === 'empty') {
      setTokenNotice('Klik 1 token di peta Owlbear terlebih dahulu, lalu tekan Link.');
      return;
    }
    if (info.status === 'multiple') {
      setTokenNotice(`Terpilih ${info.count} item. Pilih hanya 1 token di peta.`);
      return;
    }
    if (info.status === 'non-token' || !info.tokenId) {
      setTokenNotice('Item yang dipilih bukan token peta yang valid.');
      return;
    }

    linkPokemonToken(activeChar.id, info.tokenId, info.tokenName || 'Token');
    setTokenInScene(true);
  };

  const handleRefreshMapToken = async () => {
    if (!isPokemon || !activeChar.linkedTokenId) return;
    setIsSyncingToken(true);
    setTokenNotice(null);
    try {
      const res = await syncPokemonTokenOverlay(activeChar);
      if (!res.ok) {
        if (res.reason === 'missing-token') {
          setTokenInScene(false);
          setTokenNotice('Token tidak ditemukan di scene peta saat ini.');
        } else if (res.reason === 'scene-not-ready') {
          setTokenNotice('Scene peta belum siap.');
        }
      } else {
        setTokenInScene(true);
      }
    } finally {
      setIsSyncingToken(false);
    }
  };

  const togglePokemonType = (mon: PokemonSheet, targetType: PokemonType) => {
    if (mon.types.includes(targetType)) {
      if (mon.types.length > 1) {
        updatePokemon(mon.id, { types: mon.types.filter((t) => t !== targetType) });
      }
      return;
    }
    if (mon.types.length >= 2) {
      updatePokemon(mon.id, { types: [mon.types[1], targetType] });
    } else {
      updatePokemon(mon.id, { types: [...mon.types, targetType] });
    }
  };

  const mobileTabs: Array<{ id: MobileSectionTab; label: string }> = isPokemon
    ? [
        { id: 'moves', label: `Moves (${activeChar.moves.length})` },
        { id: 'stats', label: 'Stats & Skills' },
        { id: 'notes', label: 'Notes' },
      ]
    : [
        { id: 'stats', label: 'Stats & Skills' },
        { id: 'bag', label: 'Bag' },
        { id: 'notes', label: 'Notes' },
      ];

  const trainerBagElement = !isPokemon ? (
    <TrainerBagPanel
      trainer={activeChar}
      isSheetEditing={isEditing}
      onUpdateTrainer={updateTrainer}
      onAddItem={addTrainerItem}
      onUpdateItem={updateTrainerItem}
      onAdjustQty={adjustTrainerItemQty}
      onRemoveItem={removeTrainerItem}
      onOpenImport={onOpenImport}
    />
  ) : null;

  const pokemonMovesElement = isPokemon ? (
    <MovesPanel
      pokemon={activeChar}
      onRollAttack={handleRollMoveAttack}
      onRollDamage={handleRollMoveDamage}
      onAdjustPp={(moveId, delta) => adjustMovePp(activeChar.id, moveId, delta)}
      onAddMove={(mv) => addMove(activeChar.id, mv)}
      onUpdateMove={(moveId, patch) => updateMove(activeChar.id, moveId, patch)}
      onRemoveMove={(moveId) => removeMove(activeChar.id, moveId)}
      onOpenTypeChart={onOpenTypeChart}
    />
  ) : null;

  const abilityGridElement = (
    <AbilityGrid
      abilities={activeChar.abilities}
      savingThrows={activeChar.savingThrows}
      profBonus={profBonus}
      isEditing={isEditing}
      onUpdateAbility={handleUpdateAbility}
      onToggleSaveProf={handleToggleSaveProf}
      onRollAbility={handleRollAbility}
      onRollSave={handleRollSave}
    />
  );

  const skillsElement = (
    <SkillsPanel
      abilities={activeChar.abilities}
      skills={activeChar.skills}
      profBonus={profBonus}
      isEditing={isEditing}
      onCycleSkillProf={handleCycleSkillProf}
      onRollSkill={handleRollSkill}
    />
  );

  const notesElement = (
    <section className="gba-panel p-3.5 sm:p-4">
      <label className="block font-display text-xs sm:text-sm font-bold text-[#231B15] dark:text-[#F3ECE1] mb-2">
        {isPokemon ? 'Pokémon Notes & Tactics' : 'Trainer Notes & Tactics'}
      </label>
      <textarea
        rows={4}
        value={activeChar.notes}
        onChange={(e) => {
          if (isPokemon) updatePokemon(activeChar.id, { notes: e.target.value });
          else updateTrainer({ notes: e.target.value });
        }}
        placeholder="Track battle tactics, evolution requirements, trainer paths, or session notes..."
        className="gba-well w-full px-3 py-2.5 text-sm text-[#231B15] dark:text-[#F3ECE1] placeholder:text-[#8C7664] dark:placeholder:text-[#8C7B6B] focus:outline-none"
      />
    </section>
  );

  return (
    <div className="flex-1 min-w-0 w-full flex flex-col min-h-0 overflow-hidden gba-canvas-bg">
      {/* Frozen Single-Row Roll Mode, Custom Modifier & Visibility Bar (< xl) */}
      <div className="xl:hidden shrink-0 z-20 bg-[#F4ECE0]/95 dark:bg-[#1A1613]/95 backdrop-blur-sm border-b border-[#D5C2AE] dark:border-[#3E342D] px-2.5 sm:px-4 py-1.5">
        <div className="flex items-center justify-between gap-1.5 flex-nowrap overflow-x-auto no-scrollbar">
          <div className="flex items-center gap-1.5 shrink-0 flex-nowrap">
            <RollModeToggle value={rollMode} onChange={setRollMode} size="sm" />
            <CustomModifierControl
              value={customRollModifier}
              onChange={setCustomRollModifier}
              compact
            />
          </div>

          <button
            type="button"
            onClick={() =>
              setRollVisibility(rollVisibility === 'visible' ? 'hidden' : 'visible')
            }
            className={`gba-btn h-8 sm:h-7 inline-flex items-center gap-1 px-2 text-xs font-medium cursor-pointer shrink-0 whitespace-nowrap ${
              rollVisibility === 'hidden'
                ? 'bg-[#6B21A8] border-[#581C87] text-white'
                : 'bg-[#FFFDF9] dark:bg-[#26211D] text-[#231B15] dark:text-[#F3ECE1] hover:bg-[#F5EFE2] dark:hover:bg-[#322B26]'
            }`}
            title="Toggle Visible vs Hidden (GM + Roller only)"
          >
            {rollVisibility === 'hidden' ? (
              <>
                <EyeOff className="w-3.5 h-3.5" />
                <span>GM</span>
              </>
            ) : (
              <>
                <Eye className="w-3.5 h-3.5 text-[#6D5848] dark:text-[#A89786]" />
                <span>All</span>
              </>
            )}
          </button>
        </div>
      </div>

      <main className="flex-1 min-w-0 w-full overflow-y-auto overflow-x-hidden p-3 sm:p-4 lg:p-5 pb-20 lg:pb-6 space-y-3">

      {/* Character Summary Hero Card */}
      <section
        style={{
          backgroundImage: `linear-gradient(125deg, ${primaryTypeHex}16 0%, ${secondaryTypeHex}0C 48%, var(--surface-card) 100%)`,
          borderColor: `${primaryTypeHex}66`,
        }}
        className="gba-panel p-3 sm:p-4 space-y-3"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-4">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-lg border border-[#CBB59D] dark:border-[#3E342D] bg-[#F7F1E4] dark:bg-[#26211D] shrink-0 overflow-hidden flex items-center justify-center">
              {showPortraitImg && portraitUrl ? (
                <img
                  src={portraitUrl}
                  alt={activeChar.name}
                  referrerPolicy="no-referrer"
                  onError={() => setFailedPortraitSrc(portraitUrl)}
                  className="w-full h-full object-cover object-top"
                />
              ) : isPokemon ? (
                <PokeballIcon variant="poke" className="w-6 h-6" />
              ) : (
                <User className="w-6 h-6 text-[#B91C1C] dark:text-red-400" />
              )}
            </div>

            <div className="space-y-1 min-w-0">
              {isEditing ? (
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={activeChar.name}
                    onChange={(e) =>
                      isPokemon
                        ? updatePokemon(activeChar.id, { name: e.target.value })
                        : updateTrainer({ name: e.target.value })
                    }
                    className="gba-well font-display text-base sm:text-lg font-bold px-2.5 py-1 text-[#231B15] dark:text-[#F3ECE1] w-full sm:w-auto"
                    aria-label="Character Name"
                  />
                  {isPokemon && (
                    <input
                      type="text"
                      value={activeChar.species}
                      onChange={(e) =>
                        updatePokemon(activeChar.id, { species: e.target.value })
                      }
                      placeholder="Species"
                      className="gba-well text-sm px-2.5 py-1.5 text-[#231B15] dark:text-[#F3ECE1] placeholder:text-[#8C7664] dark:placeholder:text-[#8C7B6B] w-full sm:w-auto"
                      aria-label="Pokémon Species"
                    />
                  )}
                </div>
              ) : (
                <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
                  <h1 className="font-display text-lg sm:text-xl font-bold tracking-tight text-[#231B15] dark:text-[#F3ECE1]">
                    {activeChar.name}
                  </h1>
                  {isPokemon && (
                    <span className="text-xs font-bold">
                      {activeChar.types.map((t, idx) => (
                        <span key={t}>
                          {idx > 0 && <span className="text-[#8C7664] dark:text-[#8C7B6B]"> / </span>}
                          <span className={TYPE_STYLES[t].text}>{t}</span>
                        </span>
                      ))}
                    </span>
                  )}
                  {hasActiveStatus && (
                    <span
                      className={`inline-flex items-center px-1.5 py-0.5 rounded border font-mono text-[10px] font-bold uppercase tracking-wider ${currentStatusMeta.badgeBg} ${currentStatusMeta.badgeText} ${currentStatusMeta.badgeBorder}`}
                    >
                      {currentStatusMeta.shortCode} · {currentStatusMeta.label}
                    </span>
                  )}
                </div>
              )}

              {isPokemon ? (
                <p className="text-xs sm:text-sm text-[#6D5848] dark:text-[#A89786] leading-snug">
                  {activeChar.species} · Lv.{activeChar.level} · SR {activeChar.sr} ·{' '}
                  {activeChar.nature} Nature
                  {activeChar.heldItem ? ` · Held: ${activeChar.heldItem}` : ''}
                </p>
              ) : (
                <p className="text-xs sm:text-sm text-[#6D5848] dark:text-[#A89786] flex flex-wrap items-center gap-x-1.5 gap-y-0.5 leading-snug">
                  <span>
                    {activeChar.trainerClass} · Lv.{activeChar.level}
                  </span>
                  {activeChar.origin && <span>· {activeChar.origin}</span>}
                  <span className="inline-flex items-center gap-1">
                    · <LeagueBadgeIcon className="w-3.5 h-3.5" /> {activeChar.badges} Badges
                  </span>
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 w-full sm:w-auto shrink-0 relative z-10">
            <button
              type="button"
              onClick={handleRollInitiative}
              className="gba-btn min-h-[44px] sm:min-h-0 flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3.5 py-2 sm:py-1.5 text-xs font-semibold text-[#92400E] dark:text-amber-300 bg-[#FEF3C7] dark:bg-amber-950/60 hover:bg-[#FDE68A] dark:hover:bg-amber-900/60 border-[#D97706]/60 dark:border-amber-700/60 cursor-pointer whitespace-nowrap"
            >
              <Dices className="w-3.5 h-3.5" />
              <span>Initiative</span>
              <span className="font-mono tabular-nums text-xs">
                {formatSignedModifier(initBonus)}
              </span>
            </button>

            {!isPokemon && isEditing && (
              <button
                type="button"
                onClick={resetTrainerToBlank}
                title="Clear Trainer sheet to blank level 1 defaults"
                className="gba-btn min-h-[44px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 px-3 py-2 sm:py-1.5 text-xs font-medium text-[#231B15] dark:text-[#F3ECE1] bg-[#FFFDF9] dark:bg-[#26211D] hover:bg-[#F5EFE2] dark:hover:bg-[#322B26] cursor-pointer whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Blank</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setIsEditing((prev) => !prev)}
              className={`gba-btn min-h-[44px] sm:min-h-0 flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3.5 py-2 sm:py-1.5 text-xs font-semibold cursor-pointer whitespace-nowrap ${
                isEditing
                  ? 'bg-[#15803D] hover:bg-[#166534] border-[#14532D] text-white'
                  : 'bg-[#FFFDF9] dark:bg-[#26211D] hover:bg-[#F5EFE2] dark:hover:bg-[#322B26] text-[#231B15] dark:text-[#F3ECE1]'
              }`}
            >
              {isEditing ? (
                <>
                  <Check className="w-3.5 h-3.5" />
                  <span>Done</span>
                </>
              ) : (
                <>
                  <Edit3 className="w-3.5 h-3.5 text-[#6D5848] dark:text-[#A89786]" />
                  <span>Edit Sheet</span>
                </>
              )}
            </button>
          </div>
        </div>

        {isPokemon ? (
          <PokemonTraitsSummary
            pokemon={activeChar}
            isSheetEditing={isEditing}
            linkedReadKey={trainerPoke5eKey}
            onSyncFromPoke5e={syncTraitsFromPoke5e}
            onUpdatePokemon={updatePokemon}
            onAddFeat={addPokemonFeat}
            onUpdateFeat={updatePokemonFeat}
            onRemoveFeat={removePokemonFeat}
            onAddExtraAbility={addPokemonExtraAbility}
            onUpdateExtraAbility={updatePokemonExtraAbility}
            onRemoveExtraAbility={removePokemonExtraAbility}
          />
        ) : (
          ((activeChar.feats?.length ?? 0) > 0 || Boolean(trainerPoke5eKey)) && (
            <div className="pt-3 border-t border-[#D5C2AE]/75 dark:border-[#3E342D] space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setIsTrainerFeatsOpen((prev) => !prev)}
                  className="flex items-baseline gap-2 min-w-0 flex-1 text-left group cursor-pointer"
                  aria-expanded={isTrainerFeatsOpen}
                >
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-[#9A3412] dark:text-amber-400 shrink-0">
                    Trainer Feats
                  </span>
                  <span className="text-xs font-mono text-[#6D5848] dark:text-[#A89786] shrink-0">
                    ({activeChar.feats?.length ?? 0})
                  </span>
                  {!isTrainerFeatsOpen && (activeChar.feats?.length ?? 0) > 0 && (
                    <span className="text-xs text-[#4B3B2E] dark:text-[#CFC1B2] truncate group-hover:underline">
                      {activeChar.feats?.map((f) => f.name).join(', ')}
                    </span>
                  )}
                </button>

                <div className="flex items-center gap-2.5 shrink-0">
                  {trainerPoke5eKey && (
                    <button
                      type="button"
                      disabled={isSyncingTrainerFeats}
                      onClick={async () => {
                        setIsSyncingTrainerFeats(true);
                        setTrainerSyncNotice(null);
                        try {
                          const result = await syncTraitsFromPoke5e();
                          setTrainerSyncNotice(result.message);
                        } finally {
                          setIsSyncingTrainerFeats(false);
                        }
                      }}
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-[#1D4ED8] dark:text-sky-400 hover:underline disabled:opacity-50 cursor-pointer"
                    >
                      <RefreshCw
                        className={`w-3 h-3 ${isSyncingTrainerFeats ? 'animate-spin' : ''}`}
                      />
                      <span>
                        {isSyncingTrainerFeats ? 'Menyinkronkan...' : 'Sync poke5e.app'}
                      </span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setIsTrainerFeatsOpen((prev) => !prev)}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-[#CBB59D] dark:border-[#3E342D] bg-[#FFFDF9] dark:bg-[#26211D] hover:bg-[#F5EFE2] dark:hover:bg-[#322B26] text-[11px] font-medium text-[#4B3B2E] dark:text-[#CFC1B2] cursor-pointer"
                    aria-expanded={isTrainerFeatsOpen}
                    aria-label={isTrainerFeatsOpen ? 'Tutup Trainer Feats' : 'Buka Trainer Feats'}
                  >
                    <span>{isTrainerFeatsOpen ? 'Tutup' : 'Buka'}</span>
                    {isTrainerFeatsOpen ? (
                      <ChevronUp className="w-3 h-3" />
                    ) : (
                      <ChevronDown className="w-3 h-3" />
                    )}
                  </button>
                </div>
              </div>
              {trainerSyncNotice && (
                <p className="text-[11px] font-medium text-[#1D4ED8] dark:text-sky-400">
                  {trainerSyncNotice}
                </p>
              )}
              {isTrainerFeatsOpen && (
                (activeChar.feats?.length ?? 0) > 0 ? (
                  <div className="divide-y divide-[#D5C2AE]/55 dark:divide-[#3E342D]/70">
                    {activeChar.feats?.map((feat) => (
                      <div key={feat.id} className="py-1.5 first:pt-0 last:pb-0 space-y-0.5">
                        <div className="text-xs sm:text-sm font-bold text-[#231B15] dark:text-[#F3ECE1]">
                          {feat.name}
                        </div>
                        {feat.description && (
                          <p className="text-xs text-[#4B3B2E] dark:text-[#CFC1B2] leading-relaxed">
                            {feat.description}
                          </p>
                        )}
                        {feat.notes && (
                          <p className="text-[11px] text-[#6D5848] dark:text-[#A89786]">
                            <span className="font-semibold">Catatan:</span> {feat.notes}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs italic text-[#6D5848] dark:text-[#A89786]">
                    Belum ada Trainer Feat di karakter poke5e.app ini.
                  </p>
                )
              )}
            </div>
          )
        )}
      </section>

      {/* Edit Metadata Row */}
      {isEditing && (
        <section className="gba-panel p-4 space-y-4">
          {isPokemon ? (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                <div>
                  <label className="block text-xs text-[#6D5848] dark:text-[#A89786] mb-1">Level</label>
                  <input
                    type="number"
                    min={1}
                    max={20}
                    value={activeChar.level}
                    onChange={(e) =>
                      updatePokemon(activeChar.id, {
                        level: Math.max(1, Math.min(20, parseInt(e.target.value || '1', 10))),
                      })
                    }
                    className="gba-well w-full px-2.5 py-1.5 text-xs font-mono text-[#231B15] dark:text-[#F3ECE1]"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#6D5848] dark:text-[#A89786] mb-1">SR</label>
                  <input
                    type="text"
                    value={activeChar.sr}
                    onChange={(e) => updatePokemon(activeChar.id, { sr: e.target.value })}
                    className="gba-well w-full px-2.5 py-1.5 text-xs font-mono text-[#231B15] dark:text-[#F3ECE1]"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#6D5848] dark:text-[#A89786] mb-1">Nature</label>
                  <input
                    type="text"
                    value={activeChar.nature}
                    onChange={(e) =>
                      updatePokemon(activeChar.id, { nature: e.target.value })
                    }
                    className="gba-well w-full px-2.5 py-1.5 text-xs text-[#231B15] dark:text-[#F3ECE1]"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#6D5848] dark:text-[#A89786] mb-1">Ability</label>
                  <input
                    type="text"
                    value={activeChar.ability}
                    onChange={(e) =>
                      updatePokemon(activeChar.id, { ability: e.target.value })
                    }
                    className="gba-well w-full px-2.5 py-1.5 text-xs text-[#231B15] dark:text-[#F3ECE1]"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#6D5848] dark:text-[#A89786] mb-1">Held Item</label>
                  <input
                    type="text"
                    value={activeChar.heldItem}
                    onChange={(e) =>
                      updatePokemon(activeChar.id, { heldItem: e.target.value })
                    }
                    className="gba-well w-full px-2.5 py-1.5 text-xs text-[#231B15] dark:text-[#F3ECE1]"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#6D5848] dark:text-[#A89786] mb-1">Status</label>
                  <select
                    value={currentStatusId}
                    onChange={(e) =>
                      updatePokemon(activeChar.id, { statusCondition: e.target.value })
                    }
                    className="gba-well w-full px-2.5 py-1.5 text-xs text-[#231B15] dark:text-[#F3ECE1]"
                  >
                    {STATUS_CONDITIONS.map((st) => (
                      <option
                        key={st.id}
                        value={st.id}
                        className="bg-[#FFFDF9] dark:bg-[#1E1A17] text-[#231B15] dark:text-[#F3ECE1]"
                      >
                        {st.id === 'Healthy' ? 'Healthy (None)' : `${st.label} (${st.shortCode})`}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* STAB Rule Mode & Custom Bonuses (poke5e.app settings) */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs text-[#6D5848] dark:text-[#A89786] mb-1">
                    STAB Formula (poke5e.app)
                  </label>
                  <select
                    value={activeChar.stabMode ?? 'proficiency'}
                    onChange={(e) =>
                      updatePokemon(activeChar.id, {
                        stabMode: e.target.value as StabMode,
                      })
                    }
                    className="gba-well w-full px-2.5 py-1.5 text-xs text-[#231B15] dark:text-[#F3ECE1]"
                  >
                    <option
                      value="proficiency"
                      className="bg-[#FFFDF9] dark:bg-[#1E1A17] text-[#231B15] dark:text-[#F3ECE1]"
                    >
                      Proficiency Bonus (poke5e.app Default)
                    </option>
                    <option
                      value="move-power"
                      className="bg-[#FFFDF9] dark:bg-[#1E1A17] text-[#231B15] dark:text-[#F3ECE1]"
                    >
                      Move Power Modifier
                    </option>
                    <option
                      value="legacy-level"
                      className="bg-[#FFFDF9] dark:bg-[#1E1A17] text-[#231B15] dark:text-[#F3ECE1]"
                    >
                      Legacy Level Table (Lv+1)/4
                    </option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-[#6D5848] dark:text-[#A89786] mb-1">
                    STAB Flat Bonus
                  </label>
                  <input
                    type="number"
                    value={activeChar.stabFlatBonus ?? 0}
                    onChange={(e) => {
                      const val = parseInt(e.target.value || '0', 10) || 0;
                      updatePokemon(activeChar.id, {
                        stabFlatBonus: val !== 0 ? val : undefined,
                      });
                    }}
                    className="gba-well w-full px-2.5 py-1.5 text-xs font-mono text-[#231B15] dark:text-[#F3ECE1]"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#6D5848] dark:text-[#A89786] mb-1">
                    Proficiency Override (kosong = auto)
                  </label>
                  <input
                    type="number"
                    value={activeChar.proficiencyOverride ?? ''}
                    placeholder={String(getProficiencyBonus(activeChar.level))}
                    onChange={(e) => {
                      const raw = e.target.value.trim();
                      updatePokemon(activeChar.id, {
                        proficiencyOverride: raw === '' ? undefined : parseInt(raw, 10) || 0,
                      });
                    }}
                    className="gba-well w-full px-2.5 py-1.5 text-xs font-mono text-[#231B15] dark:text-[#F3ECE1] placeholder:text-[#8C7664] dark:placeholder:text-[#8C7B6B]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs text-[#6D5848] dark:text-[#A89786] mb-1.5">
                  Types (select 1 or 2)
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {POKEMON_TYPES.map((t) => {
                    const selected = activeChar.types.includes(t);
                    const st = TYPE_STYLES[t];
                    return (
                      <button
                        key={t}
                        type="button"
                        onClick={() => togglePokemonType(activeChar, t)}
                        className={`px-2.5 py-1 font-mono text-[11px] font-bold uppercase rounded border cursor-pointer ${
                          selected
                            ? `${st.bg} ${st.text} ${st.border}`
                            : 'bg-[#FFFDF9] dark:bg-[#26211D] border-[#D5C2AE] dark:border-[#3E342D] text-[#6D5848] dark:text-[#A89786] hover:text-[#231B15] dark:hover:text-[#F3ECE1]'
                        }`}
                      >
                        {t}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs text-[#6D5848] dark:text-[#A89786]">
                    Ability Description
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      const pokeId = activeChar.id;
                      void findPoke5eCatalogAbility(activeChar.ability).then((match) => {
                        if (match) {
                          updatePokemon(pokeId, {
                            ability: match.name,
                            abilityDescription: match.description,
                          });
                        }
                      });
                    }}
                    className="text-[11px] font-medium text-[#1D4ED8] dark:text-sky-400 hover:underline cursor-pointer"
                  >
                    Muat dari poke5e.app
                  </button>
                </div>
                <textarea
                  rows={2}
                  value={activeChar.abilityDescription}
                  onChange={(e) =>
                    updatePokemon(activeChar.id, { abilityDescription: e.target.value })
                  }
                  className="gba-well w-full px-2.5 py-1.5 text-xs text-[#231B15] dark:text-[#F3ECE1] resize-y"
                />
              </div>

              <div>
                <label className="block text-xs text-[#6D5848] dark:text-[#A89786] mb-1">
                  Portrait URL (opsional — otomatis dari poke5e.app jika tersedia)
                </label>
                <input
                  type="url"
                  value={activeChar.avatarUrl || ''}
                  onChange={(e) =>
                    updatePokemon(activeChar.id, {
                      avatarUrl: e.target.value.trim() || undefined,
                    })
                  }
                  placeholder="https://poke5e.app/assets/pokemon/..."
                  className="gba-well w-full px-2.5 py-1.5 text-xs text-[#231B15] dark:text-[#F3ECE1] placeholder:text-[#8C7664] dark:placeholder:text-[#8C7B6B]"
                />
              </div>
            </>
          ) : (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                <div>
                  <label className="block text-xs text-[#6D5848] dark:text-[#A89786] mb-1">Level</label>
                  <input
                    type="number"
                    min={1}
                    max={20}
                    value={activeChar.level}
                    onChange={(e) =>
                      updateTrainer({
                        level: Math.max(1, Math.min(20, parseInt(e.target.value || '1', 10))),
                      })
                    }
                    className="gba-well w-full px-2.5 py-1.5 text-xs font-mono text-[#231B15] dark:text-[#F3ECE1]"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#6D5848] dark:text-[#A89786] mb-1">Class</label>
                  <input
                    type="text"
                    value={activeChar.trainerClass}
                    onChange={(e) => updateTrainer({ trainerClass: e.target.value })}
                    className="gba-well w-full px-2.5 py-1.5 text-xs text-[#231B15] dark:text-[#F3ECE1]"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#6D5848] dark:text-[#A89786] mb-1">Origin</label>
                  <input
                    type="text"
                    value={activeChar.origin}
                    onChange={(e) => updateTrainer({ origin: e.target.value })}
                    className="gba-well w-full px-2.5 py-1.5 text-xs text-[#231B15] dark:text-[#F3ECE1]"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#6D5848] dark:text-[#A89786] mb-1">Badges</label>
                  <input
                    type="number"
                    min={0}
                    value={activeChar.badges}
                    onChange={(e) =>
                      updateTrainer({ badges: Math.max(0, parseInt(e.target.value || '0', 10)) })
                    }
                    className="gba-well w-full px-2.5 py-1.5 text-xs font-mono text-[#231B15] dark:text-[#F3ECE1]"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#6D5848] dark:text-[#A89786] mb-1">Money (¥)</label>
                  <input
                    type="number"
                    min={0}
                    value={activeChar.money}
                    onChange={(e) =>
                      updateTrainer({ money: Math.max(0, parseInt(e.target.value || '0', 10)) })
                    }
                    className="gba-well w-full px-2.5 py-1.5 text-xs font-mono text-[#231B15] dark:text-[#F3ECE1]"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#6D5848] dark:text-[#A89786] mb-1">Paths / Specs</label>
                  <input
                    type="text"
                    value={activeChar.trainerPaths}
                    onChange={(e) => updateTrainer({ trainerPaths: e.target.value })}
                    className="gba-well w-full px-2.5 py-1.5 text-xs text-[#231B15] dark:text-[#F3ECE1]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs text-[#6D5848] dark:text-[#A89786] mb-1">
                  Portrait URL (otomatis terisi dari avatar sheet poke5e.app)
                </label>
                <input
                  type="url"
                  value={activeChar.avatarUrl || ''}
                  onChange={(e) =>
                    updateTrainer({ avatarUrl: e.target.value.trim() || undefined })
                  }
                  placeholder="https://..."
                  className="gba-well w-full px-2.5 py-1.5 text-xs text-[#231B15] dark:text-[#F3ECE1] placeholder:text-[#8C7664] dark:placeholder:text-[#8C7B6B]"
                />
              </div>
            </>
          )}
        </section>
      )}

      {/* Pokémon Status Condition Quick Tracker */}
      {isPokemon && (
        <section className="gba-panel px-3 py-2 space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <span className="text-xs font-semibold text-[#6D5848] dark:text-[#A89786] shrink-0">
              Status
            </span>
            <div className="flex flex-wrap items-center gap-1">
              {STATUS_CONDITIONS.map((cond) => {
                const isSelected = currentStatusId === cond.id;
                return (
                  <button
                    key={cond.id}
                    type="button"
                    onClick={() =>
                      updatePokemon(activeChar.id, {
                        statusCondition:
                          cond.id !== 'Healthy' && isSelected ? 'Healthy' : cond.id,
                      })
                    }
                    title={cond.ruleSummary}
                    aria-pressed={isSelected}
                    className={`px-2 py-0.5 rounded border text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                      isSelected
                        ? `${cond.solidBg} ${cond.solidText} border-black/20`
                        : 'bg-[#FFFDF9] dark:bg-[#26211D] border-[#D5C2AE] dark:border-[#3E342D] text-[#4B3B2E] dark:text-[#CFC1B2] hover:bg-[#F7F1E4] dark:hover:bg-[#322B26]'
                    }`}
                  >
                    <span className="font-mono text-[10px] font-bold">
                      {cond.id === 'Healthy' ? 'Healthy' : cond.shortCode}
                    </span>
                    {cond.id !== 'Healthy' && (
                      <span className="hidden sm:inline ml-1 font-sans font-medium">
                        {cond.label}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {hasActiveStatus && (() => {
            const endTurnDmg = getEndOfTurnStatusDamage(
              activeChar.statusCondition,
              profBonus
            );
            return (
              <div
                className={`flex flex-wrap items-center justify-between gap-2 px-2.5 py-2 rounded border text-xs ${currentStatusMeta.badgeBg} ${currentStatusMeta.badgeText} ${currentStatusMeta.badgeBorder}`}
              >
                <span className="leading-snug">
                  <strong className="font-bold">{currentStatusMeta.label}:</strong>{' '}
                  {endTurnDmg
                    ? `Otomatis -${endTurnDmg.amount} ${endTurnDmg.damageType} dmg (utamakan Temp HP) saat End Turn · ${currentStatusMeta.ruleSummary}`
                    : currentStatusMeta.ruleSummary}
                </span>

                {endTurnDmg && (
                  <button
                    type="button"
                    onClick={() => adjustHp(activeChar.id, -endTurnDmg.amount)}
                    title="Kurangi Temporary HP lebih dulu, lalu sisa damage mengurangi HP asli"
                    className="gba-btn px-2.5 py-1 text-[11px] font-semibold bg-[#FFFDF9] dark:bg-[#26211D] hover:bg-[#F7F1E4] dark:hover:bg-[#322B26] text-[#231B15] dark:text-[#F3ECE1] cursor-pointer whitespace-nowrap shrink-0"
                  >
                    Apply -{endTurnDmg.amount} Dmg
                  </button>
                )}
              </div>
            );
          })()}

          {obrState.isAvailable && (
            <div className="pt-2 border-t border-[#E6DAC8] dark:border-[#3E342D] space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 min-w-0 text-xs">
                  <Link2
                    className={`w-3.5 h-3.5 shrink-0 ${
                      activeChar.linkedTokenId
                        ? 'text-[#0284C7] dark:text-sky-400'
                        : 'text-[#8C7664] dark:text-[#8C7B6B]'
                    }`}
                  />
                  {activeChar.linkedTokenId ? (
                    <span className="text-[#4B3B2E] dark:text-[#CFC1B2] truncate">
                      Token:{' '}
                      <strong className="text-[#231B15] dark:text-[#F3ECE1] font-semibold">
                        {activeChar.linkedTokenName || 'Map Token'}
                      </strong>
                      {tokenInScene === false && (
                        <span className="ml-1.5 text-[#B45309] dark:text-amber-400">
                          (tidak ditemukan di scene ini)
                        </span>
                      )}
                    </span>
                  ) : (
                    <span className="text-[#6D5848] dark:text-[#A89786] truncate">
                      {selectionState.status === 'ready' && selectionState.tokenName
                        ? `Terpilih di peta: ${selectionState.tokenName}`
                        : selectionState.status === 'multiple'
                          ? `${selectionState.count} item terpilih — pilih 1 token`
                          : 'Pilih 1 token di peta lalu tekan Link'}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {activeChar.linkedTokenId ? (
                    <>
                      {selectionState.status === 'ready' &&
                        selectionState.tokenId &&
                        selectionState.tokenId !== activeChar.linkedTokenId && (
                          <button
                            type="button"
                            onClick={() => void handleLinkMapToken()}
                            title={`Pindahkan link ke ${selectionState.tokenName || 'token terpilih'}`}
                            className="gba-btn min-h-[38px] sm:min-h-0 inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold bg-[#0369A1] hover:bg-[#075985] border-[#0C4A6E] text-white cursor-pointer whitespace-nowrap shrink-0"
                          >
                            <Link2 className="w-3.5 h-3.5" />
                            <span>Relink</span>
                          </button>
                        )}
                      <button
                        type="button"
                        onClick={() => void handleRefreshMapToken()}
                        disabled={isSyncingToken}
                        title="Sinkronkan ulang HP, AC & Status ke token peta"
                        className="gba-btn min-h-[38px] sm:min-h-0 inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium bg-[#FFFDF9] dark:bg-[#26211D] hover:bg-[#F5EFE2] dark:hover:bg-[#322B26] text-[#231B15] dark:text-[#F3ECE1] cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-60"
                      >
                        <RefreshCw
                          className={`w-3.5 h-3.5 ${isSyncingToken ? 'animate-spin' : ''}`}
                        />
                        <span className="hidden sm:inline">Sync</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => unlinkPokemonToken(activeChar.id)}
                        title="Lepas link token dari Pokémon ini"
                        className="gba-btn min-h-[38px] sm:min-h-0 inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold bg-[#FFFDF9] dark:bg-[#26211D] hover:bg-rose-50 dark:hover:bg-rose-950/50 border-rose-300 dark:border-rose-700/60 text-[#B91C1C] dark:text-red-400 cursor-pointer whitespace-nowrap shrink-0"
                      >
                        <Unlink className="w-3.5 h-3.5" />
                        <span>Unlink</span>
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void handleLinkMapToken()}
                      className="gba-btn min-h-[38px] sm:min-h-0 inline-flex items-center gap-1.5 px-3 py-1 text-xs font-semibold bg-[#0369A1] hover:bg-[#075985] border-[#0C4A6E] text-white cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <Link2 className="w-3.5 h-3.5" />
                      <span>Link Token</span>
                    </button>
                  )}
                </div>
              </div>

              {tokenNotice && (
                <p className="text-xs text-[#B45309] dark:text-amber-400 leading-snug">{tokenNotice}</p>
              )}
            </div>
          )}
        </section>
      )}

      {/* Combat Vitals Strip */}
      <section className="grid grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-2">
        {/* Hit Points + Temporary HP */}
        {(() => {
          const currentTempHp = Math.max(0, Math.floor(activeChar.tempHp || 0));
          const tempPct =
            activeChar.hpMax > 0
              ? Math.max(0, Math.min(100, (currentTempHp / activeChar.hpMax) * 100))
              : currentTempHp > 0
                ? 100
                : 0;

          return (
            <div className="col-span-3 md:col-span-2 gba-panel p-2.5 sm:p-3 flex flex-col justify-between gap-2">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#6D5848] dark:text-[#A89786]">
                  <Heart className="w-3.5 h-3.5 text-[#C62828] dark:text-red-400" />
                  Hit Points
                </span>
                {isEditing ? (
                  <div className="flex items-center gap-1 text-xs font-mono flex-wrap justify-end">
                    <input
                      type="number"
                      value={activeChar.hpCurrent}
                      onChange={(e) => {
                        const val = Math.max(0, parseInt(e.target.value || '0', 10));
                        if (isPokemon) updatePokemon(activeChar.id, { hpCurrent: val });
                        else updateTrainer({ hpCurrent: val });
                      }}
                      className="gba-well w-14 px-1.5 py-0.5 text-right text-[#231B15] dark:text-[#F3ECE1]"
                    />
                    <span className="text-[#8C7664] dark:text-[#8C7B6B]">/</span>
                    <input
                      type="number"
                      value={activeChar.hpMax}
                      onChange={(e) => {
                        const val = Math.max(1, parseInt(e.target.value || '1', 10));
                        if (isPokemon) updatePokemon(activeChar.id, { hpMax: val });
                        else updateTrainer({ hpMax: val });
                      }}
                      className="gba-well w-14 px-1.5 py-0.5 text-right text-[#231B15] dark:text-[#F3ECE1]"
                    />
                    <span className="text-sky-600 dark:text-sky-400 font-bold ml-1">+</span>
                    <input
                      type="number"
                      min={0}
                      value={currentTempHp}
                      aria-label="Edit Temporary HP"
                      title="Edit Temporary HP langsung"
                      onChange={(e) => {
                        const val = Math.max(0, parseInt(e.target.value || '0', 10) || 0);
                        setTempHp(activeChar.id, val);
                      }}
                      className="gba-well w-12 px-1.5 py-0.5 text-right text-sky-700 dark:text-sky-300 border-sky-300 dark:border-sky-700/70"
                    />
                  </div>
                ) : (
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="font-mono tabular-nums text-base font-bold text-[#231B15] dark:text-[#F3ECE1]">
                      {activeChar.hpCurrent}{' '}
                      <span className="text-xs font-normal text-[#6D5848] dark:text-[#A89786]">
                        / {activeChar.hpMax}
                      </span>
                    </span>
                    {currentTempHp > 0 && (
                      <span
                        title="Temporary HP (dikurangi lebih dulu saat menerima damage)"
                        className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-sky-50 dark:bg-sky-950/60 border border-sky-300 dark:border-sky-700/70 font-mono tabular-nums text-xs font-bold text-sky-700 dark:text-sky-300 leading-none"
                      >
                        <Shield className="w-3 h-3 shrink-0" />
                        +{currentTempHp}
                      </span>
                    )}
                  </div>
                )}
              </div>

              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-[11px] font-bold text-[#6D5848] dark:text-[#A89786] leading-none">
                    HP
                  </span>
                  <div className="flex-1 h-2.5 rounded-full bg-[#E7DAC9] dark:bg-[#362D27] overflow-hidden">
                    <div
                      className={`h-full rounded-full ${hpBarColor} transition-all duration-150`}
                      style={{ width: `${hpPct}%` }}
                    />
                  </div>
                </div>

                {currentTempHp > 0 && (
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[10px] font-bold text-sky-700 dark:text-sky-300 leading-none">
                      THP
                    </span>
                    <div className="flex-1 h-1.5 rounded-full bg-sky-100 dark:bg-sky-950/60 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-sky-500 dark:bg-sky-400 transition-all duration-150"
                        style={{ width: `${tempPct}%` }}
                      />
                    </div>
                  </div>
                )}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => applyCustomHpDelta(-1)}
                  title="Kurangi Temporary HP lebih dulu, lalu sisa damage mengurangi HP asli"
                  className="gba-btn min-h-[40px] sm:min-h-0 flex-1 sm:flex-initial px-3 py-1.5 sm:py-1 text-xs font-semibold text-[#B91C1C] dark:text-red-400 bg-[#FFFDF9] dark:bg-[#26211D] hover:bg-rose-50 dark:hover:bg-rose-950/50 border-[#C62828]/60 dark:border-red-500/60 cursor-pointer"
                >
                  Damage
                </button>
                <input
                  type="number"
                  min={1}
                  value={hpDeltaInput}
                  onChange={(e) => setHpDeltaInput(e.target.value)}
                  aria-label="HP Adjustment Amount"
                  className="gba-well min-h-[40px] sm:min-h-0 w-16 px-2 py-1.5 sm:py-1 text-center font-mono font-bold text-xs text-[#231B15] dark:text-[#F3ECE1]"
                />
                <button
                  type="button"
                  onClick={() => applyCustomHpDelta(1)}
                  className="gba-btn min-h-[40px] sm:min-h-0 flex-1 sm:flex-initial px-3 py-1.5 sm:py-1 text-xs font-semibold text-[#15803D] dark:text-emerald-400 bg-[#FFFDF9] dark:bg-[#26211D] hover:bg-emerald-50 dark:hover:bg-emerald-950/50 border-[#16A34A]/60 dark:border-emerald-500/60 cursor-pointer"
                >
                  Heal
                </button>
              </div>

              {/* Manual Temporary HP Controls */}
              <div className="pt-2 border-t border-[#EFE5D6] dark:border-[#362D27] flex flex-wrap items-center gap-1.5">
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-sky-700 dark:text-sky-300 mr-auto whitespace-nowrap">
                  <Shield className="w-3.5 h-3.5 shrink-0" />
                  <span>Temp HP</span>
                </span>
                <button
                  type="button"
                  onClick={() => adjustTempHp(activeChar.id, -1)}
                  disabled={currentTempHp <= 0}
                  title="Kurangi Temporary HP sebesar 1"
                  aria-label="Kurangi Temporary HP 1"
                  className="gba-btn min-h-[34px] sm:min-h-0 px-2 py-1 text-xs font-mono font-bold text-[#4B3B2E] dark:text-[#CFC1B2] bg-[#FFFDF9] dark:bg-[#26211D] hover:bg-[#EFE5D6] dark:hover:bg-[#322B26] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                >
                  -1
                </button>
                <input
                  type="number"
                  min={1}
                  value={tempHpInput}
                  onChange={(e) => setTempHpInput(e.target.value)}
                  aria-label="Temporary HP Amount"
                  className="gba-well min-h-[34px] sm:min-h-0 w-14 px-1.5 py-1 text-center font-mono font-bold text-xs text-sky-700 dark:text-sky-300"
                />
                <button
                  type="button"
                  onClick={handleApplyTempHp}
                  title="Isi Temporary HP (mempertahankan nilai yang lebih besar sesuai aturan 5e)"
                  className="gba-btn min-h-[34px] sm:min-h-0 px-2.5 py-1 text-xs font-semibold text-sky-800 dark:text-sky-200 bg-sky-50 dark:bg-sky-950/60 hover:bg-sky-100 dark:hover:bg-sky-900/60 border-sky-400/70 dark:border-sky-600/70 cursor-pointer whitespace-nowrap"
                >
                  Set Temp
                </button>
                {currentTempHp > 0 && (
                  <button
                    type="button"
                    onClick={() => setTempHp(activeChar.id, 0)}
                    title="Hapus semua Temporary HP (reset ke 0)"
                    aria-label="Reset Temporary HP ke 0"
                    className="gba-btn min-h-[34px] sm:min-h-0 px-2 py-1 text-xs font-mono font-semibold text-[#6D5848] dark:text-[#A89786] hover:text-[#B91C1C] dark:hover:text-red-400 bg-[#FFFDF9] dark:bg-[#26211D] hover:bg-rose-50 dark:hover:bg-rose-950/50 cursor-pointer"
                  >
                    0
                  </button>
                )}
              </div>
            </div>
          );
        })()}

        {/* Armor Class */}
        <div className="col-span-1 gba-panel p-2.5 sm:p-3.5 flex flex-col justify-between">
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#6D5848] dark:text-[#A89786]">
            <Shield className="w-3.5 h-3.5 text-[#0284C7] dark:text-sky-400 shrink-0" />
            <span>AC</span>
          </span>
          {isEditing ? (
            <input
              type="number"
              value={activeChar.ac}
              onChange={(e) => {
                const ac = Math.max(1, parseInt(e.target.value || '10', 10));
                if (isPokemon) updatePokemon(activeChar.id, { ac });
                else updateTrainer({ ac });
              }}
              className="gba-well w-full sm:w-20 mt-2 px-2 py-1 font-mono text-base font-bold text-[#231B15] dark:text-[#F3ECE1]"
            />
          ) : (
            <span className="font-mono tabular-nums text-xl font-bold text-[#231B15] dark:text-[#F3ECE1] mt-1">
              {activeChar.ac}
            </span>
          )}
        </div>

        {/* Speed */}
        <div className="col-span-1 gba-panel p-2.5 sm:p-3.5 flex flex-col justify-between">
          <span className="text-xs font-semibold text-[#6D5848] dark:text-[#A89786]">Speed</span>
          {isEditing ? (
            <input
              type="number"
              value={activeChar.speed}
              onChange={(e) => {
                const speed = Math.max(0, parseInt(e.target.value || '30', 10));
                if (isPokemon) updatePokemon(activeChar.id, { speed });
                else updateTrainer({ speed });
              }}
              className="gba-well w-full sm:w-20 mt-2 px-2 py-1 font-mono text-base font-bold text-[#231B15] dark:text-[#F3ECE1]"
            />
          ) : (
            <span className="font-mono tabular-nums text-xl font-bold text-[#231B15] dark:text-[#F3ECE1] mt-1">
              {activeChar.speed}{' '}
              <span className="font-sans text-xs font-normal text-[#6D5848] dark:text-[#A89786]">ft</span>
            </span>
          )}
        </div>

        {/* Proficiency & STAB */}
        <div className="col-span-1 md:col-span-4 lg:col-span-1 gba-panel p-2.5 sm:p-3.5 flex flex-col justify-between">
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#6D5848] dark:text-[#A89786]">
            <Zap className="w-3.5 h-3.5 text-[#B45309] dark:text-amber-400 shrink-0" />
            <span className="truncate">{isPokemon ? 'Prof · STAB' : 'Prof'}</span>
          </span>
          <div className="flex flex-col sm:flex-row sm:items-baseline gap-0.5 sm:gap-2 mt-1">
            <span className="font-mono tabular-nums text-xl font-bold text-[#231B15] dark:text-[#F3ECE1]">
              +{profBonus}
            </span>
            {isPokemon && (
              <span className="font-mono tabular-nums text-xs font-bold text-[#B45309] dark:text-amber-400">
                STAB +{stabValue}
              </span>
            )}
          </div>
        </div>
      </section>

      {/* Mobile & Compact Popover Sub-Tabs (< lg) */}
      <div
        className="lg:hidden grid grid-cols-3 gap-1 p-1 rounded-lg border border-[#D5C2AE] dark:border-[#3E342D] bg-[#F4ECE0] dark:bg-[#1A1613]"
        role="tablist"
        aria-label="Character Sheet Sections"
      >
        {mobileTabs.map((tab) => {
          const isActive = mobileSubTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => setMobileSubTab(tab.id)}
              className={`min-h-[44px] px-2 py-2 rounded-md text-xs font-semibold whitespace-nowrap truncate cursor-pointer transition-colors ${
                isActive
                  ? 'bg-[#FFFDF9] dark:bg-[#26211D] text-[#B91C1C] dark:text-red-400 border border-[#CBB59D] dark:border-[#4A3E36]'
                  : 'text-[#6D5848] dark:text-[#A89786] hover:text-[#231B15] dark:hover:text-[#F3ECE1]'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Mobile Segmented View (< lg) */}
      <div className="lg:hidden space-y-3.5">
        {isPokemon ? (
          <>
            {mobileSubTab === 'moves' && pokemonMovesElement}
            {mobileSubTab === 'stats' && (
              <>
                {abilityGridElement}
                {skillsElement}
              </>
            )}
            {mobileSubTab === 'notes' && notesElement}
          </>
        ) : (
          <>
            {mobileSubTab === 'stats' && (
              <>
                {abilityGridElement}
                {skillsElement}
              </>
            )}
            {mobileSubTab === 'bag' && trainerBagElement}
            {mobileSubTab === 'notes' && notesElement}
          </>
        )}
      </div>

      {/* Desktop Multi-Section View (lg+) */}
      <div className="hidden lg:block space-y-4">
        {abilityGridElement}

        {isPokemon ? (
          <>
            {pokemonMovesElement}
            {skillsElement}
          </>
        ) : (
          <>
            {/* Trainer Skills sits directly below Stats & Saving Throws */}
            {skillsElement}
            {trainerBagElement}
          </>
        )}

        {notesElement}
      </div>
      </main>
    </div>
  );
}
