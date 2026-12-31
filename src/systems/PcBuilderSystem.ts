import { getSpec, getSpecsByCategory } from '../data/hardwareCatalog';
import {
  AssembledPC,
  HardwareItem,
  HardwareSpec,
  PartCategory,
  PcPartsMap,
  PcRequirement,
  PcValidationReport,
} from '../types/models';

export function validatePcBuild(parts: PcPartsMap): PcValidationReport {
  const hardErrors: string[] = [];
  const warnings: string[] = [];
  const riskReasons: string[] = [];

  const required: Array<[keyof PcPartsMap, string]> = [
    ['CPU', 'CPU'],
    ['MOTHERBOARD', 'Ana plata'],
    ['RAM', 'RAM'],
    ['GPU', 'GPU'],
    ['STORAGE', 'Disk'],
    ['PSU', 'Blok (PSU)'],
    ['CASE_COOLER', 'Korpus'],
  ];

  for (const [k, label] of required) {
    if (!parts[k]) {
      hardErrors.push(`Seçilməyib: ${label}`);
    }
  }

  const cpu = parts.CPU ? getSpec(parts.CPU.specId) : null;
  const mb = parts.MOTHERBOARD ? getSpec(parts.MOTHERBOARD.specId) : null;
  const ram = parts.RAM ? getSpec(parts.RAM.specId) : null;
  const gpu = parts.GPU ? getSpec(parts.GPU.specId) : null;
  const storage = parts.STORAGE ? getSpec(parts.STORAGE.specId) : null;
  const psu = parts.PSU ? getSpec(parts.PSU.specId) : null;
  const cc = parts.CASE_COOLER ? getSpec(parts.CASE_COOLER.specId) : null;

  // Hard physical compatibility
  if (cpu && mb && cpu.socket !== mb.socket) {
    hardErrors.push(`Soket: ${cpu.socket} ≠ ${mb.socket}`);
  }
  if (ram && mb && ram.ramType !== mb.ramType) {
    hardErrors.push(`RAM: ${ram.ramType} ≠ ${mb.ramType}`);
  }
  if (mb && cc && mb.formFactor === 'ATX' && cc.formFactor === 'mATX') {
    hardErrors.push('ATX plata mATX korpusa sığmır');
  }
  if (gpu && cc && (gpu.gpuLengthMm ?? 0) > (cc.maxGpuLengthMm ?? 999)) {
    hardErrors.push(`GPU uzundur (${gpu.gpuLengthMm}mm > ${cc.maxGpuLengthMm}mm)`);
  }

  // Wattage & thermal physics
  const totalWatts =
    (cpu?.tdpWatts ?? 0) +
    (mb?.tdpWatts ?? 0) +
    (ram?.tdpWatts ?? 0) +
    (gpu?.tdpWatts ?? 0) +
    (storage?.tdpWatts ?? 0) +
    (cc?.tdpWatts ?? 0) +
    25; // fans & USB overhead
  const recommendedPsuWatts = Math.ceil((totalWatts * 1.32) / 50) * 50;

  let stabilityRisk = 0;

  if (psu) {
    const capacity = psu.psuWatts ?? 400;
    if (capacity < totalWatts) {
      stabilityRisk += 0.85;
      riskReasons.push(`Zəif blok (${capacity}W < ${totalWatts}W)`);
      warnings.push(`Zəif blok (${capacity}W < ${totalWatts}W)`);
    } else if (capacity < recommendedPsuWatts) {
      stabilityRisk += 0.35;
      riskReasons.push(`Ehtiyat güc azdır (tövsiyə ${recommendedPsuWatts}W)`);
      warnings.push(`Tövsiyə: ${recommendedPsuWatts}W`);
    }
    if (psu.psuQuality === 'NONAME' && totalWatts > 260) {
      stabilityRisk += 0.55;
      riskReasons.push('Ucuz NoName blok yanma riski yaradır');
      warnings.push('NoName blok riski');
    }
  }

  // Cooling & VRM check
  let peakTempC = 62;
  if (cpu && cc) {
    const diff = cpu.tdpWatts - (cc.coolingTdp ?? 100);
    if (diff > 20) {
      peakTempC += 28;
      stabilityRisk += 0.3;
      riskReasons.push('Zəif soyuducu (90°C+)');
      warnings.push('Soyuducu zəifdir');
    } else if (diff > 0) {
      peakTempC += 12;
    }
  }

  if (cpu && mb && cpu.tdpWatts >= 120 && (mb.vrmTier ?? 1) <= 1) {
    peakTempC += 10;
    stabilityRisk += 0.32;
    riskReasons.push('Zəif VRM qızması');
    warnings.push('Zəif VRM');
  }

  // Hidden or un-repaired faults inside installed parts
  const partEntries = Object.entries(parts) as Array<[keyof PcPartsMap, HardwareItem | null]>;
  for (const [, item] of partEntries) {
    if (!item) continue;
    if (item.fault === 'BURNT_VRM' || item.fault === 'BLOWN_CAPACITOR') {
      hardErrors.push(`Xarab detal: ${getSpec(item.specId).name}`);
    } else if (item.fault === 'CORRUPT_BIOS') {
      hardErrors.push(`BIOS xətası: ${getSpec(item.specId).name}`);
    } else if (item.fault === 'DEGRADED_VRAM') {
      stabilityRisk += 0.65;
      riskReasons.push('Yorğun VRAM artefaktı');
      warnings.push('Yorğun VRAM riski');
    } else if (item.fault === 'DRY_PASTE') {
      peakTempC += 14;
      stabilityRisk += 0.22;
      riskReasons.push('Quru termopasta');
    } else if (item.fault === 'FAKE_SILICON_DIE') {
      stabilityRisk += 0.9;
      riskReasons.push('Saxta çip ifşası');
      warnings.push('Saxta çip!');
    }
  }

  // Performance & Bottleneck
  const cpuScore = cpu?.perfScore ?? 0;
  const gpuScore = gpu?.perfScore ?? 0;
  let bottleneckPct = 0;
  let bottleneckSide: 'NONE' | 'CPU' | 'GPU' = 'NONE';
  if (cpuScore > 0 && gpuScore > 0) {
    const ratio = cpuScore / gpuScore;
    if (ratio < 0.72) {
      bottleneckPct = Math.min(48, Math.round((0.72 - ratio) * 90));
      bottleneckSide = 'CPU';
      warnings.push(`CPU darboğazı ${bottleneckPct}%`);
    } else if (ratio > 1.7) {
      bottleneckPct = Math.min(45, Math.round((ratio - 1.7) * 28));
      bottleneckSide = 'GPU';
    }
  }

  const ramScore = ram?.perfScore ?? 0;
  const stScore = storage?.perfScore ?? 0;
  const benchmarkScore = Math.round(
    (Math.min(cpuScore, gpuScore * 1.15) * 0.42 + gpuScore * 0.4 + ramScore * 0.12 + stScore * 0.06) *
      (1 - bottleneckPct * 0.004)
  );
  const estFps1080p = Math.max(25, Math.round(benchmarkScore * 1.52));
  const estFps1440p = Math.max(18, Math.round(benchmarkScore * 1.04));

  return {
    compatible: hardErrors.length === 0,
    hardErrors,
    warnings,
    totalWatts,
    recommendedPsuWatts,
    cpuScore,
    gpuScore,
    bottleneckPct,
    bottleneckSide,
    benchmarkScore,
    estFps1080p,
    estFps1440p,
    peakTempC: Math.min(104, peakTempC),
    stabilityRisk: Math.min(1, Number(stabilityRisk.toFixed(2))),
    riskReasons,
  };
}

export function buildAssembledPC(name: string, parts: PcPartsMap, report: PcValidationReport): AssembledPC {
  let costBasis = 0;
  const entries = Object.values(parts);
  for (const item of entries) {
    if (item) costBasis += item.costBasis;
  }
  return {
    uid: `pc-${Date.now()}-${Math.floor(Math.random() * 9999)}`,
    name,
    parts: { ...parts },
    totalWatts: report.totalWatts,
    benchmarkScore: report.benchmarkScore,
    estFps1080p: report.estFps1080p,
    peakTempC: report.peakTempC,
    stabilityRisk: report.stabilityRisk,
    riskReasons: [...report.riskReasons],
    costBasis: Math.round(costBasis),
  };
}

export function findBestCompatibleBuild(
  inventory: HardwareItem[],
  req?: PcRequirement
): { parts: PcPartsMap | null; missingCategories: PartCategory[]; reason?: string } {
  const cats: PartCategory[] = [
    'CPU',
    'MOTHERBOARD',
    'RAM',
    'GPU',
    'STORAGE',
    'PSU',
    'CASE_COOLER',
  ];
  const byCat: Record<PartCategory, HardwareItem[]> = {
    CPU: [],
    MOTHERBOARD: [],
    RAM: [],
    GPU: [],
    STORAGE: [],
    PSU: [],
    CASE_COOLER: [],
  };

  for (const item of inventory) {
    if (item.shelfPrice) continue;
    if (
      item.fault === 'BURNT_VRM' ||
      item.fault === 'BLOWN_CAPACITOR' ||
      item.fault === 'CORRUPT_BIOS' ||
      item.fault === 'FAKE_SILICON_DIE'
    ) {
      continue;
    }
    const cat = getSpec(item.specId).category;
    byCat[cat].push(item);
  }

  for (const cat of cats) {
    byCat[cat].sort((a, b) => {
      const diff = getSpec(b.specId).perfScore - getSpec(a.specId).perfScore;
      return diff !== 0 ? diff : b.condition - a.condition;
    });
  }

  const missingCategories = cats.filter((c) => byCat[c].length === 0);
  if (missingCategories.length > 0) {
    return { parts: null, missingCategories, reason: 'Bütün kateqoriyalardan sağlam detal yoxdur.' };
  }

  let bestBuild: PcPartsMap | null = null;
  let bestScore = -1;
  let bestRisk = 99;
  let bestMeetsReq = false;

  for (const cpu of byCat.CPU) {
    const cpuSpec = getSpec(cpu.specId);
    for (const mb of byCat.MOTHERBOARD) {
      const mbSpec = getSpec(mb.specId);
      if (cpuSpec.socket !== mbSpec.socket) continue;

      const compatibleRams = byCat.RAM.filter((r) => getSpec(r.specId).ramType === mbSpec.ramType);
      const ram =
        (req
          ? compatibleRams.find((r) => (getSpec(r.specId).ramGb ?? 0) >= req.minRamGb)
          : compatibleRams[0]) ?? compatibleRams[0];
      if (!ram) continue;

      const compatibleCases = byCat.CASE_COOLER.filter((cc) => {
        const ccSpec = getSpec(cc.specId);
        return !(mbSpec.formFactor === 'ATX' && ccSpec.formFactor === 'mATX');
      });
      if (compatibleCases.length === 0) continue;

      const storage = byCat.STORAGE[0];

      // Pick the strongest GPU that fits into one of the compatible cases
      let chosenGpu: HardwareItem | null = null;
      let chosenCc: HardwareItem | null = null;
      for (const cc of compatibleCases) {
        const maxLen = getSpec(cc.specId).maxGpuLengthMm ?? 999;
        const fitGpu = byCat.GPU.find((g) => (getSpec(g.specId).gpuLengthMm ?? 0) <= maxLen);
        if (!fitGpu) continue;
        if (
          !chosenGpu ||
          getSpec(fitGpu.specId).perfScore > getSpec(chosenGpu.specId).perfScore ||
          (getSpec(fitGpu.specId).perfScore === getSpec(chosenGpu.specId).perfScore &&
            getSpec(cc.specId).perfScore > getSpec(chosenCc!.specId).perfScore)
        ) {
          chosenGpu = fitGpu;
          chosenCc = cc;
        }
      }
      if (!chosenGpu || !chosenCc) continue;

      const draftBase: PcPartsMap = {
        CPU: cpu,
        MOTHERBOARD: mb,
        RAM: ram,
        GPU: chosenGpu,
        STORAGE: storage,
        PSU: byCat.PSU[0],
        CASE_COOLER: chosenCc,
      };
      const baseWatts =
        cpuSpec.tdpWatts +
        mbSpec.tdpWatts +
        getSpec(ram.specId).tdpWatts +
        getSpec(chosenGpu.specId).tdpWatts +
        getSpec(storage.specId).tdpWatts +
        getSpec(chosenCc.specId).tdpWatts +
        25;
      const recWatts = Math.ceil((baseWatts * 1.32) / 50) * 50;

      const psu =
        byCat.PSU.find((p) => {
          const ps = getSpec(p.specId);
          return (ps.psuWatts ?? 400) >= recWatts && ps.psuQuality !== 'NONAME';
        }) ??
        byCat.PSU.find((p) => (getSpec(p.specId).psuWatts ?? 400) >= recWatts) ??
        byCat.PSU.find((p) => (getSpec(p.specId).psuWatts ?? 400) >= baseWatts) ??
        byCat.PSU[0];

      const candidate: PcPartsMap = { ...draftBase, PSU: psu };
      const rep = validatePcBuild(candidate);
      if (!rep.compatible) continue;

      const ramGb = getSpec(ram.specId).ramGb ?? 0;
      const meetsReq = !req || (rep.benchmarkScore >= req.minBenchmark && ramGb >= req.minRamGb);

      const isBetter =
        (meetsReq && !bestMeetsReq) ||
        (meetsReq === bestMeetsReq &&
          (rep.benchmarkScore > bestScore ||
            (rep.benchmarkScore === bestScore && rep.stabilityRisk < bestRisk)));

      if (isBetter) {
        bestBuild = candidate;
        bestScore = rep.benchmarkScore;
        bestRisk = rep.stabilityRisk;
        bestMeetsReq = meetsReq;
      }
    }
  }

  if (!bestBuild) {
    return {
      parts: null,
      missingCategories: [],
      reason: 'Anbardakı detallar bir-birinə uyğun deyil (soket / RAM / korpus).',
    };
  }

  return {
    parts: bestBuild,
    missingCategories: [],
    reason: bestMeetsReq ? undefined : 'Ən güclü uyğun yığım sifariş tələbindən aşağıdır.',
  };
}

export function estimateAssembledPcSalePrice(
  parts: PcPartsMap,
  benchmarkScore: number,
  multipliers: Record<PartCategory, number>,
  costBasis = 0
): { partsMarketValue: number; salePrice: number } {
  let partsMarketValue = 0;
  for (const part of Object.values(parts)) {
    if (!part) continue;
    const sp = getSpec(part.specId);
    partsMarketValue += Math.round(sp.basePrice * Math.max(1.0, multipliers[sp.category] ?? 1));
  }
  const mult =
    benchmarkScore >= 240
      ? 1.38
      : benchmarkScore >= 180
        ? 1.32
        : benchmarkScore >= 120
          ? 1.26
          : 1.2;
  const salePrice = Math.max(
    Math.round(partsMarketValue * mult),
    Math.round(costBasis * 1.18)
  );
  return { partsMarketValue, salePrice };
}

export interface MissingPartSuggestion {
  category: PartCategory;
  spec: HardwareSpec;
  price: number;
}

export const ULTIMATE_BUILD_SPEC_IDS: Record<PartCategory, string> = {
  CPU: 'cpu-r9-9950x3d',
  MOTHERBOARD: 'mb-x870e-apex',
  RAM: 'ram-128-d5-6800',
  GPU: 'gpu-rtx-5090',
  STORAGE: 'st-nvme-4tb-gen5',
  PSU: 'psu-1600-titanium',
  CASE_COOLER: 'cc-custom-loop',
};

export function planUltimateBuild(
  inventory: HardwareItem[],
  multipliers: Record<PartCategory, number>
): { fromInventory: PcPartsMap; missingToBuy: MissingPartSuggestion[]; totalCost: number } {
  const cats: PartCategory[] = [
    'CPU',
    'MOTHERBOARD',
    'RAM',
    'GPU',
    'STORAGE',
    'PSU',
    'CASE_COOLER',
  ];
  const fromInventory: PcPartsMap = {
    CPU: null,
    MOTHERBOARD: null,
    RAM: null,
    GPU: null,
    STORAGE: null,
    PSU: null,
    CASE_COOLER: null,
  };
  const missingToBuy: MissingPartSuggestion[] = [];
  const usedUids = new Set<string>();

  for (const cat of cats) {
    const targetSpecId = ULTIMATE_BUILD_SPEC_IDS[cat];
    const owned = inventory.find(
      (i) =>
        !usedUids.has(i.uid) &&
        !i.shelfPrice &&
        i.specId === targetSpecId &&
        i.fault !== 'BURNT_VRM' &&
        i.fault !== 'BLOWN_CAPACITOR' &&
        i.fault !== 'CORRUPT_BIOS' &&
        i.fault !== 'FAKE_SILICON_DIE'
    );
    if (owned) {
      usedUids.add(owned.uid);
      fromInventory[cat] = owned;
    } else {
      const spec = getSpec(targetSpecId);
      missingToBuy.push({
        category: cat,
        spec,
        price: Math.round(spec.basePrice * Math.max(1.0, multipliers[spec.category] ?? 1)),
      });
    }
  }

  const totalCost = missingToBuy.reduce((sum, m) => sum + m.price, 0);
  return { fromInventory, missingToBuy, totalCost };
}

export function suggestMissingParts(
  activeParts: PcPartsMap,
  multipliers: Record<PartCategory, number>,
  req?: PcRequirement
): MissingPartSuggestion[] {
  const chosenCpu = activeParts.CPU ? getSpec(activeParts.CPU.specId) : null;
  const chosenMb = activeParts.MOTHERBOARD ? getSpec(activeParts.MOTHERBOARD.specId) : null;
  const chosenRam = activeParts.RAM ? getSpec(activeParts.RAM.specId) : null;
  const chosenGpu = activeParts.GPU ? getSpec(activeParts.GPU.specId) : null;
  const chosenStorage = activeParts.STORAGE ? getSpec(activeParts.STORAGE.specId) : null;
  const chosenCc = activeParts.CASE_COOLER ? getSpec(activeParts.CASE_COOLER.specId) : null;

  const anchorPerf = Math.max(
    chosenCpu?.perfScore ?? 0,
    chosenGpu?.perfScore ?? 0,
    chosenRam?.perfScore ?? 0,
    chosenMb?.perfScore ?? 0
  );
  const isFlagship = anchorPerf >= 120;
  const isHigh = !isFlagship && anchorPerf >= 85;

  const pickByTier = (
    list: HardwareSpec[],
    predicate: (s: HardwareSpec) => boolean,
    fallbackMinPerf = 0
  ): HardwareSpec => {
    const filtered = list.filter(predicate);
    const pool = filtered.length > 0 ? filtered : list;
    // Always prefer the cheapest compatible & reliable option that meets the tier floor
    // so beginners are never pushed into expensive 1600W/Water Loop combos unexpectedly.
    if (isFlagship) {
      return (
        pool.find((s) => s.perfScore >= fallbackMinPerf) ??
        [...pool].sort((a, b) => a.basePrice - b.basePrice)[0]
      );
    }
    if (isHigh) {
      return (
        pool.find((s) => s.perfScore >= Math.max(fallbackMinPerf, 80)) ??
        [...pool].sort((a, b) => a.basePrice - b.basePrice)[0]
      );
    }
    return (
      pool.find((s) => s.perfScore >= fallbackMinPerf) ??
      pool[0]
    );
  };

  let effCpu = chosenCpu;
  let effMb = chosenMb;
  let effRam = chosenRam;
  let effGpu = chosenGpu;
  let effStorage = chosenStorage;
  let effCc = chosenCc;

  const picked: Partial<Record<PartCategory, HardwareSpec>> = {};
  const byPriceAsc = (cat: PartCategory) =>
    [...getSpecsByCategory(cat)].sort((a, b) => a.basePrice - b.basePrice);

  // 1) Motherboard
  if (!effMb) {
    const mbs = byPriceAsc('MOTHERBOARD');
    const strictPredicate = (s: HardwareSpec) =>
      (!effCpu || s.socket === effCpu.socket) &&
      (!effRam || s.ramType === effRam.ramType) &&
      (!effCc || effCc.formFactor !== 'mATX' || s.formFactor === 'mATX') &&
      (!effCpu || effCpu.tdpWatts < 150 || (s.vrmTier ?? 1) >= 3);
    const loosePredicate = (s: HardwareSpec) =>
      (!effCpu || s.socket === effCpu.socket) &&
      (!effRam || s.ramType === effRam.ramType);
    effMb = mbs.some(strictPredicate)
      ? pickByTier(mbs, strictPredicate)
      : pickByTier(mbs, loosePredicate);
    picked.MOTHERBOARD = effMb;
  }

  // 2) CPU
  if (!effCpu) {
    const cpus = byPriceAsc('CPU');
    const minCpuScore = req ? req.minBenchmark : 70;
    effCpu = pickByTier(
      cpus,
      (s) => !effMb || s.socket === effMb.socket,
      minCpuScore
    );
    picked.CPU = effCpu;
  }

  // 3) RAM (never suggest 8GB weak RAM)
  if (!effRam) {
    const rams = byPriceAsc('RAM').filter((s) => (s.ramGb ?? 0) >= 16);
    const minGb = Math.max(16, req?.minRamGb ?? 16);
    const typePred = (s: HardwareSpec) => !effMb || s.ramType === effMb.ramType;
    const gbPred = (s: HardwareSpec) => typePred(s) && (s.ramGb ?? 0) >= minGb;
    effRam = rams.some(gbPred)
      ? pickByTier(rams, gbPred)
      : pickByTier(rams, typePred);
    picked.RAM = effRam;
  }

  // 4) GPU
  if (!effGpu) {
    const gpus = byPriceAsc('GPU');
    const minGpuScore = req ? req.minBenchmark : 65;
    effGpu = pickByTier(
      gpus,
      (s) => !effCc || (s.gpuLengthMm ?? 0) <= (effCc.maxGpuLengthMm ?? 999),
      minGpuScore
    );
    picked.GPU = effGpu;
  }

  // 5) Storage
  if (!effStorage) {
    const sts = byPriceAsc('STORAGE');
    effStorage = pickByTier(
      sts,
      (s) => s.storageKind === 'NVME_GEN4' || s.storageKind === 'NVME_GEN3',
      50
    );
    picked.STORAGE = effStorage;
  }

  // 6) Case + Cooler (always pick cheapest compatible case/cooler that fits & cools)
  if (!effCc) {
    const ccs = byPriceAsc('CASE_COOLER');
    const fitPred = (s: HardwareSpec) =>
      (!effMb || effMb.formFactor !== 'ATX' || s.formFactor === 'ATX') &&
      (s.maxGpuLengthMm ?? 999) >= (effGpu?.gpuLengthMm ?? 0) &&
      (s.coolingTdp ?? 0) >= (effCpu?.tdpWatts ?? 65);
    effCc = ccs.find(fitPred) ?? [...ccs].sort((a, b) => (b.maxGpuLengthMm ?? 0) - (a.maxGpuLengthMm ?? 0))[0];
    picked.CASE_COOLER = effCc;
  }

  // 7) PSU (always pick cheapest non-NONAME PSU with safe wattage headroom)
  if (!activeParts.PSU) {
    const psus = byPriceAsc('PSU');
    const totalWatts =
      (effCpu?.tdpWatts ?? 0) +
      (effMb?.tdpWatts ?? 0) +
      (effRam?.tdpWatts ?? 0) +
      (effGpu?.tdpWatts ?? 0) +
      (effStorage?.tdpWatts ?? 0) +
      (effCc?.tdpWatts ?? 0) +
      25;
    const recW = Math.ceil((totalWatts * 1.32) / 50) * 50;
    const goodPred = (s: HardwareSpec) =>
      s.psuQuality !== 'NONAME' && (s.psuWatts ?? 0) >= recW;
    picked.PSU = psus.find(goodPred) ?? [...psus].sort((a, b) => (b.psuWatts ?? 0) - (a.psuWatts ?? 0))[0];
  }

  const order: PartCategory[] = [
    'CPU',
    'MOTHERBOARD',
    'RAM',
    'GPU',
    'STORAGE',
    'PSU',
    'CASE_COOLER',
  ];
  const out: MissingPartSuggestion[] = [];
  for (const cat of order) {
    const spec = picked[cat];
    if (!activeParts[cat] && spec) {
      out.push({
        category: cat,
        spec,
        price: Math.round(spec.basePrice * Math.max(1.0, multipliers[spec.category] ?? 1)),
      });
    }
  }
  return out;
}

export interface ResolvedBuildPlan {
  fromInventory: PcPartsMap;
  missingToBuy: MissingPartSuggestion[];
  skipReasons: Partial<Record<PartCategory, string>>;
  brokenUidByCat: Partial<Record<PartCategory, string>>;
}

export interface OrderBuildPlan {
  fromInventory: PcPartsMap;
  missingToBuy: MissingPartSuggestion[];
  totalCost: number;
  report: PcValidationReport;
  meetsRequirement: boolean;
}

function makeVirtualItemForSpec(spec: HardwareSpec): HardwareItem {
  return {
    uid: `virtual-${spec.id}`,
    specId: spec.id,
    condition: 100,
    isUsed: false,
    isTested: true,
    dieInspected: true,
    railsProbed: true,
    stressTested: true,
    fault: 'NONE',
    undocumented: false,
    costBasis: spec.basePrice,
  };
}

function calcBuyPrice(spec: HardwareSpec, multipliers: Record<PartCategory, number>): number {
  return Math.round(spec.basePrice * Math.max(1.0, multipliers[spec.category] ?? 1));
}

function calcQuickBenchmark(
  cpu: HardwareSpec,
  gpu: HardwareSpec,
  ram: HardwareSpec,
  storage: HardwareSpec
): number {
  let bottleneckPct = 0;
  const ratio = cpu.perfScore / Math.max(1, gpu.perfScore);
  if (ratio < 0.72) {
    bottleneckPct = Math.min(48, Math.round((0.72 - ratio) * 90));
  } else if (ratio > 1.7) {
    bottleneckPct = Math.min(45, Math.round((ratio - 1.7) * 28));
  }
  return Math.round(
    (Math.min(cpu.perfScore, gpu.perfScore * 1.15) * 0.42 +
      gpu.perfScore * 0.4 +
      ram.perfScore * 0.12 +
      storage.perfScore * 0.06) *
      (1 - bottleneckPct * 0.004)
  );
}

export function planOrderBuild(
  inventory: HardwareItem[],
  multipliers: Record<PartCategory, number>,
  req: PcRequirement,
  lockedParts?: PcPartsMap
): OrderBuildPlan {
  const cats: PartCategory[] = [
    'CPU',
    'MOTHERBOARD',
    'RAM',
    'GPU',
    'STORAGE',
    'PSU',
    'CASE_COOLER',
  ];

  const healthyBySpec = new Map<string, HardwareItem[]>();
  for (const item of inventory) {
    if (item.shelfPrice) continue;
    if (item.fault !== 'NONE') continue;
    const arr = healthyBySpec.get(item.specId) ?? [];
    arr.push(item);
    healthyBySpec.set(item.specId, arr);
  }
  for (const arr of healthyBySpec.values()) {
    arr.sort((a, b) => b.condition - a.condition);
  }

  const getOption = (spec: HardwareSpec): { item: HardwareItem | null; cost: number; market: number } => {
    const owned = healthyBySpec.get(spec.id)?.[0] ?? null;
    const market = calcBuyPrice(spec, multipliers);
    return { item: owned, cost: owned ? 0 : market, market };
  };

  const cpuSpecs = lockedParts?.CPU
    ? [getSpec(lockedParts.CPU.specId)]
    : getSpecsByCategory('CPU');
  const mbSpecs = lockedParts?.MOTHERBOARD
    ? [getSpec(lockedParts.MOTHERBOARD.specId)]
    : getSpecsByCategory('MOTHERBOARD');
  const ramSpecs = lockedParts?.RAM
    ? [getSpec(lockedParts.RAM.specId)]
    : getSpecsByCategory('RAM').filter((s) => (s.ramGb ?? 0) >= req.minRamGb);
  const gpuSpecs = lockedParts?.GPU
    ? [getSpec(lockedParts.GPU.specId)]
    : getSpecsByCategory('GPU');
  const storageSpecs = lockedParts?.STORAGE
    ? [getSpec(lockedParts.STORAGE.specId)]
    : [...getSpecsByCategory('STORAGE')].sort((a, b) => calcBuyPrice(a, multipliers) - calcBuyPrice(b, multipliers));
  const psuSpecs = lockedParts?.PSU
    ? [getSpec(lockedParts.PSU.specId)]
    : getSpecsByCategory('PSU').filter((s) => s.psuQuality !== 'NONAME');
  const ccSpecs = lockedParts?.CASE_COOLER
    ? [getSpec(lockedParts.CASE_COOLER.specId)]
    : getSpecsByCategory('CASE_COOLER');

  const bestStorageList = lockedParts?.STORAGE
    ? storageSpecs
    : Array.from(
        new Set([
          ...storageSpecs.filter((s) => healthyBySpec.has(s.id)).slice(0, 2),
          storageSpecs[0],
          storageSpecs.find((s) => s.storageKind === 'NVME_GEN4'),
          storageSpecs[storageSpecs.length - 1],
        ].filter((s): s is HardwareSpec => Boolean(s)))
      );

  let bestCost = Number.POSITIVE_INFINITY;
  let bestMarket = Number.POSITIVE_INFINITY;
  let bestScore = -1;
  let bestSpecs: Record<PartCategory, HardwareSpec> | null = null;
  let bestOwned: PcPartsMap | null = null;

  for (const cpu of cpuSpecs) {
    const cpuOpt = lockedParts?.CPU ? { item: lockedParts.CPU, cost: 0, market: calcBuyPrice(cpu, multipliers) } : getOption(cpu);
    for (const mb of mbSpecs) {
      if (mb.socket !== cpu.socket) continue;
      if (cpu.tdpWatts >= 120 && (mb.vrmTier ?? 1) <= 1) continue;
      const mbOpt = lockedParts?.MOTHERBOARD ? { item: lockedParts.MOTHERBOARD, cost: 0, market: calcBuyPrice(mb, multipliers) } : getOption(mb);

      const compatRams = ramSpecs
        .filter((r) => r.ramType === mb.ramType && (r.ramGb ?? 0) >= req.minRamGb)
        .sort((a, b) => {
          const ca = lockedParts?.RAM ? 0 : getOption(a).cost;
          const cb = lockedParts?.RAM ? 0 : getOption(b).cost;
          return ca !== cb ? ca - cb : b.perfScore - a.perfScore;
        });
      const pickedRams = lockedParts?.RAM
        ? compatRams
        : Array.from(new Set([compatRams[0], ...compatRams.slice(-1)].filter(Boolean)));
      if (pickedRams.length === 0) continue;

      for (const ram of pickedRams) {
        const ramOpt = lockedParts?.RAM ? { item: lockedParts.RAM, cost: 0, market: calcBuyPrice(ram, multipliers) } : getOption(ram);
        for (const storage of bestStorageList) {
          const stOpt = lockedParts?.STORAGE ? { item: lockedParts.STORAGE, cost: 0, market: calcBuyPrice(storage, multipliers) } : getOption(storage);
          for (const gpu of gpuSpecs) {
            const quickBench = calcQuickBenchmark(cpu, gpu, ram, storage);
            if (quickBench < req.minBenchmark) continue;
            const gpuOpt = lockedParts?.GPU ? { item: lockedParts.GPU, cost: 0, market: calcBuyPrice(gpu, multipliers) } : getOption(gpu);

            // Pick cheapest compatible case+cooler with adequate cooling & GPU clearance
            let chosenCc: HardwareSpec | null = null;
            let chosenCcOpt: { item: HardwareItem | null; cost: number; market: number } | null = null;
            for (const cc of ccSpecs) {
              if (mb.formFactor === 'ATX' && cc.formFactor === 'mATX') continue;
              if ((gpu.gpuLengthMm ?? 0) > (cc.maxGpuLengthMm ?? 999)) continue;
              if (cpu.tdpWatts > (cc.coolingTdp ?? 100)) continue;
              const opt = lockedParts?.CASE_COOLER
                ? { item: lockedParts.CASE_COOLER, cost: 0, market: calcBuyPrice(cc, multipliers) }
                : getOption(cc);
              if (
                !chosenCcOpt ||
                opt.cost < chosenCcOpt.cost ||
                (opt.cost === chosenCcOpt.cost && opt.market < chosenCcOpt.market)
              ) {
                chosenCc = cc;
                chosenCcOpt = opt;
              }
            }
            if (!chosenCc || !chosenCcOpt) continue;

            const totalWatts =
              cpu.tdpWatts + mb.tdpWatts + ram.tdpWatts + gpu.tdpWatts + storage.tdpWatts + chosenCc.tdpWatts + 25;
            const recWatts = Math.ceil((totalWatts * 1.32) / 50) * 50;

            let chosenPsu: HardwareSpec | null = null;
            let chosenPsuOpt: { item: HardwareItem | null; cost: number; market: number } | null = null;
            for (const psu of psuSpecs) {
              if ((psu.psuWatts ?? 0) < recWatts) continue;
              if (psu.psuQuality === 'NONAME' && totalWatts > 260) continue;
              const opt = lockedParts?.PSU
                ? { item: lockedParts.PSU, cost: 0, market: calcBuyPrice(psu, multipliers) }
                : getOption(psu);
              if (
                !chosenPsuOpt ||
                opt.cost < chosenPsuOpt.cost ||
                (opt.cost === chosenPsuOpt.cost && opt.market < chosenPsuOpt.market)
              ) {
                chosenPsu = psu;
                chosenPsuOpt = opt;
              }
            }
            if (!chosenPsu || !chosenPsuOpt) continue;

            const cost =
              cpuOpt.cost + mbOpt.cost + ramOpt.cost + gpuOpt.cost + stOpt.cost + chosenPsuOpt.cost + chosenCcOpt.cost;
            if (cost > bestCost) continue;
            const market =
              cpuOpt.market + mbOpt.market + ramOpt.market + gpuOpt.market + stOpt.market + chosenPsuOpt.market + chosenCcOpt.market;
            if (cost === bestCost && market > bestMarket) continue;
            if (cost === bestCost && market === bestMarket && quickBench <= bestScore) continue;

            bestCost = cost;
            bestMarket = market;
            bestScore = quickBench;
            bestSpecs = {
              CPU: cpu,
              MOTHERBOARD: mb,
              RAM: ram,
              GPU: gpu,
              STORAGE: storage,
              PSU: chosenPsu,
              CASE_COOLER: chosenCc,
            };
            bestOwned = {
              CPU: cpuOpt.item,
              MOTHERBOARD: mbOpt.item,
              RAM: ramOpt.item,
              GPU: gpuOpt.item,
              STORAGE: stOpt.item,
              PSU: chosenPsuOpt.item,
              CASE_COOLER: chosenCcOpt.item,
            };
          }
        }
      }
    }
  }

  if (!bestSpecs || !bestOwned) {
    const emptyMap: PcPartsMap = {
      CPU: lockedParts?.CPU ?? null,
      MOTHERBOARD: lockedParts?.MOTHERBOARD ?? null,
      RAM: lockedParts?.RAM ?? null,
      GPU: lockedParts?.GPU ?? null,
      STORAGE: lockedParts?.STORAGE ?? null,
      PSU: lockedParts?.PSU ?? null,
      CASE_COOLER: lockedParts?.CASE_COOLER ?? null,
    };
    return {
      fromInventory: emptyMap,
      missingToBuy: [],
      totalCost: 0,
      report: validatePcBuild(emptyMap),
      meetsRequirement: false,
    };
  }

  const missingToBuy: MissingPartSuggestion[] = [];
  const fullForValidation: PcPartsMap = {
    CPU: null,
    MOTHERBOARD: null,
    RAM: null,
    GPU: null,
    STORAGE: null,
    PSU: null,
    CASE_COOLER: null,
  };
  for (const cat of cats) {
    const owned = bestOwned[cat];
    const spec = bestSpecs[cat];
    if (owned) {
      fullForValidation[cat] = owned;
    } else {
      fullForValidation[cat] = makeVirtualItemForSpec(spec);
      missingToBuy.push({
        category: cat,
        spec,
        price: calcBuyPrice(spec, multipliers),
      });
    }
  }

  const report = validatePcBuild(fullForValidation);
  const ramGb = bestSpecs.RAM.ramGb ?? 0;
  const meetsRequirement =
    report.compatible &&
    report.stabilityRisk === 0 &&
    report.benchmarkScore >= req.minBenchmark &&
    ramGb >= req.minRamGb;

  return {
    fromInventory: bestOwned,
    missingToBuy,
    totalCost: missingToBuy.reduce((sum, m) => sum + m.price, 0),
    report,
    meetsRequirement,
  };
}

export function resolveBuildWithInventory(
  activeParts: PcPartsMap,
  inventory: HardwareItem[],
  multipliers: Record<PartCategory, number>,
  req?: PcRequirement
): ResolvedBuildPlan {
  if (req) {
    const plan = planOrderBuild(inventory, multipliers, req, activeParts);
    if (plan.meetsRequirement) {
      return {
        fromInventory: plan.fromInventory,
        missingToBuy: plan.missingToBuy,
        skipReasons: {},
        brokenUidByCat: {},
      };
    }
  }

  const cats: PartCategory[] = [
    'CPU',
    'MOTHERBOARD',
    'RAM',
    'GPU',
    'STORAGE',
    'PSU',
    'CASE_COOLER',
  ];
  const byCat: Record<PartCategory, HardwareItem[]> = {
    CPU: [],
    MOTHERBOARD: [],
    RAM: [],
    GPU: [],
    STORAGE: [],
    PSU: [],
    CASE_COOLER: [],
  };
  const brokenByCat: Record<PartCategory, HardwareItem[]> = {
    CPU: [],
    MOTHERBOARD: [],
    RAM: [],
    GPU: [],
    STORAGE: [],
    PSU: [],
    CASE_COOLER: [],
  };

  for (const item of inventory) {
    if (item.shelfPrice) continue;
    const cat = getSpec(item.specId).category;
    if (
      item.fault === 'BURNT_VRM' ||
      item.fault === 'BLOWN_CAPACITOR' ||
      item.fault === 'CORRUPT_BIOS' ||
      item.fault === 'FAKE_SILICON_DIE'
    ) {
      brokenByCat[cat].push(item);
      continue;
    }
    byCat[cat].push(item);
  }

  for (const cat of cats) {
    byCat[cat].sort((a, b) => {
      const diff = getSpec(b.specId).perfScore - getSpec(a.specId).perfScore;
      return diff !== 0 ? diff : b.condition - a.condition;
    });
  }

  const fromInventory: PcPartsMap = { ...activeParts };
  const allMbs = getSpecsByCategory('MOTHERBOARD');
  const userLockedAny = cats.some((c) => Boolean(activeParts[c]));

  // When the user has not manually locked any part, prefer a complete compatible build from
  // inventory first so free gift GPUs (like RTX 5090) don't break starter PSU/case/CPU sets.
  if (!userLockedAny) {
    const completeCompat = findBestCompatibleBuild(inventory, req);
    if (completeCompat.parts) {
      return {
        fromInventory: completeCompat.parts,
        missingToBuy: [],
        skipReasons: {},
        brokenUidByCat: {},
      };
    }
  }

  // 1) GPU priority: respect locked case/PSU first so we don't blindly force RTX 5090 into a starter build
  if (!fromInventory.GPU && byCat.GPU.length > 0) {
    const availCases = activeParts.CASE_COOLER ? [activeParts.CASE_COOLER] : byCat.CASE_COOLER;
    const maxAllowedLen =
      availCases.length > 0
        ? Math.max(...availCases.map((c) => getSpec(c.specId).maxGpuLengthMm ?? 999))
        : 999;
    const fitInOwnedCase = byCat.GPU.find(
      (g) => (getSpec(g.specId).gpuLengthMm ?? 0) <= maxAllowedLen
    );
    fromInventory.GPU = activeParts.CASE_COOLER
      ? fitInOwnedCase ?? null
      : fitInOwnedCase ?? byCat.GPU[0];
  }

  // 2) Platform (CPU, MOTHERBOARD, RAM) joint flagship-first selection
  const cpuCands: Array<HardwareItem | null> = activeParts.CPU
    ? [activeParts.CPU]
    : [...byCat.CPU, null];
  const mbCands: Array<HardwareItem | null> = activeParts.MOTHERBOARD
    ? [activeParts.MOTHERBOARD]
    : [...byCat.MOTHERBOARD, null];
  const ramCands: Array<HardwareItem | null> = activeParts.RAM
    ? [activeParts.RAM]
    : [...byCat.RAM, null];
  const lockedCcSpec = activeParts.CASE_COOLER ? getSpec(activeParts.CASE_COOLER.specId) : null;

  let bestTriScore = -1;
  let bestTriCount = -1;
  let bestTri: { cpu: HardwareItem | null; mb: HardwareItem | null; ram: HardwareItem | null } = {
    cpu: activeParts.CPU,
    mb: activeParts.MOTHERBOARD,
    ram: activeParts.RAM,
  };

  const partWeight = (it: HardwareItem | null): number => {
    if (!it) return 0;
    const sp = getSpec(it.specId);
    return sp.perfScore * (sp.basePrice >= 500 ? 2.5 : 1.0);
  };

  for (const cpu of cpuCands) {
    const cs = cpu ? getSpec(cpu.specId) : null;
    for (const mb of mbCands) {
      const ms = mb ? getSpec(mb.specId) : null;
      if (cs && ms && cs.socket !== ms.socket) continue;
      if (lockedCcSpec && lockedCcSpec.formFactor === 'mATX' && ms?.formFactor === 'ATX') continue;
      for (const ram of ramCands) {
        const rs = ram ? getSpec(ram.specId) : null;
        if (ms && rs && ms.ramType !== rs.ramType) continue;
        if (cs && rs && !ms) {
          const existsMb = allMbs.some((m) => m.socket === cs.socket && m.ramType === rs.ramType);
          if (!existsMb) continue;
        }
        const score = partWeight(cpu) + partWeight(mb) + partWeight(ram);
        const count = (cpu ? 1 : 0) + (mb ? 1 : 0) + (ram ? 1 : 0);
        if (score > bestTriScore || (score === bestTriScore && count > bestTriCount)) {
          bestTriScore = score;
          bestTriCount = count;
          bestTri = { cpu, mb, ram };
        }
      }
    }
  }

  fromInventory.CPU = bestTri.cpu;
  fromInventory.MOTHERBOARD = bestTri.mb;
  fromInventory.RAM = bestTri.ram;

  // 3) Storage
  if (!fromInventory.STORAGE && byCat.STORAGE.length > 0) {
    fromInventory.STORAGE = byCat.STORAGE[0];
  }

  // 4) Case + Cooler (only accept if it fits MB, GPU and cools CPU reasonably)
  if (!fromInventory.CASE_COOLER && byCat.CASE_COOLER.length > 0) {
    const mbSpec = fromInventory.MOTHERBOARD ? getSpec(fromInventory.MOTHERBOARD.specId) : null;
    const gpuSpec = fromInventory.GPU ? getSpec(fromInventory.GPU.specId) : null;
    const cpuSpec = fromInventory.CPU ? getSpec(fromInventory.CPU.specId) : null;
    fromInventory.CASE_COOLER =
      byCat.CASE_COOLER.find((cc) => {
        const s = getSpec(cc.specId);
        return (
          (!mbSpec || mbSpec.formFactor !== 'ATX' || s.formFactor === 'ATX') &&
          (s.maxGpuLengthMm ?? 999) >= (gpuSpec?.gpuLengthMm ?? 0) &&
          (s.coolingTdp ?? 0) >= (cpuSpec?.tdpWatts ?? 0) * 0.8
        );
      }) ?? null;
  }

  // 5) PSU (only accept if strong enough for current draft and non-NONAME)
  if (!fromInventory.PSU && byCat.PSU.length > 0) {
    const totalWatts =
      (fromInventory.CPU ? getSpec(fromInventory.CPU.specId).tdpWatts : 0) +
      (fromInventory.MOTHERBOARD ? getSpec(fromInventory.MOTHERBOARD.specId).tdpWatts : 0) +
      (fromInventory.RAM ? getSpec(fromInventory.RAM.specId).tdpWatts : 0) +
      (fromInventory.GPU ? getSpec(fromInventory.GPU.specId).tdpWatts : 0) +
      (fromInventory.STORAGE ? getSpec(fromInventory.STORAGE.specId).tdpWatts : 0) +
      (fromInventory.CASE_COOLER ? getSpec(fromInventory.CASE_COOLER.specId).tdpWatts : 0) +
      25;
    const recW = Math.ceil((totalWatts * 1.32) / 50) * 50;
    fromInventory.PSU =
      byCat.PSU.find(
        (p) =>
          getSpec(p.specId).psuQuality !== 'NONAME' && (getSpec(p.specId).psuWatts ?? 0) >= recW
      ) ?? null;
  }

  const skipReasons: Partial<Record<PartCategory, string>> = {};
  const brokenUidByCat: Partial<Record<PartCategory, string>> = {};

  for (const cat of cats) {
    if (fromInventory[cat]) continue;
    const healthyCount = byCat[cat].length;
    const brokenCount = brokenByCat[cat].length;
    if (healthyCount === 0 && brokenCount > 0) {
      skipReasons[cat] = 'Əldəki detal xarabdır (təmir et)';
      brokenUidByCat[cat] = brokenByCat[cat][0].uid;
    } else if (healthyCount > 0) {
      if (cat === 'CASE_COOLER') {
        const maxLen = Math.max(...byCat.CASE_COOLER.map((i) => getSpec(i.specId).maxGpuLengthMm ?? 0));
        skipReasons[cat] = `Əldəki korpus uyğun deyil (max ${maxLen}mm)`;
      } else if (cat === 'PSU') {
        const maxW = Math.max(...byCat.PSU.map((i) => getSpec(i.specId).psuWatts ?? 0));
        skipReasons[cat] = `Əldəki ${maxW}W blok bu sistemə çatmır`;
      } else if (cat === 'MOTHERBOARD') {
        skipReasons[cat] = 'Əldəki ana plata soket/RAM uyğun deyil';
      } else if (cat === 'CPU') {
        skipReasons[cat] = 'Əldəki CPU bu platformaya uyğun deyil';
      } else if (cat === 'RAM') {
        skipReasons[cat] = 'Əldəki RAM tipi (DDR4/DDR5) uyğun deyil';
      } else if (cat === 'GPU') {
        skipReasons[cat] = 'Əldəki GPU seçilən korpusa sığmır';
      }
    }
  }

  const missingToBuy = suggestMissingParts(fromInventory, multipliers, req);
  return { fromInventory, missingToBuy, skipReasons, brokenUidByCat };
}
