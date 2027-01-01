import type { SkinStyleVariant } from '../data/cosmeticsCatalog';
import { TILE_SIZE } from '../data/neighborhoodMap';
import { Direction } from '../types/models';

export interface CharacterPalette {
  skin: string;
  hair: string;
  jacket: string;
  shirt: string;
  pants: string;
  shoes: string;
}

export const CHARACTER_PALETTES: CharacterPalette[] = [
  { skin: '#eac09e', hair: '#1a1918', jacket: '#d9822b', shirt: '#e6edf3', pants: '#232c38', shoes: '#11151a' }, // player
  { skin: '#deb08c', hair: '#2d2116', jacket: '#345c80', shirt: '#cbd5e1', pants: '#1e242d', shoes: '#101317' },
  { skin: '#edd0b4', hair: '#181615', jacket: '#2f6846', shirt: '#d1fae5', pants: '#252a32', shoes: '#121417' },
  { skin: '#cfa07a', hair: '#202020', jacket: '#7c4636', shirt: '#e2e8f0', pants: '#1d232b', shoes: '#111214' },
  { skin: '#e5bc99', hair: '#3b2e22', jacket: '#4e5866', shirt: '#cbd5e1', pants: '#1b2028', shoes: '#0f1114' },
  { skin: '#d8a680', hair: '#141414', jacket: '#993f33', shirt: '#f1f5f9', pants: '#22272f', shoes: '#121212' },
  { skin: '#c79a79', hair: '#241c15', jacket: '#181b20', shirt: '#334155', pants: '#0f1216', shoes: '#090a0d' }, // shady
];

// High-density 4x offscreen resolution (128x128 px per 32x32 world unit) for razor-sharp HiDPI rendering
export const ATLAS_SCALE = 4;
const TS = TILE_SIZE * ATLAS_SCALE; // 128

function mkHiCanvas(tilesW = 1, tilesH = 1): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = TILE_SIZE * ATLAS_SCALE * tilesW;
  c.height = TILE_SIZE * ATLAS_SCALE * tilesH;
  const ctx = c.getContext('2d')!;
  ctx.scale(ATLAS_SCALE, ATLAS_SCALE);
  return [c, ctx];
}

export class SpriteAtlas {
  public tiles: Record<string, HTMLCanvasElement> = {};
  public furniture: Record<string, HTMLCanvasElement> = {};
  public props: Record<string, HTMLCanvasElement> = {};

  constructor() {
    this.compileTiles();
    this.compileFurniture();
    this.compileProps();
  }

  private compileTiles(): void {
    const S = TILE_SIZE;

    // 1. Park Grass (rich layered turf with subtle blades)
    const [grass, g] = mkHiCanvas();
    g.fillStyle = '#223326';
    g.fillRect(0, 0, S, S);
    g.fillStyle = '#273b2c';
    g.fillRect(0, 0, S / 2, S / 2);
    g.fillRect(S / 2, S / 2, S / 2, S / 2);
    for (let i = 0; i < 28; i++) {
      const px = (i * 11.3) % (S - 2);
      const py = (i * 17.7) % (S - 3);
      g.fillStyle = i % 2 === 0 ? '#314a37' : '#1b291e';
      g.fillRect(px, py, 0.8, 2.2);
      g.fillRect(px + 0.8, py + 0.5, 0.7, 1.7);
    }
    this.tiles.grass = grass;

    // 2. Asphalt Road (fine aggregate grain, crisp dark tone)
    const [asphalt, a] = mkHiCanvas();
    a.fillStyle = '#1f242b';
    a.fillRect(0, 0, S, S);
    for (let i = 0; i < 45; i++) {
      const px = (i * 19.1) % S;
      const py = (i * 13.7) % S;
      a.fillStyle = i % 3 === 0 ? '#282e37' : '#181c22';
      a.fillRect(px, py, 0.9, 0.9);
    }
    this.tiles.asphalt = asphalt;

    // 3. Architectural Sidewalk Pavers (2x2 stone slabs per tile with bevel highlight & shadow)
    const [sw, swc] = mkHiCanvas();
    swc.fillStyle = '#3b424b';
    swc.fillRect(0, 0, S, S);
    const half = S / 2;
    for (let sy = 0; sy < 2; sy++) {
      for (let sx = 0; sx < 2; sx++) {
        const ox = sx * half;
        const oy = sy * half;
        swc.fillStyle = (sx + sy) % 2 === 0 ? '#555e69' : '#515a65';
        swc.fillRect(ox + 0.5, oy + 0.5, half - 1, half - 1);
        // Top-left bevel highlight
        swc.fillStyle = '#66707d';
        swc.fillRect(ox + 0.5, oy + 0.5, half - 1, 0.75);
        swc.fillRect(ox + 0.5, oy + 0.5, 0.75, half - 1);
        // Bottom-right mortar shadow
        swc.fillStyle = '#383f47';
        swc.fillRect(ox + 0.5, oy + half - 1, half - 1, 0.75);
        swc.fillRect(ox + half - 1, oy + 0.5, 0.75, half - 1);
      }
    }
    this.tiles.sidewalk = sw;

    // 4. Crosswalk (crisp zebra stripes over fine asphalt)
    const [cw, cwc] = mkHiCanvas();
    cwc.drawImage(asphalt, 0, 0, TS, TS, 0, 0, S, S);
    cwc.fillStyle = '#d4dce4';
    cwc.fillRect(3, 4, S - 6, 5.5);
    cwc.fillRect(3, 13.5, S - 6, 5.5);
    cwc.fillRect(3, 23, S - 6, 5.5);
    cwc.fillStyle = 'rgba(0,0,0,0.18)';
    cwc.fillRect(3, 8.5, S - 6, 1);
    cwc.fillRect(3, 18, S - 6, 1);
    cwc.fillRect(3, 27.5, S - 6, 1);
    this.tiles.crosswalk = cw;

    // 5. Customs Square Plaza (herringbone basalt & slate blocks)
    const [pl, plc] = mkHiCanvas();
    plc.fillStyle = '#343b44';
    plc.fillRect(0, 0, S, S);
    const q = S / 2;
    for (let ry = 0; ry < 2; ry++) {
      for (let rx = 0; rx < 2; rx++) {
        plc.fillStyle = (rx + ry) % 2 === 0 ? '#49525e' : '#434c57';
        plc.fillRect(rx * q + 0.6, ry * q + 0.6, q - 1.2, q - 1.2);
        plc.strokeStyle = '#586270';
        plc.lineWidth = 0.5;
        plc.strokeRect(rx * q + 1, ry * q + 1, q - 2, q - 2);
      }
    }
    this.tiles.plaza = pl;

    // 6. Back-Alley Concrete
    const [al, alc] = mkHiCanvas();
    alc.fillStyle = '#2b3037';
    alc.fillRect(0, 0, S, S);
    alc.strokeStyle = '#22262c';
    alc.lineWidth = 0.75;
    alc.strokeRect(0.5, 0.5, S - 1, S - 1);
    alc.beginPath();
    alc.moveTo(6, 11);
    alc.lineTo(13, 14);
    alc.lineTo(18, 13);
    alc.stroke();
    this.tiles.alley = al;

    // 7. Wholesale Industrial Epoxy Floor
    const [ws, wsc] = mkHiCanvas();
    wsc.fillStyle = '#2e3742';
    wsc.fillRect(0, 0, S, S);
    wsc.strokeStyle = '#394452';
    wsc.lineWidth = 0.6;
    wsc.strokeRect(0.5, 0.5, S - 1, S - 1);
    wsc.fillStyle = '#3d4857';
    wsc.fillRect(2, 2, S - 4, 1);
    this.tiles.wholesale = ws;

    // 8. Glass Storefront Window (framed aluminum + diagonal specular glass sheen)
    const [gl, glc] = mkHiCanvas();
    glc.fillStyle = '#1b2129';
    glc.fillRect(0, 0, S, S);
    glc.fillStyle = '#323c48';
    glc.fillRect(0, 0, S, 4);
    glc.fillRect(0, S - 5, S, 5);
    // Glass pane
    const grad = glc.createLinearGradient(0, 4, S, S - 5);
    grad.addColorStop(0, '#3e627a');
    grad.addColorStop(0.5, '#527e9c');
    grad.addColorStop(1, '#2f4c61');
    glc.fillStyle = grad;
    glc.fillRect(2, 4, S - 4, S - 9);
    // Crisp reflection streaks
    glc.fillStyle = 'rgba(225, 242, 255, 0.32)';
    glc.beginPath();
    glc.moveTo(5, 5);
    glc.lineTo(11, 5);
    glc.lineTo(5, 21);
    glc.closePath();
    glc.fill();
    glc.beginPath();
    glc.moveTo(14, 5);
    glc.lineTo(17, 5);
    glc.lineTo(9, 23);
    glc.lineTo(6, 23);
    glc.closePath();
    glc.fill();
    glc.strokeStyle = '#6d8299';
    glc.lineWidth = 0.8;
    glc.strokeRect(2, 4, S - 4, S - 9);
    this.tiles.glass = gl;

    // 9. Entrance Door (wood + glass transom + brass handle + welcome mat)
    const [dr, drc] = mkHiCanvas();
    drc.fillStyle = '#2d343d';
    drc.fillRect(0, 0, S, S);
    drc.fillStyle = '#5c4028';
    drc.fillRect(3.5, 2, S - 7, S - 5);
    drc.fillStyle = '#785537';
    drc.fillRect(5, 3.5, S - 10, S - 8);
    // Glass insert inside door
    drc.fillStyle = '#5b84a1';
    drc.fillRect(7.5, 5.5, S - 15, 10);
    drc.fillStyle = 'rgba(255,255,255,0.28)';
    drc.fillRect(8.5, 6.5, 4, 8);
    // Brass handle
    drc.fillStyle = '#f0c362';
    drc.fillRect(S - 9, 17, 2.2, 4);
    // Threshold mat
    drc.fillStyle = '#1b1f24';
    drc.fillRect(3, S - 3.5, S - 6, 3);
    drc.strokeStyle = '#d9822b';
    drc.lineWidth = 0.6;
    drc.strokeRect(3.5, S - 3.2, S - 7, 2.2);
    this.tiles.door = dr;
  }

  private compileFurniture(): void {
    const S = TILE_SIZE;

    // 1. Cash Counter (POS Monitor, card terminal, barcode scanner, warm oak desk)
    const [cc, ccc] = mkHiCanvas();
    ccc.fillStyle = 'rgba(0,0,0,0.35)';
    ccc.fillRect(1, 4, S - 2, S - 4);
    ccc.fillStyle = '#593e27';
    ccc.fillRect(1.5, 3, S - 3, S - 6);
    ccc.fillStyle = '#7d5939';
    ccc.fillRect(2.5, 4, S - 5, S - 9);
    ccc.fillStyle = '#996f49';
    ccc.fillRect(2.5, 4, S - 5, 3.5);
    // POS screen
    ccc.fillStyle = '#161b22';
    ccc.fillRect(6, 7, 13, 10);
    ccc.fillStyle = '#1f6b35';
    ccc.fillRect(7.2, 8.2, 10.6, 7.2);
    ccc.fillStyle = '#6ee787';
    ccc.fillRect(8.2, 9.5, 6, 1.2);
    ccc.fillRect(8.2, 11.8, 8.5, 1);
    ccc.fillRect(8.2, 13.6, 5, 1);
    // Card reader
    ccc.fillStyle = '#28313d';
    ccc.fillRect(21, 9, 5.5, 8);
    ccc.fillStyle = '#38bdf8';
    ccc.fillRect(22, 10.2, 3.5, 3);
    ccc.fillStyle = '#94a3b8';
    ccc.fillRect(22, 14.2, 3.5, 1.8);
    this.furniture.CASH_COUNTER = cc;

    // 2. Test & Repair Bench (ESD mat, digital oscilloscope waveform, multimeter, soldering iron)
    const [tb, tbc] = mkHiCanvas();
    tbc.fillStyle = 'rgba(0,0,0,0.38)';
    tbc.fillRect(1, 4, S - 2, S - 4);
    tbc.fillStyle = '#232b36';
    tbc.fillRect(1.5, 3, S - 3, S - 6);
    tbc.fillStyle = '#323e4d';
    tbc.fillRect(2.5, 4, S - 5, S - 8);
    // Anti-static green ESD workmat
    tbc.fillStyle = '#175230';
    tbc.fillRect(4, 12.5, 16, 12.5);
    tbc.strokeStyle = '#2ea043';
    tbc.lineWidth = 0.7;
    tbc.strokeRect(4, 12.5, 16, 12.5);
    // PCB on mat
    tbc.fillStyle = '#0f291a';
    tbc.fillRect(6.5, 15, 10.5, 7.5);
    tbc.fillStyle = '#d9822b';
    tbc.fillRect(10, 17, 3.5, 3.5);
    // Oscilloscope top right
    tbc.fillStyle = '#12161c';
    tbc.fillRect(18, 4.8, 11, 8.5);
    tbc.fillStyle = '#0b2918';
    tbc.fillRect(19.2, 6, 8.6, 6);
    tbc.strokeStyle = '#4ade80';
    tbc.lineWidth = 0.9;
    tbc.beginPath();
    tbc.moveTo(19.6, 9);
    tbc.lineTo(21.5, 7.2);
    tbc.lineTo(23.5, 10.8);
    tbc.lineTo(25.5, 7.2);
    tbc.lineTo(27.4, 9);
    tbc.stroke();
    // Multimeter yellow/orange unit top left
    tbc.fillStyle = '#d9822b';
    tbc.fillRect(4.2, 5.2, 6.5, 6);
    tbc.fillStyle = '#11161d';
    tbc.fillRect(5.2, 6.2, 4.5, 2.5);
    // Soldering pen
    tbc.fillStyle = '#cbd5e1';
    tbc.fillRect(12.5, 6, 4.5, 1.4);
    tbc.fillStyle = '#da3633';
    tbc.fillRect(11.5, 5.8, 2, 1.8);
    this.furniture.TEST_BENCH = tb;

    // 3. PC Assembly Bench (Open chassis, copper cooler, modular cables, tool strip)
    const [pb, pbc] = mkHiCanvas();
    pbc.fillStyle = 'rgba(0,0,0,0.38)';
    pbc.fillRect(1, 4, S - 2, S - 4);
    pbc.fillStyle = '#202731';
    pbc.fillRect(1.5, 3, S - 3, S - 6);
    pbc.fillStyle = '#2f3947';
    pbc.fillRect(2.5, 4, S - 5, S - 8);
    // Open ATX case laying on table
    pbc.fillStyle = '#10141a';
    pbc.fillRect(5.5, 6.5, 21, 18);
    pbc.strokeStyle = '#526275';
    pbc.lineWidth = 0.9;
    pbc.strokeRect(5.5, 6.5, 21, 18);
    // Motherboard inside chassis
    pbc.fillStyle = '#1b3d29';
    pbc.fillRect(7.5, 8.5, 12.5, 13.5);
    // CPU heatsink & RAM slots
    pbc.fillStyle = '#d9822b';
    pbc.fillRect(10, 10.5, 5, 5);
    pbc.fillStyle = '#e2e8f0';
    pbc.fillRect(11, 11.5, 3, 3);
    pbc.fillStyle = '#38bdf8';
    pbc.fillRect(16.5, 10, 1, 6);
    pbc.fillRect(18, 10, 1, 6);
    // GPU across PCIe slot
    pbc.fillStyle = '#475569';
    pbc.fillRect(8, 17.5, 11.5, 3);
    // PSU shroud right
    pbc.fillStyle = '#1e2630';
    pbc.fillRect(21, 8.5, 4, 13.5);
    this.furniture.PC_BUILDER = pb;

    // 4. Storage Cabinet (Steel shelving stocked with colorful hardware boxes)
    const [sc, scc] = mkHiCanvas();
    scc.fillStyle = 'rgba(0,0,0,0.38)';
    scc.fillRect(2, 3, S - 4, S - 3);
    scc.fillStyle = '#1c232d';
    scc.fillRect(2.5, 2, S - 5, S - 5);
    scc.fillStyle = '#374354';
    scc.fillRect(3.5, 3, S - 7, S - 7);
    // 3 shelves with boxed GPUs/CPUs
    const boxColors = ['#2ea043', '#d9822b', '#3b82f6', '#cbd5e1', '#d9822b', '#2ea043'];
    for (let row = 0; row < 3; row++) {
      const sy = 5 + row * 7.5;
      scc.fillStyle = '#151a21';
      scc.fillRect(5, sy, S - 10, 5.5);
      scc.fillStyle = boxColors[row * 2];
      scc.fillRect(6, sy + 1, 8.5, 4.2);
      scc.fillStyle = boxColors[row * 2 + 1];
      scc.fillRect(16, sy + 1, 9.5, 4.2);
    }
    this.furniture.STORAGE_CABINET = sc;

    // 5. Glass Display Shelf Pedestal
    const [ds, dsc] = mkHiCanvas();
    dsc.fillStyle = 'rgba(0,0,0,0.32)';
    dsc.fillRect(2.5, 5, S - 5, S - 6);
    dsc.fillStyle = '#242d38';
    dsc.fillRect(3, 4, S - 6, S - 7);
    const vitGrad = dsc.createLinearGradient(4, 5, S - 4, S - 4);
    vitGrad.addColorStop(0, '#3a4a5c');
    vitGrad.addColorStop(1, '#2a3644');
    dsc.fillStyle = vitGrad;
    dsc.fillRect(4.2, 5.2, S - 8.4, S - 9.4);
    dsc.strokeStyle = '#6c8299';
    dsc.lineWidth = 0.8;
    dsc.strokeRect(4.2, 5.2, S - 8.4, S - 9.4);
    dsc.fillStyle = 'rgba(255,255,255,0.14)';
    dsc.fillRect(5, 6, S - 10, 2);
    this.furniture.DISPLAY_SHELF = ds;
  }

  private compileProps(): void {
    const S = TILE_SIZE;

    // 1. Layered Architectural Tree
    const [tr, trc] = mkHiCanvas();
    trc.fillStyle = 'rgba(0,0,0,0.35)';
    trc.beginPath();
    trc.ellipse(16, 26, 10, 4, 0, 0, Math.PI * 2);
    trc.fill();
    // Trunk
    trc.fillStyle = '#543b26';
    trc.fillRect(13.5, 17, 5, 10);
    trc.fillStyle = '#6e4e33';
    trc.fillRect(14.2, 17, 2, 9.5);
    // Canopy spheres
    const circles: Array<[number, number, number, string]> = [
      [16, 13, 10.5, '#1f4228'],
      [11.5, 13.5, 7.2, '#275232'],
      [20.5, 14, 7, '#254d2f'],
      [16, 10.5, 8.5, '#2f633c'],
      [14, 8.8, 5.5, '#3d7a4c'],
    ];
    for (const [cx, cy, r, col] of circles) {
      trc.fillStyle = col;
      trc.beginPath();
      trc.arc(cx, cy, r, 0, Math.PI * 2);
      trc.fill();
    }
    this.props.TREE = tr;

    // 2. Streetlamp (cast iron base + warm lantern head)
    const [lp, lpc] = mkHiCanvas();
    lpc.fillStyle = 'rgba(0,0,0,0.32)';
    lpc.beginPath();
    lpc.ellipse(16, 28.5, 5, 2, 0, 0, Math.PI * 2);
    lpc.fill();
    lpc.fillStyle = '#1d232b';
    lpc.fillRect(13, 26, 6, 3);
    lpc.fillStyle = '#2d3642';
    lpc.fillRect(14.6, 8, 2.8, 18.5);
    lpc.fillStyle = '#3e4a59';
    lpc.fillRect(11.5, 5, 9, 4.5);
    lpc.fillStyle = '#ffda7b';
    lpc.fillRect(13, 6.2, 6, 2.6);
    this.props.LAMP = lp;

    // 3. Park Bench
    const [bn, bnc] = mkHiCanvas();
    bnc.fillStyle = 'rgba(0,0,0,0.3)';
    bnc.fillRect(3, 22, 26, 4);
    bnc.fillStyle = '#1e242c';
    bnc.fillRect(4.5, 16, 2.8, 9);
    bnc.fillRect(24.7, 16, 2.8, 9);
    bnc.fillStyle = '#755336';
    bnc.fillRect(2.5, 10.5, 27, 3.2);
    bnc.fillRect(2.5, 14.5, 27, 4.2);
    bnc.fillStyle = '#916845';
    bnc.fillRect(2.5, 10.5, 27, 1);
    bnc.fillRect(2.5, 14.5, 27, 1);
    this.props.BENCH = bn;

    // 4. Wooden Shipping Crate
    const [cr, crc] = mkHiCanvas();
    crc.fillStyle = 'rgba(0,0,0,0.32)';
    crc.fillRect(4, 25, S - 7, 4);
    crc.fillStyle = '#4f3822';
    crc.fillRect(3.5, 5, S - 7, S - 8);
    crc.fillStyle = '#7d5a38';
    crc.fillRect(5, 6.5, S - 10, S - 11);
    crc.strokeStyle = '#5c4127';
    crc.lineWidth = 1.6;
    crc.strokeRect(5.5, 7, S - 11, S - 12);
    crc.beginPath();
    crc.moveTo(5.5, 7);
    crc.lineTo(S - 5.5, S - 5);
    crc.stroke();
    this.props.CRATE = cr;

    // 5. Steel Bin
    const [tc, tcc] = mkHiCanvas();
    tcc.fillStyle = 'rgba(0,0,0,0.3)';
    tcc.beginPath();
    tcc.ellipse(16, 27, 6.5, 2.5, 0, 0, Math.PI * 2);
    tcc.fill();
    tcc.fillStyle = '#36404d';
    tcc.fillRect(10, 10, 12, 16.5);
    tcc.fillStyle = '#4f5d6e';
    tcc.fillRect(11.5, 11, 3, 14.5);
    tcc.fillStyle = '#5c6b7d';
    tcc.fillRect(9, 8, 14, 3);
    this.props.TRASH = tc;

    // 6. Delivery Van (2x1 tiles)
    const [vn, vnc] = mkHiCanvas(2, 1);
    vnc.fillStyle = 'rgba(0,0,0,0.38)';
    vnc.fillRect(3, 24, 58, 6);
    vnc.fillStyle = '#0f1318';
    vnc.fillRect(10, 24, 10, 4.5);
    vnc.fillRect(43, 24, 10, 4.5);
    vnc.fillStyle = '#d8e0e8';
    vnc.fillRect(4, 4.5, 41, 20.5);
    vnc.fillStyle = '#b9c4d0';
    vnc.fillRect(45, 7, 15, 18);
    vnc.fillStyle = '#2b4257';
    vnc.fillRect(48, 8.8, 9.5, 8.5);
    vnc.fillStyle = '#d9822b';
    vnc.fillRect(4, 15, 41, 3);
    vnc.strokeStyle = '#64748b';
    vnc.lineWidth = 0.8;
    vnc.strokeRect(4, 4.5, 41, 20.5);
    this.props.VAN = vn;

    // 7. Customs Cargo Container Truck (4x2 tiles)
    const [tk, tkc] = mkHiCanvas(4, 2);
    tkc.fillStyle = 'rgba(0,0,0,0.42)';
    tkc.fillRect(4, 50, 120, 10);
    // Wheels
    tkc.fillStyle = '#0e1116';
    tkc.fillRect(14, 50, 15, 7);
    tkc.fillRect(66, 50, 15, 7);
    tkc.fillRect(102, 50, 15, 7);
    // Ribbed red/rust shipping container
    tkc.fillStyle = '#8c372a';
    tkc.fillRect(4, 6, 86, 46);
    tkc.fillStyle = '#a84434';
    for (let x = 8; x < 86; x += 8) {
      tkc.fillRect(x, 8, 4, 42);
    }
    tkc.fillStyle = '#d9822b';
    tkc.fillRect(4, 26, 86, 4.5);
    tkc.strokeStyle = '#4a1b14';
    tkc.lineWidth = 1.2;
    tkc.strokeRect(4, 6, 86, 46);
    // Truck Cab
    tkc.fillStyle = '#dce3ec';
    tkc.fillRect(92, 10, 30, 40);
    tkc.fillStyle = '#2b465e';
    tkc.fillRect(108, 13.5, 11.5, 17);
    tkc.fillStyle = '#f59e0b';
    tkc.fillRect(120, 42, 2, 5);
    tkc.strokeStyle = '#64748b';
    tkc.lineWidth = 1;
    tkc.strokeRect(92, 10, 30, 40);
    this.props.TRUCK = tk;
  }

  // Vector-crisp HiDPI character rendering (scales smoothly at every zoom & DPR!)
  public drawCharacter(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    dir: Direction,
    walkFrame: number,
    palette: CharacterPalette,
    scale = 1,
    badgeKind?: 'FOUNDER' | 'VIZIER' | 'GITHUB' | 'OG' | 'OG_ROSE' | 'WINTER' | 'IDEA' | 'NVIDIA_5090',
    styleVariant?: SkinStyleVariant,
    timeSec = 0,
    isSitting = false
  ): void {
    const bob = isSitting ? 0 : Math.abs(Math.sin(walkFrame)) * 1.6;
    const legSwing = isSitting ? 0 : Math.sin(walkFrame) * 2.8;
    const capeSway = Math.sin(walkFrame) * 1.6 + Math.sin(timeSec * 2.6) * 0.7;
    const auraPulse = 0.5 + 0.5 * Math.sin(timeSec * 3.1);

    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);

    // Royal / Vizier subtle breathing ground aura
    if (badgeKind === 'FOUNDER') {
      ctx.save();
      ctx.fillStyle = `rgba(255, 190, 46, ${0.14 + auraPulse * 0.1})`;
      ctx.beginPath();
      ctx.ellipse(0, 0.5, 12.5 + auraPulse * 1.6, 5.2 + auraPulse * 0.6, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = `rgba(255, 208, 77, ${0.38 + auraPulse * 0.25})`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.ellipse(0, 0.5, 10.6 + auraPulse * 1.1, 4.2 + auraPulse * 0.4, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    } else if (badgeKind === 'VIZIER') {
      ctx.save();
      ctx.fillStyle = `rgba(147, 197, 253, ${0.13 + auraPulse * 0.1})`;
      ctx.beginPath();
      ctx.ellipse(0, 0.5, 12 + auraPulse * 1.4, 5 + auraPulse * 0.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = `rgba(203, 213, 225, ${0.36 + auraPulse * 0.22})`;
      ctx.lineWidth = 0.95;
      ctx.beginPath();
      ctx.ellipse(0, 0.5, 10.2 + auraPulse * 1, 4 + auraPulse * 0.4, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    } else if (badgeKind === 'NVIDIA_5090') {
      ctx.save();
      ctx.fillStyle = `rgba(118, 185, 0, ${0.16 + auraPulse * 0.12})`;
      ctx.beginPath();
      ctx.ellipse(0, 0.5, 12.2 + auraPulse * 1.4, 5 + auraPulse * 0.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = `rgba(163, 230, 53, ${0.42 + auraPulse * 0.26})`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.ellipse(0, 0.5, 10.4 + auraPulse * 1, 4 + auraPulse * 0.4, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Elliptical ground shadow
    ctx.fillStyle = 'rgba(0, 0, 0, 0.38)';
    ctx.beginPath();
    ctx.ellipse(0, 0, 8.5, 3.4, 0, 0, Math.PI * 2);
    ctx.fill();

    // Flowing Royal / Vizier Cape behind torso when facing front/sides
    if (badgeKind === 'FOUNDER' && dir !== 'up') {
      ctx.fillStyle = '#7f1220';
      ctx.beginPath();
      ctx.moveTo(-8.2, -20.6 - bob);
      ctx.lineTo(8.2, -20.6 - bob);
      ctx.lineTo(11.4 + capeSway * 0.4, -3.2 - bob * 0.4);
      ctx.lineTo(-11.4 + capeSway * 0.4, -3.2 - bob * 0.4);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#ffbe2e';
      ctx.lineWidth = 1.05;
      ctx.stroke();
      // Ermine white trim hints near hem
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(-10.2 + capeSway * 0.35, -5.2 - bob * 0.4, 20.4, 1.5);
    } else if (badgeKind === 'VIZIER' && dir !== 'up') {
      ctx.fillStyle = '#152542';
      ctx.beginPath();
      ctx.moveTo(-8.1, -20.6 - bob);
      ctx.lineTo(8.1, -20.6 - bob);
      ctx.lineTo(10.8 + capeSway * 0.35, -3.6 - bob * 0.4);
      ctx.lineTo(-10.8 + capeSway * 0.35, -3.6 - bob * 0.4);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = '#60a5fa';
      ctx.fillRect(-9.6 + capeSway * 0.3, -5.2 - bob * 0.4, 19.2, 1.2);
    }

    // Trousers / legs
    ctx.fillStyle = palette.pants;
    if (isSitting) {
      ctx.fillRect(-5.8, -8.5, 5, 5);
      ctx.fillRect(0.8, -8.5, 5, 5);
      // Shoes raised slightly while seated
      ctx.fillStyle = palette.shoes;
      ctx.fillRect(-6, -4.5, 5.2, 2.5);
      ctx.fillRect(0.8, -4.5, 5.2, 2.5);
      ctx.translate(0, 2);
    } else if (dir === 'left' || dir === 'right') {
      ctx.fillRect(-3 + legSwing * 0.8, -8.5, 4.8, 7.5);
      ctx.fillRect(-2 - legSwing * 0.8, -8.5, 4.8, 7.5);
      ctx.fillStyle = palette.shoes;
      ctx.fillRect(-5.8, -2, 5, 2.6);
      ctx.fillRect(0.8, -2, 5, 2.6);
    } else {
      ctx.fillRect(-5.5, -8.5 + legSwing * 0.45, 4.6, 7.5);
      ctx.fillRect(0.9, -8.5 - legSwing * 0.45, 4.6, 7.5);
      ctx.fillStyle = palette.shoes;
      ctx.fillRect(-5.8, -2, 5, 2.6);
      ctx.fillRect(0.8, -2, 5, 2.6);
    }

    // Torso / Jacket with crisp outline & inner shirt
    ctx.fillStyle = palette.jacket;
    ctx.fillRect(-7.5, -20.5 - bob, 15, 12.5);
    if (dir !== 'up') {
      ctx.fillStyle = palette.shirt;
      ctx.fillRect(-2.2, -20 - bob, 4.4, 9.5);
    }
    if (badgeKind === 'FOUNDER') {
      if (dir === 'up') {
        // Full crimson velvet royal cloak with golden embroidered crest on back
        ctx.fillStyle = '#8b1525';
        ctx.beginPath();
        ctx.moveTo(-8.6, -20.8 - bob);
        ctx.lineTo(8.6, -20.8 - bob);
        ctx.lineTo(11.6 + capeSway * 0.45, -2.5 - bob * 0.4);
        ctx.lineTo(-11.6 + capeSway * 0.45, -2.5 - bob * 0.4);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#ffbe2e';
        ctx.lineWidth = 1.25;
        ctx.stroke();
        // Gold vertical spine trim & diamond emblem
        ctx.fillStyle = '#ffbe2e';
        ctx.fillRect(-0.8 + capeSway * 0.2, -19 - bob, 1.6, 13.5);
        ctx.beginPath();
        ctx.moveTo(capeSway * 0.2, -16 - bob);
        ctx.lineTo(3.2 + capeSway * 0.2, -12.5 - bob);
        ctx.lineTo(capeSway * 0.2, -9 - bob);
        ctx.lineTo(-3.2 + capeSway * 0.2, -12.5 - bob);
        ctx.closePath();
        ctx.fill();
        // Ermine trim hem
        ctx.fillStyle = '#f8fafc';
        ctx.fillRect(-10.6 + capeSway * 0.4, -4.8 - bob * 0.4, 21.2, 2);
      } else {
        // Royal crimson inner vest + 24K gold double trim + sash + crest medallion
        ctx.fillStyle = '#9b1c2c';
        ctx.fillRect(-2.8, -20.2 - bob, 5.6, 11.4);
        // Diagonal royal sash
        ctx.strokeStyle = '#ffbe2e';
        ctx.lineWidth = 2.1;
        ctx.beginPath();
        ctx.moveTo(-6.8, -19.8 - bob);
        ctx.lineTo(6.6, -9.6 - bob);
        ctx.stroke();
        ctx.strokeStyle = '#b91c1c';
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.moveTo(-6.8, -19.8 - bob);
        ctx.lineTo(6.6, -9.6 - bob);
        ctx.stroke();
        // Gold trim edges & belt
        ctx.fillStyle = '#ffbe2e';
        ctx.fillRect(-7.5, -20.5 - bob, 1.6, 12.5);
        ctx.fillRect(5.9, -20.5 - bob, 1.6, 12.5);
        ctx.fillRect(-7.6, -9.8 - bob, 15.2, 1.8);
        // White-gold royal collar
        ctx.fillStyle = '#fef3c7';
        ctx.fillRect(-4.6, -21 - bob, 9.2, 1.6);
        // Gold royal crest medallion with ruby core
        ctx.fillStyle = '#ffbe2e';
        ctx.fillRect(-2.1, -17.3 - bob, 4.2, 4.2);
        ctx.fillStyle = '#ef4444';
        ctx.fillRect(-1.1, -16.3 - bob, 2.2, 2.2);
        // Ornate gold shoulder epaulets
        ctx.fillStyle = '#ffd04d';
        ctx.fillRect(-9.2, -21.2 - bob, 4.4, 2.6);
        ctx.fillRect(4.8, -21.2 - bob, 4.4, 2.6);
        ctx.fillStyle = '#b45309';
        ctx.fillRect(-8.8, -19.2 - bob, 3.6, 0.9);
        ctx.fillRect(5.2, -19.2 - bob, 3.6, 0.9);
      }
    } else if (badgeKind === 'VIZIER') {
      if (dir === 'up') {
        // Full midnight sapphire Vizier mantle with silver crescent-star emblem
        ctx.fillStyle = '#172947';
        ctx.beginPath();
        ctx.moveTo(-8.4, -20.8 - bob);
        ctx.lineTo(8.4, -20.8 - bob);
        ctx.lineTo(11 + capeSway * 0.4, -2.8 - bob * 0.4);
        ctx.lineTo(-11 + capeSway * 0.4, -2.8 - bob * 0.4);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#dbeafe';
        ctx.lineWidth = 1.15;
        ctx.stroke();
        // Silver crescent emblem
        ctx.fillStyle = '#dbeafe';
        ctx.beginPath();
        ctx.arc(capeSway * 0.2, -12.6 - bob, 3.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#172947';
        ctx.beginPath();
        ctx.arc(1.2 + capeSway * 0.2, -13.1 - bob, 2.9, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#38bdf8';
        ctx.fillRect(1.5 + capeSway * 0.2, -14.2 - bob, 1.5, 1.5);
        // Silver trim hem
        ctx.fillStyle = '#93c5fd';
        ctx.fillRect(-10.1 + capeSway * 0.35, -4.9 - bob * 0.4, 20.2, 1.6);
      } else {
        // Midnight sapphire Vizier robe + brushed platinum edges + ceremonial sash + 8-point seal
        ctx.fillStyle = '#1e3a5f';
        ctx.fillRect(-2.8, -20.2 - bob, 5.6, 11.4);
        // Ceremonial sapphire-silver diagonal sash
        ctx.strokeStyle = '#e2e8f0';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(6.6, -19.8 - bob);
        ctx.lineTo(-6.6, -9.6 - bob);
        ctx.stroke();
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(6.6, -19.8 - bob);
        ctx.lineTo(-6.6, -9.6 - bob);
        ctx.stroke();
        // Brushed platinum borders & belt
        ctx.fillStyle = '#cbd5e1';
        ctx.fillRect(-7.5, -20.5 - bob, 1.6, 12.5);
        ctx.fillRect(5.9, -20.5 - bob, 1.6, 12.5);
        ctx.fillRect(-7.6, -9.8 - bob, 15.2, 1.7);
        // Silver collar
        ctx.fillStyle = '#e0f2fe';
        ctx.fillRect(-4.6, -21 - bob, 9.2, 1.5);
        // 8-point Vizier seal medallion with sapphire core
        ctx.save();
        ctx.translate(0, -15.2 - bob);
        ctx.fillStyle = '#e2e8f0';
        ctx.fillRect(-2.2, -2.2, 4.4, 4.4);
        ctx.rotate(Math.PI / 4);
        ctx.fillRect(-2.2, -2.2, 4.4, 4.4);
        ctx.restore();
        ctx.fillStyle = '#38bdf8';
        ctx.fillRect(-1.1, -16.3 - bob, 2.2, 2.2);
        // Platinum shoulder epaulets
        ctx.fillStyle = '#e2e8f0';
        ctx.fillRect(-9, -21.1 - bob, 4.2, 2.4);
        ctx.fillRect(4.8, -21.1 - bob, 4.2, 2.4);
        ctx.fillStyle = '#60a5fa';
        ctx.fillRect(-8.6, -19.3 - bob, 3.4, 0.8);
        ctx.fillRect(5.2, -19.3 - bob, 3.4, 0.8);
      }
    } else if (badgeKind === 'NVIDIA_5090') {
      // Realistic matte-charcoal Founders Edition tech jacket with titanium panels & subtle NVIDIA green trim
      ctx.fillStyle = '#1c2026';
      ctx.fillRect(-7.6, -20.5 - bob, 15.2, 12.2);
      // Brushed titanium shoulder panels
      ctx.fillStyle = '#363d47';
      ctx.fillRect(-7.6, -20.5 - bob, 3.4, 2.6);
      ctx.fillRect(4.2, -20.5 - bob, 3.4, 2.6);
      // Thin NVIDIA green collar/hem precision line
      ctx.fillStyle = '#76b900';
      ctx.fillRect(-5.6, -20.4 - bob, 11.2, 0.8);
      if (dir === 'up') {
        // Back: subtle X-frame heatsink lines + exact NVIDIA Path2D logo + silver 5090
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.45)';
        ctx.lineWidth = 0.7;
        ctx.beginPath();
        ctx.moveTo(-6.5, -19.5 - bob);
        ctx.lineTo(6.5, -9.5 - bob);
        ctx.moveTo(6.5, -19.5 - bob);
        ctx.lineTo(-6.5, -9.5 - bob);
        ctx.stroke();
        ctx.save();
        ctx.translate(-3.4, -19.1 - bob);
        ctx.scale(0.28, 0.28);
        ctx.fillStyle = '#76b900';
        ctx.fill(
          new Path2D(
            'M9.05 9.15V7.55c.14-.01.28-.02.43-.02 3.98-.12 6.59 3.41 6.59 3.41s-2.82 3.91-5.84 3.91c-.44 0-.83-.07-1.18-.2v-4.26c1.56.19 1.87.87 2.81 2.43l2.08-1.75s-1.52-1.99-4.08-1.99c-.28 0-.55.02-.81.07zm0-5.15v2.4c.14-.01.28-.02.43-.03 5.53-.19 9.14 4.53 9.14 4.53s-4.14 5.04-8.46 5.04c-.39 0-.76-.04-1.11-.1v1.48c.3.04.61.06.93.06 4.02 0 6.92-2.05 9.74-4.48.47.37 2.38 1.29 2.77 1.69-2.68 2.25-8.92 4.06-12.46 4.06-.34 0-.67-.02-.95-.05v2.07H23V4H9.05zm0 10.65v1.29C5.3 15.27 4.26 11.4 4.26 11.4s1.8-1.99 4.79-2.25v1.24c-1.56-.19-2.79 1.29-2.79 1.29s.69 2.47 2.79 2.97zM2.69 11.24s2.22-3.27 6.36-3.69V6.4C4.48 6.77 1 10.89 1 10.89s2.12 6.13 8.05 6.69v-1.22c-4.38-.55-6.36-5.12-6.36-5.12z'
          )
        );
        ctx.restore();
        ctx.fillStyle = '#e2e8f0';
        ctx.font = '800 4.3px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('5090', 0, -11.4 - bob);
      } else {
        // Front: center titanium zipper + left exact NVIDIA Path2D logo + right 5090 badge
        ctx.fillStyle = '#64748b';
        ctx.fillRect(-0.35, -19.5 - bob, 0.7, 10.8);
        ctx.save();
        ctx.translate(-6.2, -18.2 - bob);
        ctx.scale(0.2, 0.2);
        ctx.fillStyle = '#76b900';
        ctx.fill(
          new Path2D(
            'M9.05 9.15V7.55c.14-.01.28-.02.43-.02 3.98-.12 6.59 3.41 6.59 3.41s-2.82 3.91-5.84 3.91c-.44 0-.83-.07-1.18-.2v-4.26c1.56.19 1.87.87 2.81 2.43l2.08-1.75s-1.52-1.99-4.08-1.99c-.28 0-.55.02-.81.07zm0-5.15v2.4c.14-.01.28-.02.43-.03 5.53-.19 9.14 4.53 9.14 4.53s-4.14 5.04-8.46 5.04c-.39 0-.76-.04-1.11-.1v1.48c.3.04.61.06.93.06 4.02 0 6.92-2.05 9.74-4.48.47.37 2.38 1.29 2.77 1.69-2.68 2.25-8.92 4.06-12.46 4.06-.34 0-.67-.02-.95-.05v2.07H23V4H9.05zm0 10.65v1.29C5.3 15.27 4.26 11.4 4.26 11.4s1.8-1.99 4.79-2.25v1.24c-1.56-.19-2.79 1.29-2.79 1.29s.69 2.47 2.79 2.97zM2.69 11.24s2.22-3.27 6.36-3.69V6.4C4.48 6.77 1 10.89 1 10.89s2.12 6.13 8.05 6.69v-1.22c-4.38-.55-6.36-5.12-6.36-5.12z'
          )
        );
        ctx.restore();
        ctx.fillStyle = '#e2e8f0';
        ctx.font = '800 3.9px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('5090', 3.4, -15.6 - bob);
      }
    } else if (badgeKind === 'GITHUB') {
      // Crisp black-and-white shoulder trim + Octocat emblem
      ctx.fillStyle = '#f0f6fc';
      ctx.fillRect(-7.5, -20.5 - bob, 15, 1.3);
      ctx.fillRect(-7.5, -9.3 - bob, 15, 1.1);
      // Center badge circle on chest (or back when facing up)
      ctx.fillStyle = '#0d1117';
      ctx.fillRect(-4.6, -18.8 - bob, 9.2, 8.2);
      ctx.strokeStyle = '#f0f6fc';
      ctx.lineWidth = 0.7;
      ctx.strokeRect(-4.6, -18.8 - bob, 9.2, 8.2);
      // Simplified crisp white Octocat silhouette
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(0, -15.3 - bob, 2.7, 0, Math.PI * 2);
      ctx.fill();
      // Cat ears
      ctx.beginPath();
      ctx.moveTo(-2.5, -16.6 - bob);
      ctx.lineTo(-2.1, -18.4 - bob);
      ctx.lineTo(-0.8, -17.3 - bob);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(2.5, -16.6 - bob);
      ctx.lineTo(2.1, -18.4 - bob);
      ctx.lineTo(0.8, -17.3 - bob);
      ctx.closePath();
      ctx.fill();
      // Lower torso/tentacle base
      ctx.fillRect(-1.7, -13.1 - bob, 3.4, 2.2);
      ctx.fillRect(-3, -12.2 - bob, 1.5, 1.1);
    } else if (badgeKind === 'OG' || badgeKind === 'OG_ROSE') {
      // Diamond emblem (turquoise-gold for OG, pink-gold for OG_ROSE)
      ctx.fillStyle = badgeKind === 'OG_ROSE' ? '#f472b6' : '#4fd1c5';
      ctx.beginPath();
      ctx.moveTo(0, -17.5 - bob);
      ctx.lineTo(3, -14.2 - bob);
      ctx.lineTo(0, -11 - bob);
      ctx.lineTo(-3, -14.2 - bob);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#ffd04d';
      ctx.lineWidth = 0.8;
      ctx.stroke();
      if (badgeKind === 'OG_ROSE') {
        ctx.fillStyle = '#f9a8d4';
        ctx.fillRect(-5.6, -21 - bob, 11.2, 1.8);
      }
    } else if (badgeKind === 'IDEA') {
      // Dark navy innovator jacket with crisp amber lightbulb chest emblem
      ctx.fillStyle = '#fbbf24';
      ctx.fillRect(-7.5, -20.5 - bob, 1.3, 12.5);
      ctx.fillRect(6.2, -20.5 - bob, 1.3, 12.5);
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(-4.2, -18.5 - bob, 8.4, 8.2);
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 0.7;
      ctx.strokeRect(-4.2, -18.5 - bob, 8.4, 8.2);
      // Lightbulb glass + filament core + base
      ctx.fillStyle = '#fbbf24';
      ctx.beginPath();
      ctx.arc(0, -15.4 - bob, 2.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fef9c3';
      ctx.fillRect(-0.9, -16.4 - bob, 1.8, 1.8);
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(-1.3, -12.9 - bob, 2.6, 1.5);
    } else if (badgeKind === 'WINTER') {
      // Cozy white fur trim on parka hem + ice-blue scarf bar
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(-7.8, -10.2 - bob, 15.6, 2.2);
      ctx.fillRect(-7.8, -20.8 - bob, 15.6, 2.1);
      ctx.fillStyle = '#7dd3fc';
      ctx.fillRect(-5.6, -21 - bob, 11.2, 2.2);
      if (dir !== 'up') {
        ctx.fillRect(1.5, -19.2 - bob, 2.4, 5.2);
      }
    } else if (styleVariant === 'FORGE') {
      // Molten volcanic furnace core & iron shoulder plates
      ctx.fillStyle = '#e8521c';
      ctx.fillRect(-3.8, -18.2 - bob, 7.6, 6.2);
      ctx.fillStyle = '#ffae42';
      ctx.fillRect(-2, -16.6 - bob, 4, 3);
      ctx.fillStyle = '#475569';
      ctx.fillRect(-8, -20.8 - bob, 3.6, 2.6);
      ctx.fillRect(4.4, -20.8 - bob, 3.6, 2.6);
    } else if (styleVariant === 'OASIS') {
      // Oasis-teal sash & antique gold trim along sandstone robe
      ctx.fillStyle = '#0e7470';
      ctx.fillRect(-7.5, -12.4 - bob, 15, 2.2);
      ctx.fillRect(-7.5, -20.5 - bob, 15, 1.8);
      if (dir !== 'up') {
        ctx.fillRect(-2.4, -20.2 - bob, 4.8, 10.5);
      }
      ctx.fillStyle = '#d4a31e';
      ctx.fillRect(-7.5, -10.2 - bob, 15, 1.2);
    } else if (styleVariant === 'MARBLE') {
      // 24K gold shoulder epaulets, vertical lapels, sharp belt (no crown)
      ctx.fillStyle = '#e5a91a';
      ctx.fillRect(-8, -20.8 - bob, 4.4, 2.5);
      ctx.fillRect(3.6, -20.8 - bob, 4.4, 2.5);
      ctx.fillRect(-7.5, -20.5 - bob, 1.4, 12.5);
      ctx.fillRect(6.1, -20.5 - bob, 1.4, 12.5);
      ctx.fillRect(-7.5, -10.2 - bob, 15, 1.5);
      ctx.fillRect(-2.1, -10.9 - bob, 4.2, 2.6);
    } else if (styleVariant === 'APEX') {
      // F1 carbon racing scarlet & silver V-stripe + collar
      ctx.fillStyle = '#d91e2a';
      ctx.fillRect(-1.8, -20.5 - bob, 3.6, 12.5);
      ctx.fillStyle = '#e2e8f0';
      ctx.fillRect(-7.5, -20.5 - bob, 15, 1.5);
      ctx.fillRect(-4.6, -20.2 - bob, 1.6, 11.8);
      ctx.fillRect(3, -20.2 - bob, 1.6, 11.8);
    } else if (styleVariant === 'SOVEREIGN') {
      // Crimson waistcoat, gold lapels & belt
      ctx.fillStyle = '#7a1c28';
      ctx.fillRect(-2.8, -20.2 - bob, 5.6, 11.2);
      ctx.fillStyle = '#ffd04d';
      ctx.fillRect(-7.5, -20.5 - bob, 1.6, 12.5);
      ctx.fillRect(5.9, -20.5 - bob, 1.6, 12.5);
      ctx.fillRect(-7.5, -10.2 - bob, 15, 1.6);
      ctx.fillStyle = '#141923';
      ctx.fillRect(-1.8, -10.6 - bob, 3.6, 2.2);
    } else if (styleVariant === 'PLATINUM') {
      // Frost-cyan collar, crystalline shoulder trim & chest core
      ctx.fillStyle = '#7de2ff';
      ctx.fillRect(-8, -20.8 - bob, 4.2, 2.2);
      ctx.fillRect(3.8, -20.8 - bob, 4.2, 2.2);
      ctx.fillRect(-7.5, -10 - bob, 15, 1.4);
      ctx.fillStyle = '#0ea5e9';
      ctx.fillRect(-2.2, -17.5 - bob, 4.4, 4.4);
      ctx.fillStyle = '#e0f2fe';
      ctx.fillRect(-1, -16.3 - bob, 2, 2);
    } else if (styleVariant === 'RUBY') {
      // Antique bronze epaulets & glowing ruby chest emblem
      ctx.fillStyle = '#e5913e';
      ctx.fillRect(-8, -20.8 - bob, 4.2, 2.3);
      ctx.fillRect(3.8, -20.8 - bob, 4.2, 2.3);
      ctx.fillRect(-7.5, -10.2 - bob, 15, 1.3);
      ctx.fillStyle = '#e11d48';
      ctx.fillRect(-2, -17.2 - bob, 4, 4);
      ctx.fillStyle = '#fda4af';
      ctx.fillRect(-0.8, -16.4 - bob, 1.6, 1.6);
    } else if (styleVariant === 'EMERALD') {
      // Gold-trimmed emerald jacket & emerald gem
      ctx.fillStyle = '#ffd04d';
      ctx.fillRect(-7.5, -20.5 - bob, 1.4, 12.5);
      ctx.fillRect(6.1, -20.5 - bob, 1.4, 12.5);
      ctx.fillRect(-7.5, -10.2 - bob, 15, 1.3);
      ctx.fillStyle = '#34d399';
      ctx.fillRect(-2, -17 - bob, 4, 4);
      ctx.strokeStyle = '#ffd04d';
      ctx.lineWidth = 0.7;
      ctx.strokeRect(-2, -17 - bob, 4, 4);
    } else if (styleVariant === 'CYBER') {
      // Crisp cyan tech collar & vertical strip
      ctx.fillStyle = '#12b8c4';
      ctx.fillRect(-7.5, -20.5 - bob, 15, 1.6);
      ctx.fillRect(-1.2, -19 - bob, 2.4, 10.5);
      ctx.fillStyle = '#cffafe';
      ctx.fillRect(-6, -15 - bob, 2.6, 1.2);
      ctx.fillRect(3.4, -15 - bob, 2.6, 1.2);
    } else if (styleVariant === 'GOLD') {
      // Sharp gold lapels & dark tie
      ctx.fillStyle = '#18181b';
      ctx.fillRect(-1.2, -19.8 - bob, 2.4, 9.2);
      ctx.fillStyle = '#facc15';
      ctx.fillRect(-7.5, -20.5 - bob, 1.4, 12.5);
      ctx.fillRect(6.1, -20.5 - bob, 1.4, 12.5);
    } else if (styleVariant === 'ARCTIC') {
      // Clean slate architectural coat trim
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(-7.5, -20.5 - bob, 15, 1.5);
      ctx.fillStyle = '#334155';
      ctx.fillRect(-7.5, -10.2 - bob, 15, 1.4);
    } else if (styleVariant === 'COBALT') {
      // Cobalt engineer badge stripe & pocket
      ctx.fillStyle = '#60a5fa';
      ctx.fillRect(-7.5, -13.2 - bob, 15, 1.4);
      ctx.fillStyle = '#e0f2fe';
      ctx.fillRect(2.4, -18.2 - bob, 3.2, 2.2);
    } else if (styleVariant === 'CRIMSON') {
      // Overclock crimson stripe & silver zip
      ctx.fillStyle = '#f87171';
      ctx.fillRect(-7.5, -20.5 - bob, 15, 1.4);
      ctx.fillStyle = '#e2e8f0';
      ctx.fillRect(-0.8, -20 - bob, 1.6, 11.5);
    } else if (styleVariant === 'SLATE') {
      // Director tie & slate pocket trim
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(-1.1, -19.8 - bob, 2.2, 8.8);
      ctx.fillStyle = '#94a3b8';
      ctx.fillRect(-7.5, -10.1 - bob, 15, 1.2);
    }
    ctx.strokeStyle =
      badgeKind === 'FOUNDER'
        ? '#ffbe2e'
        : badgeKind === 'VIZIER'
          ? '#cbd5e1'
          : badgeKind === 'GITHUB'
            ? '#f0f6fc'
            : badgeKind === 'WINTER'
              ? '#7dd3fc'
              : badgeKind === 'IDEA'
                ? '#fbbf24'
                : styleVariant === 'FORGE'
                  ? '#e8521c'
                  : styleVariant === 'OASIS'
                    ? '#0e7470'
                    : styleVariant === 'MARBLE'
                      ? '#e5a91a'
                      : styleVariant === 'APEX'
                        ? '#d91e2a'
                        : 'rgba(0,0,0,0.35)';
    ctx.lineWidth = badgeKind === 'FOUNDER' || badgeKind === 'VIZIER' || badgeKind === 'GITHUB' || badgeKind === 'WINTER' || badgeKind === 'IDEA' || styleVariant ? 0.9 : 0.8;
    ctx.strokeRect(-7.5, -20.5 - bob, 15, 12.5);

    // Arms & hands (with royal/vizier gold/silver cuffs)
    ctx.fillStyle = palette.jacket;
    ctx.fillRect(-10, -19.5 - bob - legSwing * 0.25, 2.8, 8.5);
    ctx.fillRect(7.2, -19.5 - bob + legSwing * 0.25, 2.8, 8.5);
    if (badgeKind === 'FOUNDER') {
      ctx.fillStyle = '#ffbe2e';
      ctx.fillRect(-10, -12.6 - bob - legSwing * 0.25, 2.8, 1.5);
      ctx.fillRect(7.2, -12.6 - bob + legSwing * 0.25, 2.8, 1.5);
    } else if (badgeKind === 'VIZIER') {
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(-10, -12.6 - bob - legSwing * 0.25, 2.8, 1.4);
      ctx.fillRect(7.2, -12.6 - bob + legSwing * 0.25, 2.8, 1.4);
    }
    ctx.fillStyle = palette.skin;
    ctx.fillRect(-9.8, -11.2 - bob - legSwing * 0.25, 2.4, 2.2);
    ctx.fillRect(7.4, -11.2 - bob + legSwing * 0.25, 2.4, 2.2);

    // Head
    ctx.fillStyle = palette.skin;
    ctx.fillRect(-5.8, -30.5 - bob, 11.6, 10.2);
    ctx.strokeStyle = 'rgba(0,0,0,0.28)';
    ctx.lineWidth = 0.7;
    ctx.strokeRect(-5.8, -30.5 - bob, 11.6, 10.2);

    // Hair & Eyes
    ctx.fillStyle = palette.hair;
    ctx.fillRect(-6.4, -32.2 - bob, 12.8, 4.2);
    if (dir === 'up') {
      ctx.fillRect(-6.2, -29 - bob, 12.4, 6.5);
    } else if (dir === 'down') {
      ctx.fillRect(-6.2, -30.5 - bob, 1.4, 3.5);
      ctx.fillRect(4.8, -30.5 - bob, 1.4, 3.5);
      ctx.fillStyle = '#11151c';
      ctx.fillRect(-3.6, -26 - bob, 1.7, 2);
      ctx.fillRect(1.9, -26 - bob, 1.7, 2);
    } else if (dir === 'left') {
      ctx.fillRect(1.5, -30.5 - bob, 4.7, 5.5);
      ctx.fillStyle = '#11151c';
      ctx.fillRect(-4.1, -26 - bob, 1.8, 2);
    } else {
      ctx.fillRect(-6.2, -30.5 - bob, 4.7, 5.5);
      ctx.fillStyle = '#11151c';
      ctx.fillRect(2.3, -26 - bob, 1.8, 2);
    }

    if (badgeKind === 'FOUNDER') {
      // 5-point jewel-encrusted Imperial King Crown with crimson velvet liner
      const cy = -32.4 - bob;
      ctx.fillStyle = '#8b1525';
      ctx.fillRect(-4.9, cy - 3.6, 9.8, 3.6);
      ctx.fillStyle = '#ffbe2e';
      ctx.strokeStyle = '#92400e';
      ctx.lineWidth = 0.85;
      ctx.beginPath();
      ctx.moveTo(-6.2, cy);
      ctx.lineTo(-6.6, cy - 6.2);
      ctx.lineTo(-3.4, cy - 3.2);
      ctx.lineTo(-2.1, cy - 7.1);
      ctx.lineTo(-0.9, cy - 3.8);
      ctx.lineTo(0, cy - 8.6);
      ctx.lineTo(0.9, cy - 3.8);
      ctx.lineTo(2.1, cy - 7.1);
      ctx.lineTo(3.4, cy - 3.2);
      ctx.lineTo(6.6, cy - 6.2);
      ctx.lineTo(6.2, cy);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Crown jewel band (emerald - ruby - sapphire)
      ctx.fillStyle = '#10b981';
      ctx.fillRect(-4.1, cy - 2.1, 1.6, 1.5);
      ctx.fillStyle = '#ef4444';
      ctx.fillRect(-1, cy - 2.3, 2, 1.8);
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(2.5, cy - 2.1, 1.6, 1.5);
      // Center tip pearl / shine
      ctx.fillStyle = '#fef9c3';
      ctx.fillRect(-0.8, cy - 9.2, 1.6, 1.2);
    } else if (badgeKind === 'VIZIER') {
      // Ornate two-tier Platinum-Sapphire Vizier Diadem Crown
      const cy = -32.4 - bob;
      ctx.fillStyle = '#1e3a5f';
      ctx.fillRect(-4.6, cy - 3.5, 9.2, 3.5);
      ctx.fillStyle = '#e2e8f0';
      ctx.strokeStyle = '#475569';
      ctx.lineWidth = 0.85;
      ctx.beginPath();
      ctx.moveTo(-5.8, cy);
      ctx.lineTo(-6, cy - 5.4);
      ctx.lineTo(-2.8, cy - 2.9);
      ctx.lineTo(0, cy - 7.6);
      ctx.lineTo(2.8, cy - 2.9);
      ctx.lineTo(6, cy - 5.4);
      ctx.lineTo(5.8, cy);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Sapphire center & side gems
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(-1.1, cy - 2.4, 2.2, 1.9);
      ctx.fillStyle = '#93c5fd';
      ctx.fillRect(-4, cy - 2.0, 1.5, 1.3);
      ctx.fillRect(2.5, cy - 2.0, 1.5, 1.3);
      // Delicate silver top finial
      ctx.fillStyle = '#e0f2fe';
      ctx.fillRect(-0.7, cy - 8.6, 1.4, 1.3);
    } else if (styleVariant === 'PLATINUM' && dir !== 'up') {
      ctx.fillStyle = '#7de2ff';
      ctx.fillRect(-5.2, -26.5 - bob, 10.4, 1.8);
    } else if (styleVariant === 'GOLD' && dir === 'down') {
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(-4.8, -26.6 - bob, 3.8, 2.2);
      ctx.fillRect(1, -26.6 - bob, 3.8, 2.2);
      ctx.fillStyle = '#facc15';
      ctx.fillRect(-1, -26 - bob, 2, 0.8);
    } else if (badgeKind === 'IDEA') {
      // Crisp glowing amber lightbulb floating above head (distinct from Founder crown)
      const by = -36.5 - bob;
      ctx.strokeStyle = '#fef08a';
      ctx.lineWidth = 0.85;
      ctx.beginPath();
      ctx.moveTo(0, by - 5.8);
      ctx.lineTo(0, by - 4.0);
      ctx.moveTo(-4.8, by - 3.6);
      ctx.lineTo(-3.4, by - 2.4);
      ctx.moveTo(4.8, by - 3.6);
      ctx.lineTo(3.4, by - 2.4);
      ctx.stroke();
      ctx.fillStyle = '#fbbf24';
      ctx.strokeStyle = '#92400e';
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.arc(0, by, 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fef9c3';
      ctx.fillRect(-1.1, by - 1.2, 2.2, 2.2);
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(-1.5, by + 2.8, 3, 1.8);
    } else if (badgeKind === 'WINTER') {
      // Cozy red-and-white winter knit beanie with white pom-pom
      ctx.fillStyle = '#dc2626';
      ctx.fillRect(-6.6, -35.8 - bob, 13.2, 4.4);
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(-7, -32.2 - bob, 14, 2.2);
      ctx.fillRect(-2.2, -38.4 - bob, 4.4, 2.8);
    } else if (styleVariant === 'FORGE' && dir !== 'up') {
      // Copper smith visor across brow
      ctx.fillStyle = '#e8521c';
      ctx.fillRect(-6.4, -29.2 - bob, 12.8, 1.8);
      ctx.fillStyle = '#ffae42';
      ctx.fillRect(-4.6, -26.5 - bob, 9.2, 1.8);
    } else if (styleVariant === 'OASIS') {
      // Sandstone desert headscarf & dark/gold agal band
      ctx.fillStyle = '#e8d5b7';
      ctx.fillRect(-7.2, -33 - bob, 14.4, 4.2);
      ctx.fillStyle = '#0e7470';
      ctx.fillRect(-7.2, -30.5 - bob, 14.4, 1.4);
      ctx.fillStyle = '#d4a31e';
      ctx.fillRect(-6.6, -33.2 - bob, 13.2, 1.2);
    } else if (styleVariant === 'MARBLE' && dir === 'down') {
      // Sleek dark gold-rimmed glasses
      ctx.fillStyle = '#111419';
      ctx.fillRect(-4.8, -26.8 - bob, 3.8, 2.4);
      ctx.fillRect(1, -26.8 - bob, 3.8, 2.4);
      ctx.fillStyle = '#e5a91a';
      ctx.fillRect(-1, -26 - bob, 2, 0.8);
      ctx.fillRect(-4.8, -27 - bob, 3.8, 0.6);
      ctx.fillRect(1, -27 - bob, 3.8, 0.6);
    } else if (styleVariant === 'APEX') {
      // Carbon racing helmet with scarlet center stripe & dark visor
      ctx.fillStyle = '#161a22';
      ctx.fillRect(-6.8, -33.5 - bob, 13.6, 5.2);
      ctx.fillStyle = '#d91e2a';
      ctx.fillRect(-1.6, -33.5 - bob, 3.2, 5.2);
      if (dir !== 'up') {
        ctx.fillStyle = '#0e1116';
        ctx.fillRect(-5.2, -27.2 - bob, 10.4, 2.6);
        ctx.fillStyle = '#d91e2a';
        ctx.fillRect(-5.2, -24.8 - bob, 10.4, 0.8);
      }
    }

    ctx.restore();
  }
}
