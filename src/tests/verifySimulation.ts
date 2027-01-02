import assert from 'node:assert/strict';
import { HARDWARE_CATALOG, getPartTierInfo, getSpec } from '../data/hardwareCatalog';
import {
  MAP_COLS,
  MAP_ROWS,
  MAP_ZONES,
  MAX_BRANCHES_PER_ACCOUNT,
  TOTAL_PLOTS_COUNT,
  buildNeighborhoodMap,
  createInitialPlots,
} from '../data/neighborhoodMap';
import { PLAYER_SKINS, SHOP_THEMES, isWinterGiftActive } from '../data/cosmeticsCatalog';
import {
  RTX_5090_EVENT_END_MS,
  RTX_5090_FIXED_PRICE,
  RTX_5090_SKIN_ID,
  RTX_5090_SPEC_ID,
  RTX_5090_THEME_ID,
  computeSeasonResetCashReward,
  computeSeasonResetTarget,
  getDailyShopOffers,
} from '../data/eventConfig';
import { getEffectivePartPrice } from '../data/hardwareCatalog';
import {
  CATEGORY_FAULTS,
  applyRepair,
  ensureDiagnosticState,
  getDiscoveredFaults,
  inspectSiliconDie,
  probeRail,
  runStressTest,
} from '../systems/DiagnosticsSystem';
import { buildAssembledPC, planOrderBuild, resolveBuildWithInventory, validatePcBuild } from '../systems/PcBuilderSystem';
import {
  computeSharedWorldTime,
  defaultMarketMultipliers,
  generateDailyAuctionLot,
  generateNewWholesaleItem,
  rollDailyNews,
} from '../systems/EconomySystem';
import { ORDER_TEMPLATES_AZ } from '../data/dialogues';
import { GAME_VERSION, LATEST_RELEASE, RELEASE_HISTORY } from '../data/releaseNotes';
import { censorProfanity, censorProfanityHtml, containsProfanity } from '../systems/ProfanityFilter';
import { getOfferAcceptanceChance, spawnCustomerForPlot } from '../systems/CustomerAISystem';
import {
  getEffectiveMaxShelves,
  getFloorUpgradeStatus,
  getNewBranchUnlockStatus,
  getStaffHireCost,
  getStaffMaxForPlot,
} from '../systems/ShopProgressionSystem';
import { HardwareItem, PcPartsMap, PlayerState } from '../types/models';

console.log('--- Silikon Məhəlləsi Simulyasiya Testləri Başlayır ---');

// 1. Catalog integrity check
assert.ok(HARDWARE_CATALOG.length >= 45, `Kataloqda az detal var: ${HARDWARE_CATALOG.length}`);
const gpuWithDie = HARDWARE_CATALOG.filter((s) => s.category === 'GPU' && s.siliconDieCode);
assert.ok(gpuWithDie.length >= 8, 'GPU modellərində siliconDieCode olmalıdır');
console.log(`[OK] Kataloq yoxlanıldı: ${HARDWARE_CATALOG.length} detal`);

// 2. Fake BIOS-flashed GPU detection
const fakeGpu: HardwareItem = {
  uid: 'test-fake-1',
  specId: 'gpu-rx-580',
  disguisedAsSpecId: 'gpu-rtx-4070',
  condition: 74,
  isUsed: true,
  isTested: false,
  dieInspected: false,
  railsProbed: false,
  stressTested: false,
  fault: 'FAKE_SILICON_DIE',
  undocumented: false,
  costBasis: 160,
};
assert.equal(getDiscoveredFaults(fakeGpu).length, 0, 'Soyuducu açılmadan saxta çip aşkarlanmamalıdır');
const dieRes = inspectSiliconDie(fakeGpu);
assert.equal(dieRes.isFake, true, 'Soyuducu açılanda saxta çip aşkarlanmalıdır');
assert.equal(dieRes.actualDieCode, 'ELLESMERE-2304');
assert.equal(dieRes.reportedDieCode, 'AD104-250');
assert.ok(getDiscoveredFaults(fakeGpu).includes('FAKE_SILICON_DIE'));
console.log('[OK] Saxta BIOS GPU aşkarlanması təsdiqləndi');

// 3. Multimeter short detection & soldering repair
const brokenCapGpu: HardwareItem = {
  uid: 'test-cap-1',
  specId: 'gpu-rtx-2060',
  condition: 48,
  isUsed: true,
  isTested: false,
  dieInspected: false,
  railsProbed: false,
  stressTested: false,
  fault: 'BLOWN_CAPACITOR',
  undocumented: false,
  costBasis: 95,
};
const r12 = probeRail(brokenCapGpu, '12v');
assert.ok(r12 && !r12.healthy && r12.resistance.includes('0.04'), '12V qısa qapanması ölçülməlidir');
const failStress = runStressTest(brokenCapGpu);
assert.equal(failStress.postPassed, false, 'Qısa qapanmalı kart POST keçməməlidir');
const supplies = { thermalPaste: 2, capacitors: 2, mosfets: 1 };
const repRes = applyRepair(brokenCapGpu, 'SOLDER_CAP', supplies);
assert.equal(repRes.ok, true, 'Kondensator lehimlənməlidir');
assert.equal(brokenCapGpu.fault, 'NONE');
const passStress = runStressTest(brokenCapGpu);
assert.equal(passStress.postPassed, true, 'Təmirdən sonra POST keçməlidir');
console.log('[OK] Multimetr ölçümü, POST uğursuzluğu və lehim təmiri təsdiqləndi');

// 4. PC Builder compatibility & delayed angry return risk
const badBuild: PcPartsMap = {
  CPU: generateNewWholesaleItem('cpu-r5-5600', 225), // AM4
  MOTHERBOARD: generateNewWholesaleItem('mb-z790-d5', 440), // LGA1700 + DDR5
  RAM: generateNewWholesaleItem('ram-16-d4-3200', 62), // DDR4
  GPU: generateNewWholesaleItem('gpu-rtx-4090', 2950), // 336mm + 450W
  STORAGE: generateNewWholesaleItem('st-nvme-1tb', 135),
  PSU: generateNewWholesaleItem('psu-400-noname', 30), // 400W NoName
  CASE_COOLER: generateNewWholesaleItem('cc-office-matx', 62), // max 250mm, mATX
};
const badReport = validatePcBuild(badBuild);
assert.equal(badReport.compatible, false, 'Uyğunsuz PC rədd edilməlidir');
assert.ok(badReport.hardErrors.length >= 4, `Ən azı 4 əngəl olmalıdır, tapıldı: ${badReport.hardErrors.length}`);
assert.ok(badReport.stabilityRisk >= 0.8, '400W NoName blok yüksək risk yaratmalıdır');
console.log(`[OK] Uyğunsuz PC bloklandı (${badReport.hardErrors.length} fiziki xəta, risk ${badReport.stabilityRisk})`);

const goodBuild: PcPartsMap = {
  CPU: generateNewWholesaleItem('cpu-r5-5600', 225),
  MOTHERBOARD: generateNewWholesaleItem('mb-b550-tomahawk', 235),
  RAM: generateNewWholesaleItem('ram-16-d4-3200', 62),
  GPU: generateNewWholesaleItem('gpu-rx-6600', 312),
  STORAGE: generateNewWholesaleItem('st-nvme-500', 68),
  PSU: generateNewWholesaleItem('psu-550-bronze', 80),
  CASE_COOLER: generateNewWholesaleItem('cc-air-atx', 135),
};
const goodReport = validatePcBuild(goodBuild);
assert.equal(goodReport.compatible, true, 'Düzgün PC uyğun olmalıdır');
assert.ok(goodReport.benchmarkScore >= 60);
const pc = buildAssembledPC('Test Oyun PC', goodBuild, goodReport);
assert.equal(pc.stabilityRisk, 0, 'Sağlam sistemin riski 0 olmalıdır');
console.log(`[OK] Sağlam PC yığıldı: ${pc.benchmarkScore} xal, ${pc.estFps1080p} FPS, ${pc.totalWatts}W`);

// 5. Plots, Auction & Bargaining leverage
assert.equal(MAP_COLS, 108, 'Xəritə eni 108 olmalıdır');
assert.equal(MAP_ROWS, 58, 'Xəritə hündürlüyü 58 olmalıdır');
const plots = createInitialPlots('p1', 'Fazil');
assert.equal(plots.length, TOTAL_PLOTS_COUNT, '45 obyekt olmalıdır');
assert.equal(TOTAL_PLOTS_COUNT, 45, 'TOTAL_PLOTS_COUNT 45 olmalıdır');
assert.equal(MAX_BRANCHES_PER_ACCOUNT, 5, 'Bir hesabla max 5 filial olmalıdır');
assert.equal(plots.filter((p) => p.isPlayerOwned).length, 1);
assert.equal(plots.filter((p) => p.isRivalBot).length, 0, 'Bütün bot dükanları bağlı olmalıdır');
assert.equal(plots.filter((p) => !p.ownerId).length, 44, 'Starterdən başqa bütün obyektlər satılıq/boş olmalıdır');

// Verify zone positions on the expanded map
const wsZone = MAP_ZONES.find((z) => z.id === 'WHOLESALE')!;
const parkZone = MAP_ZONES.find((z) => z.id === 'PARK')!;
const alleyZone = MAP_ZONES.find((z) => z.id === 'BACK_ALLEY')!;
assert.equal(wsZone.x, 14, 'Topdan Anbar Bankın sağında yerləşməlidir');
assert.equal(wsZone.y, 43);
assert.equal(parkZone.x, 58, 'Park yeni xəritədə sağ tərəfdə olmalıdır');
assert.equal(parkZone.y, 29);
assert.equal(alleyZone.x, 34, 'Arxa Küçə yeni xəritədə cənub-mərkəzdə olmalıdır');
assert.equal(alleyZone.y, 50);

const rectsOverlap = (
  a: { x: number; y: number; w: number; h: number },
  b: { x: number; y: number; w: number; h: number }
) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

for (const p of plots) {
  assert.equal(p.w, 8, `Obyekt #${p.plotId} eni 8 olmalıdır`);
  assert.equal(p.h, 6, `Obyekt #${p.plotId} hündürlüyü 6 olmalıdır`);
  assert.ok(p.x >= 0 && p.x + p.w <= MAP_COLS && p.y >= 0 && p.y + p.h <= MAP_ROWS, `Obyekt #${p.plotId} xəritə daxilində olmalıdır`);
}

for (let i = 0; i < plots.length; i++) {
  for (let j = i + 1; j < plots.length; j++) {
    assert.equal(
      rectsOverlap(plots[i], plots[j]),
      false,
      `Obyekt #${plots[i].plotId} və #${plots[j].plotId} üst-üstə düşür`
    );
  }
}

for (const zoneId of ['WHOLESALE', 'BACK_ALLEY', 'PARK'] as const) {
  const zone = MAP_ZONES.find((z) => z.id === zoneId)!;
  for (const p of plots) {
    assert.equal(
      rectsOverlap(p, zone),
      false,
      `Obyekt #${p.plotId} ${zoneId} zonası ilə üst-üstə düşür`
    );
  }
}

const mapData = buildNeighborhoodMap(plots);
const solidPropKinds = new Set(['TREE', 'VAN', 'CRATE', 'FOUNTAIN', 'AQUAPARK', 'TRUCK']);
for (const prop of mapData.props) {
  if (!solidPropKinds.has(prop.kind)) continue;
  const pw =
    prop.kind === 'TRUCK' || prop.kind === 'AQUAPARK'
      ? 4
      : prop.kind === 'VAN' || prop.kind === 'FOUNTAIN'
        ? 2
        : 1;
  const ph = prop.kind === 'TRUCK' ? 2 : prop.kind === 'AQUAPARK' ? 6 : 1;
  for (const p of plots) {
    assert.equal(
      rectsOverlap({ x: prop.tx, y: prop.ty, w: pw, h: ph }, p),
      false,
      `Prop ${prop.kind} (${prop.tx},${prop.ty}) Obyekt #${p.plotId} içindədir`
    );
  }
}

for (const p of plots) {
  assert.equal(mapData.solid[p.doorTileY][p.doorTileX], false, `Obyekt #${p.plotId} qapısı bağlıdır`);
  const doorAtBottom = p.doorTileY === p.y + p.h - 1;
  const entryY = p.doorTileY + (doorAtBottom ? 1 : -1);
  assert.equal(mapData.solid[entryY][p.doorTileX], false, `Obyekt #${p.plotId} giriş önü bağlıdır`);
}

assert.ok(SHOP_THEMES.some((t) => t.id === 'volcanic_forge' && t.price === 1400000), '1.4M Vulkan Ocağı olmalıdır');
assert.ok(SHOP_THEMES.some((t) => t.id === 'dune_oasis' && t.price === 2150000), '2.15M Səhra Qalası olmalıdır');
assert.ok(SHOP_THEMES.some((t) => t.id === 'solar_marble' && t.price === 3000000), '3M Ağ Mərmər Saray olmalıdır');
assert.ok(SHOP_THEMES.some((t) => t.id === 'carbon_apex' && t.price === 4500000), '4.5M Karbon F1 Fləqman olmalıdır');
assert.ok(SHOP_THEMES.some((t) => t.id === 'winter_frost_hq' && t.price === 0 && t.exclusive === 'WINTER'), 'Pulsuz Qış filial görünüşü olmalıdır');
assert.ok(PLAYER_SKINS.some((s) => s.id === 'magma_forger' && s.price === 1400000), '1.4M Vulkan Ustası olmalıdır');
assert.ok(PLAYER_SKINS.some((s) => s.id === 'desert_sheikh' && s.price === 2150000), '2.15M Səhra Hakimi olmalıdır');
assert.ok(PLAYER_SKINS.some((s) => s.id === 'gilded_emperor' && s.price === 3000000), '3M Mərmər İmperator olmalıdır');
assert.ok(PLAYER_SKINS.some((s) => s.id === 'apex_racer' && s.price === 4500000), '4.5M Karbon Pilot olmalıdır');
assert.ok(PLAYER_SKINS.some((s) => s.id === RTX_5090_SKIN_ID && s.exclusive === 'NVIDIA_5090' && s.pairThemeId === RTX_5090_THEME_ID), 'RTX 5090 Ustası xarakter skini olmalıdır');
assert.ok(SHOP_THEMES.some((t) => t.id === RTX_5090_THEME_ID && t.exclusive === 'NVIDIA_5090' && t.pairSkinId === RTX_5090_SKIN_ID), 'RTX 5090 Qərargahı filial görünüşü olmalıdır');

// RTX 5090 fixed price during active event & unified market pricing
const rtx5090Spec = getSpec(RTX_5090_SPEC_ID);
assert.equal(
  getEffectivePartPrice(rtx5090Spec, { ...defaultMarketMultipliers(), GPU: 1.45 }, RTX_5090_EVENT_END_MS - 1000),
  RTX_5090_FIXED_PRICE,
  'Tədbir boyunca RTX 5090 qiyməti bazar dəyişikliyindən asılı olmayaraq 8,500 ₼ sabit qalmalıdır'
);

// Weekly season tiered reset & progressive payout (Variant 2)
assert.equal(computeSeasonResetTarget(400), 400);
assert.equal(computeSeasonResetTarget(1500), 500);
assert.equal(computeSeasonResetTarget(8000), 1500);
assert.equal(computeSeasonResetTarget(78000), 35000);
assert.equal(computeSeasonResetTarget(371000), 150000);
assert.equal(computeSeasonResetTarget(701935), 350000);
assert.equal(computeSeasonResetCashReward(1000), 100000);
assert.ok(computeSeasonResetCashReward(351935) > 4000000 && computeSeasonResetCashReward(351935) < 6000000);

// Deterministic per-player Daily Shop offers (no refresh reroll, excludes owned, discounted)
const offersA1 = getDailyShopOffers('acc-1', '2027-01-01', PLAYER_SKINS, SHOP_THEMES, ['classic'], ['classic'], 3);
const offersA2 = getDailyShopOffers('acc-1', '2027-01-01', PLAYER_SKINS, SHOP_THEMES, ['classic'], ['classic'], 3);
assert.deepEqual(
  offersA1.skins.map((o) => o.item.id),
  offersA2.skins.map((o) => o.item.id),
  'Eyni oyunçu üçün eyni gündə gündəlik dükan yenilənəndə dəyişməməlidir'
);
assert.ok(
  offersA1.skins.every((o) => o.finalPrice < o.originalPrice && o.discountPct >= 15 && o.discountPct <= 50),
  'Gündəlik dükan təklifləri 15%–50% endirimli olmalıdır'
);
assert.ok(PLAYER_SKINS.some((s) => s.id === 'winter_frost_skin' && s.price === 0 && s.exclusive === 'WINTER'), 'Pulsuz Qış skini olmalıdır');
assert.ok(SHOP_THEMES.some((t) => t.id === 'idea_studio_hq' && t.price === 0 && t.exclusive === 'IDEA'), 'Founder-özəl İşıq filial görünüşü olmalıdır');
assert.ok(PLAYER_SKINS.some((s) => s.id === 'idea_innovator' && s.price === 0 && s.exclusive === 'IDEA'), 'Founder-özəl İşıq skini olmalıdır');
assert.ok(PLAYER_SKINS.some((s) => s.id === 'vizier_skin' && s.price === 0 && s.exclusive === 'VIZIER'), 'Özəl gümüşü Baş Vəzir skini olmalıdır');
assert.ok(SHOP_THEMES.some((t) => t.id === 'vizier_hq' && t.price === 0 && t.exclusive === 'VIZIER' && t.pairSkinId === 'vizier_skin'), 'Özəl Vəzir Divanı filial görünüşü olmalıdır');
assert.ok(SHOP_THEMES.some((t) => t.id === 'crimson_overclock' && t.pairSkinId === 'crimson_pro'), 'Qırmızı Overclock dükan görünüşü olmalıdır');
assert.ok(SHOP_THEMES.some((t) => t.id === 'slate_tower' && t.pairSkinId === 'slate_exec'), 'Şifer Plaza dükan görünüşü olmalıdır');
assert.ok(SHOP_THEMES.some((t) => t.id === 'emerald_palace' && t.pairSkinId === 'emerald_magnate'), 'Zümrüd Saray dükan görünüşü olmalıdır');
assert.ok(PLAYER_SKINS.some((s) => s.id === 'cobalt_engineer' && s.pairThemeId === 'cobalt_studio'), 'Kobalt Mühəndis xarakter skini olmalıdır');
assert.ok(PLAYER_SKINS.some((s) => s.id === 'arctic_specialist' && s.pairThemeId === 'arctic_minimal'), 'Arktik Memar xarakter skini olmalıdır');
assert.ok(PLAYER_SKINS.some((s) => s.id === 'imperial_ruby' && s.pairThemeId === 'imperial_bronze'), 'İmperial Yaqut xarakter skini olmalıdır');
assert.equal(SHOP_THEMES.length, PLAYER_SKINS.length, 'Dükan və xarakter görünüşlərinin sayı bərabər olmalıdır');
for (const theme of SHOP_THEMES) {
  const pairedSkin = PLAYER_SKINS.find((s) => s.id === theme.pairSkinId);
  assert.ok(pairedSkin, `${theme.id} üçün uyğun xarakter skini (${theme.pairSkinId}) tapılmadı`);
  assert.equal(pairedSkin!.pairThemeId, theme.id, `${theme.id} <-> ${pairedSkin!.id} 1-ə-1 cütlük simmetrik deyil`);
}
for (const skin of PLAYER_SKINS) {
  const pairedTheme = SHOP_THEMES.find((t) => t.id === skin.pairThemeId);
  assert.ok(pairedTheme, `${skin.id} üçün uyğun dükan mövzusu (${skin.pairThemeId}) tapılmadı`);
  assert.equal(pairedTheme!.pairSkinId, skin.id, `${skin.id} <-> ${pairedTheme!.id} 1-ə-1 cütlük simmetrik deyil`);
}
assert.ok(PLAYER_SKINS.some((s) => s.id === 'og_pioneer' && s.name === 'Özəl 4-lü OG'), 'OG skini Özəl 4-lü OG adlanmalıdır');
assert.ok(PLAYER_SKINS.some((s) => s.id === 'og_rose' && s.exclusive === 'OG_ROSE'), 'Çəhrayı OG skini olmalıdır');
assert.ok(SHOP_THEMES.some((t) => t.id === 'og_rose_hq' && t.exclusive === 'OG_ROSE'), 'Çəhrayı OG salonu olmalıdır');
assert.equal(isWinterGiftActive(Date.parse('2027-02-28T23:59:59+04:00')), true, '28.02.2027 son saniyədə qış hədiyyəsi aktiv olmalıdır');
assert.equal(isWinterGiftActive(Date.parse('2027-03-01T00:00:00+04:00')), false, '01.03.2027-də qış hədiyyəsi bitməlidir');
const auc = generateDailyAuctionLot(1, 840);
assert.ok(auc.items.length >= 3 && auc.currentBid > 0);
const cust = spawnCustomerForPlot(plots[0], defaultMarketMultipliers(), 'SELL_PART');
cust.offeredItem = fakeGpu;
cust.askingPrice = 690;
cust.discoveredFaults = ['FAKE_SILICON_DIE'];
const bargain = getOfferAcceptanceChance(cust, Math.round(getSpec('gpu-rx-580').basePrice * 0.55));
assert.equal(bargain.accepted, true, 'Saxta çip ifşa olunduqda aşağı qiymət qəbul edilməlidir');
console.log('[OK] Məhəllə obyektləri, hərrac və bazarlıq mexanikası təsdiqləndi');

// 6. Zero-cash rescue repair job test (category-specific free fault!)
const repairCust = spawnCustomerForPlot(plots[0], defaultMarketMultipliers(), 'REPAIR_JOB', 10);
assert.equal(repairCust.intent, 'REPAIR_JOB');
const freeFaultActionMap: Record<string, Parameters<typeof applyRepair>[1]> = {
  CORRUPT_BIOS: 'FLASH_BIOS',
  BENT_PINS: 'FIX_PINS',
  OXIDIZED_CONTACTS: 'CLEAN_CONTACTS',
  CORRUPT_SPD: 'FLASH_SPD',
  BAD_SECTORS: 'REPAIR_SECTORS',
  CORRUPT_FIRMWARE: 'FLASH_FIRMWARE',
  DEAD_FAN: 'REPAIR_FAN',
  DUSTY_FILTER: 'CLEAN_DUST',
};
const rescueFault = repairCust.offeredItem?.fault ?? 'NONE';
const rescueAction = freeFaultActionMap[rescueFault];
assert.ok(rescueAction, `Pulsuz təmir üçün uyğun pulsuz nasazlıq gəlməlidir, gələn: ${rescueFault}`);
assert.ok((repairCust.repairReward ?? 0) >= 120);
const freeFixRes = applyRepair(repairCust.offeredItem!, rescueAction, { thermalPaste: 0, capacitors: 0, mosfets: 0 });
assert.equal(freeFixRes.ok, true, 'Sıfır ləvazimat və sıfır pulla pulsuz təmir işləməlidir');
console.log(`[OK] Pul bitdikdə çıxış mexanikası (${rescueFault} -> +${repairCust.repairReward} ₼) təsdiqləndi`);

// 7. Bug #1: Workbench repair edge cases (fake BIOS flash, no supply waste, VRAM repair, stale readings sync)
{
  const fakeBiosFix: HardwareItem = {
    uid: 'test-fake-bios-fix',
    specId: 'gpu-rx-580',
    disguisedAsSpecId: 'gpu-rtx-4070',
    condition: 60,
    isUsed: true,
    isTested: true,
    dieInspected: true,
    railsProbed: false,
    stressTested: false,
    fault: 'FAKE_SILICON_DIE',
    undocumented: false,
    costBasis: 150,
  };
  const s1 = { thermalPaste: 2, capacitors: 2, mosfets: 2 };
  const flashFake = applyRepair(fakeBiosFix, 'FLASH_BIOS', s1);
  assert.equal(flashFake.ok, true, 'FLASH_BIOS saxta çipdə də əsl BIOS yazmalıdır');
  assert.equal(fakeBiosFix.fault, 'NONE');
  assert.equal(fakeBiosFix.disguisedAsSpecId, undefined);

  const healthyItem = generateNewWholesaleItem('gpu-rx-6600', 300);
  const badCap = applyRepair(healthyItem, 'SOLDER_CAP', s1);
  assert.equal(badCap.ok, false, 'Sağlam detalda kondensator lehimlənməməlidir');
  assert.equal(s1.capacitors, 2, 'Uğursuz SOLDER_CAP ehtiyatı azaltmamalıdır');
  const badVrm = applyRepair(healthyItem, 'SOLDER_VRM', s1);
  assert.equal(badVrm.ok, false, 'Sağlam detalda MOSFET dəyişdirilməməlidir');
  assert.equal(s1.mosfets, 2, 'Uğursuz SOLDER_VRM ehtiyatı azaltmamalıdır');

  const vramGpu: HardwareItem = {
    uid: 'test-vram-1',
    specId: 'gpu-rtx-3060ti',
    condition: 52,
    isUsed: true,
    isTested: false,
    dieInspected: false,
    railsProbed: false,
    stressTested: false,
    fault: 'DEGRADED_VRAM',
    undocumented: false,
    costBasis: 200,
  };
  probeRail(vramGpu, 'vram');
  runStressTest(vramGpu);
  assert.equal(vramGpu.readings?.find((r) => r.railId === 'vram')?.healthy, false);
  const vramRep = applyRepair(vramGpu, 'REPAIR_VRAM', s1);
  assert.equal(vramRep.ok, true, 'VRAM təmiri işləməlidir');
  assert.equal(vramGpu.fault, 'NONE');
  assert.equal(vramGpu.stressArtifacts, 0);
  ensureDiagnosticState(vramGpu);
  assert.equal(vramGpu.readings?.find((r) => r.railId === 'vram')?.healthy, true, 'Multimetr göstəriciləri yenilənməlidir');
  assert.equal(vramGpu.readings?.find((r) => r.railId === 'vram')?.probed, true, 'Ölçülmüş xətt statusu qorunmalıdır');
  console.log('[OK] Stend təmir bug düzəlişləri (saxta BIOS, ehtiyat qoruma, VRAM, stale reading) təsdiqləndi');
}

// 8. Bug #3: Every ORDER_TEMPLATES_AZ order must be achievable with positive margin and exact requirements
{
  const mults = defaultMarketMultipliers();
  for (const tpl of ORDER_TEMPLATES_AZ) {
    const plan = planOrderBuild([], mults, tpl);
    assert.equal(plan.meetsRequirement, true, `Sifariş yığıla bilmədi: ${tpl.purpose}`);
    assert.equal(plan.report.compatible, true, `Sifariş uyğunsuz çıxdı: ${tpl.purpose}`);
    assert.equal(plan.report.stabilityRisk, 0, `Sifariş riskli çıxdı: ${tpl.purpose}`);
    assert.ok(
      plan.report.benchmarkScore >= tpl.minBenchmark,
      `Sifariş xalı azdır (${plan.report.benchmarkScore} < ${tpl.minBenchmark}): ${tpl.purpose}`
    );
    const ramItem = plan.fromInventory.RAM ?? plan.missingToBuy.find((m) => m.category === 'RAM');
    const ramSpec = ramItem ? ('spec' in ramItem ? ramItem.spec : getSpec(ramItem.specId)) : null;
    assert.ok(
      (ramSpec?.ramGb ?? 0) >= tpl.minRamGb,
      `Sifariş RAM-ı azdır (${ramSpec?.ramGb} < ${tpl.minRamGb}): ${tpl.purpose}`
    );
    assert.ok(
      plan.totalCost < tpl.budget,
      `Sifariş maya dəyəri büdcəni keçdi (${plan.totalCost} >= ${tpl.budget}): ${tpl.purpose}`
    );
  }

  // With weak parts in inventory, high-tier order must still hit exact benchmark & RAM
  const weakInv = [
    generateNewWholesaleItem('gpu-rx-580', 165),
    generateNewWholesaleItem('cpu-i3-10100f', 120),
    generateNewWholesaleItem('ram-8-d4-2666', 36),
  ];
  const highTpl = ORDER_TEMPLATES_AZ.find((t) => t.minBenchmark === 118)!;
  const highPlan = planOrderBuild(weakInv, mults, highTpl);
  assert.equal(highPlan.meetsRequirement, true, 'Zəif anbarla da yüksək sifariş tam yığılmalıdır');
  assert.ok(highPlan.report.benchmarkScore >= 118, `Yüksək sifariş xalı >= 118 olmalıdır: ${highPlan.report.benchmarkScore}`);
  console.log(`[OK] Bütün ${ORDER_TEMPLATES_AZ.length} PC sifariş şablonu müsbət mənfəətlə və 0 risklə təsdiqləndi`);
}

// 9. Item #4: Shared world clock & deterministic market news
{
  const ts = Date.UTC(2026, 11, 28, 12, 30, 0);
  const t1 = computeSharedWorldTime(ts);
  const t2 = computeSharedWorldTime(ts);
  assert.deepEqual(t1, t2, 'Eyni server vaxtı eyni gün və saat qaytarmalıdır');
  assert.equal(rollDailyNews(t1.day).title, rollDailyNews(t2.day).title, 'Eyni gündə bazar xəbəri bütün oyunçularda eyni olmalıdır');
  console.log(`[OK] Ortaq server saatı (Gün ${t1.day}) və deterministik bazar xəbəri təsdiqləndi`);
}

// 10. Profanity filter (AZ, TR, RU, EN, HTML & zero false positives)
{
  assert.equal(containsProfanity('dombalıb'), true, 'AZ vulqar söz tutulmalıdır');
  assert.equal(censorProfanity('Basefə dombalıb yata bilək'), 'Basefə *** yata bilək');
  assert.equal(censorProfanityHtml('<div>Basefə dombalıb yata bilək</div>'), '<div>Basefə *** yata bilək</div>');
  assert.equal(censorProfanity('s1kd1r burdan'), '*** burdan');
  assert.equal(censorProfanity('bu qehbe sozdur'), 'bu *** sozdur');
  assert.equal(censorProfanity('what the fuck man'), 'what the *** man');
  assert.equal(censorProfanity('сука блять'), '*** ***');
  assert.equal(censorProfanity('orospu cocugu'), '*** cocugu');

  assert.equal(containsProfanity('fazilmemes'), true, 'memes hissəsi olan ad tutulmalıdır');
  assert.equal(censorProfanity('fazilmemes'), 'fazil***');
  assert.equal(containsProfanity('partlayan amil'), true, 'partlayan sözü tutulmalıdır');
  assert.equal(censorProfanity('partlayan amil'), '*** amil');
  assert.equal(censorProfanity('partdayan'), '***');
  assert.equal(containsProfanity('partlamaq'), true, 'partlamaq sözü tutulmalıdır');
  assert.equal(censorProfanity('partlayim her yerde'), '*** her yerde');
  assert.equal(censorProfanity('partayan filankes'), '*** filankes');
  assert.equal(censorProfanity('partdayıram'), '***');
  assert.equal(censorProfanity('fazilpartlayım'), 'fazil***');
  assert.equal(censorProfanity('p4rtl4y1m'), '***');
  assert.equal(censorProfanity('partlaaaamaq'), '***');
  assert.equal(containsProfanity('gixdalax'), true, 'gixdalax tutulmalıdır');
  assert.equal(containsProfanity('gijdalax'), true, 'gijdalax tutulmalıdır');
  assert.equal(censorProfanity('Gibdalax samir'), '*** samir');
  assert.equal(censorProfanity('Gicdalax samir'), '*** samir');
  assert.equal(censorProfanity('yazmada gijdilla'), 'yazmada ***');
  assert.equal(censorProfanity('Gijdallax'), '***');
  assert.equal(censorProfanity('g1xd4l4x'), '***');
  assert.equal(censorProfanity('samirgijdalax'), 'samir***');

  const safeSamples = [
    'Salam usta, kompüter götürdüm, kassa tamamdır',
    'Hədiyyə Götür',
    'fazil',
    'fazilurey',
    'Səid',
    'samir',
    'Buşra',
    'Ammmmmmilll',
    'VRAM və RAM analizi hazırdır',
    'partaya qoy',
    'partada otur',
    'partiya gəldi',
  ];
  for (const s of safeSamples) {
    assert.equal(censorProfanity(s), s, `Təmiz mətndə səhv sansür: "${s}" -> "${censorProfanity(s)}"`);
  }
  console.log('[OK] 18+ söz filtri (AZ/TR/RU/EN + HTML + ad sansürü + yanlış pozitiv yoxlaması) təsdiqləndi');
}

// 11. Release version & v5.2.1 metadata (no gift + v5.2.0..v3.0.0 preserved in history)
{
  assert.equal(GAME_VERSION, '5.2.1', 'Versiya 5.2.1 olmalıdır');
  assert.equal(GAME_VERSION.startsWith('1.'), false, 'Versiya 1.x olmamalıdır');
  assert.equal(LATEST_RELEASE.giftQty, 0, 'v5.2.1 hədiyyəsiz olmalıdır');
  assert.equal(LATEST_RELEASE.gifts, undefined, 'v5.2.1 hədiyyə siyahısı olmamalıdır');
  assert.equal(
    RELEASE_HISTORY.some((r) => r.version === '5.2.0'),
    true,
    'RELEASE_HISTORY içində köhnə v5.2.0 notları qorunmalıdır'
  );
  assert.equal(
    RELEASE_HISTORY.some((r) => r.version === '5.1.1'),
    true,
    'RELEASE_HISTORY içində köhnə v5.1.1 notları qorunmalıdır'
  );
  assert.equal(
    RELEASE_HISTORY.some((r) => r.version === '5.1.0'),
    true,
    'RELEASE_HISTORY içində köhnə v5.1.0 notları qorunmalıdır'
  );
  assert.equal(
    RELEASE_HISTORY.some((r) => r.version === '5.0.1'),
    true,
    'RELEASE_HISTORY içində köhnə v5.0.1 notları qorunmalıdır'
  );
  assert.equal(
    RELEASE_HISTORY.some((r) => r.version === '5.0.0'),
    true,
    'RELEASE_HISTORY içində köhnə v5.0.0 notları qorunmalıdır'
  );
  assert.equal(
    RELEASE_HISTORY.some((r) => r.version === '4.1.0'),
    true,
    'RELEASE_HISTORY içində köhnə v4.1.0 notları qorunmalıdır'
  );
  assert.equal(
    RELEASE_HISTORY.some((r) => r.version === '4.0.0'),
    true,
    'RELEASE_HISTORY içində köhnə v4.0.0 notları qorunmalıdır'
  );
  assert.equal(
    RELEASE_HISTORY.some((r) => r.version === '3.0.0'),
    true,
    'RELEASE_HISTORY içində köhnə v3.0.0 notları qorunmalıdır'
  );
  assert.ok(LATEST_RELEASE.highlights.length >= 4);
  console.log(`[OK] Buraxılış versiyası v${GAME_VERSION} (hədiyyəsiz + v5.1.0..v3.0.0 tarixçəsi) təsdiqləndi`);
}

// 12. 3-floor shop progression, strict branch gate & floor-gated staff scaling
{
  const progPlots = createInitialPlots('p-test', 'Usta', 1);
  const home = progPlots.find((p) => p.plotId === 1)!;
  const target = progPlots.find((p) => p.plotId === 2)!;

  const mockPlayer: PlayerState = {
    id: 'p-test',
    name: 'Usta',
    x: 0,
    y: 0,
    dir: 'down',
    walkFrame: 0,
    cash: 2500,
    reputation: 50,
    inventory: [],
    assembledPCs: [],
    supplies: { thermalPaste: 2, capacitors: 2, mosfets: 2 },
    activeBenchItemUid: null,
    activePlotId: 1,
    speed: 148,
    stats: {
      inspectedCount: 0,
      fakesCaught: 0,
      repairedCount: 0,
      pcsBuilt: 0,
      partsSold: 0,
      partsBought: 0,
      branchesOpened: 1,
      auctionsWon: 0,
      raidsFined: 0,
    },
    missions: [],
  };

  assert.equal(getFloorUpgradeStatus(home, mockPlayer).canUpgrade, false);
  assert.equal(getNewBranchUnlockStatus(target, [home], mockPlayer).canRent, false);
  assert.equal(getStaffMaxForPlot(home, 'cashier'), 1);
  assert.equal(getStaffMaxForPlot(home, 'marketer'), 0);
  assert.equal(getStaffMaxForPlot(home, 'security'), 0);
  assert.equal(getStaffMaxForPlot(home, 'vip_consultant'), 0);
  assert.ok(getStaffHireCost('cashier', 1) > getStaffHireCost('cashier', 0));

  mockPlayer.cash = 100000;
  mockPlayer.reputation = 78;
  mockPlayer.stats.partsSold = 20;
  mockPlayer.stats.repairedCount = 12;
  mockPlayer.stats.pcsBuilt = 8;

  assert.equal(getFloorUpgradeStatus(home, mockPlayer).canUpgrade, true);
  home.floors = 2;
  assert.equal(getEffectiveMaxShelves(home), (home.baseMaxShelves ?? 4) + 4);
  assert.equal(getStaffMaxForPlot(home, 'cashier'), 2);
  assert.equal(getStaffMaxForPlot(home, 'marketer'), 1);
  assert.equal(getStaffMaxForPlot(home, 'security'), 0);
  assert.equal(getNewBranchUnlockStatus(target, [home], mockPlayer).canRent, false);

  assert.equal(getFloorUpgradeStatus(home, mockPlayer).canUpgrade, false);
  home.staffCounts = { cashier: 2, technician: 1 };
  assert.equal(getFloorUpgradeStatus(home, mockPlayer).canUpgrade, true);
  home.floors = 3;
  assert.equal(getEffectiveMaxShelves(home), (home.baseMaxShelves ?? 4) + 8);
  assert.equal(getStaffMaxForPlot(home, 'cashier'), 3);
  assert.equal(getStaffMaxForPlot(home, 'security'), 1);
  assert.equal(getStaffMaxForPlot(home, 'vip_consultant'), 1);

  const unlock2 = getNewBranchUnlockStatus(target, [home], mockPlayer);
  assert.equal(unlock2.canRent, true);
  assert.equal(unlock2.deposit, target.purchaseDeposit * 6);

  const fiveOwned = progPlots.slice(0, 5).map((p) => ({ ...p, isPlayerOwned: true, floors: 3 }));
  const sixthTarget = progPlots[5];
  mockPlayer.cash = 9_999_999;
  mockPlayer.reputation = 100;
  const unlock6 = getNewBranchUnlockStatus(sixthTarget, fiveOwned, mockPlayer);
  assert.equal(unlock6.canRent, false, '5 filialı olan oyunçu 6-cı filial aça bilməməlidir');
  assert.ok(
    unlock6.reasons.some((r) => r.includes('Maksimum 5 filial limiti dolub')),
    '6-cı filialın blok səbəbində max 5 limiti olmalıdır'
  );
  console.log('[OK] 3 mərtəbə, ciddi filial kilidi (max 5) və işçi limitləri təsdiqləndi');
}

// 13. Category-specific faults, repairs, beginner stage gating & part power tiers
{
  const ramItem: HardwareItem = {
    uid: 'test-ram-1',
    specId: 'ram-16-d4-3200',
    condition: 68,
    isUsed: true,
    isTested: false,
    dieInspected: false,
    railsProbed: false,
    stressTested: false,
    fault: 'OXIDIZED_CONTACTS',
    undocumented: false,
    costBasis: 40,
  };
  assert.ok(CATEGORY_FAULTS.RAM.includes('OXIDIZED_CONTACTS'), 'RAM kateqoriyasında öz nasazlığı olmalıdır');
  assert.equal(CATEGORY_FAULTS.RAM.includes('FAKE_SILICON_DIE'), false, 'RAM-da saxta GPU çipi olmamalıdır');
  const ramFix = applyRepair(ramItem, 'CLEAN_CONTACTS', { thermalPaste: 0, capacitors: 0, mosfets: 0 });
  assert.equal(ramFix.ok, true, 'RAM kontakt təmizləmə pulsuz işləməlidir');
  assert.equal(ramItem.fault, 'NONE');

  // Beginner stage 1 must never receive ORDER_PC customers
  const stage1Plots = createInitialPlots('p-new', 'Yeni', 1);
  for (let i = 0; i < 40; i++) {
    const c = spawnCustomerForPlot(stage1Plots[0], defaultMarketMultipliers(), undefined, 1000, 1);
    assert.notEqual(c.intent, 'ORDER_PC', 'Başlanğıc mərhələdə PC yığım sifarişi gəlməməlidir');
  }

  // Power tiers must span 1..5 cleanly
  assert.equal(getPartTierInfo(getSpec('gpu-gtx-1050ti')).level, 1);
  assert.equal(getPartTierInfo(getSpec('gpu-rtx-5090')).level, 5);
  assert.ok(getPartTierInfo(getSpec('ram-16-d4-3200')).stars.includes('★'));
  // Legacy save safety: SSD with invalid CORRUPT_BIOS auto-normalizes to CORRUPT_FIRMWARE and can be repaired
  const badSsd: HardwareItem = {
    uid: 'test-ssd-bios-fix',
    specId: 'st-nvme-4tb-gen5',
    condition: 25,
    isUsed: true,
    isTested: false,
    dieInspected: false,
    railsProbed: false,
    stressTested: false,
    fault: 'CORRUPT_BIOS',
    undocumented: true,
    costBasis: 100,
  };
  ensureDiagnosticState(badSsd);
  assert.equal(badSsd.fault, 'CORRUPT_FIRMWARE', 'SSD-dəki CORRUPT_BIOS avtomatik CORRUPT_FIRMWARE olmalıdır');
  const fwFix = applyRepair(badSsd, 'FLASH_FIRMWARE', { thermalPaste: 0, capacitors: 0, mosfets: 0 });
  assert.equal(fwFix.ok, true, 'Düzəldilmiş SSD Firmware Yaz ilə təmir olunmalıdır');
  assert.equal(badSsd.fault, 'NONE');

  // Beginner PC Builder safety: free RTX 5090 in inventory should NOT break a complete starter build
  const starterInv: HardwareItem[] = [
    generateNewWholesaleItem('cpu-r5-5600', 225),
    generateNewWholesaleItem('mb-b550-tomahawk', 235),
    generateNewWholesaleItem('ram-16-d4-3200', 62),
    generateNewWholesaleItem('gpu-rx-6600', 312),
    generateNewWholesaleItem('st-nvme-1tb', 135),
    generateNewWholesaleItem('psu-550-bronze', 85),
    generateNewWholesaleItem('cc-air-atx', 148),
    generateNewWholesaleItem('gpu-rtx-5090', 8500),
  ];
  const emptyActive: PcPartsMap = {
    CPU: null,
    MOTHERBOARD: null,
    RAM: null,
    GPU: null,
    STORAGE: null,
    PSU: null,
    CASE_COOLER: null,
  };
  const resolved = resolveBuildWithInventory(emptyActive, starterInv, defaultMarketMultipliers());
  assert.equal(resolved.missingToBuy.length, 0, 'Tam uyğun başlanğıc dəst varkən əlavə alış tələb olunmamalıdır');
  assert.equal(resolved.fromInventory.GPU?.specId, 'gpu-rx-6600', 'Başlanğıc korpus/bloka uyğun GPU seçilməlidir');

  console.log('[OK] Detala özəl nasazlıq/təmir, başlanğıc çətinlik və güc səviyyələri təsdiqləndi');
}

console.log('--- BÜTÜN TESTLƏR UĞURLA KEÇDİ ---');
