// Pure JavaScript game engine - NO React imports
import { previewDispatch, previewReroute, previewDrop } from './ripplePreview.js';

// Graph pathfinding using Dijkstra
export function findPath(city, fromNodeId, toNodeId, blockedEdgeId = null) {
  if (fromNodeId === toNodeId) {
    const node = city.nodes.find(n => n.id === fromNodeId);
    return { nodeIds: [fromNodeId], points: [{ x: node.x, y: node.y }], distance: 0 };
  }

  const nodeMap = new Map(city.nodes.map(n => [n.id, n]));
  const adjacency = new Map();
  
  // Build adjacency list
  city.nodes.forEach(n => adjacency.set(n.id, []));
  city.edges.forEach(edge => {
    if (blockedEdgeId && edge.id === blockedEdgeId) return; // Skip blocked edge
    adjacency.get(edge.from).push({ to: edge.to, distance: edge.distance });
    adjacency.get(edge.to).push({ to: edge.from, distance: edge.distance });
  });

  // Dijkstra
  const distances = new Map();
  const previous = new Map();
  const unvisited = new Set(city.nodes.map(n => n.id));
  
  city.nodes.forEach(n => distances.set(n.id, Infinity));
  distances.set(fromNodeId, 0);

  while (unvisited.size > 0) {
    let current = null;
    let minDist = Infinity;
    for (const nodeId of unvisited) {
      if (distances.get(nodeId) < minDist) {
        minDist = distances.get(nodeId);
        current = nodeId;
      }
    }

    if (current === null || minDist === Infinity) break;
    if (current === toNodeId) break;

    unvisited.delete(current);

    const neighbors = adjacency.get(current) || [];
    for (const { to, distance } of neighbors) {
      if (!unvisited.has(to)) continue;
      const alt = distances.get(current) + distance;
      if (alt < distances.get(to)) {
        distances.set(to, alt);
        previous.set(to, current);
      }
    }
  }

  // Reconstruct path
  if (!previous.has(toNodeId) && fromNodeId !== toNodeId) {
    return null; // No path found
  }

  const nodeIds = [];
  let u = toNodeId;
  while (u) {
    nodeIds.unshift(u);
    u = previous.get(u);
  }

  const points = nodeIds.map(id => {
    const n = nodeMap.get(id);
    return { x: n.x, y: n.y };
  });

  return { nodeIds, points, distance: distances.get(toNodeId) };
}

// Count orders currently committed to a kitchen's queue:
// active/queued orders assigned to it plus pending orders already rerouted to it.
export function countCommittedKitchenQueue(orders, kitchenId) {
  let count = 0;
  for (const o of orders) {
    if ((o.status === 'queued' || o.status === 'active') && o.assignedKitchenId === kitchenId) {
      count++;
    } else if (o.status === 'pending' && o.reroutedTo === kitchenId) {
      count++;
    }
  }
  return count;
}

// Create initial game state
export function createInitialGameState(cityData, waveId, mode = 'playing') {
  const wave = cityData.waves.find(w => w.id === waveId);
  if (!wave) throw new Error(`Wave ${waveId} not found`);

  // Apply kitchen stock overrides
  const kitchens = cityData.nodes.filter(n => n.type === 'kitchen').map(k => {
    const stock = { ...k.stock };
    if (wave.kitchenStockOverrides && wave.kitchenStockOverrides[k.id]) {
      Object.assign(stock, wave.kitchenStockOverrides[k.id]);
    }
    return { ...k, stock: { ...stock }, queueLoad: 0 };
  });

  const riders = cityData.riders.map(r => ({
    ...r,
    status: 'idle',
    currentNodeId: r.baseNodeId,
    orderId: null,
    path: null,
    pathProgress: 0,
    totalPathDistance: 0
  }));

  const orders = wave.orders.map(o => ({
    ...o,
    status: 'pending', // pending | queued | active | delivered | expired
    assignedKitchenId: null,
    assignedRiderId: null,
    timeRemaining: o.deadlineSec,
    spawnedAt: null,
    overloadPenaltyApplied: false
  }));

  return {
    phase: mode === 'demo' ? 'demo' : 'playing', // title | playing | demo | wave_clear | gameover
    city: cityData,
    wave,
    kitchens,
    riders,
    orders,
    elapsed: 0,
    score: 0,
    trust: 100,
    chaos: 0,
    combo: 0,
    peakCombo: 0,
    deliveredCount: 0,
    failedCount: 0,
    controlledDrops: 0,
    lastAction: null,
    events: [],
    popups: [],
    ripples: [],
    dominoChains: [],
    kitchenIncidents: Object.fromEntries(
      kitchens.map(k => [k.id, { overloads: 0, stockouts: 0, expiries: 0 }])
    ),
    shakeRemaining: 0,
    selectedOrderId: null
  };
}

// Main game tick
export function tickGame(state, dtSec) {
  const newState = {
    ...state,
    elapsed: state.elapsed + dtSec,
    shakeRemaining: Math.max(0, (state.shakeRemaining || 0) - dtSec),
    lastAction: null
  };
  const newPopups = state.popups.map(p => ({ ...p, age: p.age + dtSec })).filter(p => p.age < 2);
  const newRipples = (state.ripples || [])
    .map(r => ({ ...r, ageSec: r.ageSec + dtSec }))
    .filter(r => r.ageSec < r.durationSec);
  const newEvents = [...state.events];
  const newDominoChains = [...(state.dominoChains || [])];
  const newKitchenIncidents = { ...(state.kitchenIncidents || {}) };

  // Spawn orders
  const newOrders = state.orders.map(order => {
    if (order.status === 'pending' && order.spawnedAt === null && newState.elapsed >= order.spawnAtSec) {
      newEvents.push({
        time: newState.elapsed,
        type: 'order_spawned',
        orderId: order.id,
        message: `New order: ${order.label} for ${state.city.nodes.find(n => n.id === order.customerId).name}`
      });
      return { ...order, spawnedAt: newState.elapsed };
    }
    return order;
  });

  // Update order timers (only for spawned orders that aren't delivered/expired)
  const updatedOrders = newOrders.map(order => {
    if (order.spawnedAt !== null && order.status !== 'delivered' && order.status !== 'expired') {
      const newTimeRemaining = Math.max(0, order.timeRemaining - dtSec);
      
      // Check expiration
      if (newTimeRemaining === 0 && order.timeRemaining > 0) {
        const trustLoss = 10;
        const chaosGain = 12;
        newState.trust = Math.max(0, newState.trust - trustLoss);
        newState.chaos = Math.min(100, newState.chaos + chaosGain);
        newState.combo = 0;
        newState.failedCount++;

        const kitchenId = order.assignedKitchenId || order.preferredKitchenId;
        if (kitchenId && newKitchenIncidents[kitchenId]) {
          newKitchenIncidents[kitchenId] = {
            ...newKitchenIncidents[kitchenId],
            expiries: newKitchenIncidents[kitchenId].expiries + 1
          };
        }

        const customerNode = state.city.nodes.find(n => n.id === order.customerId);
        const kitchenNode = state.kitchens.find(k => k.id === kitchenId);
        newPopups.push({
          id: `exp-${order.id}`,
          x: customerNode.x,
          y: customerNode.y,
          text: 'EXPIRED!',
          color: '#ef4444',
          age: 0
        });

        newRipples.push({
          id: `ripple-exp-${order.id}-${newState.elapsed}`,
          originNodeId: order.customerId,
          affectedNodeIds: kitchenId ? [kitchenId] : [],
          affectedOrderIds: [order.id],
          severity: 'critical',
          ageSec: 0,
          durationSec: 1.4
        });

        newDominoChains.push({
          id: `chain-exp-${order.id}`,
          severity: 'critical',
          chaosImpact: chaosGain,
          kitchenId,
          steps: [
            `${order.label} timed out`,
            kitchenNode ? `Assigned: ${kitchenNode.name}` : 'Unfulfilled order',
            `Missed ${customerNode.name}`,
            `Expired (+${chaosGain}% Chaos)`
          ]
        });

        newState.shakeRemaining = 0.45;

        newEvents.push({
          time: newState.elapsed,
          type: 'order_expired',
          orderId: order.id,
          trustDelta: -trustLoss,
          chaosDelta: chaosGain,
          message: `Order ${order.label} expired at ${customerNode.name}`
        });

        return { ...order, status: 'expired', timeRemaining: 0 };
      }

      return { ...order, timeRemaining: newTimeRemaining };
    }
    return order;
  });

  // Update riders
  const updatedRiders = state.riders.map(rider => {
    if (rider.status === 'active' && rider.path) {
      const distanceToTravel = rider.speed * dtSec;
      const newProgress = rider.pathProgress + distanceToTravel;
      const order = updatedOrders.find(o => o.id === rider.orderId);
      const arrived = newProgress >= rider.totalPathDistance;

      if (arrived) {
        const destinationNodeId =
          order?.customerId ||
          rider.path.nodeIds?.[rider.path.nodeIds.length - 1] ||
          rider.currentNodeId;

        if (order && order.status === 'active') {
          // Delivery complete
          const speedBonus = Math.floor(order.timeRemaining * 2);
          const comboBonus = newState.combo * 20;
          const totalReward = order.reward + speedBonus + comboBonus;

          newState.score += totalReward;
          newState.combo++;
          newState.peakCombo = Math.max(newState.peakCombo || 0, newState.combo);
          newState.deliveredCount++;
          newState.chaos = Math.max(0, newState.chaos - 4);

          const customerNode = state.city.nodes.find(n => n.id === order.customerId);
          newPopups.push({
            id: `del-${order.id}`,
            x: customerNode.x,
            y: customerNode.y,
            text: `+₹${totalReward}`,
            color: '#10b981',
            age: 0
          });

          newEvents.push({
            time: newState.elapsed,
            type: 'order_delivered',
            orderId: order.id,
            riderId: rider.id,
            reward: totalReward,
            message: `${rider.name} delivered ${order.label} to ${customerNode.name} (+₹${totalReward})`
          });

          // Update order
          const orderIndex = updatedOrders.findIndex(o => o.id === order.id);
          updatedOrders[orderIndex] = { ...order, status: 'delivered' };
        }

        // Always release the rider on arrival (also covers same-tick expiry race)
        return {
          ...rider,
          status: 'idle',
          currentNodeId: destinationNodeId,
          orderId: null,
          path: null,
          pathProgress: 0,
          totalPathDistance: 0
        };
      }

      // Order expired, dropped, or otherwise resolved before arrival: release the rider
      if (!order || order.status !== 'active') {
        return {
          ...rider,
          status: 'idle',
          currentNodeId: rider.currentNodeId || rider.baseNodeId,
          orderId: null,
          path: null,
          pathProgress: 0,
          totalPathDistance: 0
        };
      }

      return { ...rider, pathProgress: newProgress };
    }
    return rider;
  });

  // Check kitchen queue pressure
  const updatedKitchens = state.kitchens.map(kitchen => {
    const newQueueLoad = countCommittedKitchenQueue(updatedOrders, kitchen.id);

    if (newQueueLoad > kitchen.capacity && kitchen.queueLoad <= kitchen.capacity) {
      newEvents.push({
        time: newState.elapsed,
        type: 'kitchen_overload',
        kitchenId: kitchen.id,
        chaosDelta: 3,
        message: `${kitchen.name} is overloaded! (${newQueueLoad}/${kitchen.capacity})`
      });
      newState.chaos = Math.min(100, newState.chaos + 3);

      newPopups.push({
        id: `overload-${kitchen.id}-${Date.now()}`,
        x: kitchen.x,
        y: kitchen.y,
        text: 'OVERLOAD!',
        color: '#f59e0b',
        age: 0
      });
    }

    return { ...kitchen, queueLoad: newQueueLoad };
  });

  // Check end conditions
  let newPhase = newState.phase;
  if (newState.phase === 'playing') {
    if (newState.chaos >= 100) {
      newPhase = 'gameover';
      newEvents.push({
        time: newState.elapsed,
        type: 'game_over',
        message: 'Chaos reached 100%! Game Over.'
      });
    } else if (newState.trust <= 0) {
      newPhase = 'gameover';
      newEvents.push({
        time: newState.elapsed,
        type: 'game_over',
        message: 'Trust collapsed to 0%! Game Over.'
      });
    }
  }

  const allOrdersResolved =
    updatedOrders.length > 0 &&
    updatedOrders.every(
      o => o.spawnedAt !== null && (o.status === 'delivered' || o.status === 'expired')
    );

  // gameover takes precedence over wave_clear (newPhase, not stale newState.phase)
  if (allOrdersResolved && newPhase === 'playing') {
    if (newState.deliveredCount > 0 && newState.trust > 0 && newState.chaos < 100) {
      newPhase = 'wave_clear';
      newEvents.push({
        time: newState.elapsed,
        type: 'wave_clear',
        message: `Wave ${state.wave.name} cleared!`
      });
    } else {
      newPhase = 'gameover';
      newEvents.push({
        time: newState.elapsed,
        type: 'game_over',
        message:
          newState.deliveredCount === 0
            ? 'No orders delivered! Game Over.'
            : 'Wave failed! Game Over.'
      });
    }
  }

  return {
    ...newState,
    phase: newPhase,
    orders: updatedOrders,
    riders: updatedRiders,
    kitchens: updatedKitchens,
    events: newEvents,
    popups: newPopups,
    ripples: newRipples,
    dominoChains: newDominoChains,
    kitchenIncidents: newKitchenIncidents
  };
}

// Player action: Dispatch order
export function dispatchOrder(state, orderId, kitchenId, riderId = null) {
  const order = state.orders.find(o => o.id === orderId);
  if (!order || order.status !== 'pending') {
    return {
      ...state,
      lastAction: { ok: false, type: 'dispatch', reason: 'not_pending' },
      events: [...state.events, {
        time: state.elapsed,
        type: 'dispatch_failed',
        orderId,
        message: 'Order cannot be dispatched'
      }]
    };
  }

  const kitchen = state.kitchens.find(k => k.id === kitchenId);
  if (!kitchen) {
    return {
      ...state,
      lastAction: { ok: false, type: 'dispatch', reason: 'invalid_kitchen' }
    };
  }

  const impact = previewDispatch(state, orderId, kitchenId);

  // Check stock
  if (!kitchen.stock[order.item] || kitchen.stock[order.item] <= 0) {
    const newPopups = [...state.popups, {
      id: `stock-${orderId}-${Date.now()}`,
      x: kitchen.x,
      y: kitchen.y,
      text: `${order.item.toUpperCase()} OUT!`,
      color: '#ef4444',
      age: 0
    }];

    const newKitchenIncidents = { ...(state.kitchenIncidents || {}) };
    if (newKitchenIncidents[kitchenId]) {
      newKitchenIncidents[kitchenId] = {
        ...newKitchenIncidents[kitchenId],
        stockouts: newKitchenIncidents[kitchenId].stockouts + 1
      };
    }

    const newRipples = [
      ...(state.ripples || []),
      {
        id: `ripple-stock-${orderId}-${state.elapsed}`,
        originNodeId: kitchenId,
        affectedNodeIds: [order.customerId],
        affectedOrderIds: [orderId],
        severity: 'critical',
        ageSec: 0,
        durationSec: 1.4
      }
    ];

    return {
      ...state,
      popups: newPopups,
      ripples: newRipples,
      kitchenIncidents: newKitchenIncidents,
      lastAction: { ok: false, type: 'dispatch', reason: 'stockout' },
      events: [...state.events, {
        time: state.elapsed,
        type: 'stock_error',
        orderId,
        kitchenId,
        message: `${kitchen.name} has no ${order.item} in stock!`
      }]
    };
  }

  // Auto-pick rider if not specified
  let selectedRider = riderId ? state.riders.find(r => r.id === riderId) : null;
  if (!selectedRider) {
    // Pick closest idle rider
    const idleRiders = state.riders.filter(r => r.status === 'idle');
    if (idleRiders.length === 0) {
      return {
        ...state,
        lastAction: { ok: false, type: 'dispatch', reason: 'no_riders' },
        events: [...state.events, {
          time: state.elapsed,
          type: 'dispatch_failed',
          orderId,
          message: 'No riders available'
        }]
      };
    }

    // Pick rider closest to kitchen
    selectedRider = idleRiders.reduce((best, r) => {
      const rPath = findPath(state.city, r.currentNodeId, kitchenId, state.wave.blockedEdgeId);
      const bestPath = findPath(state.city, best.currentNodeId, kitchenId, state.wave.blockedEdgeId);
      if (!rPath) return best;
      if (!bestPath) return r;
      return rPath.distance < bestPath.distance ? r : best;
    });
  }

  if (!selectedRider || selectedRider.status !== 'idle') {
    return {
      ...state,
      lastAction: { ok: false, type: 'dispatch', reason: 'no_riders' }
    };
  }

  // Calculate path: rider -> kitchen -> customer
  const pathToKitchen = findPath(state.city, selectedRider.currentNodeId, kitchenId, state.wave.blockedEdgeId);
  const pathToCustomer = findPath(state.city, kitchenId, order.customerId, state.wave.blockedEdgeId);

  if (!pathToKitchen || !pathToCustomer) {
    return {
      ...state,
      lastAction: { ok: false, type: 'dispatch', reason: 'no_path' },
      events: [...state.events, {
        time: state.elapsed,
        type: 'dispatch_failed',
        orderId,
        message: 'No valid path available'
      }]
    };
  }

  // Combine paths
  const fullPath = {
    nodeIds: [...pathToKitchen.nodeIds, ...pathToCustomer.nodeIds.slice(1)],
    points: [...pathToKitchen.points, ...pathToCustomer.points.slice(1)],
    distance: pathToKitchen.distance + pathToCustomer.distance
  };

  // Update order & apply prep delay to affected orders if overloaded
  const affectedSet = new Set(impact?.affectedOrderIds || []);
  const prepDelaySec = impact?.prepDelaySec || 0;

  const updatedOrders = state.orders.map(o => {
    if (o.id === orderId) {
      const next = {
        ...o,
        status: 'active',
        assignedKitchenId: kitchenId,
        assignedRiderId: selectedRider.id,
        overloadPenaltyApplied: false
      };
      delete next.reroutedTo;
      return next;
    }
    if (affectedSet.has(o.id) && prepDelaySec > 0) {
      return {
        ...o,
        timeRemaining: Math.max(0.1, o.timeRemaining - prepDelaySec)
      };
    }
    return o;
  });

  // Update kitchen stock & queue load (never deduct below zero)
  const updatedKitchens = state.kitchens.map(k => {
    const nextQueueLoad = countCommittedKitchenQueue(updatedOrders, k.id);
    if (k.id === kitchenId) {
      const currentStock = k.stock[order.item] || 0;
      return {
        ...k,
        queueLoad: nextQueueLoad,
        stock: {
          ...k.stock,
          [order.item]: Math.max(0, currentStock - 1)
        }
      };
    }
    return { ...k, queueLoad: nextQueueLoad };
  });

  // Update rider
  const updatedRiders = state.riders.map(r => {
    if (r.id === selectedRider.id) {
      return {
        ...r,
        status: 'active',
        orderId,
        path: fullPath,
        pathProgress: 0,
        totalPathDistance: fullPath.distance
      };
    }
    return r;
  });

  const customerNode = state.city.nodes.find(n => n.id === order.customerId);
  let nextTrust = state.trust;
  let nextChaos = state.chaos;
  let nextShakeRemaining = state.shakeRemaining || 0;
  const newRipples = [...(state.ripples || [])];
  const newDominoChains = [...(state.dominoChains || [])];
  const newKitchenIncidents = { ...(state.kitchenIncidents || {}) };
  const newPopups = [...state.popups];
  const extraEvents = [];

  if (impact && impact.overloadsKitchen && impact.chaosDelta > 0) {
    nextTrust = Math.max(0, nextTrust + impact.trustDelta);
    nextChaos = Math.min(100, nextChaos + impact.chaosDelta);
    if (impact.severity === 'critical' || impact.chaosDelta >= 10) {
      nextShakeRemaining = 0.45;
    }
    if (newKitchenIncidents[kitchenId]) {
      newKitchenIncidents[kitchenId] = {
        ...newKitchenIncidents[kitchenId],
        overloads: newKitchenIncidents[kitchenId].overloads + 1
      };
    }
    newRipples.push({
      id: `ripple-disp-${orderId}-${state.elapsed}`,
      originNodeId: kitchenId,
      affectedNodeIds: impact.affectedCustomerIds,
      affectedOrderIds: impact.affectedOrderIds,
      severity: impact.severity,
      ageSec: 0,
      durationSec: 1.4
    });
    newDominoChains.push({
      id: `chain-disp-${orderId}-${state.elapsed}`,
      severity: impact.severity,
      chaosImpact: impact.chaosDelta,
      kitchenId,
      steps: [
        `Dispatched ${order.label}`,
        `Assigned to ${kitchen.name}`,
        `Queue overload (${impact.queueAfter}/${impact.capacity})`,
        `${impact.affectedOrderIds.length} orders delayed (+${impact.chaosDelta}% Chaos)`
      ]
    });
    newPopups.push({
      id: `ov-disp-${kitchenId}-${Date.now()}`,
      x: kitchen.x,
      y: kitchen.y,
      text: `OVERLOAD +${impact.chaosDelta}%`,
      color: '#ef4444',
      age: 0
    });
    extraEvents.push({
      time: state.elapsed,
      type: 'domino_overload',
      kitchenId,
      chaosDelta: impact.chaosDelta,
      message: `${kitchen.name} overloaded (${impact.queueAfter}/${impact.capacity}) — ${impact.affectedOrderIds.length} orders delayed!`
    });
  }

  return {
    ...state,
    orders: updatedOrders,
    riders: updatedRiders,
    kitchens: updatedKitchens,
    trust: nextTrust,
    chaos: nextChaos,
    shakeRemaining: nextShakeRemaining,
    ripples: newRipples,
    dominoChains: newDominoChains,
    kitchenIncidents: newKitchenIncidents,
    popups: newPopups,
    selectedOrderId: null,
    lastAction: { ok: true, type: 'dispatch' },
    events: [...state.events, {
      time: state.elapsed,
      type: 'order_dispatched',
      orderId,
      riderId: selectedRider.id,
      kitchenId,
      message: `${selectedRider.name} picking up ${order.label} from ${kitchen.name} → ${customerNode.name}`
    }, ...extraEvents]
  };
}

// Player action: Reroute order
export function rerouteOrder(state, orderId, targetKitchenId) {
  const order = state.orders.find(o => o.id === orderId);
  if (!order || (order.status !== 'pending' && order.status !== 'queued')) {
    return {
      ...state,
      lastAction: { ok: false, type: 'reroute', reason: 'not_pending' }
    };
  }

  const targetKitchen = state.kitchens.find(k => k.id === targetKitchenId);
  if (!targetKitchen || !targetKitchen.stock[order.item] || targetKitchen.stock[order.item] <= 0) {
    const newKitchenIncidents = { ...(state.kitchenIncidents || {}) };
    if (targetKitchen && newKitchenIncidents[targetKitchenId]) {
      newKitchenIncidents[targetKitchenId] = {
        ...newKitchenIncidents[targetKitchenId],
        stockouts: newKitchenIncidents[targetKitchenId].stockouts + 1
      };
    }
    return {
      ...state,
      kitchenIncidents: newKitchenIncidents,
      lastAction: {
        ok: false,
        type: 'reroute',
        reason: targetKitchen ? 'stockout' : 'invalid_kitchen'
      },
      events: [...state.events, {
        time: state.elapsed,
        type: 'reroute_failed',
        orderId,
        message: `Cannot reroute: ${targetKitchen?.name || 'Kitchen'} has no ${order.item}`
      }]
    };
  }

  const impact = previewReroute(state, orderId, targetKitchenId);
  const affectedSet = new Set(impact?.affectedOrderIds || []);
  const prepDelaySec = impact?.prepDelaySec || 0;
  const appliedOverloadPenalty = Boolean(impact && impact.overloadsKitchen && impact.chaosDelta > 0);

  const updatedOrders = state.orders.map(o => {
    if (o.id === orderId) {
      return {
        ...o,
        preferredKitchenId: targetKitchenId,
        reroutedTo: targetKitchenId,
        overloadPenaltyApplied: appliedOverloadPenalty,
        status: 'pending'
      };
    }
    if (affectedSet.has(o.id) && prepDelaySec > 0) {
      return {
        ...o,
        timeRemaining: Math.max(0.1, o.timeRemaining - prepDelaySec)
      };
    }
    return o;
  });

  const updatedKitchens = state.kitchens.map(k => ({
    ...k,
    queueLoad: countCommittedKitchenQueue(updatedOrders, k.id)
  }));

  let nextTrust = state.trust;
  let nextChaos = state.chaos;
  let nextShakeRemaining = state.shakeRemaining || 0;
  const newRipples = [...(state.ripples || [])];
  const newDominoChains = [...(state.dominoChains || [])];
  const newKitchenIncidents = { ...(state.kitchenIncidents || {}) };
  const newPopups = [...state.popups];
  const extraEvents = [];

  if (impact && impact.overloadsKitchen && impact.chaosDelta > 0) {
    nextTrust = Math.max(0, nextTrust + impact.trustDelta);
    nextChaos = Math.min(100, nextChaos + impact.chaosDelta);
    if (impact.severity === 'critical' || impact.chaosDelta >= 10) {
      nextShakeRemaining = 0.45;
    }
    if (newKitchenIncidents[targetKitchenId]) {
      newKitchenIncidents[targetKitchenId] = {
        ...newKitchenIncidents[targetKitchenId],
        overloads: newKitchenIncidents[targetKitchenId].overloads + 1
      };
    }

    const fromKitchen = state.kitchens.find(k => k.id === order.preferredKitchenId);
    const fromStock = fromKitchen?.stock[order.item] || 0;

    newRipples.push({
      id: `ripple-reroute-${orderId}-${state.elapsed}`,
      originNodeId: targetKitchenId,
      affectedNodeIds: impact.affectedCustomerIds,
      affectedOrderIds: impact.affectedOrderIds,
      severity: impact.severity,
      ageSec: 0,
      durationSec: 1.4
    });

    newDominoChains.push({
      id: `chain-reroute-${orderId}-${state.elapsed}`,
      severity: impact.severity,
      chaosImpact: impact.chaosDelta,
      kitchenId: targetKitchenId,
      steps: [
        fromStock === 0
          ? `${order.item} out at ${fromKitchen?.name || 'origin'}`
          : `Left ${fromKitchen?.name || 'origin'}`,
        `Rerouted to ${targetKitchen.name}`,
        `Queue overload (${impact.queueAfter}/${impact.capacity})`,
        `${impact.affectedOrderIds.length} orders delayed (+${impact.chaosDelta}% Chaos)`
      ]
    });

    newPopups.push({
      id: `ov-reroute-${targetKitchenId}-${Date.now()}`,
      x: targetKitchen.x,
      y: targetKitchen.y,
      text: `CASCADE +${impact.chaosDelta}%`,
      color: '#ef4444',
      age: 0
    });

    extraEvents.push({
      time: state.elapsed,
      type: 'domino_overload',
      kitchenId: targetKitchenId,
      chaosDelta: impact.chaosDelta,
      message: `Reroute overloaded ${targetKitchen.name} (${impact.queueAfter}/${impact.capacity}) — +${impact.chaosDelta}% Chaos!`
    });
  } else {
    newRipples.push({
      id: `ripple-reroute-ok-${orderId}-${state.elapsed}`,
      originNodeId: targetKitchenId,
      affectedNodeIds: [order.customerId],
      affectedOrderIds: [],
      severity: impact?.severity || 'safe',
      ageSec: 0,
      durationSec: 1.0
    });
  }

  return {
    ...state,
    orders: updatedOrders,
    kitchens: updatedKitchens,
    trust: nextTrust,
    chaos: nextChaos,
    shakeRemaining: nextShakeRemaining,
    ripples: newRipples,
    dominoChains: newDominoChains,
    kitchenIncidents: newKitchenIncidents,
    popups: newPopups,
    lastAction: { ok: true, type: 'reroute' },
    events: [...state.events, {
      time: state.elapsed,
      type: 'order_rerouted',
      orderId,
      kitchenId: targetKitchenId,
      message: `Order ${order.label} rerouted to ${targetKitchen.name}`
    }, ...extraEvents]
  };
}

// Player action: Drop order
export function dropOrder(state, orderId) {
  const order = state.orders.find(o => o.id === orderId);
  if (!order) {
    return {
      ...state,
      lastAction: { ok: false, type: 'drop', reason: 'not_found' }
    };
  }
  if (order.status === 'active') {
    // Never drop an order that already has a rider en route
    return {
      ...state,
      lastAction: { ok: false, type: 'drop', reason: 'active_order' }
    };
  }
  if (order.status === 'delivered' || order.status === 'expired') {
    return {
      ...state,
      lastAction: { ok: false, type: 'drop', reason: 'not_pending' }
    };
  }

  const impact = previewDrop(state, orderId);
  const trustLoss = Math.abs(impact?.trustDelta ?? -5);
  const chaosGain = impact?.chaosDelta ?? 6;

  const updatedOrders = state.orders.map(o => {
    if (o.id === orderId) {
      const next = { ...o, status: 'expired', overloadPenaltyApplied: false };
      delete next.reroutedTo;
      return next;
    }
    return o;
  });

  const updatedKitchens = state.kitchens.map(k => ({
    ...k,
    queueLoad: countCommittedKitchenQueue(updatedOrders, k.id)
  }));

  // Defensive rider release (active orders are rejected above, so this is a no-op normally)
  const updatedRiders = state.riders.map(r => {
    if (r.orderId !== orderId) return r;
    return {
      ...r,
      status: 'idle',
      currentNodeId: r.currentNodeId || r.baseNodeId,
      orderId: null,
      path: null,
      pathProgress: 0,
      totalPathDistance: 0
    };
  });

  const customerNode = state.city.nodes.find(n => n.id === order.customerId);
  const newRipples = [
    ...(state.ripples || []),
    {
      id: `ripple-drop-${orderId}-${state.elapsed}`,
      originNodeId: order.customerId,
      affectedNodeIds: [],
      affectedOrderIds: [orderId],
      severity: 'warn',
      ageSec: 0,
      durationSec: 1.2
    }
  ];

  return {
    ...state,
    orders: updatedOrders,
    riders: updatedRiders,
    kitchens: updatedKitchens,
    trust: Math.max(0, state.trust - trustLoss),
    chaos: Math.min(100, state.chaos + chaosGain),
    combo: 0,
    failedCount: state.failedCount + 1,
    controlledDrops: (state.controlledDrops || 0) + 1,
    selectedOrderId: null,
    lastAction: { ok: true, type: 'drop' },
    ripples: newRipples,
    popups: [...state.popups, {
      id: `drop-${orderId}-${Date.now()}`,
      x: customerNode.x,
      y: customerNode.y,
      text: 'DROPPED',
      color: '#ef4444',
      age: 0
    }],
    events: [...state.events, {
      time: state.elapsed,
      type: 'order_dropped',
      orderId,
      trustDelta: -trustLoss,
      chaosDelta: chaosGain,
      message: `Order ${order.label} dropped (-${trustLoss} trust, +${chaosGain} chaos)`
    }]
  };
}

// LocalStorage helpers
export function loadBestScore() {
  try {
    const saved = localStorage.getItem('order404_best_score');
    if (!saved) return 0;
    const parsed = Number.parseInt(saved, 10);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
  } catch {
    return 0;
  }
}

export function saveBestScore(score) {
  try {
    const current = loadBestScore();
    if (score > current) {
      localStorage.setItem('order404_best_score', score.toString());
    }
  } catch {
    // Ignore localStorage errors
  }
}
