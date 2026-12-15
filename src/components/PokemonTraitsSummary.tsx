import {
  BookOpen,
  Check,
  ChevronDown,
  ChevronUp,
  Edit3,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { PokemonExtraAbility, PokemonFeat, PokemonSheet } from '../types/pokemon5e';
import {
  findPokemonFeatPreset,
  POKEMON_FEAT_PRESETS,
  PokemonFeatPreset,
} from '../utils/poke5eFeatsCatalog';
import {
  getPoke5eCatalogAbilities,
  Poke5eAbilityRef,
} from '../utils/poke5eImporter';

interface PokemonTraitsSummaryProps {
  pokemon: PokemonSheet;
  isSheetEditing: boolean;
  linkedReadKey?: string;
  onSyncFromPoke5e?: () => Promise<{
    ok: boolean;
    updatedPokemonCount: number;
    message: string;
  }>;
  onUpdatePokemon: (id: string, patch: Partial<PokemonSheet>) => void;
  onAddFeat: (pokemonId: string, feat: Omit<PokemonFeat, 'id'>) => void;
  onUpdateFeat: (
    pokemonId: string,
    featId: string,
    patch: Partial<PokemonFeat>
  ) => void;
  onRemoveFeat: (pokemonId: string, featId: string) => void;
  onAddExtraAbility: (
    pokemonId: string,
    ability: Omit<PokemonExtraAbility, 'id'>
  ) => void;
  onUpdateExtraAbility: (
    pokemonId: string,
    abilityId: string,
    patch: Partial<PokemonExtraAbility>
  ) => void;
  onRemoveExtraAbility: (pokemonId: string, abilityId: string) => void;
}

const LONG_DESCRIPTION_THRESHOLD = 190;
const autoSyncedTraitKeys = new Set<string>();

export function PokemonTraitsSummary({
  pokemon,
  isSheetEditing,
  linkedReadKey,
  onSyncFromPoke5e,
  onUpdatePokemon,
  onAddFeat,
  onUpdateFeat,
  onRemoveFeat,
  onAddExtraAbility,
  onUpdateExtraAbility,
  onRemoveExtraAbility,
}: PokemonTraitsSummaryProps) {
  const [catalogAbilities, setCatalogAbilities] = useState<Poke5eAbilityRef[]>([]);
  const [catalogLoaded, setCatalogLoaded] = useState(false);
  const [isSyncingPoke5e, setIsSyncingPoke5e] = useState(false);
  const [syncNotice, setSyncNotice] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);

  // Section collapse/expand state (compact by default)
  const [isAbilityOpen, setIsAbilityOpen] = useState(false);
  const [isFeatsOpen, setIsFeatsOpen] = useState(false);

  // Expand/collapse long descriptions cleanly
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});

  // Inline Ability Editor state (primary or extra)
  const [isEditingAbility, setIsEditingAbility] = useState(false);
  const [abilitySearch, setAbilitySearch] = useState('');
  const [showAbilityDropdown, setShowAbilityDropdown] = useState(false);
  const [editingExtraId, setEditingExtraId] = useState<string | null>(null);
  const [extraAbilityForm, setExtraAbilityForm] = useState<{
    name: string;
    description: string;
  }>({ name: '', description: '' });
  const [isAddingExtraAbility, setIsAddingExtraAbility] = useState(false);

  // Inline Feat Adder / Editor state
  const [isAddingFeat, setIsAddingFeat] = useState(false);
  const [featTab, setFeatTab] = useState<'preset' | 'custom'>('preset');
  const [featSearch, setFeatSearch] = useState('');
  const [customFeatName, setCustomFeatName] = useState('');
  const [customFeatDesc, setCustomFeatDesc] = useState('');
  const [editingFeatId, setEditingFeatId] = useState<string | null>(null);
  const [editingFeatDraft, setEditingFeatDraft] = useState<{
    name: string;
    description: string;
    notes: string;
  }>({ name: '', description: '', notes: '' });

  // Reset transient UI state when switching Pokémon
  useEffect(() => {
    setIsAbilityOpen(false);
    setIsFeatsOpen(false);
    setIsEditingAbility(false);
    setShowAbilityDropdown(false);
    setAbilitySearch('');
    setEditingExtraId(null);
    setIsAddingExtraAbility(false);
    setIsAddingFeat(false);
    setFeatSearch('');
    setCustomFeatName('');
    setCustomFeatDesc('');
    setEditingFeatId(null);
    setSyncNotice(null);
  }, [pokemon.id]);

  // Auto-read Feats & Abilities directly from poke5e.app when a linked Pokémon has never synced feats yet
  useEffect(() => {
    if (
      !linkedReadKey ||
      !onSyncFromPoke5e ||
      !pokemon.id.startsWith('poke5e-') ||
      pokemon.feats !== undefined
    ) {
      return;
    }
    const syncKey = `${linkedReadKey}:${pokemon.id}`;
    if (autoSyncedTraitKeys.has(syncKey)) return;
    autoSyncedTraitKeys.add(syncKey);

    let cancelled = false;
    setIsSyncingPoke5e(true);
    void onSyncFromPoke5e().then((res) => {
      if (!cancelled) {
        setIsSyncingPoke5e(false);
        if (!res.ok) {
          setSyncNotice({ ok: false, text: res.message });
        }
      }
    });
    return () => {
      cancelled = true;
    };
  }, [linkedReadKey, onSyncFromPoke5e, pokemon.id, pokemon.feats]);

  useEffect(() => {
    if (!syncNotice) return;
    const timer = window.setTimeout(() => setSyncNotice(null), 4000);
    return () => window.clearTimeout(timer);
  }, [syncNotice]);

  // Lazy-load poke5e.app abilities catalog when editing or when description needs lookup
  useEffect(() => {
    if (catalogLoaded) return;
    if (
      !isEditingAbility &&
      !isAddingExtraAbility &&
      !isSheetEditing &&
      Boolean(pokemon.abilityDescription?.trim())
    ) {
      return;
    }
    let cancelled = false;
    void getPoke5eCatalogAbilities().then((list) => {
      if (!cancelled) {
        setCatalogAbilities(list);
        setCatalogLoaded(true);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [
    catalogLoaded,
    isEditingAbility,
    isAddingExtraAbility,
    isSheetEditing,
    pokemon.abilityDescription,
  ]);

  const matchedPrimaryCatalog = useMemo(() => {
    const key = pokemon.ability.trim().toLowerCase();
    if (!key || key === 'none') return undefined;
    return catalogAbilities.find(
      (ab) =>
        ab.name.trim().toLowerCase() === key ||
        ab.id.trim().toLowerCase() === key ||
        ab.aliases?.some((a) => a.trim().toLowerCase() === key)
    );
  }, [catalogAbilities, pokemon.ability]);

  const filteredCatalogAbilities = useMemo(() => {
    const query = (abilitySearch || pokemon.ability || '').trim().toLowerCase();
    if (!query) return catalogAbilities.slice(0, 24);
    return catalogAbilities
      .filter(
        (ab) =>
          ab.name.toLowerCase().includes(query) ||
          ab.description.toLowerCase().includes(query)
      )
      .slice(0, 24);
  }, [abilitySearch, catalogAbilities, pokemon.ability]);

  const filteredExtraCatalogAbilities = useMemo(() => {
    const query = extraAbilityForm.name.trim().toLowerCase();
    if (!query) return catalogAbilities.slice(0, 18);
    return catalogAbilities
      .filter(
        (ab) =>
          ab.name.toLowerCase().includes(query) ||
          ab.description.toLowerCase().includes(query)
      )
      .slice(0, 18);
  }, [catalogAbilities, extraAbilityForm.name]);

  const filteredFeatPresets = useMemo(() => {
    const query = featSearch.trim().toLowerCase();
    if (!query) return POKEMON_FEAT_PRESETS;
    return POKEMON_FEAT_PRESETS.filter(
      (f) =>
        f.name.toLowerCase().includes(query) ||
        f.description.toLowerCase().includes(query) ||
        (f.qualifier ?? '').toLowerCase().includes(query)
    );
  }, [featSearch]);

  const existingFeatNames = useMemo(
    () =>
      new Set(
        (pokemon.feats ?? []).map((f) => f.name.trim().toLowerCase())
      ),
    [pokemon.feats]
  );

  const extraAbilities = pokemon.extraAbilities ?? [];
  const feats = pokemon.feats ?? [];

  const toggleExpanded = (key: string) => {
    setExpandedIds((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleSelectCatalogAbility = (ab: Poke5eAbilityRef) => {
    onUpdatePokemon(pokemon.id, {
      ability: ab.name,
      abilityDescription: ab.description,
    });
    setAbilitySearch(ab.name);
    setShowAbilityDropdown(false);
  };

  const handleAutoFillPrimaryDescription = async () => {
    const list =
      catalogAbilities.length > 0
        ? catalogAbilities
        : await getPoke5eCatalogAbilities();
    if (catalogAbilities.length === 0 && list.length > 0) {
      setCatalogAbilities(list);
      setCatalogLoaded(true);
    }
    const key = pokemon.ability.trim().toLowerCase();
    const match = list.find(
      (ab) =>
        ab.name.trim().toLowerCase() === key ||
        ab.id.trim().toLowerCase() === key ||
        ab.aliases?.some((a) => a.trim().toLowerCase() === key)
    );
    if (match) {
      onUpdatePokemon(pokemon.id, {
        ability: match.name,
        abilityDescription: match.description,
      });
    }
  };

  const handleAddPresetFeat = (preset: PokemonFeatPreset) => {
    onAddFeat(pokemon.id, {
      name: preset.name,
      description: preset.description,
      isCustom: false,
    });
    setIsAddingFeat(false);
    setFeatSearch('');
  };

  const handleCustomizePresetFeat = (preset: PokemonFeatPreset) => {
    setFeatTab('custom');
    setCustomFeatName(preset.name);
    setCustomFeatDesc(preset.description);
  };

  const handleSaveCustomFeat = () => {
    const name = customFeatName.trim();
    if (!name) return;
    const preset = findPokemonFeatPreset(name);
    onAddFeat(pokemon.id, {
      name,
      description: customFeatDesc.trim() || preset?.description || '',
      isCustom: !preset || customFeatDesc.trim() !== (preset?.description || ''),
    });
    setCustomFeatName('');
    setCustomFeatDesc('');
    setIsAddingFeat(false);
  };

  const handleSaveEditedFeat = (featId: string) => {
    const name = editingFeatDraft.name.trim();
    if (!name) return;
    const preset = findPokemonFeatPreset(name);
    const trimmedNotes = editingFeatDraft.notes.trim();
    onUpdateFeat(pokemon.id, featId, {
      name,
      description: editingFeatDraft.description.trim(),
      notes: trimmedNotes || undefined,
      isCustom:
        !preset ||
        editingFeatDraft.description.trim() !== (preset?.description || ''),
    });
    setEditingFeatId(null);
  };

  const handleManualSyncFromPoke5e = async () => {
    if (!onSyncFromPoke5e || isSyncingPoke5e) return;
    setIsSyncingPoke5e(true);
    setSyncNotice(null);
    try {
      const res = await onSyncFromPoke5e();
      setSyncNotice({ ok: res.ok, text: res.message });
    } finally {
      setIsSyncingPoke5e(false);
    }
  };

  const handleSaveNewExtraAbility = () => {
    const name = extraAbilityForm.name.trim();
    if (!name) return;
    onAddExtraAbility(pokemon.id, {
      name,
      description: extraAbilityForm.description.trim(),
    });
    setExtraAbilityForm({ name: '', description: '' });
    setIsAddingExtraAbility(false);
  };

  const primaryDesc = pokemon.abilityDescription?.trim() || '';
  const isPrimaryLong = primaryDesc.length > LONG_DESCRIPTION_THRESHOLD;
  const isPrimaryExpanded = Boolean(expandedIds['primary-ability']);

  const extraAbilitiesLabel =
    extraAbilities.length > 0 ? ` (+${extraAbilities.length})` : '';
  const featPreviewLabel = feats.map((f) => f.name).join(', ');

  return (
    <div className="pt-3 border-t border-[#D5C2AE]/75 dark:border-[#3E342D] space-y-2.5">
      {/* Abilities Section */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => {
              setIsAbilityOpen((prev) => {
                const next = !prev;
                if (!next) {
                  setIsEditingAbility(false);
                  setIsAddingExtraAbility(false);
                  setEditingExtraId(null);
                }
                return next;
              });
            }}
            className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 min-w-0 text-left group cursor-pointer"
            aria-expanded={isAbilityOpen}
          >
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[#9A3412] dark:text-amber-400">
              Ability
            </span>
            <span className="text-xs sm:text-sm font-bold text-[#231B15] dark:text-[#F3ECE1] group-hover:underline">
              {pokemon.ability || 'None'}
              {extraAbilitiesLabel && (
                <span className="font-normal text-[#6D5848] dark:text-[#A89786]">
                  {extraAbilitiesLabel}
                </span>
              )}
            </span>
          </button>

          <div className="flex items-center gap-2.5 shrink-0">
            {isAbilityOpen && !primaryDesc && matchedPrimaryCatalog && (
              <button
                type="button"
                onClick={() => void handleAutoFillPrimaryDescription()}
                className="text-[11px] font-medium text-[#1D4ED8] dark:text-sky-400 hover:underline cursor-pointer"
              >
                Isi otomatis
              </button>
            )}
            {isAbilityOpen && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setIsAddingExtraAbility((prev) => !prev);
                    setExtraAbilityForm({ name: '', description: '' });
                  }}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-[#6D5848] dark:text-[#A89786] hover:text-[#231B15] dark:hover:text-[#F3ECE1] cursor-pointer"
                  title="Tambah Ability tambahan (misalnya Hidden Ability)"
                >
                  <Plus className="w-3 h-3" />
                  <span>Extra</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIsEditingAbility((prev) => !prev);
                    setAbilitySearch(pokemon.ability === 'None' ? '' : pokemon.ability);
                    setShowAbilityDropdown(false);
                  }}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-[#6D5848] dark:text-[#A89786] hover:text-[#231B15] dark:hover:text-[#F3ECE1] cursor-pointer"
                  title="Edit Ability"
                >
                  {isEditingAbility ? (
                    <>
                      <Check className="w-3 h-3 text-[#15803D] dark:text-emerald-400" />
                      <span className="text-[#15803D] dark:text-emerald-400">Selesai</span>
                    </>
                  ) : (
                    <>
                      <Edit3 className="w-3 h-3" />
                      <span>Edit</span>
                    </>
                  )}
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => {
                setIsAbilityOpen((prev) => {
                  const next = !prev;
                  if (!next) {
                    setIsEditingAbility(false);
                    setIsAddingExtraAbility(false);
                    setEditingExtraId(null);
                  }
                  return next;
                });
              }}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-[#CBB59D] dark:border-[#3E342D] bg-[#FFFDF9] dark:bg-[#26211D] hover:bg-[#F5EFE2] dark:hover:bg-[#322B26] text-[11px] font-medium text-[#4B3B2E] dark:text-[#CFC1B2] cursor-pointer"
              aria-expanded={isAbilityOpen}
              aria-label={isAbilityOpen ? 'Tutup bagian Ability' : 'Buka bagian Ability'}
            >
              <span>{isAbilityOpen ? 'Tutup' : 'Buka'}</span>
              {isAbilityOpen ? (
                <ChevronUp className="w-3 h-3" />
              ) : (
                <ChevronDown className="w-3 h-3" />
              )}
            </button>
          </div>
        </div>

        {isAbilityOpen && (
          <>

        {isEditingAbility ? (
          <div className="pt-1 space-y-2">
            <div className="relative">
              <div className="flex items-center gap-1.5">
                <div className="relative flex-1">
                  <Search className="w-3.5 h-3.5 text-[#8C7664] dark:text-[#8C7B6B] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={pokemon.ability}
                    onFocus={() => setShowAbilityDropdown(true)}
                    onChange={(e) => {
                      const val = e.target.value;
                      setAbilitySearch(val);
                      setShowAbilityDropdown(true);
                      onUpdatePokemon(pokemon.id, { ability: val });
                    }}
                    placeholder="Cari Ability poke5e.app atau ketik manual..."
                    className="gba-well w-full pl-8 pr-2.5 py-1.5 text-xs text-[#231B15] dark:text-[#F3ECE1] placeholder:text-[#8C7664] dark:placeholder:text-[#8C7B6B]"
                    aria-label="Pokemon Ability Name"
                  />
                </div>
                {matchedPrimaryCatalog && (
                  <button
                    type="button"
                    onClick={() => handleSelectCatalogAbility(matchedPrimaryCatalog)}
                    className="gba-btn px-2.5 py-1.5 text-[11px] font-medium bg-[#FFFDF9] dark:bg-[#26211D] text-[#1D4ED8] dark:text-sky-400 cursor-pointer whitespace-nowrap"
                  >
                    Sync poke5e.app
                  </button>
                )}
              </div>

              {showAbilityDropdown && filteredCatalogAbilities.length > 0 && (
                <div className="mt-1 max-h-44 overflow-y-auto rounded-md border border-[#CBB59D] dark:border-[#3E342D] bg-[#FFFDF9] dark:bg-[#1E1A17] shadow-lg divide-y divide-[#D5C2AE]/50 dark:divide-[#3E342D]/60">
                  {filteredCatalogAbilities.map((ab) => (
                    <button
                      key={ab.id}
                      type="button"
                      onClick={() => handleSelectCatalogAbility(ab)}
                      className="w-full text-left px-2.5 py-1.5 hover:bg-[#F5EFE2] dark:hover:bg-[#2A2420] cursor-pointer"
                    >
                      <div className="text-xs font-semibold text-[#231B15] dark:text-[#F3ECE1]">
                        {ab.name}
                      </div>
                      <div className="text-[11px] text-[#6D5848] dark:text-[#A89786] line-clamp-1">
                        {ab.description}
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <textarea
              rows={2}
              value={pokemon.abilityDescription}
              onChange={(e) =>
                onUpdatePokemon(pokemon.id, { abilityDescription: e.target.value })
              }
              placeholder="Deskripsi efek Ability (otomatis dari poke5e.app atau edit manual)..."
              className="gba-well w-full px-2.5 py-1.5 text-xs text-[#231B15] dark:text-[#F3ECE1] placeholder:text-[#8C7664] dark:placeholder:text-[#8C7B6B] resize-y"
              aria-label="Pokemon Ability Description"
            />
          </div>
        ) : primaryDesc ? (
          <div>
            <p
              className={`text-xs sm:text-[13px] text-[#4B3B2E] dark:text-[#CFC1B2] leading-relaxed ${
                isPrimaryLong && !isPrimaryExpanded ? 'line-clamp-2' : ''
              }`}
            >
              {primaryDesc}
            </p>
            {isPrimaryLong && (
              <button
                type="button"
                onClick={() => toggleExpanded('primary-ability')}
                className="mt-0.5 inline-flex items-center gap-0.5 text-[11px] font-medium text-[#6D5848] dark:text-[#A89786] hover:text-[#231B15] dark:hover:text-[#F3ECE1] cursor-pointer"
              >
                {isPrimaryExpanded ? (
                  <>
                    <span>Ringkas</span>
                    <ChevronUp className="w-3 h-3" />
                  </>
                ) : (
                  <>
                    <span>Selengkapnya</span>
                    <ChevronDown className="w-3 h-3" />
                  </>
                )}
              </button>
            )}
          </div>
        ) : (
          <p className="text-xs italic text-[#8C7664] dark:text-[#8C7B6B]">
            Belum ada deskripsi Ability. Klik Edit untuk memilih dari poke5e.app atau menulis manual.
          </p>
        )}

        {/* Extra Abilities (e.g., from Hidden Ability feat) */}
        {extraAbilities.map((ab) => {
          const isEditingThis = editingExtraId === ab.id;
          const desc = ab.description?.trim() || '';
          const isLong = desc.length > LONG_DESCRIPTION_THRESHOLD;
          const isExpanded = Boolean(expandedIds[`extra-${ab.id}`]);

          return (
            <div
              key={ab.id}
              className="pt-2 border-t border-[#D5C2AE]/50 dark:border-[#3E342D]/60 space-y-1"
            >
              {isEditingThis ? (
                <div className="space-y-1.5">
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={ab.name}
                      onChange={(e) =>
                        onUpdateExtraAbility(pokemon.id, ab.id, {
                          name: e.target.value,
                        })
                      }
                      placeholder="Nama Ability tambahan"
                      className="gba-well flex-1 px-2.5 py-1 text-xs text-[#231B15] dark:text-[#F3ECE1]"
                    />
                    <button
                      type="button"
                      onClick={() => setEditingExtraId(null)}
                      className="text-[11px] font-medium text-[#15803D] dark:text-emerald-400 cursor-pointer"
                    >
                      Selesai
                    </button>
                  </div>
                  <textarea
                    rows={2}
                    value={ab.description}
                    onChange={(e) =>
                      onUpdateExtraAbility(pokemon.id, ab.id, {
                        description: e.target.value,
                      })
                    }
                    placeholder="Deskripsi Ability tambahan..."
                    className="gba-well w-full px-2.5 py-1.5 text-xs text-[#231B15] dark:text-[#F3ECE1] resize-y"
                  />
                </div>
              ) : (
                <>
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex flex-wrap items-baseline gap-x-2">
                      <span className="text-[11px] font-medium text-[#6D5848] dark:text-[#A89786]">
                        Extra Ability ·
                      </span>
                      <span className="text-xs font-semibold text-[#231B15] dark:text-[#F3ECE1]">
                        {ab.name}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => setEditingExtraId(ab.id)}
                        className="text-[11px] text-[#6D5848] dark:text-[#A89786] hover:text-[#231B15] dark:hover:text-[#F3ECE1] cursor-pointer"
                        aria-label={`Edit ${ab.name}`}
                      >
                        <Edit3 className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onRemoveExtraAbility(pokemon.id, ab.id)}
                        className="text-[11px] text-[#B91C1C] dark:text-red-400 hover:opacity-80 cursor-pointer"
                        aria-label={`Hapus ${ab.name}`}
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                  {desc && (
                    <div>
                      <p
                        className={`text-xs text-[#4B3B2E] dark:text-[#CFC1B2] leading-relaxed ${
                          isLong && !isExpanded ? 'line-clamp-2' : ''
                        }`}
                      >
                        {desc}
                      </p>
                      {isLong && (
                        <button
                          type="button"
                          onClick={() => toggleExpanded(`extra-${ab.id}`)}
                          className="mt-0.5 inline-flex items-center gap-0.5 text-[11px] font-medium text-[#6D5848] dark:text-[#A89786] hover:text-[#231B15] dark:hover:text-[#F3ECE1] cursor-pointer"
                        >
                          {isExpanded ? 'Ringkas' : 'Selengkapnya'}
                        </button>
                      )}
                    </div>
                  )}
                </>
              )}
            </div>
          );
        })}

        {isAddingExtraAbility && (
          <div className="pt-2 border-t border-[#D5C2AE]/60 dark:border-[#3E342D]/70 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold text-[#231B15] dark:text-[#F3ECE1]">
                Tambah Ability Tambahan (mis. Hidden Ability)
              </span>
              <button
                type="button"
                onClick={() => setIsAddingExtraAbility(false)}
                className="text-[#6D5848] dark:text-[#A89786] hover:text-[#231B15] dark:hover:text-[#F3ECE1] cursor-pointer"
                aria-label="Tutup form Ability tambahan"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <input
              type="text"
              value={extraAbilityForm.name}
              onChange={(e) =>
                setExtraAbilityForm((prev) => ({ ...prev, name: e.target.value }))
              }
              placeholder="Cari atau ketik nama Ability..."
              className="gba-well w-full px-2.5 py-1.5 text-xs text-[#231B15] dark:text-[#F3ECE1]"
            />
            {extraAbilityForm.name.trim() &&
              filteredExtraCatalogAbilities.length > 0 && (
                <div className="max-h-32 overflow-y-auto rounded border border-[#CBB59D] dark:border-[#3E342D] bg-[#FFFDF9] dark:bg-[#1E1A17] divide-y divide-[#D5C2AE]/50 dark:divide-[#3E342D]/60">
                  {filteredExtraCatalogAbilities.map((ab) => (
                    <button
                      key={ab.id}
                      type="button"
                      onClick={() =>
                        setExtraAbilityForm({
                          name: ab.name,
                          description: ab.description,
                        })
                      }
                      className="w-full text-left px-2.5 py-1 hover:bg-[#F5EFE2] dark:hover:bg-[#2A2420] cursor-pointer"
                    >
                      <span className="text-xs font-medium text-[#231B15] dark:text-[#F3ECE1]">
                        {ab.name}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            <textarea
              rows={2}
              value={extraAbilityForm.description}
              onChange={(e) =>
                setExtraAbilityForm((prev) => ({
                  ...prev,
                  description: e.target.value,
                }))
              }
              placeholder="Deskripsi efek Ability..."
              className="gba-well w-full px-2.5 py-1.5 text-xs text-[#231B15] dark:text-[#F3ECE1] resize-y"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setIsAddingExtraAbility(false)}
                className="gba-btn px-2.5 py-1 text-xs bg-[#FFFDF9] dark:bg-[#26211D] text-[#6D5848] dark:text-[#A89786] cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={!extraAbilityForm.name.trim()}
                onClick={handleSaveNewExtraAbility}
                className="gba-btn px-3 py-1 text-xs font-semibold bg-[#15803D] hover:bg-[#166534] disabled:opacity-50 border-[#14532D] text-white cursor-pointer"
              >
                Simpan Ability
              </button>
            </div>
          </div>
        )}
          </>
        )}
      </div>

      {/* Feats Section */}
      <div className="pt-2 border-t border-[#D5C2AE]/75 dark:border-[#3E342D] space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => {
              setIsFeatsOpen((prev) => {
                const next = !prev;
                if (!next) {
                  setIsAddingFeat(false);
                  setEditingFeatId(null);
                }
                return next;
              });
            }}
            className="flex items-baseline gap-2 min-w-0 flex-1 text-left group cursor-pointer"
            aria-expanded={isFeatsOpen}
          >
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[#9A3412] dark:text-amber-400 shrink-0">
              Feats
            </span>
            <span className="text-xs font-mono text-[#6D5848] dark:text-[#A89786] shrink-0">
              ({feats.length})
            </span>
            {!isFeatsOpen && featPreviewLabel && (
              <span className="text-xs text-[#4B3B2E] dark:text-[#CFC1B2] truncate group-hover:underline">
                {featPreviewLabel}
              </span>
            )}
          </button>

          <div className="flex items-center gap-2.5 shrink-0">
            {linkedReadKey && onSyncFromPoke5e && (
              <button
                type="button"
                disabled={isSyncingPoke5e}
                onClick={() => void handleManualSyncFromPoke5e()}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-[#1D4ED8] dark:text-sky-400 hover:underline disabled:opacity-60 cursor-pointer"
                title="Baca ulang Ability & Feat langsung dari sheet poke5e.app"
              >
                <RefreshCw
                  className={`w-3 h-3 ${isSyncingPoke5e ? 'animate-spin' : ''}`}
                />
                <span>{isSyncingPoke5e ? 'Membaca...' : 'Sync poke5e.app'}</span>
              </button>
            )}
            {isFeatsOpen && (
              <button
                type="button"
                onClick={() => {
                  setIsAddingFeat((prev) => !prev);
                  setFeatTab('preset');
                }}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#15803D] dark:text-emerald-400 hover:underline cursor-pointer"
              >
                {isAddingFeat ? (
                  <>
                    <X className="w-3 h-3" />
                    <span>Tutup Form</span>
                  </>
                ) : (
                  <>
                    <Plus className="w-3 h-3" />
                    <span>Tambah Feat</span>
                  </>
                )}
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setIsFeatsOpen((prev) => {
                  const next = !prev;
                  if (!next) {
                    setIsAddingFeat(false);
                    setEditingFeatId(null);
                  }
                  return next;
                });
              }}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-[#CBB59D] dark:border-[#3E342D] bg-[#FFFDF9] dark:bg-[#26211D] hover:bg-[#F5EFE2] dark:hover:bg-[#322B26] text-[11px] font-medium text-[#4B3B2E] dark:text-[#CFC1B2] cursor-pointer"
              aria-expanded={isFeatsOpen}
              aria-label={isFeatsOpen ? 'Tutup bagian Feats' : 'Buka bagian Feats'}
            >
              <span>{isFeatsOpen ? 'Tutup' : 'Buka'}</span>
              {isFeatsOpen ? (
                <ChevronUp className="w-3 h-3" />
              ) : (
                <ChevronDown className="w-3 h-3" />
              )}
            </button>
          </div>
        </div>

        {syncNotice && (
          <p
            className={`text-[11px] ${
              syncNotice.ok
                ? 'text-[#15803D] dark:text-emerald-400'
                : 'text-[#B91C1C] dark:text-red-400'
            }`}
          >
            {syncNotice.text}
          </p>
        )}

        {isFeatsOpen && (
          <>
            {feats.length === 0 && !isAddingFeat && (
              <p className="text-xs text-[#8C7664] dark:text-[#8C7B6B]">
                {isSyncingPoke5e
                  ? 'Membaca Feat dari poke5e.app...'
                  : 'Belum ada Feat. Tambahkan preset Feat poke5e.app atau Feat kustom.'}
              </p>
            )}

            {feats.length > 0 && (
          <div className="divide-y divide-[#D5C2AE]/55 dark:divide-[#3E342D]/70">
            {feats.map((feat) => {
              const isEditingThis = editingFeatId === feat.id;
              const desc = feat.description?.trim() || '';
              const isLong = desc.length > LONG_DESCRIPTION_THRESHOLD;
              const isExpanded = Boolean(expandedIds[`feat-${feat.id}`]);
              const presetMeta = findPokemonFeatPreset(feat.name);

              return (
                <div key={feat.id} className="py-1.5 first:pt-0 last:pb-0">
                  {isEditingThis ? (
                    <div className="space-y-1.5 py-1">
                      <input
                        type="text"
                        value={editingFeatDraft.name}
                        onChange={(e) =>
                          setEditingFeatDraft((prev) => ({
                            ...prev,
                            name: e.target.value,
                          }))
                        }
                        placeholder="Nama Feat"
                        className="gba-well w-full px-2.5 py-1.5 text-xs font-semibold text-[#231B15] dark:text-[#F3ECE1]"
                      />
                      <textarea
                        rows={3}
                        value={editingFeatDraft.description}
                        onChange={(e) =>
                          setEditingFeatDraft((prev) => ({
                            ...prev,
                            description: e.target.value,
                          }))
                        }
                        placeholder="Deskripsi aturan Feat..."
                        className="gba-well w-full px-2.5 py-1.5 text-xs text-[#231B15] dark:text-[#F3ECE1] resize-y"
                      />
                      <input
                        type="text"
                        value={editingFeatDraft.notes}
                        onChange={(e) =>
                          setEditingFeatDraft((prev) => ({
                            ...prev,
                            notes: e.target.value,
                          }))
                        }
                        placeholder="Catatan/pilihan Feat opsional (mis. tipe elemen, terrain, +1 stat)..."
                        className="gba-well w-full px-2.5 py-1.5 text-xs text-[#231B15] dark:text-[#F3ECE1]"
                      />
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setEditingFeatId(null)}
                          className="gba-btn px-2.5 py-1 text-xs bg-[#FFFDF9] dark:bg-[#26211D] text-[#6D5848] dark:text-[#A89786] cursor-pointer"
                        >
                          Batal
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSaveEditedFeat(feat.id)}
                          className="gba-btn px-3 py-1 text-xs font-semibold bg-[#15803D] hover:bg-[#166534] border-[#14532D] text-white cursor-pointer"
                        >
                          Simpan
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-0.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex flex-wrap items-baseline gap-x-1.5 min-w-0">
                          <span className="text-xs sm:text-sm font-bold text-[#231B15] dark:text-[#F3ECE1]">
                            {feat.name}
                          </span>
                          {(feat.isCustom || presetMeta?.qualifier) && (
                            <span className="text-[11px] font-medium text-[#6D5848] dark:text-[#A89786]">
                              ·{' '}
                              {feat.isCustom
                                ? 'Custom'
                                : presetMeta?.qualifier}
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-2 shrink-0 pt-0.5">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingFeatId(feat.id);
                              setEditingFeatDraft({
                                name: feat.name,
                                description: feat.description,
                                notes: feat.notes || '',
                              });
                            }}
                            className="text-[#6D5848] dark:text-[#A89786] hover:text-[#231B15] dark:hover:text-[#F3ECE1] cursor-pointer"
                            aria-label={`Edit feat ${feat.name}`}
                            title="Edit Feat"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onRemoveFeat(pokemon.id, feat.id)}
                            className="text-[#B91C1C] dark:text-red-400 hover:opacity-80 cursor-pointer"
                            aria-label={`Hapus feat ${feat.name}`}
                            title="Hapus Feat"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      {desc ? (
                        <div>
                          <p
                            className={`text-xs sm:text-[13px] text-[#4B3B2E] dark:text-[#CFC1B2] leading-relaxed ${
                              isLong && !isExpanded ? 'line-clamp-2' : ''
                            }`}
                          >
                            {desc}
                          </p>
                          {isLong && (
                            <button
                              type="button"
                              onClick={() => toggleExpanded(`feat-${feat.id}`)}
                              className="mt-0.5 inline-flex items-center gap-0.5 text-[11px] font-medium text-[#6D5848] dark:text-[#A89786] hover:text-[#231B15] dark:hover:text-[#F3ECE1] cursor-pointer"
                            >
                              {isExpanded ? (
                                <>
                                  <span>Ringkas</span>
                                  <ChevronUp className="w-3 h-3" />
                                </>
                              ) : (
                                <>
                                  <span>Selengkapnya</span>
                                  <ChevronDown className="w-3 h-3" />
                                </>
                              )}
                            </button>
                          )}
                        </div>
                      ) : (
                        <p className="text-xs italic text-[#8C7664] dark:text-[#8C7B6B]">
                          Tidak ada deskripsi.
                        </p>
                      )}

                      {feat.notes && (
                        <p className="text-[11px] text-[#6D5848] dark:text-[#A89786] pt-0.5">
                          <span className="font-semibold">Catatan:</span> {feat.notes}
                        </p>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Inline Preset + Custom Feat Adder */}
        {isAddingFeat && (
          <div className="pt-2.5 border-t border-[#D5C2AE]/70 dark:border-[#3E342D] space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex rounded-md border border-[#CBB59D] dark:border-[#3E342D] bg-[#F7F1E4] dark:bg-[#26211D] p-0.5">
                <button
                  type="button"
                  onClick={() => setFeatTab('preset')}
                  className={`px-2.5 py-1 text-[11px] font-semibold rounded cursor-pointer ${
                    featTab === 'preset'
                      ? 'bg-[#FFFDF9] dark:bg-[#1E1A17] text-[#231B15] dark:text-[#F3ECE1] shadow-xs'
                      : 'text-[#6D5848] dark:text-[#A89786]'
                  }`}
                >
                  Preset poke5e.app
                </button>
                <button
                  type="button"
                  onClick={() => setFeatTab('custom')}
                  className={`px-2.5 py-1 text-[11px] font-semibold rounded cursor-pointer ${
                    featTab === 'custom'
                      ? 'bg-[#FFFDF9] dark:bg-[#1E1A17] text-[#231B15] dark:text-[#F3ECE1] shadow-xs'
                      : 'text-[#6D5848] dark:text-[#A89786]'
                  }`}
                >
                  Feat Kustom
                </button>
              </div>

              <a
                href="https://poke5e.app/rules/abilities"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-[11px] font-medium text-[#6D5848] dark:text-[#A89786] hover:text-[#231B15] dark:hover:text-[#F3ECE1]"
              >
                <BookOpen className="w-3 h-3" />
                <span>Referensi poke5e.app</span>
              </a>
            </div>

            {featTab === 'preset' ? (
              <div className="space-y-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-[#8C7664] dark:text-[#8C7B6B] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={featSearch}
                    onChange={(e) => setFeatSearch(e.target.value)}
                    placeholder="Cari Feat (mis. AC Up, Extra Move, Gifted, Tough)..."
                    className="gba-well w-full pl-8 pr-2.5 py-1.5 text-xs text-[#231B15] dark:text-[#F3ECE1] placeholder:text-[#8C7664] dark:placeholder:text-[#8C7B6B]"
                  />
                </div>

                <div className="max-h-56 overflow-y-auto divide-y divide-[#D5C2AE]/55 dark:divide-[#3E342D]/70 border-y border-[#D5C2AE]/70 dark:border-[#3E342D]">
                  {filteredFeatPresets.length === 0 ? (
                    <div className="py-3 text-xs text-[#8C7664] dark:text-[#8C7B6B]">
                      Preset tidak ditemukan. Gunakan tab{' '}
                      <button
                        type="button"
                        onClick={() => {
                          setFeatTab('custom');
                          setCustomFeatName(featSearch);
                        }}
                        className="font-semibold underline text-[#231B15] dark:text-[#F3ECE1] cursor-pointer"
                      >
                        Feat Kustom
                      </button>
                      .
                    </div>
                  ) : (
                    filteredFeatPresets.map((preset) => {
                      const alreadyAdded = existingFeatNames.has(
                        preset.name.toLowerCase()
                      );
                      return (
                        <div
                          key={preset.id}
                          className="py-2 flex items-start justify-between gap-3"
                        >
                          <div className="min-w-0 space-y-0.5">
                            <div className="flex flex-wrap items-baseline gap-x-1.5">
                              <span className="text-xs font-bold text-[#231B15] dark:text-[#F3ECE1]">
                                {preset.name}
                              </span>
                              <span className="text-[11px] text-[#6D5848] dark:text-[#A89786]">
                                ·{' '}
                                {preset.qualifier ||
                                  (preset.category === 'dnd'
                                    ? 'D&D Feat'
                                    : 'Pokémon Feat')}
                              </span>
                            </div>
                            <p className="text-[11px] text-[#4B3B2E] dark:text-[#CFC1B2] line-clamp-2 leading-relaxed">
                              {preset.description}
                            </p>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0 pt-0.5">
                            <button
                              type="button"
                              onClick={() => handleCustomizePresetFeat(preset)}
                              className="px-2 py-1 text-[11px] font-medium text-[#6D5848] dark:text-[#A89786] hover:text-[#231B15] dark:hover:text-[#F3ECE1] cursor-pointer"
                              title="Sesuaikan teks sebelum menambahkan"
                            >
                              Ubah
                            </button>
                            <button
                              type="button"
                              onClick={() => handleAddPresetFeat(preset)}
                              className={`gba-btn px-2.5 py-1 text-[11px] font-semibold cursor-pointer whitespace-nowrap ${
                                alreadyAdded
                                  ? 'bg-[#FFFDF9] dark:bg-[#26211D] text-[#6D5848] dark:text-[#A89786]'
                                  : 'bg-[#15803D] hover:bg-[#166534] border-[#14532D] text-white'
                              }`}
                            >
                              {alreadyAdded ? '+ Lagi' : '+ Tambah'}
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            ) : (
              <div className="space-y-2">
                <input
                  type="text"
                  value={customFeatName}
                  onChange={(e) => setCustomFeatName(e.target.value)}
                  placeholder="Nama Feat kustom..."
                  className="gba-well w-full px-2.5 py-1.5 text-xs text-[#231B15] dark:text-[#F3ECE1] placeholder:text-[#8C7664] dark:placeholder:text-[#8C7B6B]"
                />
                <textarea
                  rows={3}
                  value={customFeatDesc}
                  onChange={(e) => setCustomFeatDesc(e.target.value)}
                  placeholder="Deskripsi mekanik / efek Feat..."
                  className="gba-well w-full px-2.5 py-1.5 text-xs text-[#231B15] dark:text-[#F3ECE1] placeholder:text-[#8C7664] dark:placeholder:text-[#8C7B6B] resize-y"
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setIsAddingFeat(false)}
                    className="gba-btn px-2.5 py-1 text-xs bg-[#FFFDF9] dark:bg-[#26211D] text-[#6D5848] dark:text-[#A89786] cursor-pointer"
                  >
                    Batal
                  </button>
                  <button
                    type="button"
                    disabled={!customFeatName.trim()}
                    onClick={handleSaveCustomFeat}
                    className="gba-btn px-3 py-1 text-xs font-semibold bg-[#15803D] hover:bg-[#166534] disabled:opacity-50 border-[#14532D] text-white cursor-pointer"
                  >
                    Simpan Feat
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
          </>
        )}
      </div>
    </div>
  );
}
