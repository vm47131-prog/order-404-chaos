// Pure ESM JavaScript validator - NO React imports (safe for browser & Vercel Node)
import { z } from 'zod';
import { findPath } from './gameEngine.js';

export const VALID_ITEMS = ['paneer', 'biryani', 'tikka', 'noodles', 'momos'];

export const OrderSchema = z.object({
  id: z.string().trim().min(1, 'Order id must be non-empty'),
  customerId: z.string().trim().min(1, 'customerId must be non-empty'),
  item: z.enum(VALID_ITEMS),
  preferredKitchenId: z.string().trim().min(1, 'preferredKitchenId must be non-empty'),
  deadlineSec: z.number().finite().positive('deadlineSec must be > 0'),
  spawnAtSec: z.number().finite().min(0, 'spawnAtSec must be >= 0'),
  reward: z.number().finite().positive('reward must be > 0'),
  label: z.string().trim().min(1, 'label must be non-empty')
});

export const WaveSchema = z.object({
  id: z
    .string()
    .trim()
    .min(1, 'Wave id must be non-empty')
    .regex(/^wave-[a-z0-9-]+$/i, 'Wave id must match wave-<slug> (letters, numbers, hyphens)'),
  name: z.string().trim().min(1, 'Wave name must be non-empty'),
  durationSec: z
    .number()
    .finite()
    .min(35, 'durationSec must be >= 35')
    .max(180, 'durationSec must be <= 180'),
  rain: z.boolean(),
  blockedEdgeId: z.string().trim().min(1).nullable(),
  kitchenStockOverrides: z
    .record(
      z.string(),
      z.record(z.string(), z.number().finite().int().min(0, 'Stock override must be >= 0'))
    )
    .optional()
    .default({}),
  orders: z.array(OrderSchema)
});

export function validateWaveScenario(rawWave, cityData) {
  const errors = [];
  const checks = [];

  // 1. Zod v4 schema validation
  const parsed = WaveSchema.safeParse(rawWave);
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      errors.push({
        code: 'SCHEMA_INVALID',
        path: issue.path.length > 0 ? issue.path.join('.') : 'wave',
        message: issue.message
      });
    }
    checks.push({
      id: 'schema',
      label: 'Zod v4 Schema',
      passed: false,
      detail: `${parsed.error.issues.length} schema violation(s)`
    });
    return { ok: false, wave: null, errors, checks };
  }

  const wave = parsed.data;
  checks.push({
    id: 'schema',
    label: 'Zod v4 Schema',
    passed: true,
    detail: `Valid structure (${wave.orders.length} orders, ${wave.durationSec}s)`
  });

  // 2. Order count & unique IDs
  const orderCountOk = wave.orders.length >= 6 && wave.orders.length <= 18;
  if (!orderCountOk) {
    errors.push({
      code: 'ORDER_COUNT',
      path: 'orders',
      message: `Wave must have 6-18 orders (found ${wave.orders.length})`
    });
  }

  const seenIds = new Set();
  const duplicateIds = new Set();
  for (const order of wave.orders) {
    if (seenIds.has(order.id)) {
      duplicateIds.add(order.id);
    }
    seenIds.add(order.id);
  }
  if (duplicateIds.size > 0) {
    errors.push({
      code: 'DUPLICATE_ORDER_ID',
      path: 'orders',
      message: `Duplicate order ID(s): ${[...duplicateIds].join(', ')}`
    });
  }
  checks.push({
    id: 'orders',
    label: 'Order Count & Unique IDs',
    passed: orderCountOk && duplicateIds.size === 0,
    detail: `${wave.orders.length} orders, ${duplicateIds.size} duplicates`
  });

  // 3. Node & item references
  const customerMap = new Map(
    cityData.nodes.filter(n => n.type === 'customer').map(n => [n.id, n])
  );
  const kitchenMap = new Map(
    cityData.nodes.filter(n => n.type === 'kitchen').map(n => [n.id, n])
  );
  const edgeMap = new Map(cityData.edges.map(e => [e.id, e]));

  let refErrors = 0;
  wave.orders.forEach((order, idx) => {
    if (!customerMap.has(order.customerId)) {
      refErrors++;
      errors.push({
        code: 'UNKNOWN_CUSTOMER',
        path: `orders.${idx}.customerId`,
        message: `Unknown customer "${order.customerId}" on order ${order.id}`
      });
    }
    if (!kitchenMap.has(order.preferredKitchenId)) {
      refErrors++;
      errors.push({
        code: 'UNKNOWN_KITCHEN',
        path: `orders.${idx}.preferredKitchenId`,
        message: `Unknown kitchen "${order.preferredKitchenId}" on order ${order.id}`
      });
    }
    if (!VALID_ITEMS.includes(order.item)) {
      refErrors++;
      errors.push({
        code: 'INVALID_ITEM',
        path: `orders.${idx}.item`,
        message: `Invalid item "${order.item}" on order ${order.id}`
      });
    }
  });

  for (const [kitchenId, overrides] of Object.entries(wave.kitchenStockOverrides || {})) {
    if (!kitchenMap.has(kitchenId)) {
      refErrors++;
      errors.push({
        code: 'UNKNOWN_OVERRIDE_KITCHEN',
        path: `kitchenStockOverrides.${kitchenId}`,
        message: `Stock override references unknown kitchen "${kitchenId}"`
      });
    }
    for (const [item, qty] of Object.entries(overrides || {})) {
      if (!VALID_ITEMS.includes(item)) {
        refErrors++;
        errors.push({
          code: 'INVALID_OVERRIDE_ITEM',
          path: `kitchenStockOverrides.${kitchenId}.${item}`,
          message: `Stock override references unknown item "${item}" on kitchen "${kitchenId}"`
        });
      }
      if (!Number.isInteger(qty) || qty < 0) {
        refErrors++;
        errors.push({
          code: 'INVALID_OVERRIDE_QUANTITY',
          path: `kitchenStockOverrides.${kitchenId}.${item}`,
          message: `Stock override for "${item}" on kitchen "${kitchenId}" must be a non-negative integer`
        });
      }
    }
  }

  checks.push({
    id: 'references',
    label: 'City Node & Item Refs',
    passed: refErrors === 0,
    detail: refErrors === 0 ? 'All kitchens, customers, items valid' : `${refErrors} invalid ref(s)`
  });

  // 4. Blocked edge check
  const blockedEdgeOk = wave.blockedEdgeId === null || edgeMap.has(wave.blockedEdgeId);
  if (!blockedEdgeOk) {
    errors.push({
      code: 'UNKNOWN_BLOCKED_EDGE',
      path: 'blockedEdgeId',
      message: `Blocked edge "${wave.blockedEdgeId}" does not exist in city graph`
    });
  }
  checks.push({
    id: 'blockedEdge',
    label: 'Road & Bridge Graph',
    passed: blockedEdgeOk,
    detail: wave.blockedEdgeId ? `Blocked edge: ${wave.blockedEdgeId}` : 'All roads open'
  });

  // Effective kitchen stock after overrides
  const effectiveStocks = new Map();
  const cityTotalStock = Object.fromEntries(VALID_ITEMS.map(item => [item, 0]));

  for (const [kId, kitchen] of kitchenMap.entries()) {
    const merged = { ...(kitchen.stock || {}) };
    const override = wave.kitchenStockOverrides?.[kId];
    if (override) {
      for (const [item, qty] of Object.entries(override)) {
        merged[item] = Math.max(0, qty);
      }
    }
    effectiveStocks.set(kId, merged);
    for (const item of VALID_ITEMS) {
      cityTotalStock[item] += merged[item] || 0;
    }
  }

  // 5. Graph reachability under blockedEdgeId
  let reachabilityErrors = 0;
  const activeBlockedEdge = blockedEdgeOk ? wave.blockedEdgeId : null;

  wave.orders.forEach((order, idx) => {
    if (!customerMap.has(order.customerId) || !kitchenMap.has(order.preferredKitchenId)) {
      return;
    }
    const directPath = findPath(
      cityData,
      order.preferredKitchenId,
      order.customerId,
      activeBlockedEdge
    );
    if (!directPath) {
      reachabilityErrors++;
      errors.push({
        code: 'UNREACHABLE_ROUTE',
        path: `orders.${idx}`,
        message: `No path from ${order.preferredKitchenId} to ${order.customerId} with blockedEdge=${activeBlockedEdge}`
      });
    }

    const anyStockedReachable = [...kitchenMap.keys()].some(kId => {
      const kStock = effectiveStocks.get(kId)?.[order.item] || 0;
      if (kStock <= 0) return false;
      return Boolean(findPath(cityData, kId, order.customerId, activeBlockedEdge));
    });
    if (!anyStockedReachable) {
      reachabilityErrors++;
      errors.push({
        code: 'NO_STOCKED_REACHABLE_KITCHEN',
        path: `orders.${idx}`,
        message: `No reachable kitchen stocks "${order.item}" for customer ${order.customerId}`
      });
    }
  });

  // Riders must not be isolated: able to reach at least one customer or another kitchen
  const customerIds = [...customerMap.keys()];
  const kitchenIds = [...kitchenMap.keys()];
  for (const rider of cityData.riders || []) {
    const canReachCustomer = customerIds.some(cId =>
      Boolean(findPath(cityData, rider.baseNodeId, cId, activeBlockedEdge))
    );
    const canReachOtherKitchen = kitchenIds.some(
      kId =>
        kId !== rider.baseNodeId &&
        Boolean(findPath(cityData, rider.baseNodeId, kId, activeBlockedEdge))
    );
    if (!canReachCustomer && !canReachOtherKitchen) {
      reachabilityErrors++;
      errors.push({
        code: 'RIDER_ISOLATED',
        path: `riders.${rider.id}`,
        message: `Rider ${rider.name} cannot reach any customer or any other kitchen`
      });
    }
  }

  checks.push({
    id: 'reachability',
    label: 'Dijkstra Reachability',
    passed: reachabilityErrors === 0,
    detail:
      reachabilityErrors === 0
        ? 'All orders & riders connected'
        : `${reachabilityErrors} unreachable route(s)`
  });

  // 6. Timing & rider feasibility
  let timingErrors = 0;
  const riders = cityData.riders || [];
  const riderCount = Math.max(1, riders.length);
  const riderSpeeds = riders
    .map(r => r.speed)
    .filter(s => typeof s === 'number' && Number.isFinite(s) && s > 0);
  const slowestRiderSpeed = riderSpeeds.length > 0 ? Math.min(...riderSpeeds) : 1;

  let totalTravelWorkSec = 0;
  const spawnClusters = new Map();

  wave.orders.forEach((order, idx) => {
    if (order.spawnAtSec < 0 || order.spawnAtSec >= wave.durationSec) {
      timingErrors++;
      errors.push({
        code: 'INVALID_SPAWN_TIME',
        path: `orders.${idx}.spawnAtSec`,
        message: `Order ${order.id} spawnAtSec (${order.spawnAtSec}s) must be in [0, ${wave.durationSec}s)`
      });
    }

    if (customerMap.has(order.customerId) && kitchenMap.has(order.preferredKitchenId)) {
      const path = findPath(
        cityData,
        order.preferredKitchenId,
        order.customerId,
        activeBlockedEdge
      );
      if (path) {
        const minTravelSec = path.distance / slowestRiderSpeed;
        const minRealisticDeadline = Math.ceil(minTravelSec) + 6;
        if (order.deadlineSec <= minRealisticDeadline) {
          timingErrors++;
          errors.push({
            code: 'IMPOSSIBLE_DEADLINE',
            path: `orders.${idx}.deadlineSec`,
            message: `Order ${order.id} deadline (${order.deadlineSec}s) is too short (min > ${minRealisticDeadline}s)`
          });
        }

        // Estimated rider time per order including returning for the next pickup
        const serviceSec = (path.distance * 2) / slowestRiderSpeed;
        totalTravelWorkSec += serviceSec;

        const clusterKey = order.spawnAtSec;
        if (!spawnClusters.has(clusterKey)) spawnClusters.set(clusterKey, []);
        spawnClusters.get(clusterKey).push({ order, idx, serviceSec });
      }
    }
  });

  // Cumulative rider workload must fit inside the wave duration
  if (totalTravelWorkSec > riderCount * wave.durationSec) {
    timingErrors++;
    errors.push({
      code: 'INSUFFICIENT_RIDER_CAPACITY',
      path: 'orders',
      message: `Cumulative rider workload (${totalTravelWorkSec.toFixed(1)}s) exceeds ${riderCount} rider(s) × ${wave.durationSec}s`
    });
  }

  // Simultaneous bursts: orders spawned together must fit rider capacity by each deadline
  for (const cluster of spawnClusters.values()) {
    const sorted = [...cluster].sort((a, b) => a.order.deadlineSec - b.order.deadlineSec);
    let cumulativeWorkSec = 0;
    let burstFlagged = false;
    for (const entry of sorted) {
      cumulativeWorkSec += entry.serviceSec;
      const capacityByDeadline = riderCount * entry.order.deadlineSec;
      if (!burstFlagged && cumulativeWorkSec > capacityByDeadline) {
        burstFlagged = true;
        timingErrors++;
        errors.push({
          code: 'RIDER_CONTENTION',
          path: `orders.${entry.idx}`,
          message: `Order ${entry.order.id} burst is not deliverable: ${cumulativeWorkSec.toFixed(1)}s of rider work due within ${entry.order.deadlineSec}s exceeds ${riderCount} rider(s) capacity (${capacityByDeadline.toFixed(1)}s)`
        });
      }
    }
  }

  checks.push({
    id: 'timing',
    label: 'Timing Feasibility',
    passed: timingErrors === 0,
    detail: timingErrors === 0 ? 'All deadlines realistic' : `${timingErrors} timing error(s)`
  });

  // 7. Stock solvability
  const itemDemand = Object.fromEntries(VALID_ITEMS.map(item => [item, 0]));
  for (const order of wave.orders) {
    if (VALID_ITEMS.includes(order.item)) {
      itemDemand[order.item]++;
    }
  }

  let stockErrors = 0;
  for (const item of VALID_ITEMS) {
    if (itemDemand[item] > cityTotalStock[item]) {
      stockErrors++;
      errors.push({
        code: 'STOCK_DEFICIT',
        path: `kitchenStockOverrides.${item}`,
        message: `Stock deficit for "${item}": ${itemDemand[item]} ordered vs ${cityTotalStock[item]} city-wide stock`
      });
    }
  }

  checks.push({
    id: 'stock',
    label: 'City-Wide Stock Solvability',
    passed: stockErrors === 0,
    detail: stockErrors === 0 ? 'Supply >= demand for all items' : `${stockErrors} item deficit(s)`
  });

  return {
    ok: errors.length === 0,
    wave: errors.length === 0 ? wave : null,
    errors,
    checks
  };
}

export function validateAllWaves(cityData) {
  return (cityData.waves || []).map(wave => {
    const result = validateWaveScenario(wave, cityData);
    return {
      waveId: wave.id,
      waveName: wave.name,
      orderCount: wave.orders?.length || 0,
      ok: result.ok,
      passedChecks: result.checks.filter(c => c.passed).length,
      totalChecks: result.checks.length,
      errors: result.errors
    };
  });
}
