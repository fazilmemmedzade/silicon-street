import {
  DISTRICT_LABELS_AZ,
  MAP_COLS,
  MAP_ROWS,
  MAP_ZONES,
  NeighborhoodMapData,
  TILE_SIZE,
  WORLD_HEIGHT,
  WORLD_WIDTH,
  getShopFurniture,
} from '../data/neighborhoodMap';
import { getSpec } from '../data/hardwareCatalog';
import { getPlayerSkin } from '../data/cosmeticsCatalog';
import { censorProfanity } from '../systems/ProfanityFilter';
import {
  AssembledPC,
  CustomerNPC,
  HardwareItem,
  InteractTarget,
  PlayerState,
  PublicListing,
  RemotePlayerState,
  ShopPlot,
} from '../types/models';
import { ATLAS_SCALE, CHARACTER_PALETTES, SpriteAtlas } from './SpriteGenerator';

export interface RenderContextState {
  map: NeighborhoodMapData;
  plots: ShopPlot[];
  player: PlayerState;
  customers: CustomerNPC[];
  remotePlayers: RemotePlayerState[];
  rivalListings: PublicListing[];
  gameMinutes: number;
  interactTarget: InteractTarget | null;
  cameraX: number;
  cameraY: number;
  zoom: number;
  timeSec: number;
  shadyActive: boolean;
  guideSpotlight?: { x: number; y: number; w: number; h: number } | null;
  activeWaypoint?: { label: string; x: number; y: number; color: string } | null;
}

interface ScreenTag {
  wx: number;
  wy: number;
  text: string;
  accent: string;
  bg?: string;
  textColor?: string;
  size?: 'sm' | 'md' | 'sign';
  minWidth?: number;
}

export class WorldRenderer {
  private atlas: SpriteAtlas;
  private gpsCacheKey = '';
  private gpsRoutePoints: Array<{ x: number; y: number }> = [];
  private waypointCancelRect: { x: number; y: number; w: number; h: number } | null = null;

  constructor() {
    this.atlas = new SpriteAtlas();
  }

  public isPointOnWaypointCancel(sx: number, sy: number): boolean {
    const r = this.waypointCancelRect;
    if (!r) return false;
    return sx >= r.x && sx <= r.x + r.w && sy >= r.y && sy <= r.y + r.h;
  }

  public render(
    ctx: CanvasRenderingContext2D,
    viewW: number,
    viewH: number,
    dpr: number,
    state: RenderContextState
  ): void {
    const tags: ScreenTag[] = [];

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    // High-quality interpolation for 4x HiDPI downsampled sprites & crisp subpixel geometry
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    ctx.fillStyle = '#0b0e12';
    ctx.fillRect(0, 0, viewW, viewH);

    // World Camera Transform
    ctx.save();
    ctx.translate(viewW / 2, viewH / 2);
    ctx.scale(state.zoom, state.zoom);
    ctx.translate(-state.cameraX, -state.cameraY);

    const halfW = viewW / (2 * state.zoom) + TILE_SIZE * 2;
    const halfH = viewH / (2 * state.zoom) + TILE_SIZE * 2;
    const minCol = Math.max(0, Math.floor((state.cameraX - halfW) / TILE_SIZE));
    const maxCol = Math.min(MAP_COLS - 1, Math.ceil((state.cameraX + halfW) / TILE_SIZE));
    const minRow = Math.max(0, Math.floor((state.cameraY - halfH) / TILE_SIZE));
    const maxRow = Math.min(MAP_ROWS - 1, Math.ceil((state.cameraY + halfH) / TILE_SIZE));

    this.drawTiles(ctx, state, minCol, maxCol, minRow, maxRow);
    this.drawParkZone(ctx, state, tags);
    this.drawRoadCurbsAndMarkings(ctx);
    this.drawShopInteriors(ctx, state, tags);
    this.drawWholesaleInterior(ctx, tags);
    this.drawProps(ctx, state, tags);
    this.drawGpsRoute(ctx, state);
    this.drawEntities(ctx, state, tags);
    this.drawShopRoofs(ctx, state, tags);
    this.collectZoneSigns(state, tags);
    this.drawInteractHighlight(ctx, state.interactTarget, state.timeSec);
    this.drawGuideSpotlight(ctx, state.guideSpotlight, state.timeSec);
    this.drawWaypointBeacon(ctx, state.activeWaypoint, state.timeSec);
    this.drawNightLighting(ctx, state);

    ctx.restore(); // exit zoomed world transform -> back to crisp 1:1 CSS/DPR screen space!

    // Render all world signs, nameplates, and price tags at native 1:1 Retina screen pixels (ZERO blur!)
    this.renderScreenSpaceTags(ctx, viewW, viewH, state, tags);
    this.renderWaypointPointer(ctx, viewW, viewH, state);

    ctx.restore();
  }

  private drawHiSprite(
    ctx: CanvasRenderingContext2D,
    spr: HTMLCanvasElement,
    wx: number,
    wy: number,
    tilesW = 1,
    tilesH = 1
  ): void {
    ctx.drawImage(
      spr,
      0,
      0,
      TILE_SIZE * ATLAS_SCALE * tilesW,
      TILE_SIZE * ATLAS_SCALE * tilesH,
      wx,
      wy,
      TILE_SIZE * tilesW,
      TILE_SIZE * tilesH
    );
  }

  private drawTiles(
    ctx: CanvasRenderingContext2D,
    state: RenderContextState,
    minCol: number,
    maxCol: number,
    minRow: number,
    maxRow: number
  ): void {
    for (let ry = minRow; ry <= maxRow; ry++) {
      for (let rx = minCol; rx <= maxCol; rx++) {
        const t = state.map.tiles[ry][rx];
        const px = rx * TILE_SIZE;
        const py = ry * TILE_SIZE;
        switch (t) {
          case 0:
            this.drawHiSprite(ctx, this.atlas.tiles.grass, px, py);
            break;
          case 1:
            this.drawHiSprite(ctx, this.atlas.tiles.asphalt, px, py);
            break;
          case 2:
            this.drawHiSprite(ctx, this.atlas.tiles.sidewalk, px, py);
            break;
          case 3:
            ctx.fillStyle = '#2b3440';
            ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);
            ctx.fillStyle = '#3d4959';
            ctx.fillRect(px, py, TILE_SIZE, 3);
            ctx.fillStyle = '#181d24';
            ctx.fillRect(px, py + TILE_SIZE - 4, TILE_SIZE, 4);
            break;
          case 4:
            ctx.fillStyle = '#26211c';
            ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);
            break;
          case 5:
            this.drawHiSprite(ctx, this.atlas.tiles.glass, px, py);
            break;
          case 6:
            this.drawHiSprite(ctx, this.atlas.tiles.door, px, py);
            break;
          case 7:
            this.drawHiSprite(ctx, this.atlas.tiles.crosswalk, px, py);
            break;
          case 8:
            this.drawHiSprite(ctx, this.atlas.tiles.wholesale, px, py);
            break;
          case 9:
            this.drawHiSprite(ctx, this.atlas.tiles.plaza, px, py);
            break;
          case 10:
            this.drawHiSprite(ctx, this.atlas.tiles.alley, px, py);
            break;
        }
      }
    }
  }

  private drawRoadCurbsAndMarkings(ctx: CanvasRenderingContext2D): void {
    // Stone curbs bordering asphalt avenues
    ctx.fillStyle = '#737d8a';
    ctx.fillRect(0, 12 * TILE_SIZE - 2, WORLD_WIDTH, 2.5);
    ctx.fillRect(0, 15 * TILE_SIZE - 0.5, WORLD_WIDTH, 2.5);
    ctx.fillRect(0, 25 * TILE_SIZE - 2, WORLD_WIDTH, 2.5);
    ctx.fillRect(0, 28 * TILE_SIZE - 0.5, WORLD_WIDTH, 2.5);
    ctx.fillRect(0, 38 * TILE_SIZE - 2, WORLD_WIDTH, 2.5);
    ctx.fillRect(0, 41 * TILE_SIZE - 0.5, WORLD_WIDTH, 2.5);

    // Center dashed lane dividers
    ctx.fillStyle = '#cfa846';
    for (let x = 18; x < WORLD_WIDTH; x += 48) {
      ctx.fillRect(x, 13.5 * TILE_SIZE - 1.2, 24, 2.4);
      ctx.fillRect(x, 26.5 * TILE_SIZE - 1.2, 24, 2.4);
      ctx.fillRect(x, 39.5 * TILE_SIZE - 1.2, 24, 2.4);
    }
    for (let y = 16; y < WORLD_HEIGHT; y += 48) {
      ctx.fillRect(44.5 * TILE_SIZE - 1.2, y, 2.4, 24);
    }
  }

  private collectZoneSigns(state: RenderContextState, tags: ScreenTag[]): void {
    // Placed cleanly away from streetlamp posts so nothing overlaps
    tags.push({
      wx: 20 * TILE_SIZE,
      wy: 11.2 * TILE_SIZE,
      text: DISTRICT_LABELS_AZ.USTALAR_DONGESI,
      accent: '#6c8299',
      size: 'md',
    });
    tags.push({
      wx: 20 * TILE_SIZE,
      wy: 15.85 * TILE_SIZE,
      text: DISTRICT_LABELS_AZ.MERKEZI_PROSPEKT,
      accent: '#d9822b',
      size: 'md',
    });
    tags.push({
      wx: 8 * TILE_SIZE,
      wy: 42.1 * TILE_SIZE,
      text: state.shadyActive ? 'Arxa Küçə · AÇIQ' : 'Arxa Küçə · 20:00',
      accent: state.shadyActive ? '#da3633' : '#526578',
      size: 'md',
    });
    const park = MAP_ZONES.find((z) => z.id === 'PARK');
    if (park) {
      tags.push({
        wx: (park.x + park.w / 2) * TILE_SIZE,
        wy: park.y * TILE_SIZE - 10,
        text: 'MƏHƏLLƏ PARKI',
        accent: '#2ea043',
        size: 'sign',
      });
    }
  }

  private drawParkZone(
    ctx: CanvasRenderingContext2D,
    state: RenderContextState,
    tags: ScreenTag[]
  ): void {
    const park = MAP_ZONES.find((z) => z.id === 'PARK');
    if (!park) return;
    const x = park.x * TILE_SIZE;
    const y = park.y * TILE_SIZE;
    const w = park.w * TILE_SIZE;
    const h = park.h * TILE_SIZE;

    // Trimmed lush lawn checkerboard inside the 10x7 park
    for (let ry = park.y; ry < park.y + park.h; ry++) {
      for (let rx = park.x; rx < park.x + park.w; rx++) {
        ctx.fillStyle = (rx + ry) % 2 === 0 ? '#1f4a2c' : '#245432';
        ctx.fillRect(rx * TILE_SIZE, ry * TILE_SIZE, TILE_SIZE, TILE_SIZE);
      }
    }

    // Crisp stone cross pathways leading to center fountain
    ctx.fillStyle = '#474e57';
    ctx.fillRect((park.x + 4) * TILE_SIZE, y + 2, TILE_SIZE * 2, h - 4);
    ctx.fillRect(x + 2, (park.y + 3) * TILE_SIZE, w - 4, TILE_SIZE);
    ctx.strokeStyle = '#6c7684';
    ctx.lineWidth = 1;
    ctx.strokeRect((park.x + 4) * TILE_SIZE + 0.5, y + 2.5, TILE_SIZE * 2 - 1, h - 5);

    // Subtle stone perimeter curb with top/bottom entrances
    ctx.fillStyle = '#737d8a';
    // Top border split
    ctx.fillRect(x, y, TILE_SIZE * 4, 4);
    ctx.fillRect(x + TILE_SIZE * 6, y, TILE_SIZE * 4, 4);
    // Bottom border split
    ctx.fillRect(x, y + h - 4, TILE_SIZE * 4, 4);
    ctx.fillRect(x + TILE_SIZE * 6, y + h - 4, TILE_SIZE * 4, 4);
    // Side borders
    ctx.fillRect(x, y, 4, h);
    ctx.fillRect(x + w - 4, y, 4, h);

    // Corner flowerbeds (clean industrial park accents, sharp corners)
    const beds: Array<[number, number, string]> = [
      [x + 12, y + 10, '#d9822b'],
      [x + w - 28, y + 10, '#f2cc72'],
      [x + 12, y + h - 18, '#e85d75'],
      [x + w - 28, y + h - 18, '#4b8bbe'],
    ];
    for (const [bx, by, col] of beds) {
      ctx.fillStyle = '#2b241c';
      ctx.fillRect(bx, by, 16, 8);
      ctx.fillStyle = col;
      ctx.fillRect(bx + 2, by + 2, 4, 4);
      ctx.fillRect(bx + 10, by + 2, 4, 4);
    }

    // Center animated fountain (tx 28..29, ty 53)
    const f = state.map.props.find((p) => p.kind === 'FOUNTAIN');
    if (f) {
      const fx = (f.tx + 1) * TILE_SIZE;
      const fy = (f.ty + 0.5) * TILE_SIZE;
      ctx.fillStyle = '#636d7a';
      ctx.fillRect(f.tx * TILE_SIZE + 2, f.ty * TILE_SIZE - 4, TILE_SIZE * 2 - 4, TILE_SIZE + 8);
      ctx.fillStyle = '#1b4f7a';
      ctx.fillRect(f.tx * TILE_SIZE + 6, f.ty * TILE_SIZE, TILE_SIZE * 2 - 12, TILE_SIZE);
      const r1 = 4 + ((state.timeSec * 14) % 14);
      const r2 = 4 + (((state.timeSec * 14) + 7) % 14);
      ctx.strokeStyle = 'rgba(147, 197, 253, 0.72)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.ellipse(fx, fy, r1 * 1.4, r1 * 0.7, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(191, 219, 254, 0.45)';
      ctx.beginPath();
      ctx.ellipse(fx, fy, r2 * 1.4, r2 * 0.7, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#dbeafe';
      ctx.fillRect(fx - 2, fy - 4 - Math.abs(Math.sin(state.timeSec * 6)) * 4, 4, 6);
    }

    // 4 interactive park attraction stalls (sharp industrial aesthetic)
    for (const p of state.map.props) {
      if (p.kind !== 'PARK_SPOT') continue;
      const sx = p.tx * TILE_SIZE;
      const sy = p.ty * TILE_SIZE;
      const id = p.parkActivityId;

      if (id === 'wheel') {
        // Spinning Prize Wheel booth
        ctx.fillStyle = '#1e252e';
        ctx.fillRect(sx - 2, sy + 6, 36, 24);
        ctx.strokeStyle = '#d9822b';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(sx - 1.5, sy + 6.5, 35, 23);
        ctx.save();
        ctx.translate(sx + 16, sy + 14);
        ctx.rotate(state.timeSec * 1.6);
        const cols = ['#2ea043', '#d9822b', '#2f6fad', '#e6edf3'];
        for (let i = 0; i < 4; i++) {
          ctx.fillStyle = cols[i];
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.arc(0, 0, 12, (i * Math.PI) / 2, ((i + 1) * Math.PI) / 2);
          ctx.closePath();
          ctx.fill();
        }
        ctx.restore();
        ctx.fillStyle = '#f2cc72';
        ctx.fillRect(sx + 14, sy, 4, 5);
        tags.push({ wx: sx + 16, wy: sy - 10, text: p.label ?? 'ÇARX', accent: '#d9822b', size: 'sm' });
      } else if (id === 'arcade') {
        // Retro Arcade cabinet pair
        ctx.fillStyle = '#161b22';
        ctx.fillRect(sx, sy + 2, 32, 28);
        ctx.strokeStyle = '#2ea043';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(sx + 0.5, sy + 2.5, 31, 27);
        const blink = Math.floor(state.timeSec * 4) % 2 === 0;
        ctx.fillStyle = blink ? '#3fb950' : '#1f6feb';
        ctx.fillRect(sx + 4, sy + 6, 10, 9);
        ctx.fillStyle = blink ? '#d9822b' : '#f2cc72';
        ctx.fillRect(sx + 18, sy + 6, 10, 9);
        ctx.fillStyle = '#475569';
        ctx.fillRect(sx + 4, sy + 18, 24, 6);
        tags.push({ wx: sx + 16, wy: sy - 10, text: p.label ?? 'ARKADA', accent: '#2ea043', size: 'sm' });
      } else if (id === 'cafe') {
        // Coffee & Tea kiosk
        ctx.fillStyle = '#2d231c';
        ctx.fillRect(sx - 2, sy + 4, 36, 26);
        ctx.fillStyle = '#b8682c';
        ctx.fillRect(sx - 2, sy + 4, 36, 8);
        ctx.fillStyle = '#f2cc72';
        ctx.fillRect(sx + 10, sy + 16, 12, 8);
        ctx.fillStyle = 'rgba(255,255,255,0.45)';
        const steam = (state.timeSec * 8) % 6;
        ctx.fillRect(sx + 13, sy + 10 - steam, 2, 4);
        ctx.fillRect(sx + 18, sy + 11 - steam, 2, 4);
        tags.push({ wx: sx + 16, wy: sy - 10, text: p.label ?? 'KAFE', accent: '#c97b3e', size: 'sm' });
      } else if (id === 'shoot') {
        // Shooting gallery / Target range
        ctx.fillStyle = '#1b222c';
        ctx.fillRect(sx - 2, sy + 4, 36, 26);
        ctx.strokeStyle = '#ff6b6b';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(sx - 1.5, sy + 4.5, 35, 25);
        ctx.fillStyle = '#e6edf3';
        ctx.beginPath();
        ctx.arc(sx + 16, sy + 17, 8, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#da3633';
        ctx.beginPath();
        ctx.arc(sx + 16, sy + 17, 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#f2cc72';
        ctx.beginPath();
        ctx.arc(sx + 16, sy + 17, 2, 0, Math.PI * 2);
        ctx.fill();
        tags.push({ wx: sx + 16, wy: sy - 10, text: p.label ?? 'TİR', accent: '#da3633', size: 'sm' });
      }
    }
  }

  private drawShopInteriors(
    ctx: CanvasRenderingContext2D,
    state: RenderContextState,
    tags: ScreenTag[]
  ): void {
    for (const plot of state.plots) {
      // Skip expensive interior details if roof is completely closed
      const isVisibleInterior = plot.roofAlpha < 0.96;
      const showInteriorTags = plot.roofAlpha < 0.45;
      const px = plot.x * TILE_SIZE;
      const py = plot.y * TILE_SIZE;
      const pw = plot.w * TILE_SIZE;

      if (isVisibleInterior) {
        // Hardwood / architectural tile floor inside shop
        for (let ry = plot.y + 1; ry < plot.y + plot.h - 1; ry++) {
          for (let rx = plot.x + 1; rx < plot.x + plot.w - 1; rx++) {
            const fx = rx * TILE_SIZE;
            const fy = ry * TILE_SIZE;
            ctx.fillStyle = (rx + ry) % 2 === 0 ? plot.floorTone : '#23272f';
            ctx.fillRect(fx, fy, TILE_SIZE, TILE_SIZE);
            ctx.strokeStyle = 'rgba(255, 255, 255, 0.045)';
            ctx.lineWidth = 0.75;
            ctx.strokeRect(fx + 0.4, fy + 0.4, TILE_SIZE - 0.8, TILE_SIZE - 0.8);
          }
        }

        // Interior back wall header + copper accent trim (never cover a north-facing door!)
        const doorAtBottom = plot.doorTileY === plot.y + plot.h - 1;
        if (doorAtBottom) {
          ctx.fillStyle = plot.wallColor;
          ctx.fillRect(px, py, pw, TILE_SIZE);
          ctx.fillStyle = plot.awningColor;
          ctx.fillRect(px, py + TILE_SIZE - 3.5, pw, 3.5);
        } else {
          const bottomY = py + (plot.h - 1) * TILE_SIZE;
          ctx.fillStyle = plot.wallColor;
          ctx.fillRect(px, bottomY, pw, TILE_SIZE);
          ctx.fillStyle = plot.awningColor;
          ctx.fillRect(px, bottomY, pw, 3.5);
        }

        // Clear threshold marker at door tile so the exit is always visible inside
        const dx = plot.doorTileX * TILE_SIZE;
        const dy = plot.doorTileY * TILE_SIZE;
        ctx.fillStyle = 'rgba(217, 130, 43, 0.16)';
        ctx.fillRect(dx + 2, dy + 2, TILE_SIZE - 4, TILE_SIZE - 4);
        ctx.strokeStyle = plot.awningColor;
        ctx.lineWidth = 1.5;
        ctx.strokeRect(dx + 2, dy + 2, TILE_SIZE - 4, TILE_SIZE - 4);

        const furniture = getShopFurniture(plot);
        for (const f of furniture) {
          const fx = f.tx * TILE_SIZE;
          const fy = f.ty * TILE_SIZE;
          const spr = this.atlas.furniture[f.kind];
          if (spr) {
            this.drawHiSprite(ctx, spr, fx, fy);
          }

          if (f.kind === 'DISPLAY_SHELF' && f.shelfIndex !== undefined) {
            this.drawShelfContents(ctx, state, plot, f.shelfIndex, fx, fy, showInteriorTags, tags);
          } else if (showInteriorTags) {
            if (f.kind === 'TEST_BENCH') {
              tags.push({ wx: fx + 16, wy: fy - 3, text: 'TEST', accent: '#2ea043', size: 'sm' });
            } else if (f.kind === 'PC_BUILDER') {
              tags.push({ wx: fx + 16, wy: fy - 3, text: 'YIĞIM', accent: '#d9822b', size: 'sm' });
            } else if (f.kind === 'CASH_COUNTER') {
              const hasWaitingCust = state.customers.some(
                (c) => c.targetPlotId === plot.plotId && c.state === 'WAITING_COUNTER'
              );
              if (!hasWaitingCust) {
                tags.push({ wx: fx + 16, wy: fy - 3, text: 'KASSA', accent: '#cbd5e1', size: 'sm' });
              }
            }
          }
        }

        // Hired active staff inside shop
        if (plot.isPlayerOwned || plot.isRivalBot) {
          const shopOff = Boolean(plot.isDisabled);
          if (!shopOff && plot.staff.cashier && !plot.disabledStaff?.cashier) {
            this.atlas.drawCharacter(
              ctx,
              (plot.x + 1.5) * TILE_SIZE,
              (plot.doorTileY === plot.y + plot.h - 1 ? plot.y + 3.1 : plot.y + 2.1) * TILE_SIZE,
              'down',
              state.timeSec * 0.6,
              CHARACTER_PALETTES[1],
              0.92
            );
          }
          if (!shopOff && plot.staff.technician && !plot.disabledStaff?.technician) {
            this.atlas.drawCharacter(
              ctx,
              (plot.x + 2.5) * TILE_SIZE,
              (plot.doorTileY === plot.y + plot.h - 1 ? plot.y + 2.1 : plot.y + plot.h - 2.1) * TILE_SIZE,
              'up',
              state.timeSec * 1.1,
              CHARACTER_PALETTES[2],
              0.92
            );
          }
          if (!shopOff && plot.staff.manager && !plot.disabledStaff?.manager) {
            this.atlas.drawCharacter(
              ctx,
              (plot.x + plot.w - 1.8) * TILE_SIZE,
              (plot.doorTileY === plot.y + plot.h - 1 ? plot.y + 2.1 : plot.y + plot.h - 2.1) * TILE_SIZE,
              'down',
              state.timeSec * 0.4,
              CHARACTER_PALETTES[4],
              0.92
            );
          }
          if (!shopOff && plot.staff.stocker && !plot.disabledStaff?.stocker) {
            this.atlas.drawCharacter(
              ctx,
              (plot.x + plot.w - 2.5) * TILE_SIZE,
              (plot.doorTileY === plot.y + plot.h - 1 ? plot.y + 3.2 : plot.y + 2.2) * TILE_SIZE,
              'left',
              state.timeSec * 0.85,
              CHARACTER_PALETTES[3],
              0.92
            );
          }
          if (!shopOff && plot.staff.assembler && !plot.disabledStaff?.assembler) {
            this.atlas.drawCharacter(
              ctx,
              (plot.x + 4.5) * TILE_SIZE,
              (plot.doorTileY === plot.y + plot.h - 1 ? plot.y + 2.1 : plot.y + plot.h - 2.1) * TILE_SIZE,
              'up',
              state.timeSec * 1.25,
              CHARACTER_PALETTES[5],
              0.92
            );
          }
        }
      }
    }
  }

  private drawShelfContents(
    ctx: CanvasRenderingContext2D,
    state: RenderContextState,
    plot: ShopPlot,
    shelfIdx: number,
    fx: number,
    fy: number,
    showTags: boolean,
    tags: ScreenTag[]
  ): void {
    let item: HardwareItem | undefined;
    let pc: AssembledPC | undefined;
    let price = 0;

    if (plot.isPlayerOwned) {
      item = state.player.inventory.find(
        (i) => i.branchPlotId === plot.plotId && i.shelfSlotIndex === shelfIdx && i.shelfPrice
      );
      if (item) {
        price = item.shelfPrice ?? 0;
      } else {
        pc = state.player.assembledPCs.find(
          (p) => p.branchPlotId === plot.plotId && p.shelfSlotIndex === shelfIdx && p.shelfPrice
        );
        if (pc) price = pc.shelfPrice ?? 0;
      }
    } else {
      const plotListings = state.rivalListings.filter((l) => l.plotId === plot.plotId);
      let listing = plotListings.find(
        (l) => (l.shelfSlotIndex ?? l.item?.shelfSlotIndex ?? l.assembledPc?.shelfSlotIndex) === shelfIdx
      );
      if (!listing) {
        const unmatched = plotListings.filter((l) => {
          const idx = l.shelfSlotIndex ?? l.item?.shelfSlotIndex ?? l.assembledPc?.shelfSlotIndex;
          return idx === undefined || idx < 0 || idx >= plot.maxShelves;
        });
        const occupied = new Set(
          plotListings
            .map((l) => l.shelfSlotIndex ?? l.item?.shelfSlotIndex ?? l.assembledPc?.shelfSlotIndex)
            .filter((idx): idx is number => idx !== undefined && idx >= 0 && idx < plot.maxShelves)
        );
        const freeSlots: number[] = [];
        for (let s = 0; s < plot.maxShelves; s++) {
          if (!occupied.has(s)) freeSlots.push(s);
        }
        const pos = freeSlots.indexOf(shelfIdx);
        if (pos >= 0 && pos < unmatched.length) listing = unmatched[pos];
      }
      if (listing) {
        if (listing.assembledPc) {
          pc = listing.assembledPc;
          price = listing.price;
        } else if (listing.item) {
          item = listing.item;
          price = listing.price;
        }
      }
    }

    if (item) {
      const spec = getSpec(item.disguisedAsSpecId ?? item.specId);
      const color =
        spec.category === 'GPU'
          ? '#d9822b'
          : spec.category === 'CPU'
            ? '#3b82f6'
            : spec.category === 'MOTHERBOARD'
              ? '#2ea043'
              : '#cbd5e1';
      // Crisp GPU / hardware module sprite on pedestal
      ctx.fillStyle = '#141920';
      ctx.fillRect(fx + 6.5, fy + 9.5, 19, 11);
      ctx.strokeStyle = color;
      ctx.lineWidth = 1;
      ctx.strokeRect(fx + 6.5, fy + 9.5, 19, 11);
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(fx + 12, fy + 15, 3, 0, Math.PI * 2);
      ctx.arc(fx + 20, fy + 15, 3, 0, Math.PI * 2);
      ctx.fill();
      if (item.undocumented) {
        ctx.fillStyle = '#da3633';
        ctx.fillRect(fx + 22, fy + 6, 4, 4);
      }
      if (showTags) {
        tags.push({ wx: fx + 16, wy: fy - 2, text: `${price} ₼`, accent: '#2ea043', size: 'sm' });
      }
    } else if (pc) {
      ctx.fillStyle = '#11161d';
      ctx.fillRect(fx + 8.5, fy + 5, 15, 19);
      ctx.strokeStyle = '#6c8299';
      ctx.lineWidth = 0.9;
      ctx.strokeRect(fx + 8.5, fy + 5, 15, 19);
      ctx.fillStyle = '#2ea043';
      ctx.fillRect(fx + 11, fy + 7.5, 10, 2);
      ctx.fillStyle = '#d9822b';
      ctx.fillRect(fx + 11, fy + 11.5, 8.5, 8.5);
      if (showTags) {
        tags.push({ wx: fx + 16, wy: fy - 2, text: `${price} ₼`, accent: '#d9822b', size: 'sm' });
      }
    }
  }

  private drawWholesaleInterior(ctx: CanvasRenderingContext2D, tags: ScreenTag[]): void {
    const ws = MAP_ZONES[0];
    for (let rx = ws.x + 2; rx < ws.x + ws.w - 1; rx += 2) {
      this.drawHiSprite(ctx, this.atlas.furniture.STORAGE_CABINET, rx * TILE_SIZE, (ws.y + 1) * TILE_SIZE);
      this.drawHiSprite(ctx, this.atlas.furniture.STORAGE_CABINET, rx * TILE_SIZE, (ws.y + 5) * TILE_SIZE);
    }
    this.drawHiSprite(ctx, this.atlas.furniture.CASH_COUNTER, (ws.x + 4) * TILE_SIZE, (ws.y + 3) * TILE_SIZE);
    tags.push({
      wx: (ws.x + 4.5) * TILE_SIZE,
      wy: (ws.y + 2.85) * TILE_SIZE,
      text: 'TOPDAN MASA',
      accent: '#d9822b',
      size: 'sm',
    });
    tags.push({
      wx: (ws.x + ws.w / 2) * TILE_SIZE,
      wy: ws.y * TILE_SIZE - 8,
      text: 'TOPDAN ANBAR',
      accent: '#4b8bbe',
      size: 'sign',
    });
  }

  private drawProps(ctx: CanvasRenderingContext2D, state: RenderContextState, tags: ScreenTag[]): void {
    for (const p of state.map.props) {
      const px = p.tx * TILE_SIZE;
      const py = p.ty * TILE_SIZE;
      if (p.kind === 'SHADY_SPOT') {
        if (state.shadyActive) {
          const palIdx =
            p.dealerId === 'cpu'
              ? 3
              : p.dealerId === 'core'
                ? 4
                : p.dealerId === 'scrap'
                  ? 5
                  : 6;
          this.atlas.drawCharacter(
            ctx,
            px + 16,
            py + 20,
            'down',
            state.timeSec * 0.5 + palIdx,
            CHARACTER_PALETTES[palIdx],
            1
          );
          tags.push({
            wx: px + 16,
            wy: py - 18,
            text: p.label ?? 'GİZLİ SATICI',
            accent: '#da3633',
            size: 'sm',
          });
        }
        continue;
      }
      if (p.kind === 'PARK_SPOT' || p.kind === 'FOUNTAIN') {
        continue;
      }
      const spr = this.atlas.props[p.kind];
      if (spr) {
        if (p.kind === 'TRUCK') {
          this.drawHiSprite(ctx, spr, px, py, 4, 2);
        } else if (p.kind === 'VAN') {
          this.drawHiSprite(ctx, spr, px, py, 2, 1);
        } else {
          this.drawHiSprite(ctx, spr, px, py, 1, 1);
        }
      }
    }
  }

  private drawEntities(
    ctx: CanvasRenderingContext2D,
    state: RenderContextState,
    tags: ScreenTag[]
  ): void {
    type DrawItem = { y: number; draw: () => void };
    const list: DrawItem[] = [];

    for (const c of state.customers) {
      const cPlot = state.plots.find((p) => p.plotId === c.targetPlotId);
      const hiddenUnderRoof =
        cPlot &&
        cPlot.roofAlpha > 0.7 &&
        c.x >= cPlot.x * TILE_SIZE &&
        c.x <= (cPlot.x + cPlot.w) * TILE_SIZE &&
        c.y >= cPlot.y * TILE_SIZE &&
        c.y <= (cPlot.y + cPlot.h - 0.5) * TILE_SIZE;
      if (hiddenUnderRoof) continue;

      list.push({
        y: c.y,
        draw: () => {
          const pal = CHARACTER_PALETTES[(c.paletteIndex % (CHARACTER_PALETTES.length - 1)) + 1];
          this.atlas.drawCharacter(ctx, c.x, c.y, c.dir, c.walkFrame, pal, 0.98);
          if (c.state === 'WAITING_COUNTER') {
            const color =
              c.intent === 'ANGRY_RETURN'
                ? '#da3633'
                : c.intent === 'SELL_PART'
                  ? '#d9822b'
                  : c.intent === 'ORDER_PC' || c.intent === 'REPAIR_JOB'
                    ? '#2ea043'
                    : '#4b8bbe';
            const tag =
              c.intent === 'ANGRY_RETURN'
                ? 'QƏZƏBLİ!'
                : c.intent === 'SELL_PART'
                  ? 'SATIR'
                  : c.intent === 'ORDER_PC'
                    ? 'PC SİF.'
                    : c.intent === 'REPAIR_JOB'
                      ? 'TƏMİR'
                      : 'ALIR';
            tags.push({ wx: c.x, wy: c.y - 40, text: tag, accent: color, size: 'sm' });
          }
        },
      });
    }

    for (const rp of state.remotePlayers) {
      list.push({
        y: rp.y,
        draw: () => {
          const skinObj = rp.isBot ? null : getPlayerSkin(rp.skinId ?? 'classic');
          const pal = rp.isBot
            ? {
                skin: '#e0b490',
                hair: '#1c2026',
                jacket: rp.accentColor,
                shirt: '#e2e8f0',
                pants: '#1c2128',
                shoes: '#0f1216',
              }
            : skinObj!.palette;
          const remoteStyleVariant = rp.isBot
            ? undefined
            : rp.skinId === 'magma_forger'
              ? 'FORGE'
              : rp.skinId === 'desert_sheikh'
                ? 'OASIS'
                : rp.skinId === 'gilded_emperor'
                  ? 'MARBLE'
                  : rp.skinId === 'apex_racer'
                    ? 'APEX'
                    : undefined;
          this.atlas.drawCharacter(
            ctx,
            rp.x,
            rp.y,
            rp.dir,
            rp.walkFrame,
            pal,
            1,
            skinObj?.badgeKind,
            remoteStyleVariant
          );
          const isFounderRemote =
            !rp.isBot &&
            (rp.skinId === 'founder_skin' || rp.name.trim().toLowerCase() === 'fazil');
          const isGithubRemote = !rp.isBot && rp.skinId === 'github_contrib';
          const isIdeaRemote = !rp.isBot && rp.skinId === 'idea_innovator';
          const remoteHatOffset =
            skinObj?.badgeKind === 'FOUNDER' ||
            skinObj?.badgeKind === 'WINTER' ||
            skinObj?.badgeKind === 'IDEA'
              ? 54
              : 46;
          const safeRemoteName = censorProfanity(rp.name);
          tags.push({
            wx: rp.x,
            wy: rp.y - remoteHatOffset,
            text: isFounderRemote
              ? `★ FOUNDER · ${safeRemoteName}`
              : isGithubRemote
                ? `GH · ${safeRemoteName}`
                : isIdeaRemote
                  ? `✦ İDEYA · ${safeRemoteName}`
                  : `${rp.isBot ? '' : 'ONL · '}${safeRemoteName}`,
            accent: isFounderRemote
              ? '#ffbe2e'
              : isGithubRemote
                ? '#f0f6fc'
                : isIdeaRemote
                  ? '#fbbf24'
                  : rp.isBot
                    ? '#6c8299'
                    : '#2ea043',
            textColor: isFounderRemote
              ? '#ffe082'
              : isGithubRemote
                ? '#ffffff'
                : isIdeaRemote
                  ? '#fef08a'
                  : undefined,
            size: 'sm',
          });
        },
      });
    }

    list.push({
      y: state.player.y,
      draw: () => {
        const playerSkin = getPlayerSkin(state.player.cosmetics?.equippedSkin);
        const selfStyleVariant =
          playerSkin.id === 'magma_forger'
            ? 'FORGE'
            : playerSkin.id === 'desert_sheikh'
              ? 'OASIS'
              : playerSkin.id === 'gilded_emperor'
                ? 'MARBLE'
                : playerSkin.id === 'apex_racer'
                  ? 'APEX'
                  : undefined;
        this.atlas.drawCharacter(
          ctx,
          state.player.x,
          state.player.y,
          state.player.dir,
          state.player.walkFrame,
          playerSkin.palette,
          1.05,
          playerSkin.badgeKind,
          selfStyleVariant
        );
        const isFounderSelf =
          playerSkin.id === 'founder_skin' ||
          state.player.name.trim().toLowerCase() === 'fazil';
        const isGithubSelf = playerSkin.id === 'github_contrib';
        const isIdeaSelf = playerSkin.id === 'idea_innovator';
        const selfHatOffset =
          playerSkin.badgeKind === 'FOUNDER' ||
          playerSkin.badgeKind === 'WINTER' ||
          playerSkin.badgeKind === 'IDEA'
            ? 57
            : 49;
        const safeSelfName = censorProfanity(state.player.name);
        tags.push({
          wx: state.player.x,
          wy: state.player.y - selfHatOffset,
          text: isFounderSelf
            ? `★ FOUNDER · ${safeSelfName}`
            : isGithubSelf
              ? `GH · ${safeSelfName}`
              : isIdeaSelf
                ? `✦ İDEYA · ${safeSelfName}`
                : safeSelfName,
          accent: isFounderSelf
            ? '#ffbe2e'
            : isGithubSelf
              ? '#f0f6fc'
              : isIdeaSelf
                ? '#fbbf24'
                : '#d9822b',
          textColor: isFounderSelf
            ? '#ffe082'
            : isGithubSelf
              ? '#ffffff'
              : isIdeaSelf
                ? '#fef08a'
                : '#ffd48a',
          size: 'sm',
        });
      },
    });

    list.sort((a, b) => a.y - b.y);
    for (const item of list) item.draw();
  }

  private drawShopRoofs(
    ctx: CanvasRenderingContext2D,
    state: RenderContextState,
    tags: ScreenTag[]
  ): void {
    for (const plot of state.plots) {
      const px = plot.x * TILE_SIZE;
      const py = plot.y * TILE_SIZE;
      const pw = plot.w * TILE_SIZE;
      const ph = plot.h * TILE_SIZE;
      const doorAtBottom = plot.doorTileY === plot.y + plot.h - 1;
      const roofY = doorAtBottom ? py : py + TILE_SIZE;
      const roofH = ph - TILE_SIZE;

      // Exterior building drop shadow onto sidewalk
      ctx.fillStyle = 'rgba(0, 0, 0, 0.32)';
      ctx.fillRect(px + pw, py + 6, 7, ph - 2);
      ctx.fillRect(px + 6, py + ph, pw + 1, 5);

      // Solid opaque architectural roof when player is outside (ZERO ghost bleed-through!)
      if (plot.roofAlpha > 0.03) {
        ctx.save();
        ctx.globalAlpha = Math.min(1, plot.roofAlpha);

        // Parapet outer frame
        ctx.fillStyle = '#1e252e';
        ctx.fillRect(px, roofY, pw, roofH);
        ctx.fillStyle = plot.wallColor;
        ctx.fillRect(px + 2, roofY + 2, pw - 4, roofH - 4);

        // Inner recessed roof membrane
        ctx.fillStyle = '#262f3b';
        ctx.fillRect(px + 7, roofY + 7, pw - 14, roofH - 14);

        // Crisp standing-seam architectural lines
        ctx.fillStyle = 'rgba(255, 255, 255, 0.05)';
        for (let sx = px + 20; sx < px + pw - 10; sx += 18) {
          ctx.fillRect(sx, roofY + 8, 1.2, roofH - 16);
        }

        // Skylight glass panel
        ctx.fillStyle = '#334d63';
        ctx.fillRect(px + 18, roofY + 18, 44, 24);
        ctx.strokeStyle = '#607d96';
        ctx.lineWidth = 1;
        ctx.strokeRect(px + 18, roofY + 18, 44, 24);
        ctx.fillStyle = 'rgba(255,255,255,0.18)';
        ctx.beginPath();
        ctx.moveTo(px + 20, roofY + 20);
        ctx.lineTo(px + 34, roofY + 20);
        ctx.lineTo(px + 22, roofY + 40);
        ctx.closePath();
        ctx.fill();

        // Detailed HVAC unit with animated fan
        const hx = px + pw - 48;
        const hy = roofY + 16;
        ctx.fillStyle = '#475569';
        ctx.fillRect(hx, hy, 30, 22);
        ctx.strokeStyle = '#1e293b';
        ctx.lineWidth = 1;
        ctx.strokeRect(hx, hy, 30, 22);
        ctx.fillStyle = '#151b24';
        ctx.beginPath();
        ctx.arc(hx + 11, hy + 11, 7, 0, Math.PI * 2);
        ctx.fill();
        // Fan blades
        ctx.save();
        ctx.translate(hx + 11, hy + 11);
        ctx.rotate(state.timeSec * 4 + plot.plotId);
        ctx.fillStyle = '#94a3b8';
        ctx.fillRect(-5.5, -1, 11, 2);
        ctx.fillRect(-1, -5.5, 2, 11);
        ctx.restore();
        // Vent louvers
        ctx.fillStyle = '#293442';
        ctx.fillRect(hx + 21, hy + 4, 6, 14);

        // Striped Storefront Awning overhanging entrance
        const awnY = doorAtBottom ? roofY + roofH - 7 : roofY;
        ctx.fillStyle = plot.awningColor;
        ctx.fillRect(px + 1, awnY, pw - 2, 7);
        ctx.fillStyle = 'rgba(255,255,255,0.16)';
        for (let ax = px + 6; ax < px + pw - 8; ax += 12) {
          ctx.fillRect(ax, awnY, 6, 7);
        }

        // Exclusive roof emblem for Founder / GitHub / OG themes
        if (plot.themeId === 'founder_hq') {
          const cx = px + pw / 2;
          const cy = roofY + roofH / 2 + 2;
          ctx.fillStyle = '#0c1017';
          ctx.fillRect(cx - 22, cy - 16, 44, 32);
          ctx.strokeStyle = '#ffbe2e';
          ctx.lineWidth = 1.6;
          ctx.strokeRect(cx - 22, cy - 16, 44, 32);
          ctx.fillStyle = '#ffbe2e';
          ctx.beginPath();
          ctx.moveTo(cx - 12, cy + 8);
          ctx.lineTo(cx - 12, cy - 5);
          ctx.lineTo(cx - 5, cy + 1);
          ctx.lineTo(cx, cy - 9);
          ctx.lineTo(cx + 5, cy + 1);
          ctx.lineTo(cx + 12, cy - 5);
          ctx.lineTo(cx + 12, cy + 8);
          ctx.closePath();
          ctx.fill();
        } else if (plot.themeId === 'github_hq') {
          const cx = px + pw / 2;
          const cy = roofY + roofH / 2 + 2;
          ctx.fillStyle = '#0d1117';
          ctx.beginPath();
          ctx.arc(cx, cy, 18, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#f0f6fc';
          ctx.lineWidth = 1.6;
          ctx.stroke();
          // Crisp white Octocat silhouette
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.arc(cx, cy - 1, 9, 0, Math.PI * 2);
          ctx.fill();
          ctx.beginPath();
          ctx.moveTo(cx - 8.5, cy - 4);
          ctx.lineTo(cx - 7.5, cy - 12);
          ctx.lineTo(cx - 2.5, cy - 8);
          ctx.closePath();
          ctx.fill();
          ctx.beginPath();
          ctx.moveTo(cx + 8.5, cy - 4);
          ctx.lineTo(cx + 7.5, cy - 12);
          ctx.lineTo(cx + 2.5, cy - 8);
          ctx.closePath();
          ctx.fill();
          ctx.fillRect(cx - 5, cy + 6, 10, 9);
          ctx.fillRect(cx - 10, cy + 8, 5, 3);
        } else if (plot.themeId === 'og_pioneer_hq') {
          const cx = px + pw / 2;
          const cy = roofY + roofH / 2 + 2;
          ctx.fillStyle = '#0e1f26';
          ctx.beginPath();
          ctx.moveTo(cx, cy - 16);
          ctx.lineTo(cx + 18, cy);
          ctx.lineTo(cx, cy + 16);
          ctx.lineTo(cx - 18, cy);
          ctx.closePath();
          ctx.fill();
          ctx.strokeStyle = '#4fd1c5';
          ctx.lineWidth = 1.8;
          ctx.stroke();
          ctx.fillStyle = '#ffd04d';
          ctx.beginPath();
          ctx.moveTo(cx, cy - 7);
          ctx.lineTo(cx + 7, cy);
          ctx.lineTo(cx, cy + 7);
          ctx.lineTo(cx - 7, cy);
          ctx.closePath();
          ctx.fill();
        } else if (plot.themeId === 'idea_studio_hq') {
          // Dark navy roof with amber lightbulb emblem & sharp ray ticks
          const cx = px + pw / 2;
          const cy = roofY + roofH / 2 + 2;
          ctx.fillStyle = '#0f172a';
          ctx.fillRect(cx - 22, cy - 18, 44, 36);
          ctx.strokeStyle = '#fbbf24';
          ctx.lineWidth = 1.6;
          ctx.strokeRect(cx - 22, cy - 18, 44, 36);
          // Rays
          ctx.strokeStyle = '#fef08a';
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.moveTo(cx, cy - 14);
          ctx.lineTo(cx, cy - 10);
          ctx.moveTo(cx - 12, cy - 10);
          ctx.lineTo(cx - 8, cy - 6);
          ctx.moveTo(cx + 12, cy - 10);
          ctx.lineTo(cx + 8, cy - 6);
          ctx.moveTo(cx - 15, cy);
          ctx.lineTo(cx - 11, cy);
          ctx.moveTo(cx + 11, cy);
          ctx.lineTo(cx + 15, cy);
          ctx.stroke();
          // Bulb
          ctx.fillStyle = '#fbbf24';
          ctx.beginPath();
          ctx.arc(cx, cy - 1, 7.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#fef9c3';
          ctx.fillRect(cx - 2.5, cy - 3.5, 5, 5);
          ctx.fillStyle = '#cbd5e1';
          ctx.fillRect(cx - 4, cy + 6.5, 8, 3.5);
          ctx.fillStyle = '#94a3b8';
          ctx.fillRect(cx - 2.8, cy + 10.5, 5.6, 2.5);
        } else if (plot.themeId === 'winter_frost_hq') {
          // Crisp settled snow cap ledges + pale frost border + geometric snowflake emblem
          const cx = px + pw / 2;
          const cy = roofY + roofH / 2 + 2;
          ctx.fillStyle = '#f1f5f9';
          ctx.fillRect(px + 2, roofY + 2, pw - 4, 9);
          ctx.fillRect(px + 2, roofY + 11, 22, 6);
          ctx.fillRect(px + pw - 26, roofY + 11, 24, 6);
          ctx.fillStyle = '#e0f2fe';
          ctx.fillRect(px + 10, roofY + roofH - 12, 34, 5);
          ctx.fillRect(px + pw - 42, roofY + roofH - 12, 30, 5);
          // 6-point frost snowflake emblem
          ctx.save();
          ctx.translate(cx, cy);
          ctx.strokeStyle = '#7dd3fc';
          ctx.lineWidth = 2;
          for (let i = 0; i < 3; i++) {
            ctx.beginPath();
            ctx.moveTo(-14, 0);
            ctx.lineTo(14, 0);
            ctx.stroke();
            ctx.rotate(Math.PI / 3);
          }
          ctx.fillStyle = '#f8fafc';
          ctx.fillRect(-3.5, -3.5, 7, 7);
          ctx.restore();
        } else if (plot.themeId === 'volcanic_forge') {
          // Dark basalt forge grate with glowing molten lava channels
          const cx = px + pw / 2;
          const cy = roofY + roofH / 2 + 2;
          ctx.fillStyle = '#140c0a';
          ctx.fillRect(px + 14, roofY + 14, pw - 28, roofH - 28);
          ctx.strokeStyle = '#e8521c';
          ctx.lineWidth = 1.6;
          ctx.strokeRect(cx - 28, cy - 15, 56, 30);
          ctx.fillStyle = '#ff6a26';
          ctx.fillRect(cx - 22, cy - 3, 44, 6);
          ctx.fillRect(cx - 4, cy - 12, 8, 24);
          ctx.fillStyle = '#ffcb6b';
          ctx.fillRect(cx - 10, cy - 3, 20, 6);
        } else if (plot.themeId === 'dune_oasis') {
          // Warm sandstone terrace with oasis-teal pool mosaic
          const cx = px + pw / 2;
          const cy = roofY + roofH / 2 + 2;
          ctx.fillStyle = '#d4b082';
          ctx.fillRect(px + 10, roofY + 10, pw - 20, roofH - 20);
          ctx.fillStyle = '#0e7470';
          ctx.fillRect(cx - 28, cy - 15, 56, 30);
          ctx.strokeStyle = '#e8d5b7';
          ctx.lineWidth = 1.5;
          ctx.strokeRect(cx - 24, cy - 11, 48, 22);
          ctx.fillStyle = '#5eead4';
          ctx.fillRect(cx - 10, cy - 2, 20, 4);
        } else if (plot.themeId === 'solar_marble') {
          // Bright white marble roof slab + 24K gold compass star mosaic
          const cx = px + pw / 2;
          const cy = roofY + roofH / 2 + 2;
          ctx.fillStyle = '#f1f5f9';
          ctx.fillRect(px + 7, roofY + 7, pw - 14, roofH - 14);
          ctx.strokeStyle = '#e5a91a';
          ctx.lineWidth = 2;
          ctx.strokeRect(px + 11, roofY + 11, pw - 22, roofH - 22);
          // 4 gold corner tiles
          ctx.fillStyle = '#e5a91a';
          ctx.fillRect(px + 11, roofY + 11, 10, 10);
          ctx.fillRect(px + pw - 21, roofY + 11, 10, 10);
          ctx.fillRect(px + 11, roofY + roofH - 21, 10, 10);
          ctx.fillRect(px + pw - 21, roofY + roofH - 21, 10, 10);
          ctx.beginPath();
          ctx.moveTo(cx, cy - 14);
          ctx.lineTo(cx + 14, cy);
          ctx.lineTo(cx, cy + 14);
          ctx.lineTo(cx - 14, cy);
          ctx.closePath();
          ctx.fill();
          ctx.fillStyle = '#f8fafc';
          ctx.fillRect(cx - 4, cy - 4, 8, 8);
        } else if (plot.themeId === 'carbon_apex') {
          // Carbon fiber matte roof + dual scarlet & silver F1 racing stripes
          const cx = px + pw / 2;
          ctx.fillStyle = '#0c0f14';
          ctx.fillRect(px + 7, roofY + 7, pw - 14, roofH - 14);
          ctx.fillStyle = 'rgba(255,255,255,0.06)';
          for (let sx = px + 14; sx < px + pw - 10; sx += 10) {
            ctx.fillRect(sx, roofY + 8, 2, roofH - 16);
          }
          ctx.fillStyle = '#d91e2a';
          ctx.fillRect(cx - 14, roofY + 4, 14, roofH - 8);
          ctx.fillStyle = '#e2e8f0';
          ctx.fillRect(cx + 3, roofY + 4, 7, roofH - 8);
        }

        ctx.strokeStyle =
          plot.themeId === 'founder_hq'
            ? '#ffbe2e'
            : plot.themeId === 'github_hq'
              ? '#f0f6fc'
              : plot.themeId === 'og_pioneer_hq'
                ? '#4fd1c5'
                : plot.themeId === 'winter_frost_hq'
                  ? '#7dd3fc'
                  : plot.themeId === 'idea_studio_hq'
                    ? '#fbbf24'
                    : plot.themeId === 'volcanic_forge'
                      ? '#e8521c'
                      : plot.themeId === 'dune_oasis'
                        ? '#0e7470'
                        : plot.themeId === 'solar_marble'
                          ? '#e5a91a'
                          : plot.themeId === 'carbon_apex'
                            ? '#d91e2a'
                            : '#526275';
        ctx.lineWidth =
          plot.themeId === 'founder_hq' ||
          plot.themeId === 'github_hq' ||
          plot.themeId === 'winter_frost_hq' ||
          plot.themeId === 'idea_studio_hq' ||
          plot.themeId === 'volcanic_forge' ||
          plot.themeId === 'dune_oasis' ||
          plot.themeId === 'solar_marble' ||
          plot.themeId === 'carbon_apex'
            ? 2
            : 1.2;
        ctx.strokeRect(px + 0.6, roofY + 0.6, pw - 1.2, roofH - 1.2);
        ctx.restore();
      }

      // Crisp Signboard queued in native screen space
      const signY = doorAtBottom ? py + ph + 7 : py - 9;
      const label = plot.ownerId
        ? censorProfanity(plot.branchName.replace(/^Mərkəz\s+/i, ''))
        : `İcarə · ${plot.rentPerDay} ₼`;

      tags.push({
        wx: px + pw / 2,
        wy: signY,
        text: label,
        accent: plot.isPlayerOwned ? '#d9822b' : plot.ownerId ? '#2ea043' : '#64748b',
        textColor: plot.isPlayerOwned ? '#ffd48a' : '#e6edf3',
        size: 'sign',
      });
    }
  }

  private drawInteractHighlight(
    ctx: CanvasRenderingContext2D,
    target: InteractTarget | null,
    timeSec: number
  ): void {
    if (!target) return;
    const pulse = 0.65 + Math.sin(timeSec * 6) * 0.3;
    ctx.save();
    ctx.strokeStyle = `rgba(217, 130, 43, ${pulse})`;
    ctx.lineWidth = 1.8;
    ctx.strokeRect(target.x - 17, target.y - 17, 34, 34);
    ctx.restore();
  }

  private drawGuideSpotlight(
    ctx: CanvasRenderingContext2D,
    spot: { x: number; y: number; w: number; h: number } | null | undefined,
    timeSec: number
  ): void {
    if (!spot) return;
    const pad = 4 + Math.sin(timeSec * 5) * 2.5;
    const left = spot.x - spot.w / 2 - pad;
    const top = spot.y - spot.h / 2 - pad;
    const w = spot.w + pad * 2;
    const h = spot.h + pad * 2;
    const corner = Math.min(14, Math.min(w, h) * 0.28);

    ctx.save();
    ctx.fillStyle = 'rgba(217, 130, 43, 0.08)';
    ctx.fillRect(left, top, w, h);

    ctx.strokeStyle = 'rgba(217, 130, 43, 0.45)';
    ctx.lineWidth = 1.2;
    ctx.setLineDash([5, 4]);
    ctx.strokeRect(left, top, w, h);
    ctx.setLineDash([]);

    // Crisp corner brackets
    ctx.strokeStyle = '#ffd48a';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    // Top-left
    ctx.moveTo(left, top + corner);
    ctx.lineTo(left, top);
    ctx.lineTo(left + corner, top);
    // Top-right
    ctx.moveTo(left + w - corner, top);
    ctx.lineTo(left + w, top);
    ctx.lineTo(left + w, top + corner);
    // Bottom-right
    ctx.moveTo(left + w, top + h - corner);
    ctx.lineTo(left + w, top + h);
    ctx.lineTo(left + w - corner, top + h);
    // Bottom-left
    ctx.moveTo(left + corner, top + h);
    ctx.lineTo(left, top + h);
    ctx.lineTo(left, top + h - corner);
    ctx.stroke();
    ctx.restore();
  }

  private getGpsRoute(state: RenderContextState): { points: Array<{ x: number; y: number }>; meters: number } {
    const wp = state.activeWaypoint;
    if (!wp) {
      this.gpsCacheKey = '';
      this.gpsRoutePoints = [];
      return { points: [], meters: 0 };
    }

    const ptx = Math.max(0, Math.min(MAP_COLS - 1, Math.floor(state.player.x / TILE_SIZE)));
    const pty = Math.max(0, Math.min(MAP_ROWS - 1, Math.floor(state.player.y / TILE_SIZE)));
    const gtxRaw = Math.max(0, Math.min(MAP_COLS - 1, Math.floor(wp.x / TILE_SIZE)));
    const gtyRaw = Math.max(0, Math.min(MAP_ROWS - 1, Math.floor(wp.y / TILE_SIZE)));

    const key = `${ptx},${pty}->${gtxRaw},${gtyRaw}`;
    if (key !== this.gpsCacheKey) {
      this.gpsCacheKey = key;
      this.gpsRoutePoints = this.computeTileRoute(state, ptx, pty, gtxRaw, gtyRaw);
    }

    const points: Array<{ x: number; y: number }> = [
      { x: state.player.x, y: state.player.y },
      ...this.gpsRoutePoints,
      { x: wp.x, y: wp.y },
    ];

    let pxDist = 0;
    for (let i = 1; i < points.length; i++) {
      pxDist += Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
    }
    return { points, meters: Math.max(1, Math.round(pxDist / 24)) };
  }

  private computeTileRoute(
    state: RenderContextState,
    sx: number,
    sy: number,
    gxRaw: number,
    gyRaw: number
  ): Array<{ x: number; y: number }> {
    const solid = state.map.solid;
    const tiles = state.map.tiles;

    let gx = gxRaw;
    let gy = gyRaw;
    if (solid[gy]?.[gx]) {
      let bestDist = Infinity;
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          const nx = gxRaw + dx;
          const ny = gyRaw + dy;
          if (nx < 0 || nx >= MAP_COLS || ny < 0 || ny >= MAP_ROWS) continue;
          if (!solid[ny][nx]) {
            const d = dx * dx + dy * dy;
            if (d < bestDist) {
              bestDist = d;
              gx = nx;
              gy = ny;
            }
          }
        }
      }
    }

    const total = MAP_COLS * MAP_ROWS;
    const startIdx = sy * MAP_COLS + sx;
    const goalIdx = gy * MAP_COLS + gx;
    if (startIdx === goalIdx) return [];

    const gScore = new Float32Array(total).fill(Infinity);
    const fScore = new Float32Array(total).fill(Infinity);
    const cameFrom = new Int32Array(total).fill(-1);
    const closed = new Uint8Array(total);
    const open: number[] = [startIdx];

    gScore[startIdx] = 0;
    fScore[startIdx] = Math.hypot(gx - sx, gy - sy);

    const dirs = [
      [1, 0, 1],
      [-1, 0, 1],
      [0, 1, 1],
      [0, -1, 1],
      [1, 1, 1.414],
      [1, -1, 1.414],
      [-1, 1, 1.414],
      [-1, -1, 1.414],
    ];

    let found = false;
    while (open.length > 0) {
      let bestPos = 0;
      for (let i = 1; i < open.length; i++) {
        if (fScore[open[i]] < fScore[open[bestPos]]) bestPos = i;
      }
      const cur = open[bestPos];
      open[bestPos] = open[open.length - 1];
      open.pop();

      if (cur === goalIdx) {
        found = true;
        break;
      }
      if (closed[cur]) continue;
      closed[cur] = 1;

      const cx = cur % MAP_COLS;
      const cy = Math.floor(cur / MAP_COLS);

      for (const [dx, dy, baseStep] of dirs) {
        const nx = cx + dx;
        const ny = cy + dy;
        if (nx < 0 || nx >= MAP_COLS || ny < 0 || ny >= MAP_ROWS) continue;
        const nIdx = ny * MAP_COLS + nx;
        if (closed[nIdx]) continue;
        if (solid[ny][nx] && nIdx !== goalIdx) continue;
        if (dx !== 0 && dy !== 0 && (solid[cy][nx] || solid[ny][cx])) continue;

        const t = tiles[ny][nx];
        const weight = t === 1 ? 1.24 : t === 0 ? 1.12 : 1.0;
        const tentative = gScore[cur] + baseStep * weight;
        if (tentative < gScore[nIdx]) {
          cameFrom[nIdx] = cur;
          gScore[nIdx] = tentative;
          fScore[nIdx] = tentative + Math.hypot(gx - nx, gy - ny);
          open.push(nIdx);
        }
      }
    }

    if (!found) return [];

    const rawTiles: Array<{ tx: number; ty: number }> = [];
    let c = goalIdx;
    while (c !== -1 && c !== startIdx) {
      rawTiles.push({ tx: c % MAP_COLS, ty: Math.floor(c / MAP_COLS) });
      c = cameFrom[c];
    }
    rawTiles.reverse();

    const simplified: Array<{ x: number; y: number }> = [];
    for (let i = 0; i < rawTiles.length; i++) {
      const prev = rawTiles[i - 1];
      const curr = rawTiles[i];
      const next = rawTiles[i + 1];
      if (prev && next && curr.tx - prev.tx === next.tx - curr.tx && curr.ty - prev.ty === next.ty - curr.ty) {
        continue;
      }
      simplified.push({
        x: curr.tx * TILE_SIZE + TILE_SIZE / 2,
        y: curr.ty * TILE_SIZE + TILE_SIZE / 2,
      });
    }
    return simplified;
  }

  private drawGpsRoute(ctx: CanvasRenderingContext2D, state: RenderContextState): void {
    const wp = state.activeWaypoint;
    if (!wp) return;
    const { points } = this.getGpsRoute(state);
    if (points.length < 2) return;

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    const tracePath = () => {
      ctx.beginPath();
      ctx.moveTo(points[0].x, points[0].y);
      for (let i = 1; i < points.length; i++) {
        ctx.lineTo(points[i].x, points[i].y);
      }
    };

    tracePath();
    ctx.strokeStyle = wp.color;
    ctx.globalAlpha = 0.16;
    ctx.lineWidth = 7;
    ctx.stroke();

    tracePath();
    ctx.globalAlpha = 0.86;
    ctx.lineWidth = 2.6;
    ctx.setLineDash([10, 8]);
    ctx.lineDashOffset = -state.timeSec * 30;
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.globalAlpha = 0.92;
    ctx.lineWidth = 1.8;
    let carry = 44;
    for (let i = 1; i < points.length; i++) {
      const x1 = points[i - 1].x;
      const y1 = points[i - 1].y;
      const x2 = points[i].x;
      const y2 = points[i].y;
      const segLen = Math.hypot(x2 - x1, y2 - y1);
      if (segLen < 1) continue;
      const ang = Math.atan2(y2 - y1, x2 - x1);
      let d = carry;
      while (d < segLen - 16) {
        const px = x1 + ((x2 - x1) * d) / segLen;
        const py = y1 + ((y2 - y1) * d) / segLen;
        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(ang);
        ctx.strokeStyle = '#ffffff';
        ctx.beginPath();
        ctx.moveTo(-3.5, -3.5);
        ctx.lineTo(2, 0);
        ctx.lineTo(-3.5, 3.5);
        ctx.stroke();
        ctx.restore();
        d += 96;
      }
      carry = Math.max(24, d - segLen);
    }

    ctx.restore();
  }

  private drawWaypointBeacon(
    ctx: CanvasRenderingContext2D,
    wp: { label: string; x: number; y: number; color: string } | null | undefined,
    timeSec: number
  ): void {
    if (!wp) return;
    const pulse = (timeSec * 1.4) % 1;
    const r = 8 + pulse * 24;
    ctx.save();

    ctx.strokeStyle = wp.color;
    ctx.globalAlpha = (1 - pulse) * 0.85;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(wp.x, wp.y, r, 0, Math.PI * 2);
    ctx.stroke();

    ctx.globalAlpha = 0.25;
    ctx.fillStyle = wp.color;
    ctx.beginPath();
    ctx.arc(wp.x, wp.y, 11, 0, Math.PI * 2);
    ctx.fill();

    ctx.globalAlpha = 0.98;
    ctx.fillStyle = wp.color;
    ctx.beginPath();
    ctx.arc(wp.x, wp.y, 5.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(wp.x, wp.y, 2.2, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  private renderWaypointPointer(
    ctx: CanvasRenderingContext2D,
    viewW: number,
    viewH: number,
    state: RenderContextState
  ): void {
    const wp = state.activeWaypoint;
    if (!wp) {
      this.waypointCancelRect = null;
      return;
    }

    const { meters } = this.getGpsRoute(state);
    const dx = wp.x - state.player.x;
    const dy = wp.y - state.player.y;
    const sx = (wp.x - state.cameraX) * state.zoom + viewW / 2;
    const sy = (wp.y - state.cameraY) * state.zoom + viewH / 2;

    const labelText = wp.label;
    const distText = `${meters}m`;
    ctx.save();
    ctx.font = "600 11.5px 'Segoe UI', system-ui, sans-serif";
    const lw = Math.ceil(ctx.measureText(labelText).width);
    ctx.font = "700 11px 'Consolas', 'Segoe UI', monospace";
    const dw = Math.ceil(ctx.measureText(distText).width);

    const boxW = lw + dw + 64;
    const boxH = 26;
    const marginX = Math.ceil(boxW / 2) + 12;
    const marginTop = 52;
    const marginBot = 58;
    let clampedX = Math.max(marginX, Math.min(viewW - marginX, sx));
    let clampedY = Math.max(marginTop, Math.min(viewH - marginBot, sy - 22));

    if (clampedX + boxW / 2 > viewW - 186 && clampedY - boxH / 2 < 194) {
      clampedY = 204;
    }

    const angle = Math.atan2(dy, dx);
    const bx = Math.round(clampedX - boxW / 2);
    const by = Math.round(clampedY - boxH / 2);

    ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
    ctx.shadowBlur = 10;
    ctx.shadowOffsetY = 3;
    this.roundRectPath(ctx, bx, by, boxW, boxH, 13);
    ctx.fillStyle = 'rgba(13, 18, 24, 0.92)';
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.strokeStyle = wp.color;
    ctx.lineWidth = 1.2;
    ctx.stroke();

    ctx.save();
    ctx.translate(bx + 14, by + boxH / 2);
    ctx.fillStyle = wp.color;
    ctx.globalAlpha = 0.2;
    ctx.beginPath();
    ctx.arc(0, 0, 8.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.rotate(angle);
    ctx.beginPath();
    ctx.moveTo(5.5, 0);
    ctx.lineTo(-3.5, -3.8);
    ctx.lineTo(-1.8, 0);
    ctx.lineTo(-3.5, 3.8);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    ctx.font = "600 11.5px 'Segoe UI', system-ui, sans-serif";
    ctx.fillStyle = '#e6edf3';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(labelText, bx + 27, by + boxH / 2 + 0.5);

    const chipX = bx + 32 + lw;
    ctx.font = "700 11px 'Consolas', 'Segoe UI', monospace";
    ctx.fillStyle = wp.color;
    ctx.fillText(distText, chipX, by + boxH / 2 + 0.5);

    const closeCx = bx + boxW - 13;
    const closeCy = by + boxH / 2;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.1)';
    ctx.beginPath();
    ctx.arc(closeCx, closeCy, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#9aa7b6';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(closeCx - 3, closeCy - 3);
    ctx.lineTo(closeCx + 3, closeCy + 3);
    ctx.moveTo(closeCx + 3, closeCy - 3);
    ctx.lineTo(closeCx - 3, closeCy + 3);
    ctx.stroke();
    this.waypointCancelRect = { x: closeCx - 11, y: by - 2, w: 24, h: boxH + 4 };
    ctx.restore();
  }

  private drawNightLighting(ctx: CanvasRenderingContext2D, state: RenderContextState): void {
    let darkness = 0;
    if (state.gameMinutes > 1080) {
      darkness = Math.min(0.54, ((state.gameMinutes - 1080) / 180) * 0.54);
    } else if (state.gameMinutes < 540) {
      darkness = ((540 - state.gameMinutes) / 60) * 0.18;
    }
    if (darkness <= 0.02) return;

    ctx.save();
    ctx.fillStyle = `rgba(6, 10, 18, ${darkness})`;
    ctx.fillRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);

    ctx.globalCompositeOperation = 'lighter';
    for (const p of state.map.props) {
      if (p.kind === 'LAMP') {
        const lx = p.tx * TILE_SIZE + 16;
        const ly = p.ty * TILE_SIZE + 16;
        const grad = ctx.createRadialGradient(lx, ly, 4, lx, ly, 88);
        grad.addColorStop(0, `rgba(242, 186, 92, ${darkness * 0.56})`);
        grad.addColorStop(1, 'rgba(242, 186, 92, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(lx, ly, 88, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    for (const plot of state.plots) {
      if (!plot.ownerId) continue;
      const cx = (plot.x + plot.w / 2) * TILE_SIZE;
      const cy = (plot.y + plot.h / 2) * TILE_SIZE;
      const grad = ctx.createRadialGradient(cx, cy, 10, cx, cy, plot.w * 24);
      grad.addColorStop(0, `rgba(230, 195, 130, ${darkness * 0.34})`);
      grad.addColorStop(1, 'rgba(230, 195, 130, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cx, cy, plot.w * 24, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private roundRectPath(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    r: number
  ): void {
    const rad = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.lineTo(x + w - rad, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
    ctx.lineTo(x + w, y + h - rad);
    ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
    ctx.lineTo(x + rad, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
    ctx.lineTo(x, y + rad);
    ctx.quadraticCurveTo(x, y, x + rad, y);
    ctx.closePath();
  }

  // Native 1:1 Screen-Space Typography: razor-sharp at ANY zoom or Windows DPI scale!
  private renderScreenSpaceTags(
    ctx: CanvasRenderingContext2D,
    viewW: number,
    viewH: number,
    state: RenderContextState,
    tags: ScreenTag[]
  ): void {
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    for (const t of tags) {
      const sx = Math.round((t.wx - state.cameraX) * state.zoom + viewW / 2);
      const sy = Math.round((t.wy - state.cameraY) * state.zoom + viewH / 2);
      if (sx < -140 || sx > viewW + 140 || sy < -40 || sy > viewH + 40) continue;

      const isSign = t.size === 'sign';
      const isMd = t.size === 'md';
      const hasDot = !isSign && !isMd;
      ctx.font = isSign
        ? "700 11.5px 'Segoe UI', system-ui, sans-serif"
        : isMd
          ? "600 11px 'Segoe UI', system-ui, sans-serif"
          : "600 10.5px 'Segoe UI', system-ui, sans-serif";

      const padX = isSign ? 11 : isMd ? 10 : 8;
      const h = isSign ? 21 : isMd ? 19 : 16;
      const dotSpace = hasDot ? 8 : 0;
      const w = Math.max(t.minWidth ?? 0, Math.ceil(ctx.measureText(t.text).width + padX * 2 + dotSpace));
      const left = Math.round(sx - w / 2);
      const top = Math.round(sy - h / 2);

      if (isSign) {
        ctx.fillStyle = 'rgba(0, 0, 0, 0.34)';
        this.roundRectPath(ctx, left, top + 2, w, h, 5);
        ctx.fill();

        ctx.fillStyle = t.bg ?? 'rgba(18, 22, 29, 0.92)';
        this.roundRectPath(ctx, left, top, w, h, 5);
        ctx.fill();

        ctx.strokeStyle = t.accent;
        ctx.globalAlpha = 0.72;
        ctx.lineWidth = 1.1;
        this.roundRectPath(ctx, left + 0.5, top + 0.5, w - 1, h - 1, 5);
        ctx.stroke();
        ctx.globalAlpha = 1;

        ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
        ctx.fillRect(left + 5, top + 1.5, w - 10, 1);
      } else if (isMd) {
        ctx.fillStyle = t.bg ?? 'rgba(15, 20, 27, 0.84)';
        this.roundRectPath(ctx, left, top, w, h, 9);
        ctx.fill();

        ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
        ctx.lineWidth = 1;
        this.roundRectPath(ctx, left + 0.5, top + 0.5, w - 1, h - 1, 9);
        ctx.stroke();
      } else {
        ctx.fillStyle = t.bg ?? 'rgba(12, 16, 22, 0.78)';
        this.roundRectPath(ctx, left, top, w, h, 8);
        ctx.fill();

        ctx.strokeStyle = 'rgba(255, 255, 255, 0.11)';
        ctx.lineWidth = 0.9;
        this.roundRectPath(ctx, left + 0.5, top + 0.5, w - 1, h - 1, 8);
        ctx.stroke();

        ctx.fillStyle = t.accent;
        ctx.beginPath();
        ctx.arc(left + 7.5, top + h / 2, 2.3, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.fillStyle = t.textColor ?? '#e6edf3';
      ctx.fillText(t.text, sx + (hasDot ? 3.5 : 0), top + h / 2 + 0.5);
    }

    ctx.restore();
  }

  public renderMinimap(
    ctx: CanvasRenderingContext2D,
    cssW: number,
    cssH: number,
    dpr: number,
    state: RenderContextState
  ): void {
    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#0e1318';
    ctx.fillRect(0, 0, cssW, cssH);
    const sx = cssW / WORLD_WIDTH;
    const sy = cssH / WORLD_HEIGHT;

    ctx.fillStyle = '#252b34';
    ctx.fillRect(0, 12 * TILE_SIZE * sy, cssW, 3 * TILE_SIZE * sy);
    ctx.fillRect(0, 25 * TILE_SIZE * sy, cssW, 3 * TILE_SIZE * sy);
    ctx.fillRect(0, 38 * TILE_SIZE * sy, cssW, 3 * TILE_SIZE * sy);
    ctx.fillRect(43 * TILE_SIZE * sx, 0, 3 * TILE_SIZE * sx, cssH);

    for (const plot of state.plots) {
      ctx.fillStyle = plot.isPlayerOwned ? '#d9822b' : plot.ownerId ? '#2ea043' : '#475569';
      ctx.fillRect(
        plot.x * TILE_SIZE * sx,
        plot.y * TILE_SIZE * sy,
        plot.w * TILE_SIZE * sx,
        plot.h * TILE_SIZE * sy
      );
    }

    const ws = MAP_ZONES[0];
    ctx.fillStyle = '#4b8bbe';
    ctx.fillRect(ws.x * TILE_SIZE * sx, ws.y * TILE_SIZE * sy, ws.w * TILE_SIZE * sx, ws.h * TILE_SIZE * sy);

    if (state.shadyActive) {
      ctx.fillStyle = '#da3633';
      ctx.fillRect(8 * TILE_SIZE * sx - 2, 46 * TILE_SIZE * sy - 2, 5, 5);
    }

    const park = MAP_ZONES.find((z) => z.id === 'PARK');
    if (park) {
      ctx.fillStyle = '#245432';
      ctx.fillRect(
        park.x * TILE_SIZE * sx,
        park.y * TILE_SIZE * sy,
        park.w * TILE_SIZE * sx,
        park.h * TILE_SIZE * sy
      );
      ctx.strokeStyle = '#3fb950';
      ctx.lineWidth = 1;
      ctx.strokeRect(
        park.x * TILE_SIZE * sx,
        park.y * TILE_SIZE * sy,
        park.w * TILE_SIZE * sx,
        park.h * TILE_SIZE * sy
      );
    }

    for (const rp of state.remotePlayers) {
      ctx.fillStyle = rp.isBot ? '#94a3b8' : '#2ea043';
      ctx.fillRect(rp.x * sx - 1.5, rp.y * sy - 1.5, 3, 3);
    }

    if (state.activeWaypoint) {
      const wp = state.activeWaypoint;
      const { points } = this.getGpsRoute(state);
      if (points.length >= 2) {
        ctx.save();
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(points[0].x * sx, points[0].y * sy);
        for (let i = 1; i < points.length; i++) {
          ctx.lineTo(points[i].x * sx, points[i].y * sy);
        }
        ctx.strokeStyle = wp.color;
        ctx.globalAlpha = 0.35;
        ctx.lineWidth = 3.2;
        ctx.stroke();

        ctx.globalAlpha = 0.96;
        ctx.lineWidth = 1.5;
        ctx.setLineDash([4, 3]);
        ctx.lineDashOffset = -state.timeSec * 12;
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
      }

      const wx = wp.x * sx;
      const wy = wp.y * sy;
      const pulse = (state.timeSec * 1.4) % 1;
      ctx.save();
      ctx.strokeStyle = wp.color;
      ctx.globalAlpha = (1 - pulse) * 0.9;
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.arc(wx, wy, 3 + pulse * 5, 0, Math.PI * 2);
      ctx.stroke();

      ctx.globalAlpha = 1;
      ctx.fillStyle = wp.color;
      ctx.beginPath();
      ctx.arc(wx, wy, 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#0b0e12';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.restore();
    }

    ctx.save();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(state.player.x * sx, state.player.y * sy, 2.7, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#0b0e12';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();
    ctx.restore();
  }
}
