import OBR, {
  buildLabel,
  buildPath,
  buildShape,
  buildText,
  Command,
  isLabel,
  isPath,
  isShape,
  isText,
  Item,
  PathCommand,
} from '@owlbear-rodeo/sdk';
import { PokemonSheet } from '../types/pokemon5e';
import {
  getStatusConditionMeta,
  isStatusConditionActive,
} from './pokemon5eRules';

export const TOKEN_LINK_META_KEY = 'com.pokemon5e.character-sheet/token-link';

export type OverlayRole =
  | 'hp-bg'
  | 'hp-fill'
  | 'hp-label'
  | 'status-badge'
  | 'ac-shield'
  | 'ac-text';

interface TokenLinkMetadata {
  pokemonId: string;
  tokenId: string;
  role: OverlayRole;
}

export interface MapSelectionTokenState {
  sceneReady: boolean;
  status: 'unavailable' | 'scene-not-ready' | 'empty' | 'multiple' | 'non-token' | 'ready';
  count: number;
  tokenId?: string;
  tokenName?: string;
}

export interface TokenOverlaySyncResult {
  ok: boolean;
  reason?: 'unavailable' | 'scene-not-ready' | 'missing-token' | 'error';
  mode?: 'shared' | 'local';
}

const syncQueues = new Map<string, Promise<TokenOverlaySyncResult>>();

function getOverlayMeta(item: Item): TokenLinkMetadata | null {
  const raw = item.metadata?.[TOKEN_LINK_META_KEY];
  if (!raw || typeof raw !== 'object') return null;
  const candidate = raw as Partial<TokenLinkMetadata>;
  if (
    typeof candidate.pokemonId === 'string' &&
    typeof candidate.tokenId === 'string' &&
    typeof candidate.role === 'string'
  ) {
    return candidate as TokenLinkMetadata;
  }
  return null;
}

function isLinkableMapToken(item: Item): boolean {
  if (getOverlayMeta(item)) return false;
  if (item.layer === 'CHARACTER' || item.layer === 'MOUNT' || item.layer === 'PROP') {
    return true;
  }
  return item.type === 'IMAGE' && item.layer !== 'MAP';
}

export async function getSelectedMapTokenInfo(): Promise<MapSelectionTokenState> {
  if (!OBR.isAvailable || !OBR.isReady) {
    return { sceneReady: false, status: 'unavailable', count: 0 };
  }

  try {
    const sceneReady = await OBR.scene.isReady();
    if (!sceneReady) {
      return { sceneReady: false, status: 'scene-not-ready', count: 0 };
    }

    const selection = await OBR.player.getSelection();
    if (!selection || selection.length === 0) {
      return { sceneReady: true, status: 'empty', count: 0 };
    }

    if (selection.length > 1) {
      return { sceneReady: true, status: 'multiple', count: selection.length };
    }

    const items = await OBR.scene.items.getItems([selection[0]]);
    const target = items[0];
    if (!target || !isLinkableMapToken(target)) {
      return { sceneReady: true, status: 'non-token', count: 1 };
    }

    return {
      sceneReady: true,
      status: 'ready',
      count: 1,
      tokenId: target.id,
      tokenName: target.name?.trim() || 'Token',
    };
  } catch {
    return { sceneReady: false, status: 'unavailable', count: 0 };
  }
}

export async function getSceneTokenPresence(
  tokenIds: string[]
): Promise<Set<string> | null> {
  if (!OBR.isAvailable || !OBR.isReady || tokenIds.length === 0) return null;
  try {
    const ready = await OBR.scene.isReady();
    if (!ready) return null;
    const found = await OBR.scene.items.getItems(tokenIds);
    return new Set(found.map((item) => item.id));
  } catch {
    return null;
  }
}

export async function clearPokemonTokenOverlay(
  tokenId: string,
  pokemonId?: string
): Promise<void> {
  if (!OBR.isAvailable || !OBR.isReady || !tokenId) return;
  try {
    const sceneReady = await OBR.scene.isReady();
    if (!sceneReady) return;

    const [sharedAttachments, localAttachments] = await Promise.all([
      OBR.scene.items.getItemAttachments([tokenId]).catch(() => [] as Item[]),
      OBR.scene.local.getItemAttachments([tokenId]).catch(() => [] as Item[]),
    ]);

    const matchesTarget = (item: Item) => {
      const meta = getOverlayMeta(item);
      if (!meta) return false;
      return !pokemonId || meta.pokemonId === pokemonId || meta.tokenId === tokenId;
    };

    const sharedIds = sharedAttachments.filter(matchesTarget).map((item) => item.id);
    const localIds = localAttachments.filter(matchesTarget).map((item) => item.id);

    await Promise.all([
      sharedIds.length > 0
        ? OBR.scene.items.deleteItems(sharedIds).catch(() => {})
        : Promise.resolve(),
      localIds.length > 0
        ? OBR.scene.local.deleteItems(localIds).catch(() => {})
        : Promise.resolve(),
    ]);
  } catch {
    // Ignore cleanup errors when scene closes
  }
}

async function runSyncPokemonTokenOverlay(
  pokemon: PokemonSheet
): Promise<TokenOverlaySyncResult> {
  const tokenId = pokemon.linkedTokenId;
  if (!tokenId || !OBR.isAvailable || !OBR.isReady) {
    return { ok: false, reason: 'unavailable' };
  }

  try {
    const sceneReady = await OBR.scene.isReady();
    if (!sceneReady) {
      return { ok: false, reason: 'scene-not-ready' };
    }

    const [token] = await OBR.scene.items.getItems([tokenId]);
    if (!token) {
      return { ok: false, reason: 'missing-token' };
    }

    const [bounds, dpi, canCreateShared, canUpdateShared, canDeleteShared] =
      await Promise.all([
        OBR.scene.items.getItemBounds([tokenId]),
        OBR.scene.grid.getDpi().catch(() => 150),
        OBR.player.hasPermission('ATTACHMENT_CREATE').catch(() => false),
        OBR.player.hasPermission('ATTACHMENT_UPDATE').catch(() => false),
        OBR.player.hasPermission('ATTACHMENT_DELETE').catch(() => false),
      ]);

    const safeDpi = Number.isFinite(dpi) && dpi > 0 ? dpi : 150;
    const tokenWidth = Math.max(safeDpi * 0.5, bounds.width || safeDpi);
    const tokenHeight = Math.max(safeDpi * 0.5, bounds.height || safeDpi);
    const barWidth = Math.max(safeDpi * 0.72, tokenWidth * 0.9);
    const barHeight = Math.max(12, Math.round(safeDpi * 0.1));
    const pad = Math.max(2, Math.round(barHeight * 0.14));
    const strokeWidth = Math.max(2, Math.round(barHeight * 0.15));
    const barX = bounds.center.x - barWidth / 2;
    const barY = bounds.max.y + Math.max(3, Math.round(safeDpi * 0.025));

    const hpMax = Math.max(1, Math.floor(pokemon.hpMax || 1));
    const hpCurrent = Math.max(0, Math.floor(pokemon.hpCurrent || 0));
    const hpRatio = Math.max(0, Math.min(1, hpCurrent / hpMax));
    const innerMaxWidth = Math.max(4, barWidth - pad * 2);
    const fillWidth = hpCurrent > 0 ? Math.max(2, innerMaxWidth * hpRatio) : 1;
    const fillHeight = Math.max(4, barHeight - pad * 2);
    const hpColor =
      hpRatio > 0.5 ? '#38D46A' : hpRatio > 0.2 ? '#F8B828' : '#F04848';
    const hpLabelText =
      pokemon.tempHp > 0
        ? `${hpCurrent}/${hpMax} (+${pokemon.tempHp})`
        : `${hpCurrent}/${hpMax}`;
    const labelFontSize = Math.max(9, Math.round(barHeight * 0.72));

    const hasStatus = isStatusConditionActive(pokemon.statusCondition);
    const statusMeta = getStatusConditionMeta(pokemon.statusCondition);
    const statusPos = {
      x: bounds.max.x - Math.max(8, tokenWidth * 0.14),
      y: bounds.min.y + Math.max(4, tokenHeight * 0.05),
    };

    const acValue = Math.max(
      0,
      Math.floor(Number.isFinite(pokemon.ac) ? pokemon.ac : 10)
    );
    const acLabelText = String(acValue);
    const shieldWidth = Math.max(
      22,
      Math.round(Math.min(safeDpi * 0.25, tokenWidth * 0.28))
    );
    const shieldHeight = Math.round(shieldWidth * 1.14);
    const shieldStrokeWidth = Math.max(2, Math.round(shieldWidth * 0.08));
    const shieldX = bounds.min.x + Math.max(2, Math.round(tokenWidth * 0.02));
    const shieldY = bounds.min.y + Math.max(2, Math.round(tokenHeight * 0.02));
    const shieldCommands: PathCommand[] = [
      [Command.MOVE, shieldWidth * 0.5, 0],
      [Command.LINE, shieldWidth * 0.96, shieldHeight * 0.12],
      [Command.LINE, shieldWidth * 0.92, shieldHeight * 0.52],
      [
        Command.QUAD,
        shieldWidth * 0.84,
        shieldHeight * 0.82,
        shieldWidth * 0.5,
        shieldHeight,
      ],
      [
        Command.QUAD,
        shieldWidth * 0.16,
        shieldHeight * 0.82,
        shieldWidth * 0.08,
        shieldHeight * 0.52,
      ],
      [Command.LINE, shieldWidth * 0.04, shieldHeight * 0.12],
      [Command.CLOSE],
    ];
    const acTextHeight = Math.round(shieldHeight * 0.86);
    const acTextY = shieldY + Math.round(shieldHeight * 0.05);
    const acFontSize = Math.max(
      10,
      Math.round(shieldWidth * (acLabelText.length >= 3 ? 0.35 : 0.45))
    );

    const baseZ = typeof token.zIndex === 'number' ? token.zIndex : 0;

    const useShared = canCreateShared && canUpdateShared && canDeleteShared;
    const targetApi = useShared ? OBR.scene.items : OBR.scene.local;
    const staleApi = useShared ? OBR.scene.local : OBR.scene.items;

    const [targetAttachments, staleAttachments] = await Promise.all([
      targetApi.getItemAttachments([tokenId]).catch(() => [] as Item[]),
      staleApi.getItemAttachments([tokenId]).catch(() => [] as Item[]),
    ]);

    // Clean up any leftover overlays in the alternate store (e.g. after permission switch)
    const staleIds = staleAttachments
      .filter((item) => Boolean(getOverlayMeta(item)))
      .map((item) => item.id);
    if (staleIds.length > 0) {
      await staleApi.deleteItems(staleIds).catch(() => {});
    }

    const existingByRole = new Map<OverlayRole, Item>();
    const idsToDelete: string[] = [];

    for (const item of targetAttachments) {
      const meta = getOverlayMeta(item);
      if (!meta) continue;
      if (meta.role === 'status-badge' && !hasStatus) {
        idsToDelete.push(item.id);
        continue;
      }
      if (existingByRole.has(meta.role)) {
        idsToDelete.push(item.id);
        continue;
      }
      existingByRole.set(meta.role, item);
    }

    if (idsToDelete.length > 0) {
      await targetApi.deleteItems(idsToDelete).catch(() => {});
    }

    const makeMeta = (role: OverlayRole): Record<string, TokenLinkMetadata> => ({
      [TOKEN_LINK_META_KEY]: {
        pokemonId: pokemon.id,
        tokenId,
        role,
      },
    });

    const itemsToAdd: Item[] = [];
    const idsToUpdate: string[] = [];

    const existingBg = existingByRole.get('hp-bg');
    if (existingBg && isShape(existingBg)) {
      idsToUpdate.push(existingBg.id);
    } else {
      if (existingBg) await targetApi.deleteItems([existingBg.id]).catch(() => {});
      itemsToAdd.push(
        buildShape()
          .name(`${pokemon.name} HP Track`)
          .shapeType('RECTANGLE')
          .width(barWidth)
          .height(barHeight)
          .position({ x: barX, y: barY })
          .fillColor('#090D12')
          .fillOpacity(0.92)
          .strokeColor('#090D12')
          .strokeOpacity(1)
          .strokeWidth(strokeWidth)
          .attachedTo(tokenId)
          .layer('ATTACHMENT')
          .locked(true)
          .disableHit(true)
          .disableAttachmentBehavior(['ROTATION'])
          .zIndex(baseZ + 1)
          .metadata(makeMeta('hp-bg'))
          .build()
      );
    }

    const existingFill = existingByRole.get('hp-fill');
    if (existingFill && isShape(existingFill)) {
      idsToUpdate.push(existingFill.id);
    } else {
      if (existingFill) await targetApi.deleteItems([existingFill.id]).catch(() => {});
      itemsToAdd.push(
        buildShape()
          .name(`${pokemon.name} HP Bar`)
          .shapeType('RECTANGLE')
          .width(fillWidth)
          .height(fillHeight)
          .position({ x: barX + pad, y: barY + pad })
          .fillColor(hpColor)
          .fillOpacity(hpCurrent > 0 ? 1 : 0)
          .strokeColor(hpColor)
          .strokeOpacity(0)
          .strokeWidth(0)
          .attachedTo(tokenId)
          .layer('ATTACHMENT')
          .locked(true)
          .disableHit(true)
          .disableAttachmentBehavior(['ROTATION'])
          .zIndex(baseZ + 2)
          .metadata(makeMeta('hp-fill'))
          .build()
      );
    }

    const existingHpLabel = existingByRole.get('hp-label');
    if (existingHpLabel && isText(existingHpLabel)) {
      idsToUpdate.push(existingHpLabel.id);
    } else {
      if (existingHpLabel) await targetApi.deleteItems([existingHpLabel.id]).catch(() => {});
      itemsToAdd.push(
        buildText()
          .name(`${pokemon.name} HP Text`)
          .textType('PLAIN')
          .plainText(hpLabelText)
          .width(barWidth)
          .height(barHeight)
          .fontFamily('JetBrains Mono, monospace')
          .fontSize(labelFontSize)
          .fontWeight(700)
          .lineHeight(1)
          .textAlign('CENTER')
          .textAlignVertical('MIDDLE')
          .fillColor('#FFFFFF')
          .fillOpacity(1)
          .strokeColor('#090D12')
          .strokeOpacity(1)
          .strokeWidth(2)
          .position({ x: barX, y: barY })
          .attachedTo(tokenId)
          .layer('ATTACHMENT')
          .locked(true)
          .disableHit(true)
          .disableAttachmentBehavior(['ROTATION'])
          .zIndex(baseZ + 3)
          .metadata(makeMeta('hp-label'))
          .build()
      );
    }

    const existingAcShield = existingByRole.get('ac-shield');
    if (existingAcShield && isPath(existingAcShield)) {
      idsToUpdate.push(existingAcShield.id);
    } else {
      if (existingAcShield) {
        await targetApi.deleteItems([existingAcShield.id]).catch(() => {});
      }
      itemsToAdd.push(
        buildPath()
          .name(`${pokemon.name} AC Shield`)
          .commands(shieldCommands)
          .fillColor('#0F172A')
          .fillOpacity(0.95)
          .strokeColor('#38BDF8')
          .strokeOpacity(1)
          .strokeWidth(shieldStrokeWidth)
          .position({ x: shieldX, y: shieldY })
          .attachedTo(tokenId)
          .layer('ATTACHMENT')
          .locked(true)
          .disableHit(true)
          .disableAttachmentBehavior(['ROTATION'])
          .zIndex(baseZ + 4)
          .metadata(makeMeta('ac-shield'))
          .build()
      );
    }

    const existingAcText = existingByRole.get('ac-text');
    if (existingAcText && isText(existingAcText)) {
      idsToUpdate.push(existingAcText.id);
    } else {
      if (existingAcText) {
        await targetApi.deleteItems([existingAcText.id]).catch(() => {});
      }
      itemsToAdd.push(
        buildText()
          .name(`${pokemon.name} AC (${acLabelText})`)
          .textType('PLAIN')
          .plainText(acLabelText)
          .width(shieldWidth)
          .height(acTextHeight)
          .fontFamily('JetBrains Mono, monospace')
          .fontSize(acFontSize)
          .fontWeight(700)
          .lineHeight(1)
          .textAlign('CENTER')
          .textAlignVertical('MIDDLE')
          .fillColor('#FFFFFF')
          .fillOpacity(1)
          .strokeColor('#090D12')
          .strokeOpacity(1)
          .strokeWidth(2)
          .position({ x: shieldX, y: acTextY })
          .attachedTo(tokenId)
          .layer('ATTACHMENT')
          .locked(true)
          .disableHit(true)
          .disableAttachmentBehavior(['ROTATION'])
          .zIndex(baseZ + 5)
          .metadata(makeMeta('ac-text'))
          .build()
      );
    }

    const existingStatus = existingByRole.get('status-badge');
    if (hasStatus) {
      if (existingStatus && isLabel(existingStatus)) {
        idsToUpdate.push(existingStatus.id);
      } else {
        if (existingStatus) await targetApi.deleteItems([existingStatus.id]).catch(() => {});
        itemsToAdd.push(
          buildLabel()
            .name(`${pokemon.name} Status (${statusMeta.shortCode})`)
            .plainText(statusMeta.shortCode)
            .fontFamily('JetBrains Mono, monospace')
            .fontSize(13)
            .fontWeight(700)
            .lineHeight(1.1)
            .padding(5)
            .fillColor('#FFFFFF')
            .backgroundColor(statusMeta.solidHex)
            .backgroundOpacity(0.96)
            .cornerRadius(6)
            .pointerDirection('DOWN')
            .pointerWidth(6)
            .pointerHeight(5)
            .minViewScale(0.65)
            .maxViewScale(1.15)
            .position(statusPos)
            .attachedTo(tokenId)
            .layer('ATTACHMENT')
            .locked(true)
            .disableHit(true)
            .disableAttachmentBehavior(['ROTATION'])
            .zIndex(baseZ + 6)
            .metadata(makeMeta('status-badge'))
            .build()
        );
      }
    }

    if (idsToUpdate.length > 0) {
      await targetApi.updateItems(idsToUpdate, (drafts) => {
        for (const draft of drafts) {
          const meta = getOverlayMeta(draft);
          if (!meta) continue;
          draft.metadata[TOKEN_LINK_META_KEY] = {
            pokemonId: pokemon.id,
            tokenId,
            role: meta.role,
          };

          if (meta.role === 'hp-bg' && isShape(draft)) {
            draft.name = `${pokemon.name} HP Track`;
            draft.width = barWidth;
            draft.height = barHeight;
            draft.position = { x: barX, y: barY };
            draft.style.strokeWidth = strokeWidth;
            draft.zIndex = baseZ + 1;
          } else if (meta.role === 'hp-fill' && isShape(draft)) {
            draft.name = `${pokemon.name} HP Bar`;
            draft.width = fillWidth;
            draft.height = fillHeight;
            draft.position = { x: barX + pad, y: barY + pad };
            draft.style.fillColor = hpColor;
            draft.style.fillOpacity = hpCurrent > 0 ? 1 : 0;
            draft.zIndex = baseZ + 2;
          } else if (meta.role === 'hp-label' && isText(draft)) {
            draft.name = `${pokemon.name} HP Text`;
            draft.text.type = 'PLAIN';
            draft.text.plainText = hpLabelText;
            draft.text.width = barWidth;
            draft.text.height = barHeight;
            draft.text.style.fontSize = labelFontSize;
            draft.position = { x: barX, y: barY };
            draft.zIndex = baseZ + 3;
          } else if (meta.role === 'ac-shield' && isPath(draft)) {
            draft.name = `${pokemon.name} AC Shield`;
            draft.commands = shieldCommands;
            draft.position = { x: shieldX, y: shieldY };
            draft.style.fillColor = '#0F172A';
            draft.style.fillOpacity = 0.95;
            draft.style.strokeColor = '#38BDF8';
            draft.style.strokeOpacity = 1;
            draft.style.strokeWidth = shieldStrokeWidth;
            draft.zIndex = baseZ + 4;
          } else if (meta.role === 'ac-text' && isText(draft)) {
            draft.name = `${pokemon.name} AC (${acLabelText})`;
            draft.text.type = 'PLAIN';
            draft.text.plainText = acLabelText;
            draft.text.width = shieldWidth;
            draft.text.height = acTextHeight;
            draft.text.style.fontSize = acFontSize;
            draft.position = { x: shieldX, y: acTextY };
            draft.zIndex = baseZ + 5;
          } else if (meta.role === 'status-badge' && isLabel(draft)) {
            draft.name = `${pokemon.name} Status (${statusMeta.shortCode})`;
            draft.text.plainText = statusMeta.shortCode;
            draft.style.backgroundColor = statusMeta.solidHex;
            draft.position = statusPos;
            draft.zIndex = baseZ + 6;
          }
        }
      });
    }

    if (itemsToAdd.length > 0) {
      await targetApi.addItems(itemsToAdd);
    }

    return { ok: true, mode: useShared ? 'shared' : 'local' };
  } catch {
    return { ok: false, reason: 'error' };
  }
}

export function syncPokemonTokenOverlay(
  pokemon: PokemonSheet
): Promise<TokenOverlaySyncResult> {
  if (!pokemon.linkedTokenId) {
    return Promise.resolve({ ok: false, reason: 'unavailable' });
  }
  const key = pokemon.linkedTokenId;
  const previous = syncQueues.get(key) ?? Promise.resolve({ ok: true });
  const next = previous
    .catch(() => ({ ok: false as const }))
    .then(() => runSyncPokemonTokenOverlay(pokemon));
  syncQueues.set(key, next);
  void next.finally(() => {
    if (syncQueues.get(key) === next) {
      syncQueues.delete(key);
    }
  });
  return next;
}

export async function syncAllLinkedPokemonTokens(
  pokemonList: PokemonSheet[]
): Promise<void> {
  const linked = pokemonList.filter((p) => Boolean(p.linkedTokenId));
  if (linked.length === 0) return;
  await Promise.all(linked.map((mon) => syncPokemonTokenOverlay(mon)));
}

export function subscribeTokenSelectionAndScene(
  onUpdate: () => void
): () => void {
  if (!OBR.isAvailable || !OBR.isReady) {
    return () => {};
  }

  const unsubPlayer = OBR.player.onChange(() => {
    onUpdate();
  });
  const unsubSceneReady = OBR.scene.onReadyChange(() => {
    onUpdate();
  });

  return () => {
    unsubPlayer();
    unsubSceneReady();
  };
}
