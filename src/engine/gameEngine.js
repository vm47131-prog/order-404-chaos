// Pure JavaScript game engine - NO React imports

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
    spawnedAt: null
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
    deliveredCount: 0,
    failedCount: 0,
    events: [],
    popups: [],
    selectedOrderId: null
  };
}

// Main game tick
export function tickGame(state, dtSec) {
  const newState = { ...state, elapsed: state.elapsed + dtSec };
  const newPopups = state.popups.map(p => ({ ...p, age: p.age + dtSec })).filter(p => p.age < 2);
  const newEvents = [...state.events];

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

        const customerNode = state.city.nodes.find(n => n.id === order.customerId);
        newPopups.push({
          id: `exp-${order.id}`,
          x: customerNode.x,
          y: customerNode.y,
          text: 'EXPIRED!',
          color: '#ef4444',
          age: 0
        });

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
      let newProgress = rider.pathProgress + distanceToTravel;

      // Check delivery
      if (newProgress >= rider.totalPathDistance) {
        const order = updatedOrders.find(o => o.id === rider.orderId);
        if (order && order.status === 'active') {
          // Delivery complete
          const speedBonus = Math.floor(order.timeRemaining * 2);
          const comboBonus = newState.combo * 20;
          const totalReward = order.reward + speedBonus + comboBonus;
          
          newState.score += totalReward;
          newState.combo++;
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

          // Reset rider
          return {
            ...rider,
            status: 'idle',
            currentNodeId: order.customerId,
            orderId: null,
            path: null,
            pathProgress: 0,
            totalPathDistance: 0
          };
        }
      }

      return { ...rider, pathProgress: newProgress };
    }
    return rider;
  });

  // Check kitchen queue pressure
  const updatedKitchens = state.kitchens.map(kitchen => {
    const queuedOrders = updatedOrders.filter(
      o => o.assignedKitchenId === kitchen.id && (o.status === 'queued' || o.status === 'active')
    );
    const newQueueLoad = queuedOrders.length;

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
  if (newState.chaos >= 100 && newState.phase === 'playing') {
    newPhase = 'gameover';
    newEvents.push({
      time: newState.elapsed,
      type: 'game_over',
      message: 'Chaos reached 100%! Game Over.'
    });
  }

  const allOrdersResolved = updatedOrders
    .filter(o => o.spawnedAt !== null)
    .every(o => o.status === 'delivered' || o.status === 'expired');
  
  if (allOrdersResolved && newState.phase === 'playing' && updatedOrders.some(o => o.spawnedAt !== null)) {
    newPhase = 'wave_clear';
    newEvents.push({
      time: newState.elapsed,
      type: 'wave_clear',
      message: `Wave ${state.wave.name} cleared!`
    });
  }

  return {
    ...newState,
    phase: newPhase,
    orders: updatedOrders,
    riders: updatedRiders,
    kitchens: updatedKitchens,
    events: newEvents,
    popups: newPopups
  };
}

// Player action: Dispatch order
export function dispatchOrder(state, orderId, kitchenId, riderId = null) {
  const order = state.orders.find(o => o.id === orderId);
  if (!order || order.status !== 'pending') {
    return { ...state, events: [...state.events, {
      time: state.elapsed,
      type: 'dispatch_failed',
      orderId,
      message: 'Order cannot be dispatched'
    }] };
  }

  const kitchen = state.kitchens.find(k => k.id === kitchenId);
  if (!kitchen) return state;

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

    return {
      ...state,
      popups: newPopups,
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
    return state;
  }

  // Calculate path: rider -> kitchen -> customer
  const pathToKitchen = findPath(state.city, selectedRider.currentNodeId, kitchenId, state.wave.blockedEdgeId);
  const pathToCustomer = findPath(state.city, kitchenId, order.customerId, state.wave.blockedEdgeId);

  if (!pathToKitchen || !pathToCustomer) {
    return {
      ...state,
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

  // Update kitchen stock
  const updatedKitchens = state.kitchens.map(k => {
    if (k.id === kitchenId) {
      return {
        ...k,
        stock: {
          ...k.stock,
          [order.item]: k.stock[order.item] - 1
        }
      };
    }
    return k;
  });

  // Update order
  const updatedOrders = state.orders.map(o => {
    if (o.id === orderId) {
      return {
        ...o,
        status: 'active',
        assignedKitchenId: kitchenId,
        assignedRiderId: selectedRider.id
      };
    }
    return o;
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
  
  return {
    ...state,
    orders: updatedOrders,
    riders: updatedRiders,
    kitchens: updatedKitchens,
    selectedOrderId: null,
    events: [...state.events, {
      time: state.elapsed,
      type: 'order_dispatched',
      orderId,
      riderId: selectedRider.id,
      kitchenId,
      message: `${selectedRider.name} picking up ${order.label} from ${kitchen.name} → ${customerNode.name}`
    }]
  };
}

// Player action: Reroute order
export function rerouteOrder(state, orderId, targetKitchenId) {
  const order = state.orders.find(o => o.id === orderId);
  if (!order || (order.status !== 'pending' && order.status !== 'queued')) {
    return state;
  }

  const targetKitchen = state.kitchens.find(k => k.id === targetKitchenId);
  if (!targetKitchen || !targetKitchen.stock[order.item] || targetKitchen.stock[order.item] <= 0) {
    return {
      ...state,
      events: [...state.events, {
        time: state.elapsed,
        type: 'reroute_failed',
        orderId,
        message: `Cannot reroute: ${targetKitchen?.name || 'Kitchen'} has no ${order.item}`
      }]
    };
  }

  const updatedOrders = state.orders.map(o => {
    if (o.id === orderId) {
      return { ...o, preferredKitchenId: targetKitchenId, status: 'pending' };
    }
    return o;
  });

  return {
    ...state,
    orders: updatedOrders,
    events: [...state.events, {
      time: state.elapsed,
      type: 'order_rerouted',
      orderId,
      kitchenId: targetKitchenId,
      message: `Order ${order.label} rerouted to ${targetKitchen.name}`
    }]
  };
}

// Player action: Drop order
export function dropOrder(state, orderId) {
  const order = state.orders.find(o => o.id === orderId);
  if (!order || order.status === 'delivered' || order.status === 'expired') {
    return state;
  }

  const trustLoss = 5;
  const chaosGain = 6;

  const updatedOrders = state.orders.map(o => {
    if (o.id === orderId) {
      return { ...o, status: 'expired' };
    }
    return o;
  });

  const customerNode = state.city.nodes.find(n => n.id === order.customerId);

  return {
    ...state,
    orders: updatedOrders,
    trust: Math.max(0, state.trust - trustLoss),
    chaos: Math.min(100, state.chaos + chaosGain),
    combo: 0,
    failedCount: state.failedCount + 1,
    selectedOrderId: null,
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
    return saved ? parseInt(saved, 10) : 0;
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
