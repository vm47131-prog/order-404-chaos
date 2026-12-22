// Pure JavaScript Domino Vision preview engine - NO React imports

export function findShortestPath(city, fromNodeId, toNodeId, blockedEdgeId = null) {
  if (fromNodeId === toNodeId) {
    const node = city.nodes.find(n => n.id === fromNodeId);
    return node ? { nodeIds: [fromNodeId], points: [{ x: node.x, y: node.y }], distance: 0 } : null;
  }

  const nodeMap = new Map(city.nodes.map(n => [n.id, n]));
  const adjacency = new Map();

  city.nodes.forEach(n => adjacency.set(n.id, []));
  city.edges.forEach(edge => {
    if (blockedEdgeId && edge.id === blockedEdgeId) return;
    adjacency.get(edge.from)?.push({ to: edge.to, distance: edge.distance });
    adjacency.get(edge.to)?.push({ to: edge.from, distance: edge.distance });
  });

  const distances = new Map();
  const previous = new Map();
  const unvisited = new Set(city.nodes.map(n => n.id));

  city.nodes.forEach(n => distances.set(n.id, Infinity));
  distances.set(fromNodeId, 0);

  while (unvisited.size > 0) {
    let current = null;
    let minDist = Infinity;
    for (const nodeId of unvisited) {
      const d = distances.get(nodeId);
      if (d < minDist) {
        minDist = d;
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

  if (!previous.has(toNodeId) && fromNodeId !== toNodeId) {
    return null;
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

function getKitchenActiveOrders(state, kitchenId, excludeOrderId = null) {
  return state.orders.filter(
    o =>
      o.id !== excludeOrderId &&
      o.assignedKitchenId === kitchenId &&
      (o.status === 'queued' || o.status === 'active')
  );
}

// Orders committed to a kitchen's queue: active/queued assigned orders plus
// pending orders already rerouted to that kitchen (mirrors engine queueLoad).
function getCommittedKitchenOrders(state, kitchenId, excludeOrderId = null) {
  return state.orders.filter(
    o =>
      o.id !== excludeOrderId &&
      (((o.status === 'queued' || o.status === 'active') && o.assignedKitchenId === kitchenId) ||
        (o.status === 'pending' && o.reroutedTo === kitchenId))
  );
}

function buildOverloadImpact(kitchen, queueAfter, affectedOrders) {
  const affectedOrderIds = affectedOrders.map(o => o.id);
  const affectedCustomerIds = [...new Set(affectedOrders.map(o => o.customerId))];
  const prepDelaySec = 5;
  const chaosDelta = 4 + affectedOrderIds.length * 5;
  const trustDelta = -(2 + affectedOrderIds.length);
  const reasons = [
    `${kitchen.name} ${queueAfter}/${kitchen.capacity} overload`,
    affectedOrderIds.length > 0
      ? `${affectedOrderIds.length} active order${affectedOrderIds.length === 1 ? '' : 's'} delayed +${prepDelaySec}s`
      : `Queue exceeds capacity`,
    `Chaos +${chaosDelta}%`
  ];

  return {
    affectedOrderIds,
    affectedCustomerIds,
    prepDelaySec,
    chaosDelta,
    trustDelta,
    severity: 'critical',
    badgeText: 'OVERLOAD',
    reasons
  };
}

export function previewDispatch(state, orderId, kitchenId) {
  const order = state.orders.find(o => o.id === orderId);
  const kitchen = state.kitchens.find(k => k.id === kitchenId);

  if (!order || !kitchen) {
    return null;
  }

  const stockLeft = kitchen.stock[order.item] || 0;
  const affectedOrders = getKitchenActiveOrders(state, kitchenId, orderId);
  const committedOrders = getCommittedKitchenOrders(state, kitchenId, orderId);
  const queueBefore = committedOrders.length;
  const capacity = kitchen.capacity;

  if (stockLeft <= 0) {
    return {
      actionType: 'dispatch',
      orderId,
      fromKitchenId: order.preferredKitchenId,
      targetKitchenId: kitchenId,
      kitchenName: kitchen.name,
      queueBefore,
      queueAfter: queueBefore,
      capacity,
      stockLeft: 0,
      overloadsKitchen: false,
      affectedOrderIds: [orderId],
      affectedCustomerIds: [order.customerId],
      prepDelaySec: 0,
      trustDelta: 0,
      chaosDelta: 0,
      severity: 'critical',
      badgeText: 'STOCKOUT',
      reasons: [`${order.item} stockout at ${kitchen.name}`]
    };
  }

  const idleRiders = state.riders.filter(r => r.status === 'idle');
  if (idleRiders.length === 0) {
    return {
      actionType: 'dispatch',
      orderId,
      fromKitchenId: order.preferredKitchenId,
      targetKitchenId: kitchenId,
      kitchenName: kitchen.name,
      queueBefore,
      queueAfter: queueBefore,
      capacity,
      stockLeft,
      overloadsKitchen: false,
      affectedOrderIds: [],
      affectedCustomerIds: [],
      prepDelaySec: 0,
      trustDelta: 0,
      chaosDelta: 0,
      severity: 'critical',
      badgeText: 'NO RIDERS',
      reasons: ['No idle riders available']
    };
  }

  const pathToCustomer = findShortestPath(
    state.city,
    kitchenId,
    order.customerId,
    state.wave?.blockedEdgeId
  );
  if (!pathToCustomer) {
    return {
      actionType: 'dispatch',
      orderId,
      fromKitchenId: order.preferredKitchenId,
      targetKitchenId: kitchenId,
      kitchenName: kitchen.name,
      queueBefore,
      queueAfter: queueBefore,
      capacity,
      stockLeft,
      overloadsKitchen: false,
      affectedOrderIds: [],
      affectedCustomerIds: [],
      prepDelaySec: 0,
      trustDelta: 0,
      chaosDelta: 0,
      severity: 'critical',
      badgeText: 'NO ROUTE',
      reasons: ['All routes to customer blocked']
    };
  }

  const queueAfter = queueBefore + 1;
  const overloadsKitchen = queueAfter > capacity;
  const alreadyPenalized =
    Boolean(order.overloadPenaltyApplied) && order.preferredKitchenId === kitchenId;

  if (overloadsKitchen && !alreadyPenalized) {
    const impact = buildOverloadImpact(kitchen, queueAfter, affectedOrders);
    return {
      actionType: 'dispatch',
      orderId,
      fromKitchenId: order.preferredKitchenId,
      targetKitchenId: kitchenId,
      kitchenName: kitchen.name,
      queueBefore,
      queueAfter,
      capacity,
      stockLeft,
      overloadsKitchen: true,
      ...impact
    };
  }

  if (overloadsKitchen && alreadyPenalized) {
    return {
      actionType: 'dispatch',
      orderId,
      fromKitchenId: order.preferredKitchenId,
      targetKitchenId: kitchenId,
      kitchenName: kitchen.name,
      queueBefore,
      queueAfter,
      capacity,
      stockLeft,
      overloadsKitchen: true,
      affectedOrderIds: [],
      affectedCustomerIds: [],
      prepDelaySec: 0,
      trustDelta: 0,
      chaosDelta: 0,
      severity: 'warn',
      badgeText: 'OVERLOADED',
      reasons: [`${kitchen.name} ${queueAfter}/${capacity} (reroute applied)`]
    };
  }

  if (queueAfter === capacity || stockLeft === 1) {
    const reasons = [];
    if (stockLeft === 1) reasons.push(`Last ${order.item} at ${kitchen.name}`);
    if (queueAfter === capacity) reasons.push(`${kitchen.name} at ${queueAfter}/${capacity} cap`);
    return {
      actionType: 'dispatch',
      orderId,
      fromKitchenId: order.preferredKitchenId,
      targetKitchenId: kitchenId,
      kitchenName: kitchen.name,
      queueBefore,
      queueAfter,
      capacity,
      stockLeft,
      overloadsKitchen: false,
      affectedOrderIds: [],
      affectedCustomerIds: [],
      prepDelaySec: 0,
      trustDelta: 0,
      chaosDelta: 0,
      severity: 'warn',
      badgeText: stockLeft === 1 ? 'LAST STOCK' : 'AT CAPACITY',
      reasons
    };
  }

  return {
    actionType: 'dispatch',
    orderId,
    fromKitchenId: order.preferredKitchenId,
    targetKitchenId: kitchenId,
    kitchenName: kitchen.name,
    queueBefore,
    queueAfter,
    capacity,
    stockLeft,
    overloadsKitchen: false,
    affectedOrderIds: [],
    affectedCustomerIds: [],
    prepDelaySec: 0,
    trustDelta: 0,
    chaosDelta: 0,
    severity: 'safe',
    badgeText: 'SAFE',
    reasons: [`${kitchen.name} ${queueAfter}/${capacity} load`, `${stockLeft - 1} ${order.item} left after`]
  };
}

export function previewReroute(state, orderId, targetKitchenId) {
  const order = state.orders.find(o => o.id === orderId);
  const targetKitchen = state.kitchens.find(k => k.id === targetKitchenId);

  if (!order || !targetKitchen) {
    return null;
  }

  const fromKitchenId = order.preferredKitchenId;
  const stockLeft = targetKitchen.stock[order.item] || 0;
  const affectedOrders = getKitchenActiveOrders(state, targetKitchenId, orderId);
  const committedOrders = getCommittedKitchenOrders(state, targetKitchenId, orderId);
  const queueBefore = committedOrders.length;
  const capacity = targetKitchen.capacity;

  if (stockLeft <= 0) {
    return {
      actionType: 'reroute',
      orderId,
      fromKitchenId,
      targetKitchenId,
      kitchenName: targetKitchen.name,
      queueBefore,
      queueAfter: queueBefore,
      capacity,
      stockLeft: 0,
      overloadsKitchen: false,
      affectedOrderIds: [orderId],
      affectedCustomerIds: [order.customerId],
      prepDelaySec: 0,
      trustDelta: 0,
      chaosDelta: 0,
      severity: 'critical',
      badgeText: 'OUT',
      reasons: [`${order.item} stockout at ${targetKitchen.name}`]
    };
  }

  const queueAfter = queueBefore + 1;
  const overloadsKitchen = queueAfter > capacity;

  if (overloadsKitchen) {
    const impact = buildOverloadImpact(targetKitchen, queueAfter, affectedOrders);
    return {
      actionType: 'reroute',
      orderId,
      fromKitchenId,
      targetKitchenId,
      kitchenName: targetKitchen.name,
      queueBefore,
      queueAfter,
      capacity,
      stockLeft,
      overloadsKitchen: true,
      ...impact
    };
  }

  if (queueAfter === capacity || stockLeft === 1) {
    const reasons = [];
    if (stockLeft === 1) reasons.push(`Last ${order.item} at ${targetKitchen.name}`);
    if (queueAfter === capacity) reasons.push(`${targetKitchen.name} at ${queueAfter}/${capacity} cap`);
    return {
      actionType: 'reroute',
      orderId,
      fromKitchenId,
      targetKitchenId,
      kitchenName: targetKitchen.name,
      queueBefore,
      queueAfter,
      capacity,
      stockLeft,
      overloadsKitchen: false,
      affectedOrderIds: [],
      affectedCustomerIds: [],
      prepDelaySec: 0,
      trustDelta: 0,
      chaosDelta: 0,
      severity: 'warn',
      badgeText: stockLeft === 1 ? 'LAST STOCK' : 'TIGHT CAP',
      reasons
    };
  }

  return {
    actionType: 'reroute',
    orderId,
    fromKitchenId,
    targetKitchenId,
    kitchenName: targetKitchen.name,
    queueBefore,
    queueAfter,
    capacity,
    stockLeft,
    overloadsKitchen: false,
    affectedOrderIds: [],
    affectedCustomerIds: [],
    prepDelaySec: 0,
    trustDelta: 0,
    chaosDelta: 0,
    severity: 'safe',
    badgeText: 'SAFE',
    reasons: [`${targetKitchen.name} ${queueAfter}/${capacity} load`, `Clean reroute — no cascade`]
  };
}

export function previewDrop(state, orderId) {
  const order = state.orders.find(o => o.id === orderId);
  if (!order) return null;

  const kitchen = state.kitchens.find(k => k.id === order.preferredKitchenId);

  return {
    actionType: 'drop',
    orderId,
    fromKitchenId: order.preferredKitchenId,
    targetKitchenId: order.preferredKitchenId,
    kitchenName: kitchen?.name || 'Kitchen',
    queueBefore: kitchen?.queueLoad || 0,
    queueAfter: kitchen?.queueLoad || 0,
    capacity: kitchen?.capacity || 2,
    stockLeft: kitchen?.stock[order.item] || 0,
    overloadsKitchen: false,
    affectedOrderIds: [],
    affectedCustomerIds: [order.customerId],
    prepDelaySec: 0,
    trustDelta: -5,
    chaosDelta: 6,
    severity: 'warn',
    badgeText: 'CONTROLLED DROP',
    reasons: ['Controlled drop prevents cascade', 'Trust -5, Chaos +6%']
  };
}
