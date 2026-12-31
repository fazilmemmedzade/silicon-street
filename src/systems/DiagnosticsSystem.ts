import { getSpec } from '../data/hardwareCatalog';
import { FaultType, HardwareItem, MultimeterReading, PartCategory, WorkshopSupplies } from '../types/models';

export const FAULT_LABELS_AZ: Record<FaultType, string> = {
  NONE: 'Tam sağlamdır',
  DRY_PASTE: 'Qurumuş termopasta (qızma)',
  BLOWN_CAPACITOR: 'Partlamış kondensator',
  BURNT_VRM: 'Yanmış VRM MOSFET fazası',
  CORRUPT_BIOS: 'Zədəli / mayninq BIOS',
  FAKE_SILICON_DIE: 'Saxta BIOS yazılmış çip',
  DEGRADED_VRAM: 'Yorğun VRAM (artefakt)',
  BENT_PINS: 'Əyilmiş prosessor pinləri',
  OXIDIZED_CONTACTS: 'Oksidləşmiş RAM kontaktları',
  BAD_RAM_CELL: 'Zədəli yaddaş hüceyrəsi',
  CORRUPT_SPD: 'Pozulmuş SPD / XMP profili',
  BAD_SECTORS: 'Zədəli disk sektorları',
  CORRUPT_FIRMWARE: 'Zədəli disk firmware-i',
  UNSTABLE_RAIL: 'Dalğalanan gərginlik xətti',
  DEAD_FAN: 'Dayanmış / səs-küylü fan',
  DUSTY_FILTER: 'Tıxanmış toz filtri',
  BROKEN_PANEL: 'Qırılmış ön panel düyməsi',
};

export function getFaultLabelAz(fault: FaultType, cat?: PartCategory): string {
  if (fault === 'CORRUPT_BIOS') {
    if (cat === 'CPU') return 'Mikrokod / BIOS xətası';
    if (cat === 'MOTHERBOARD') return 'Zədəli BIOS çipi';
    if (cat === 'STORAGE') return 'Zədəli disk firmware-i';
    if (cat === 'RAM') return 'Pozulmuş SPD / XMP profili';
    return 'Zədəli / mayninq BIOS';
  }
  return FAULT_LABELS_AZ[fault];
}

export function normalizeFaultForCategory(fault: FaultType, cat: PartCategory): FaultType {
  if (fault === 'NONE' || fault === 'FAKE_SILICON_DIE') return fault;
  const allowed = CATEGORY_FAULTS[cat];
  if (allowed.includes(fault)) return fault;
  if (cat === 'STORAGE') {
    if (fault === 'CORRUPT_BIOS') return 'CORRUPT_FIRMWARE';
    return 'BAD_SECTORS';
  }
  if (cat === 'RAM') {
    if (fault === 'CORRUPT_BIOS') return 'CORRUPT_SPD';
    return 'BAD_RAM_CELL';
  }
  if (cat === 'CPU') {
    if (fault === 'BURNT_VRM' || fault === 'BLOWN_CAPACITOR') return 'BENT_PINS';
    return allowed[0];
  }
  if (cat === 'PSU') {
    return 'UNSTABLE_RAIL';
  }
  if (cat === 'CASE_COOLER') {
    return 'DEAD_FAN';
  }
  return allowed[0];
}

export const CATEGORY_FAULTS: Record<PartCategory, FaultType[]> = {
  GPU: ['DRY_PASTE', 'BURNT_VRM', 'DEGRADED_VRAM', 'BLOWN_CAPACITOR', 'CORRUPT_BIOS'],
  CPU: ['DRY_PASTE', 'BENT_PINS', 'CORRUPT_BIOS'],
  RAM: ['OXIDIZED_CONTACTS', 'BAD_RAM_CELL', 'CORRUPT_SPD'],
  MOTHERBOARD: ['BLOWN_CAPACITOR', 'BURNT_VRM', 'CORRUPT_BIOS'],
  STORAGE: ['BAD_SECTORS', 'CORRUPT_FIRMWARE', 'BLOWN_CAPACITOR'],
  PSU: ['BLOWN_CAPACITOR', 'UNSTABLE_RAIL', 'DEAD_FAN'],
  CASE_COOLER: ['DEAD_FAN', 'DUSTY_FILTER', 'BROKEN_PANEL'],
};

export const CATEGORY_FREE_FAULTS: Record<PartCategory, FaultType[]> = {
  GPU: ['CORRUPT_BIOS'],
  CPU: ['BENT_PINS', 'CORRUPT_BIOS'],
  RAM: ['OXIDIZED_CONTACTS', 'CORRUPT_SPD'],
  MOTHERBOARD: ['CORRUPT_BIOS'],
  STORAGE: ['BAD_SECTORS', 'CORRUPT_FIRMWARE'],
  PSU: ['DEAD_FAN'],
  CASE_COOLER: ['DEAD_FAN', 'DUSTY_FILTER'],
};

export type RepairAction =
  | 'REPASTE'
  | 'SOLDER_CAP'
  | 'SOLDER_VRM'
  | 'FLASH_BIOS'
  | 'REVEAL_TRUE_BIOS'
  | 'REPAIR_VRAM'
  | 'FIX_PINS'
  | 'CLEAN_CONTACTS'
  | 'REPAIR_RAM_CELL'
  | 'FLASH_SPD'
  | 'REPAIR_SECTORS'
  | 'FLASH_FIRMWARE'
  | 'STABILIZE_RAIL'
  | 'REPAIR_FAN'
  | 'CLEAN_DUST'
  | 'REPAIR_PANEL';

export function createMultimeterReadings(item: HardwareItem): MultimeterReading[] {
  const fault = item.fault;
  const cat = getSpec(item.specId).category;

  if (cat === 'RAM') {
    return [
      {
        railId: 'ram_vdd',
        label: 'VDD / VDDQ Gərginlik',
        voltage: fault === 'BAD_RAM_CELL' ? '1.12V' : '1.35V',
        resistance: fault === 'BAD_RAM_CELL' ? '12 Ω' : '95 Ω',
        healthy: fault !== 'BAD_RAM_CELL',
        probed: false,
        note: fault === 'BAD_RAM_CELL' ? 'Yaddaş çipində gərginlik düşməsi var!' : 'RAM gərginliyi stabildir.',
      },
      {
        railId: 'ram_contacts',
        label: 'Qızılı Kontaktlar',
        voltage: fault === 'OXIDIZED_CONTACTS' ? '0.94V' : '1.35V',
        resistance: fault === 'OXIDIZED_CONTACTS' ? '680 Ω' : '0.4 Ω',
        healthy: fault !== 'OXIDIZED_CONTACTS',
        probed: false,
        note: fault === 'OXIDIZED_CONTACTS' ? 'Kontaktlarda oksidləşmə var, təmizləmək lazımdır!' : 'Kontaktlar təmiz parıldayır.',
      },
      {
        railId: 'ram_spd',
        label: 'SPD / XMP Çipi',
        voltage: fault === 'CORRUPT_SPD' ? '2.10V' : '3.30V',
        resistance: '280 Ω',
        healthy: fault !== 'CORRUPT_SPD',
        probed: false,
        note: fault === 'CORRUPT_SPD' ? 'XMP/SPD profili pozulub, yenidən yazılmalıdır!' : 'SPD profili sağlamdır.',
      },
      {
        railId: 'ram_cell',
        label: 'Yaddaş Modulu (Bank)',
        voltage: fault === 'BAD_RAM_CELL' ? '1.08V' : '1.35V',
        resistance: fault === 'BAD_RAM_CELL' ? '8 Ω' : '82 Ω',
        healthy: fault !== 'BAD_RAM_CELL',
        probed: false,
        note: fault === 'BAD_RAM_CELL' ? '1 blokda yazma-oxuma xətası aşkarlandı!' : 'Bütün bloklar təmizdir.',
      },
    ];
  }

  if (cat === 'CPU') {
    return [
      {
        railId: 'cpu_vcore',
        label: 'Vcore Nüvə Xətti',
        voltage: '1.14V',
        resistance: '14 Ω',
        healthy: true,
        probed: false,
        note: 'Nüvə gərginliyi normaldır.',
      },
      {
        railId: 'cpu_pins',
        label: 'Pin / Kontakt Sırası',
        voltage: fault === 'BENT_PINS' ? '0.00V' : '1.20V',
        resistance: fault === 'BENT_PINS' ? 'OPEN' : '0.3 Ω',
        healthy: fault !== 'BENT_PINS',
        probed: false,
        note: fault === 'BENT_PINS' ? 'Bir neçə pin əyilib, ehtiyatla düzəltmək lazımdır!' : 'Bütün pinlər düzdür.',
      },
      {
        railId: 'cpu_microcode',
        label: 'Mikrokod / BIOS Uyğunluq',
        voltage: fault === 'CORRUPT_BIOS' ? '2.40V' : '3.30V',
        resistance: '300 Ω',
        healthy: fault !== 'CORRUPT_BIOS',
        probed: false,
        note: fault === 'CORRUPT_BIOS' ? 'Mikrokod səhvi var, yenilənməlidir!' : 'Mikrokod təmizdir.',
      },
      {
        railId: 'cpu_temp',
        label: 'İstilik Sensoru (IHS)',
        voltage: fault === 'DRY_PASTE' ? '94°C' : '58°C',
        resistance: '45 Ω',
        healthy: fault !== 'DRY_PASTE',
        probed: false,
        note: fault === 'DRY_PASTE' ? 'Termopasta quruyub, prosessor qızır!' : 'Soyutma səmərəlidir.',
      },
    ];
  }

  if (cat === 'STORAGE') {
    return [
      {
        railId: 'st_power',
        label: 'Enerji Girişi (5V / 3.3V)',
        voltage: fault === 'BLOWN_CAPACITOR' ? '2.15V' : '5.02V',
        resistance: fault === 'BLOWN_CAPACITOR' ? '0.05 Ω' : '390 Ω',
        healthy: fault !== 'BLOWN_CAPACITOR',
        probed: false,
        note: fault === 'BLOWN_CAPACITOR' ? 'Diskin enerji kondensatoru sıradan çıxıb!' : 'Enerji girişi stabildir.',
      },
      {
        railId: 'st_smart',
        label: 'SMART Sağlamlıq',
        voltage: fault === 'BAD_SECTORS' ? '48%' : '97%',
        resistance: fault === 'BAD_SECTORS' ? '64 ERR' : '0 ERR',
        healthy: fault !== 'BAD_SECTORS',
        probed: false,
        note: fault === 'BAD_SECTORS' ? 'Zədəli sektorlar var, bloklanma tələb olunur!' : 'SMART göstəricisi əladır.',
      },
      {
        railId: 'st_sectors',
        label: 'Sektor Bütövlüyü',
        voltage: fault === 'BAD_SECTORS' ? '12 BAD' : 'OK',
        resistance: '110 Ω',
        healthy: fault !== 'BAD_SECTORS',
        probed: false,
        note: fault === 'BAD_SECTORS' ? '12 pis sektor tapıldı!' : 'Bütün sektorlar sağlamdır.',
      },
      {
        railId: 'st_fw',
        label: 'Kontroller Firmware',
        voltage: fault === 'CORRUPT_FIRMWARE' ? 'ERR' : '3.31V',
        resistance: '295 Ω',
        healthy: fault !== 'CORRUPT_FIRMWARE',
        probed: false,
        note: fault === 'CORRUPT_FIRMWARE' ? 'Firmware pozulub, pulsuz yeniləmək olar!' : 'Firmware aktualdır.',
      },
    ];
  }

  if (cat === 'PSU') {
    return [
      {
        railId: 'psu_12v',
        label: '12V Əsas Xətt',
        voltage: fault === 'UNSTABLE_RAIL' ? '10.6V' : fault === 'BLOWN_CAPACITOR' ? '9.8V' : '12.05V',
        resistance: fault === 'UNSTABLE_RAIL' ? '6 Ω' : '410 Ω',
        healthy: fault !== 'UNSTABLE_RAIL' && fault !== 'BLOWN_CAPACITOR',
        probed: false,
        note: fault === 'UNSTABLE_RAIL' ? '12V xətti yük altında kəskin düşür!' : fault === 'BLOWN_CAPACITOR' ? 'Əsas kondensator şişib!' : '12V xətti sabitdir.',
      },
      {
        railId: 'psu_5v',
        label: '5V Periferiya Xətti',
        voltage: fault === 'UNSTABLE_RAIL' ? '4.45V' : '5.01V',
        resistance: '950 Ω',
        healthy: fault !== 'UNSTABLE_RAIL',
        probed: false,
        note: fault === 'UNSTABLE_RAIL' ? '5V xəttində dalğalanma var!' : '5V xətti normadadır.',
      },
      {
        railId: 'psu_3v',
        label: '3.3V Sistem Xətti',
        voltage: '3.31V',
        resistance: '620 Ω',
        healthy: true,
        probed: false,
        note: '3.3V xətti normadadır.',
      },
      {
        railId: 'psu_cap',
        label: 'Ana Kondensator',
        voltage: fault === 'BLOWN_CAPACITOR' ? '260V↓' : '395V',
        resistance: fault === 'BLOWN_CAPACITOR' ? '0.06 Ω' : '1.4 kΩ',
        healthy: fault !== 'BLOWN_CAPACITOR',
        probed: false,
        note: fault === 'BLOWN_CAPACITOR' ? 'Filtr kondensatoru partlayıb!' : 'Kondensator sağlamdır.',
      },
      {
        railId: 'psu_fan',
        label: 'Soyutma Fanı',
        voltage: fault === 'DEAD_FAN' ? '0 RPM' : '1150 RPM',
        resistance: '24 Ω',
        healthy: fault !== 'DEAD_FAN',
        probed: false,
        note: fault === 'DEAD_FAN' ? 'PSU fanı dönmür, yağlanmalı/bərpa olunmalıdır!' : 'Fan səssiz dönür.',
      },
    ];
  }

  if (cat === 'CASE_COOLER') {
    return [
      {
        railId: 'case_panel',
        label: 'Ön Panel Düyməsi',
        voltage: fault === 'BROKEN_PANEL' ? '0.00V' : '3.30V',
        resistance: fault === 'BROKEN_PANEL' ? 'OPEN' : '0.8 Ω',
        healthy: fault !== 'BROKEN_PANEL',
        probed: false,
        note: fault === 'BROKEN_PANEL' ? 'Power düyməsi və USB naqili qopub!' : 'Düymələr və USB portlar işləyir.',
      },
      {
        railId: 'case_filter',
        label: 'Toz Filtri',
        voltage: fault === 'DUSTY_FILTER' ? '89% DOLU' : '6% DOLU',
        resistance: 'AXIŞ',
        healthy: fault !== 'DUSTY_FILTER',
        probed: false,
        note: fault === 'DUSTY_FILTER' ? 'Toz filtri tıxanıb, hava keçmir!' : 'Filtr təmizdir.',
      },
      {
        railId: 'case_fan',
        label: 'Fan Dövriyyəsi',
        voltage: fault === 'DEAD_FAN' ? '0 RPM' : '1320 RPM',
        resistance: '18 Ω',
        healthy: fault !== 'DEAD_FAN',
        probed: false,
        note: fault === 'DEAD_FAN' ? 'Korpus fanı dayanıb!' : 'Fanlar güclü və səssizdir.',
      },
    ];
  }

  // GPU & MOTHERBOARD keep standard 5 multimeter rails
  return [
    {
      railId: '12v',
      label: '12V Əsas Giriş',
      voltage: fault === 'BLOWN_CAPACITOR' ? '10.8V' : '12.04V',
      resistance: fault === 'BLOWN_CAPACITOR' ? '0.04 Ω' : '420 Ω',
      healthy: fault !== 'BLOWN_CAPACITOR',
      probed: false,
      note:
        fault === 'BLOWN_CAPACITOR'
          ? 'Qısa qapanma aşkarlandı! Filtr kondensatoru partlayıb.'
          : '12V xətti stabildir.',
    },
    {
      railId: '5v',
      label: '5V Standby',
      voltage: '5.01V',
      resistance: '1.2 kΩ',
      healthy: true,
      probed: false,
      note: 'Gözləmə xətti normadadır.',
    },
    {
      railId: 'vcore',
      label: 'Vcore / VRM Fazaları',
      voltage: fault === 'BURNT_VRM' ? '0.18V' : '1.08V',
      resistance: fault === 'BURNT_VRM' ? '0.02 Ω' : '8.4 Ω',
      healthy: fault !== 'BURNT_VRM',
      probed: false,
      note:
        fault === 'BURNT_VRM'
          ? 'Kritik qısa qapanma! VRM MOSFET yanmış vəziyyətdədir.'
          : 'VRM fazaları təmizdir.',
    },
    {
      railId: 'vram',
      label: 'VRAM / Yaddaş Xətti',
      voltage: fault === 'DEGRADED_VRAM' ? '1.19V' : '1.35V',
      resistance: fault === 'DEGRADED_VRAM' ? '18 Ω' : '64 Ω',
      healthy: fault !== 'DEGRADED_VRAM',
      probed: false,
      note:
        fault === 'DEGRADED_VRAM'
          ? 'Gərginlik dalğalanır. Yük altında artefakt ehtimalı yüksəkdir.'
          : 'Yaddaş xətti normadadır.',
    },
    {
      railId: 'pcie',
      label: 'BIOS / Data Xətti',
      voltage: fault === 'CORRUPT_BIOS' ? '2.45V' : '3.31V',
      resistance: '310 Ω',
      healthy: fault !== 'CORRUPT_BIOS',
      probed: false,
      note:
        fault === 'CORRUPT_BIOS'
          ? 'BIOS çipində oxuma səhvi var. Orijinal BIOS yazılmalıdır.'
          : 'Data və PCIe siqnal xətti təmizdir.',
    },
  ];
}

export function ensureDiagnosticState(item: HardwareItem): void {
  const cat = getSpec(item.specId).category;
  item.fault = normalizeFaultForCategory(item.fault, cat);
  if (!item.unscrewedScrews || item.unscrewedScrews.length !== 4) {
    item.unscrewedScrews = [false, false, false, false];
  }
  const probedByRail = new Map<string, boolean>();
  if (item.readings && item.readings.length > 0) {
    for (const r of item.readings) {
      if (r.probed) probedByRail.set(r.railId, true);
    }
  }
  const fresh = createMultimeterReadings(item);
  for (const r of fresh) {
    if (probedByRail.get(r.railId)) {
      r.probed = true;
    }
  }
  item.readings = fresh;
}

function syncAfterRepair(item: HardwareItem): void {
  ensureDiagnosticState(item);
  if (item.stressTested && item.fault === 'NONE') {
    item.stressPostPassed = true;
    item.stressArtifacts = 0;
    item.stressTempPeak = Math.min(item.stressTempPeak ?? 65, 66);
  }
}

export function getDisplaySpecName(item: HardwareItem): string {
  return getSpec(item.disguisedAsSpecId ?? item.specId).name;
}

export function unscrewCorner(item: HardwareItem, screwIndex: number): boolean {
  ensureDiagnosticState(item);
  if (screwIndex < 0 || screwIndex > 3) return false;
  item.unscrewedScrews![screwIndex] = true;
  const allOpen = item.unscrewedScrews!.every(Boolean);
  if (allOpen) {
    item.dieInspected = true;
  }
  return allOpen;
}

export interface DieInspectionResult {
  reportedModel: string;
  reportedDieCode: string;
  actualModel: string;
  actualDieCode: string;
  isFake: boolean;
  pasteDry: boolean;
  summary: string;
}

export function inspectSiliconDie(item: HardwareItem): DieInspectionResult {
  ensureDiagnosticState(item);
  item.unscrewedScrews = [true, true, true, true];
  item.dieInspected = true;

  const actual = getSpec(item.specId);
  const reported = getSpec(item.disguisedAsSpecId ?? item.specId);
  const isFake = Boolean(item.disguisedAsSpecId && item.disguisedAsSpecId !== item.specId);
  const pasteDry = item.fault === 'DRY_PASTE';

  let summary = 'Kristal kodu elan edilən modellə tam uyğundur.';
  if (isFake) {
    summary = `DƏLƏDUZLUQ AŞKARLANDI: BIOS özünü "${reported.name}" kimi göstərir, amma çipin üzərində "${actual.siliconDieCode}" (${actual.name}) həkk olunub!`;
  } else if (pasteDry) {
    summary = 'Kristal orijinaldır, lakin termopasta tamamilə quruyub və çatlayıb.';
  }

  return {
    reportedModel: reported.name,
    reportedDieCode: reported.siliconDieCode ?? 'N/A',
    actualModel: actual.name,
    actualDieCode: actual.siliconDieCode ?? 'N/A',
    isFake,
    pasteDry,
    summary,
  };
}

export function probeRail(item: HardwareItem, railId: string): MultimeterReading | null {
  ensureDiagnosticState(item);
  const reading = item.readings!.find((r) => r.railId === railId);
  if (!reading) return null;
  reading.probed = true;
  if (item.readings!.some((r) => r.probed)) {
    item.railsProbed = true;
  }
  return reading;
}

export interface StressTestResult {
  postPassed: boolean;
  peakTempC: number;
  artifacts: number;
  clockRatio: number;
  faultDetected: FaultType;
  seriesTemps: number[];
  summary: string;
}

export function runStressTest(item: HardwareItem): StressTestResult {
  ensureDiagnosticState(item);
  const fault = item.fault;
  let postPassed = true;
  let peakTempC = 64 + Math.round((100 - item.condition) * 0.12);
  let artifacts = 0;
  let clockRatio = 1.0;
  let summary = 'POST keçdi. İstilik və tezlik stabildir.';

  if (fault === 'BLOWN_CAPACITOR' || fault === 'BURNT_VRM' || fault === 'UNSTABLE_RAIL') {
    postPassed = false;
    peakTempC = 28;
    clockRatio = 0;
    summary = 'Test uğursuz: enerji xəttində problem var.';
  } else if (fault === 'CORRUPT_BIOS' || fault === 'CORRUPT_SPD' || fault === 'CORRUPT_FIRMWARE') {
    postPassed = false;
    peakTempC = 44;
    clockRatio = 0.25;
    summary = 'Proqram / firmware xətası: detal düzgün açılmır.';
  } else if (fault === 'BENT_PINS' || fault === 'OXIDIZED_CONTACTS' || fault === 'BROKEN_PANEL') {
    postPassed = false;
    peakTempC = 32;
    clockRatio = 0;
    summary = 'Fiziki əlaqə xətası: pin, kontakt və ya düymə düzəldilməlidir.';
  } else if (fault === 'DRY_PASTE' || fault === 'DEAD_FAN' || fault === 'DUSTY_FILTER') {
    peakTempC = fault === 'DRY_PASTE' ? 96 : 91;
    clockRatio = 0.68;
    summary = 'İstilik yüksəkdir! Soyutma / termopasta / toz filtri yoxlanmalıdır.';
  } else if (fault === 'DEGRADED_VRAM' || fault === 'BAD_RAM_CELL' || fault === 'BAD_SECTORS') {
    peakTempC = 76;
    artifacts = fault === 'DEGRADED_VRAM' ? 18 : 12;
    clockRatio = 0.82;
    summary = fault === 'BAD_RAM_CELL'
      ? 'MemTest zamanı 12 yaddaş xətası tapıldı!'
      : fault === 'BAD_SECTORS'
        ? 'Disk skanında 12 zədəli sektor tapıldı!'
        : '74°C-dən sonra ekranda 18 VRAM artefaktı qeydə alındı.';
  } else if (fault === 'FAKE_SILICON_DIE') {
    peakTempC = 73;
    clockRatio = 0.42;
    summary = 'Şübhəli performans: elan edilən modelə görə nəticə 58% aşağıdır. Soyuducunu açıb çipi yoxlayın!';
  }

  const seriesTemps: number[] = [];
  const start = 36;
  for (let i = 0; i < 12; i++) {
    const t = i / 11;
    if (!postPassed) {
      seriesTemps.push(start + Math.round(Math.sin(t * 2) * 3));
    } else {
      seriesTemps.push(Math.round(start + (peakTempC - start) * Math.pow(t, 0.7)));
    }
  }

  item.stressTested = true;
  item.stressTempPeak = peakTempC;
  item.stressArtifacts = artifacts;
  item.stressPostPassed = postPassed;
  item.isTested = true;

  return {
    postPassed,
    peakTempC,
    artifacts,
    clockRatio,
    faultDetected: fault,
    seriesTemps,
    summary,
  };
}

export function getDiscoveredFaults(item: HardwareItem): FaultType[] {
  const found: FaultType[] = [];
  if (item.fault === 'NONE') return found;
  const anyProbedFault = item.readings?.some((r) => r.probed && !r.healthy);
  if (item.fault === 'FAKE_SILICON_DIE' && item.dieInspected) {
    found.push('FAKE_SILICON_DIE');
  }
  if (item.fault === 'DRY_PASTE' && (item.dieInspected || item.stressTested || anyProbedFault)) {
    found.push('DRY_PASTE');
  }
  if (item.fault === 'BLOWN_CAPACITOR' && (anyProbedFault || item.readings?.some((r) => (r.railId === '12v' || r.railId === 'st_power' || r.railId === 'psu_cap') && r.probed))) {
    found.push('BLOWN_CAPACITOR');
  }
  if (item.fault === 'BURNT_VRM' && item.readings?.some((r) => r.railId === 'vcore' && r.probed)) {
    found.push('BURNT_VRM');
  }
  if (item.fault === 'DEGRADED_VRAM' && (item.stressTested || item.readings?.some((r) => r.railId === 'vram' && r.probed))) {
    found.push('DEGRADED_VRAM');
  }
  if (item.fault === 'CORRUPT_BIOS' && (item.stressTested || item.readings?.some((r) => (r.railId === 'pcie' || r.railId === 'cpu_microcode') && r.probed))) {
    found.push('CORRUPT_BIOS');
  }
  // New category-specific faults discovered via inspect, probe, or test
  const newCategoryFaults: FaultType[] = [
    'BENT_PINS',
    'OXIDIZED_CONTACTS',
    'BAD_RAM_CELL',
    'CORRUPT_SPD',
    'BAD_SECTORS',
    'CORRUPT_FIRMWARE',
    'UNSTABLE_RAIL',
    'DEAD_FAN',
    'DUSTY_FILTER',
    'BROKEN_PANEL',
  ];
  if (newCategoryFaults.includes(item.fault) && (item.dieInspected || item.stressTested || anyProbedFault)) {
    found.push(item.fault);
  }
  return found;
}

export interface RepairResult {
  ok: boolean;
  message: string;
}

export function applyRepair(
  item: HardwareItem,
  action: RepairAction,
  supplies: WorkshopSupplies
): RepairResult {
  if (action === 'REPASTE') {
    if (supplies.thermalPaste <= 0) {
      return { ok: false, message: 'Termopasta bitib. Topdan Anbardan al.' };
    }
    supplies.thermalPaste -= 1;
    if (item.fault === 'DRY_PASTE') {
      item.fault = 'NONE';
      item.condition = Math.min(98, item.condition + 24);
      item.stressTempPeak = 65;
      syncAfterRepair(item);
      return { ok: true, message: 'Termopasta yeniləndi. İstilik 65°C səviyyəsinə düşdü.' };
    }
    item.condition = Math.min(100, item.condition + 5);
    return { ok: true, message: 'Termopasta yeniləndi.' };
  }

  if (action === 'SOLDER_CAP') {
    if (item.fault !== 'BLOWN_CAPACITOR') {
      return { ok: false, message: 'Bu detalda kondensator nasazlığı yoxdur.' };
    }
    if (supplies.capacitors <= 0) {
      return { ok: false, message: 'Kondensator ehtiyatı bitib.' };
    }
    supplies.capacitors -= 1;
    item.fault = 'NONE';
    item.condition = Math.min(96, item.condition + 32);
    syncAfterRepair(item);
    return { ok: true, message: 'Yeni kondensator lehimləndi. 12V xətti sağlamdır.' };
  }

  if (action === 'SOLDER_VRM') {
    if (item.fault !== 'BURNT_VRM') {
      return { ok: false, message: 'VRM fazaları zatən sağlamdır.' };
    }
    if (supplies.mosfets <= 0) {
      return { ok: false, message: 'VRM MOSFET ehtiyatı bitib.' };
    }
    supplies.mosfets -= 1;
    item.fault = 'NONE';
    item.condition = Math.min(95, item.condition + 38);
    syncAfterRepair(item);
    return { ok: true, message: 'Yanmış MOSFET dəyişdirildi. VRM xətti bərpa olundu.' };
  }

  if (action === 'REPAIR_VRAM') {
    if (item.fault !== 'DEGRADED_VRAM') {
      return { ok: false, message: 'Bu detalda VRAM nasazlığı yoxdur.' };
    }
    if (supplies.mosfets <= 0) {
      return { ok: false, message: 'VRAM bərpası üçün MOSFET/lehim ehtiyatı bitib.' };
    }
    supplies.mosfets -= 1;
    item.fault = 'NONE';
    item.condition = Math.min(94, item.condition + 30);
    syncAfterRepair(item);
    return { ok: true, message: 'Yorğun VRAM çipləri bərpa olundu. Artefakt yoxdur.' };
  }

  if (action === 'FLASH_BIOS') {
    if (item.fault === 'CORRUPT_BIOS') {
      item.fault = 'NONE';
      item.condition = Math.min(95, item.condition + 28);
      syncAfterRepair(item);
      return { ok: true, message: 'Orijinal zavod BIOS-u uğurla yazıldı.' };
    }
    if (item.fault === 'FAKE_SILICON_DIE') {
      const trueSpec = getSpec(item.specId);
      item.disguisedAsSpecId = undefined;
      item.fault = 'NONE';
      item.condition = Math.min(90, Math.max(70, item.condition));
      item.isTested = true;
      item.dieInspected = true;
      syncAfterRepair(item);
      return {
        ok: true,
        message: `Əsl BIOS yazıldı. Detal artıq "${trueSpec.name}" kimi hazırdır.`,
      };
    }
    return { ok: false, message: 'BIOS faylı zədəli deyil.' };
  }

  if (action === 'REVEAL_TRUE_BIOS') {
    if (item.fault === 'FAKE_SILICON_DIE') {
      const trueSpec = getSpec(item.specId);
      item.disguisedAsSpecId = undefined;
      item.fault = 'NONE';
      item.condition = Math.min(90, Math.max(70, item.condition));
      item.isTested = true;
      item.dieInspected = true;
      syncAfterRepair(item);
      return {
        ok: true,
        message: `Düzgün BIOS yazıldı. Detal artıq dürüst olaraq "${trueSpec.name}" kimi satıla bilər.`,
      };
    }
    return { ok: false, message: 'Bu detalda saxta BIOS yoxdur.' };
  }

  if (action === 'FIX_PINS') {
    if (item.fault !== 'BENT_PINS') return { ok: false, message: 'Bu detalda əyilmiş pin yoxdur.' };
    item.fault = 'NONE';
    item.condition = Math.min(96, item.condition + 30);
    syncAfterRepair(item);
    return { ok: true, message: 'Prosessor pinləri səliqə ilə düzəldildi!' };
  }
  if (action === 'CLEAN_CONTACTS') {
    if (item.fault !== 'OXIDIZED_CONTACTS') return { ok: false, message: 'Kontaktlar zatən təmizdir.' };
    item.fault = 'NONE';
    item.condition = Math.min(98, item.condition + 28);
    syncAfterRepair(item);
    return { ok: true, message: 'RAM kontaktları parıldadıldı, sistemə hazırdır!' };
  }
  if (action === 'REPAIR_RAM_CELL') {
    if (item.fault !== 'BAD_RAM_CELL') return { ok: false, message: 'Yaddaş bloklarında nasazlıq yoxdur.' };
    if (supplies.mosfets <= 0) return { ok: false, message: 'RAM çipi dəyişimi üçün MOSFET ehtiyatı bitib.' };
    supplies.mosfets -= 1;
    item.fault = 'NONE';
    item.condition = Math.min(95, item.condition + 34);
    syncAfterRepair(item);
    return { ok: true, message: 'Zədəli yaddaş çipi dəyişdirildi, MemTest təmizdir!' };
  }
  if (action === 'FLASH_SPD') {
    if (item.fault !== 'CORRUPT_SPD') return { ok: false, message: 'SPD profili sağlamdır.' };
    item.fault = 'NONE';
    item.condition = Math.min(97, item.condition + 28);
    syncAfterRepair(item);
    return { ok: true, message: 'Orijinal SPD / XMP profili pulsuz yazıldı!' };
  }
  if (action === 'REPAIR_SECTORS') {
    if (item.fault !== 'BAD_SECTORS') return { ok: false, message: 'Diskdə zədəli sektor yoxdur.' };
    item.fault = 'NONE';
    item.condition = Math.min(94, item.condition + 26);
    syncAfterRepair(item);
    return { ok: true, message: 'Pis sektorlar təcrid olundu, SMART təmizdir!' };
  }
  if (action === 'FLASH_FIRMWARE') {
    if (item.fault !== 'CORRUPT_FIRMWARE') return { ok: false, message: 'Disk firmware-i aktualdır.' };
    item.fault = 'NONE';
    item.condition = Math.min(96, item.condition + 28);
    syncAfterRepair(item);
    return { ok: true, message: 'Disk firmware-i pulsuz yeniləndi!' };
  }
  if (action === 'STABILIZE_RAIL') {
    if (item.fault !== 'UNSTABLE_RAIL') return { ok: false, message: 'Gərginlik xətti sabitdir.' };
    if (supplies.mosfets <= 0) return { ok: false, message: 'Stabilizator üçün MOSFET ehtiyatı bitib.' };
    supplies.mosfets -= 1;
    item.fault = 'NONE';
    item.condition = Math.min(95, item.condition + 34);
    syncAfterRepair(item);
    return { ok: true, message: '12V / 5V gərginlik xətti stabilləşdirildi!' };
  }
  if (action === 'REPAIR_FAN') {
    if (item.fault !== 'DEAD_FAN') return { ok: false, message: 'Fan zatən normal dönür.' };
    item.fault = 'NONE';
    item.condition = Math.min(97, item.condition + 28);
    syncAfterRepair(item);
    return { ok: true, message: 'Fan yağlandı və səssiz işləyir!' };
  }
  if (action === 'CLEAN_DUST') {
    if (item.fault !== 'DUSTY_FILTER') return { ok: false, message: 'Toz filtri təmizdir.' };
    item.fault = 'NONE';
    item.condition = Math.min(98, item.condition + 25);
    syncAfterRepair(item);
    return { ok: true, message: 'Toz filtri təmizləndi, hava axını əladır!' };
  }
  if (action === 'REPAIR_PANEL') {
    if (item.fault !== 'BROKEN_PANEL') return { ok: false, message: 'Ön panel düymələri sağlamdır.' };
    if (supplies.capacitors <= 0) return { ok: false, message: 'Panel təmiri üçün kondensator/detal ehtiyatı bitib.' };
    supplies.capacitors -= 1;
    item.fault = 'NONE';
    item.condition = Math.min(96, item.condition + 30);
    syncAfterRepair(item);
    return { ok: true, message: 'Ön panel düyməsi və USB naqili bərpa olundu!' };
  }

  return { ok: false, message: 'Naməlum əməliyyat.' };
}

export function estimateItemMarketValue(
  item: HardwareItem,
  multipliers: Record<string, number>,
  trustActualSpec = true
): number {
  const specId = trustActualSpec ? item.specId : item.disguisedAsSpecId ?? item.specId;
  const spec = getSpec(specId);
  const mult = multipliers[spec.category] ?? 1.0;
  let val = spec.basePrice * mult;
  val *= item.isUsed ? 0.86 : 1.08;
  val *= 0.55 + (item.condition / 100) * 0.5;
  if (trustActualSpec && item.fault !== 'NONE') {
    if (item.fault === 'BURNT_VRM' || item.fault === 'UNSTABLE_RAIL') val *= 0.25;
    else if (item.fault === 'BLOWN_CAPACITOR' || item.fault === 'BAD_RAM_CELL') val *= 0.38;
    else if (item.fault === 'CORRUPT_BIOS' || item.fault === 'CORRUPT_SPD' || item.fault === 'CORRUPT_FIRMWARE') val *= 0.55;
    else if (item.fault === 'DRY_PASTE' || item.fault === 'DUSTY_FILTER' || item.fault === 'OXIDIZED_CONTACTS') val *= 0.82;
    else if (item.fault === 'DEGRADED_VRAM' || item.fault === 'BAD_SECTORS') val *= 0.35;
    else if (item.fault === 'BENT_PINS' || item.fault === 'BROKEN_PANEL' || item.fault === 'DEAD_FAN') val *= 0.52;
    else if (item.fault === 'FAKE_SILICON_DIE') val *= 0.9;
  }
  return Math.max(15, Math.round(val));
}
