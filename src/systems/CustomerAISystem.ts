import {
  CUSTOMER_NAMES_AZ,
  ORDER_TEMPLATES_AZ,
  SELL_DIALOGUES_AZ,
} from '../data/dialogues';
import { getSpec } from '../data/hardwareCatalog';
import {
  MAP_COLS,
  TILE_SIZE,
  getCounterWaitPixel,
  getDoorEntryPixel,
} from '../data/neighborhoodMap';
import {
  CustomerIntent,
  CustomerNPC,
  CustomerPersonality,
  ShopPlot,
} from '../types/models';
import { estimateItemMarketValue } from './DiagnosticsSystem';
import { generateUsedHardwareItem, nextUid } from './EconomySystem';

function pick<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

export function spawnCustomerForPlot(
  plot: ShopPlot,
  multipliers: Record<string, number>,
  forceIntent?: CustomerIntent,
  playerCash = 1000
): CustomerNPC {
  const door = getDoorEntryPixel(plot);
  const counter = getCounterWaitPixel(plot);
  const fromLeft = Math.random() < 0.5;
  const offsetTiles = 5 + Math.random() * 5;
  const startX = Math.max(
    2 * TILE_SIZE,
    Math.min((MAP_COLS - 3) * TILE_SIZE, door.x + (fromLeft ? -offsetTiles : offsetTiles) * TILE_SIZE)
  );
  const startY =
    (plot.doorTileY < 14
      ? 11.4
      : plot.doorTileY < 24
        ? 15.6
        : plot.doorTileY < 37
          ? 28.2
          : plot.doorTileY < 49
            ? 41.4
            : 49.6) * TILE_SIZE;

  const r = Math.random();
  let intent: CustomerIntent = forceIntent ?? 'SELL_PART';
  if (!forceIntent) {
    if (playerCash < 140) {
      // Rescue economy: prioritize zero-capital paid repair jobs & shelf buyers when cash is low
      if (r < 0.62) intent = 'REPAIR_JOB';
      else if (r < 0.85) intent = 'BUY_SHELF';
      else intent = 'SELL_PART';
    } else {
      if (r < 0.28) intent = 'SELL_PART';
      else if (r < 0.52) intent = 'ORDER_PC';
      else if (r < 0.84) intent = 'BUY_SHELF';
      else intent = 'REPAIR_JOB';
    }
  }

  const personalities: CustomerPersonality[] = ['SADE', 'TELESEN', 'INADKAR', 'FIRILDAQCI'];
  let personality = pick(personalities);
  const name = pick(CUSTOMER_NAMES_AZ);

  let offeredItem = undefined;
  let askingPrice = undefined;
  let minAcceptablePrice = undefined;
  let pcRequirement = undefined;
  let repairReward = undefined;
  let budget = 500 + Math.floor(Math.random() * 2500);
  let dialogue = 'Salam, baxmaq olar?';

  if (intent === 'SELL_PART') {
    const roll = Math.random();
    const isHeavilyDamaged = roll < 0.24; // Çox xarab bahalı detal — çox ucuza satılır
    const isUrgentDeal = !isHeavilyDamaged && roll < 0.38; // Təcili pul lazım olan satıcı
    const tier = isHeavilyDamaged
      ? (Math.random() < 0.5 ? 'FLAGSHIP' : 'HIGH')
      : isUrgentDeal
        ? (Math.random() < 0.45 ? 'FLAGSHIP' : 'HIGH')
        : roll < 0.52
          ? 'HIGH'
          : roll < 0.8
            ? 'MID'
            : 'BUDGET';

    offeredItem = generateUsedHardwareItem({
      allowFake: !isHeavilyDamaged && !isUrgentDeal,
      tier,
    });

    if (isHeavilyDamaged) {
      offeredItem.fault = pick(['BURNT_VRM', 'BLOWN_CAPACITOR', 'CORRUPT_BIOS']);
      offeredItem.condition = 22 + Math.floor(Math.random() * 22);
      personality = 'TELESEN';
      dialogue = 'Bu detal çox xarabdır, təmiri ağırdır deyə çox ucuza verirəm.';
    } else if (isUrgentDeal) {
      const heavyRoll = Math.random();
      if (heavyRoll < 0.45) {
        offeredItem.fault = 'NONE';
        offeredItem.condition = 86 + Math.floor(Math.random() * 12);
        dialogue = 'Təcili pul lazımdır, əlimdəki yaxşı detalı çox ucuza verirəm.';
      } else {
        offeredItem.fault = pick(['BLOWN_CAPACITOR', 'BURNT_VRM', 'DRY_PASTE', 'CORRUPT_BIOS']);
        offeredItem.condition = 48 + Math.floor(Math.random() * 24);
        dialogue = 'Sistemdən çıxardım, biraz xərc istəyə bilər amma çox ucuza buraxıram.';
      }
      personality = 'TELESEN';
    } else if (offeredItem.fault === 'FAKE_SILICON_DIE') {
      personality = 'FIRILDAQCI';
      dialogue = pick(SELL_DIALOGUES_AZ.scammer);
    } else if (offeredItem.fault !== 'NONE') {
      dialogue = pick(SELL_DIALOGUES_AZ.risky);
    } else {
      dialogue = pick(SELL_DIALOGUES_AZ.clean);
    }

    const perceivedValue = estimateItemMarketValue(offeredItem, multipliers, false);
    const trueValue = estimateItemMarketValue(offeredItem, multipliers, true);
    const discountFactor = isHeavilyDamaged
      ? 0.18 + Math.random() * 0.12
      : isUrgentDeal
        ? 0.42 + Math.random() * 0.16
        : personality === 'FIRILDAQCI'
          ? 0.92
          : personality === 'INADKAR'
            ? 0.88
            : 0.74;
    askingPrice = Math.max(
      isHeavilyDamaged ? 30 : 45,
      Math.round(perceivedValue * discountFactor)
    );
    minAcceptablePrice = Math.max(
      isHeavilyDamaged ? 20 : 25,
      Math.round(trueValue * (isHeavilyDamaged ? 0.16 : isUrgentDeal ? 0.3 : 0.42))
    );
  } else if (intent === 'REPAIR_JOB') {
    offeredItem = generateUsedHardwareItem({
      allowFake: false,
      tier: 'MID',
      preferredCategory: Math.random() < 0.65 ? 'GPU' : 'MOTHERBOARD',
    });
    // Guarantee a fixable fault; when cash is low, prefer CORRUPT_BIOS (free BIOS reflash!)
    offeredItem.fault =
      playerCash < 100
        ? 'CORRUPT_BIOS'
        : pick(['CORRUPT_BIOS', 'DRY_PASTE', 'BLOWN_CAPACITOR', 'BURNT_VRM']);
    offeredItem.condition = 55;
    repairReward = 120 + Math.floor(Math.random() * 75);
    dialogue = `Detalım işləmir, düzəltsən ${repairReward} ₼ usta haqqı verirəm.`;
  } else if (intent === 'ORDER_PC') {
    const tpl = pick(ORDER_TEMPLATES_AZ);
    pcRequirement = { ...tpl };
    budget = tpl.budget;
    dialogue = `Mənə "${tpl.purpose}" lazımdır. Büdcəm ${tpl.budget} ₼.`;
  } else if (intent === 'BUY_SHELF') {
    dialogue = 'Vitrinə baxıram, sərfəli qiymət olsa alacağam.';
  }

  const doorOutside = {
    x: door.x,
    y: door.y + (plot.doorTileY === plot.y + plot.h - 1 ? 26 : -26),
  };

  return {
    id: nextUid('cust'),
    name,
    x: startX,
    y: startY,
    vx: 0,
    vy: 0,
    dir: fromLeft ? 'right' : 'left',
    walkFrame: 0,
    targetX: door.x,
    targetY: door.y,
    waypoints: [doorOutside, door, counter],
    targetPlotId: plot.plotId,
    state: 'WALKING_TO_SHOP',
    intent,
    personality,
    budget,
    offeredItem,
    askingPrice,
    minAcceptablePrice,
    discoveredFaults: [],
    pcRequirement,
    repairReward,
    patience: 100,
    maxPatience: personality === 'TELESEN' ? 68 : 100,
    dialogue,
    paletteIndex: 1 + Math.floor(Math.random() * 5),
    waitTimer: 0,
  };
}

export function spawnAngryReturnCustomer(
  plot: ShopPlot,
  customerName: string,
  reason: string,
  refundAmount: number
): CustomerNPC {
  const door = getDoorEntryPixel(plot);
  const counter = getCounterWaitPixel(plot);
  return {
    id: nextUid('angry'),
    name: customerName,
    x: door.x,
    y: door.y + 72,
    vx: 0,
    vy: 0,
    dir: 'up',
    walkFrame: 0,
    targetX: door.x,
    targetY: door.y,
    waypoints: [door, counter],
    targetPlotId: plot.plotId,
    state: 'WALKING_TO_SHOP',
    intent: 'ANGRY_RETURN',
    personality: 'INADKAR',
    budget: 0,
    discoveredFaults: [],
    angryReturnReason: reason,
    angryRefundAmount: refundAmount,
    patience: 100,
    maxPatience: 100,
    dialogue: `Usta! Mənə satdığın kompüter xarab oldu: ${reason} Pulumu geri qaytar!`,
    paletteIndex: 5,
    waitTimer: 0,
  };
}

export function updateCustomerMovement(c: CustomerNPC, dt: number): boolean {
  const speed = c.state === 'LEAVING' ? 76 : 62;
  if (c.state === 'WALKING_TO_SHOP' || c.state === 'LEAVING') {
    const wp = c.waypoints[0];
    if (!wp) {
      if (c.state === 'WALKING_TO_SHOP') {
        c.state = 'WAITING_COUNTER';
        c.dir = 'up';
      } else {
        return true; // despawn
      }
      return false;
    }

    const dx = wp.x - c.x;
    const dy = wp.y - c.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 6) {
      c.waypoints.shift();
      return false;
    }
    c.vx = (dx / dist) * speed;
    c.vy = (dy / dist) * speed;
    c.x += c.vx * dt;
    c.y += c.vy * dt;
    c.walkFrame += dt * 9;
    if (Math.abs(dx) > Math.abs(dy)) {
      c.dir = dx > 0 ? 'right' : 'left';
    } else {
      c.dir = dy > 0 ? 'down' : 'up';
    }
  } else if (c.state === 'WAITING_COUNTER') {
    c.waitTimer += dt;
    const decay = c.personality === 'TELESEN' ? 0.95 : 0.45;
    c.patience = Math.max(0, c.patience - dt * decay);
  }
  return false;
}

export function getOfferAcceptanceChance(c: CustomerNPC, offerPrice: number): {
  accepted: boolean;
  counterOffer?: number;
  reply: string;
} {
  if (!c.offeredItem || !c.askingPrice) {
    return { accepted: false, reply: 'Satılacaq detal yoxdur.' };
  }

  const fakeCaught = c.discoveredFaults.includes('FAKE_SILICON_DIE');
  if (fakeCaught) {
    const trueVal = getSpec(c.offeredItem.specId).basePrice;
    const floor = Math.max(25, Math.round(trueVal * 0.45));
    if (offerPrice >= floor) {
      return {
        accepted: true,
        reply: 'Yaxşı, tutdun məni... Elə əsl çipinin qiymətinə götür, amma polisə demə.',
      };
    }
    return {
      accepted: false,
      counterOffer: floor,
      reply: `Bu qədər də öldürmə! Ən azı ${floor} ₼ ver.`,
    };
  }

  const discountPerFault = c.discoveredFaults.length * 0.17;
  const effectiveAsk = Math.max(
    c.minAcceptablePrice ?? 30,
    Math.round(c.askingPrice * (1 - discountPerFault))
  );

  if (offerPrice >= effectiveAsk * 0.92) {
    return {
      accepted: true,
      reply:
        c.discoveredFaults.length > 0
          ? 'Problemi göstərdin, haqlısan. Razıyam, al.'
          : 'Oldu usta, xeyirli olsun!',
    };
  }
  if (offerPrice >= (c.minAcceptablePrice ?? 30)) {
    const counter = Math.round((offerPrice + effectiveAsk) / 2);
    return {
      accepted: false,
      counterOffer: counter,
      reply: `Bir az aşağıdır. ${counter} ₼ elə, əl sıxışaq.`,
    };
  }
  return {
    accepted: false,
    counterOffer: effectiveAsk,
    reply: `Bu qiymətə vermərəm. Ən aşağı ${effectiveAsk} ₼ olar.`,
  };
}
