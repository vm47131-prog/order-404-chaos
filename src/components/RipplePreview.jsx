import React from 'react';

const SEVERITY_COLORS = {
  safe: '#10b981',
  warn: '#f59e0b',
  critical: '#ef4444'
};

function buildCurvedArcPath(from, to, curveOffset = 32) {
  const mx = (from.x + to.x) / 2;
  const my = (from.y + to.y) / 2;
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const len = Math.hypot(dx, dy) || 1;
  // Perpendicular offset for smooth arc
  const nx = -dy / len;
  const ny = dx / len;
  const cx = mx + nx * curveOffset;
  const cy = my + ny * curveOffset;
  return `M ${from.x} ${from.y} Q ${cx} ${cy} ${to.x} ${to.y}`;
}

export function RippleSvgLayer({ state, preview }) {
  const nodeMap = new Map(state.city.nodes.map(n => [n.id, n]));
  const ripples = state.ripples || [];

  const previewOrder = preview ? state.orders.find(o => o.id === preview.orderId) : null;
  const fromKitchen = preview?.fromKitchenId ? nodeMap.get(preview.fromKitchenId) : null;
  const targetKitchen = preview?.targetKitchenId ? nodeMap.get(preview.targetKitchenId) : null;
  const orderCustomer = previewOrder ? nodeMap.get(previewOrder.customerId) : null;
  const previewColor = preview ? SEVERITY_COLORS[preview.severity] || '#f59e0b' : '#f59e0b';

  return (
    <g className="pointer-events-none">
      {/* Post-commit shockwave ripples */}
      {ripples.map(ripple => {
        const origin = nodeMap.get(ripple.originNodeId);
        if (!origin) return null;
        const t = Math.min(1, ripple.ageSec / (ripple.durationSec || 1.4));
        const opacity = Math.max(0, 1 - t);
        const color = SEVERITY_COLORS[ripple.severity] || '#ef4444';

        return (
          <g key={ripple.id}>
            <circle
              cx={origin.x}
              cy={origin.y}
              r={20 + t * 90}
              fill="none"
              stroke={color}
              strokeWidth={3.5 * (1 - t * 0.5)}
              opacity={opacity * 0.85}
            />
            <circle
              cx={origin.x}
              cy={origin.y}
              r={10 + t * 55}
              fill="none"
              stroke={color}
              strokeWidth={2}
              opacity={opacity * 0.65}
              strokeDasharray="6,4"
            />
            {(ripple.affectedNodeIds || []).map(nodeId => {
              const affected = nodeMap.get(nodeId);
              if (!affected) return null;
              return (
                <circle
                  key={`${ripple.id}-${nodeId}`}
                  cx={affected.x}
                  cy={affected.y}
                  r={18 + t * 22}
                  fill="none"
                  stroke={color}
                  strokeWidth="3"
                  opacity={opacity * 0.9}
                />
              );
            })}
          </g>
        );
      })}

      {/* Pre-commit Domino Vision preview */}
      {preview && (
        <g>
          {/* Target kitchen highlight ring */}
          {targetKitchen && (
            <circle
              cx={targetKitchen.x}
              cy={targetKitchen.y}
              r="34"
              fill="none"
              stroke={previewColor}
              strokeWidth="3"
              strokeDasharray="8,5"
              className="ripple-march"
              opacity="0.95"
            />
          )}

          {/* Reroute arc: fromKitchen -> targetKitchen */}
          {preview.actionType === 'reroute' &&
            fromKitchen &&
            targetKitchen &&
            fromKitchen.id !== targetKitchen.id && (
              <path
                d={buildCurvedArcPath(fromKitchen, targetKitchen, -36)}
                fill="none"
                stroke={previewColor}
                strokeWidth="4"
                strokeDasharray="8,6"
                className="ripple-march"
                opacity="0.95"
              />
            )}

          {/* Primary delivery arc: targetKitchen -> orderCustomer */}
          {preview.actionType !== 'drop' && targetKitchen && orderCustomer && (
            <path
              d={buildCurvedArcPath(targetKitchen, orderCustomer, 26)}
              fill="none"
              stroke={previewColor}
              strokeWidth="3.5"
              strokeDasharray="7,6"
              className="ripple-march"
              opacity="0.85"
            />
          )}

          {/* Drop ring around customer */}
          {preview.actionType === 'drop' && orderCustomer && (
            <circle
              cx={orderCustomer.x}
              cy={orderCustomer.y}
              r="28"
              fill="none"
              stroke={previewColor}
              strokeWidth="3.5"
              strokeDasharray="6,4"
              className="ripple-march"
              opacity="0.9"
            />
          )}

          {/* Secondary cascade arcs to affected customers */}
          {targetKitchen &&
            (preview.affectedCustomerIds || []).map(custId => {
              const custNode = nodeMap.get(custId);
              if (!custNode) return null;
              return (
                <g key={`affected-${custId}`}>
                  <path
                    d={buildCurvedArcPath(targetKitchen, custNode, -28)}
                    fill="none"
                    stroke="#ef4444"
                    strokeWidth="3"
                    strokeDasharray="5,5"
                    className="ripple-march-fast"
                    opacity="0.9"
                  />
                  <circle
                    cx={custNode.x}
                    cy={custNode.y}
                    r="24"
                    fill="none"
                    stroke="#ef4444"
                    strokeWidth="2.5"
                    className="ripple-impact-pulse"
                  />
                </g>
              );
            })}
        </g>
      )}
    </g>
  );
}

export function RippleBanner({ preview }) {
  if (!preview) return null;

  const isCritical = preview.severity === 'critical';
  const isWarn = preview.severity === 'warn';

  const borderClass = isCritical
    ? 'border-red-500 bg-slate-950/92'
    : isWarn
    ? 'border-amber-400 bg-slate-950/92'
    : 'border-emerald-400 bg-slate-950/92';

  const badgeClass = isCritical
    ? 'bg-red-600 text-white'
    : isWarn
    ? 'bg-amber-500 text-slate-950'
    : 'bg-emerald-500 text-slate-950';

  const severityLabel = isCritical
    ? 'DOMINO RISK'
    : isWarn
    ? 'WARN'
    : 'SAFE';

  return (
    <div
      className={`pointer-events-none absolute bottom-2 left-2 sm:bottom-3 sm:left-3 z-20 max-w-[calc(100%-16px)] sm:max-w-md rounded-xl border-2 ${borderClass} px-3 py-2 shadow-2xl backdrop-blur-md`}
    >
      <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 text-xs">
        <span className={`px-2 py-0.5 rounded-full font-black tracking-wide ${badgeClass}`}>
          {severityLabel}
        </span>
        <span className="font-bold text-white">{preview.badgeText}</span>
        {preview.actionType !== 'drop' && (
          <span className="text-slate-300 font-mono">
            Queue {preview.queueBefore}→{preview.queueAfter}/{preview.capacity}
          </span>
        )}
        {preview.chaosDelta > 0 && (
          <span className="text-red-400 font-bold">Chaos +{preview.chaosDelta}%</span>
        )}
        {preview.trustDelta < 0 && (
          <span className="text-amber-300 font-bold">Trust {preview.trustDelta}</span>
        )}
        {preview.affectedOrderIds.length > 0 && (
          <span className="text-orange-300 font-bold">
            {preview.affectedOrderIds.length} delayed +{preview.prepDelaySec}s
          </span>
        )}
      </div>
      {preview.reasons?.length > 0 && (
        <div className="mt-1 text-[11px] text-slate-300 truncate">
          {preview.reasons.join(' • ')}
        </div>
      )}
    </div>
  );
}
