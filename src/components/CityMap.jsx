import { useRef } from 'react';
import { findPath } from '../engine/gameEngine';
import { previewDispatch } from '../engine/ripplePreview';
import { RippleSvgLayer, RippleBanner } from './RipplePreview';

export default function CityMap({
  state,
  onOrderSelect,
  onKitchenSelect,
  hoveredOrderId,
  activePreview,
  onPreviewAction
}) {
  const svgRef = useRef(null);

  // Calculate rider position along path
  const getRiderPosition = (rider) => {
    if (!rider.path || rider.path.points.length === 0) {
      const node = state.city.nodes.find(n => n.id === rider.currentNodeId);
      return node ? { x: node.x, y: node.y } : { x: 0, y: 0 };
    }

    let remaining = rider.pathProgress;
    for (let i = 0; i < rider.path.points.length - 1; i++) {
      const p1 = rider.path.points[i];
      const p2 = rider.path.points[i + 1];
      const dx = p2.x - p1.x;
      const dy = p2.y - p1.y;
      const segmentDist = Math.sqrt(dx * dx + dy * dy);

      if (remaining <= segmentDist) {
        const t = remaining / segmentDist;
        return {
          x: p1.x + dx * t,
          y: p1.y + dy * t
        };
      }
      remaining -= segmentDist;
    }

    return rider.path.points[rider.path.points.length - 1];
  };

  // Get order countdown color
  const getCountdownColor = (order) => {
    const ratio = order.timeRemaining / order.deadlineSec;
    if (ratio > 0.5) return '#10b981';
    if (ratio > 0.25) return '#f59e0b';
    return '#ef4444';
  };

  // Check if edge is blocked
  const isEdgeBlocked = (edgeId) => {
    return state.wave.blockedEdgeId === edgeId;
  };

  // Get hovered order path for highlighting
  const getHoveredOrderPath = () => {
    if (!hoveredOrderId) return null;
    const order = state.orders.find(o => o.id === hoveredOrderId);
    if (!order || order.status !== 'pending') return null;
    
    const path = findPath(state.city, order.preferredKitchenId, order.customerId, state.wave.blockedEdgeId);
    return path;
  };

  const hoveredPath = getHoveredOrderPath();
  const isShaking = state.chaos > 70 || (state.shakeRemaining || 0) > 0;

  return (
    <div className="relative w-full h-full bg-slate-900 overflow-hidden">
      <svg
        ref={svgRef}
        viewBox="0 0 900 540"
        className={`w-full h-full ${isShaking ? 'map-shake' : ''}`}
        style={{ backgroundColor: '#0f172a' }}
      >
        {/* City blocks background */}
        <rect x="40" y="30" width="200" height="130" fill="#1e293b" opacity="0.5" rx="6" />
        <rect x="300" y="20" width="240" height="150" fill="#1e293b" opacity="0.5" rx="6" />
        <rect x="600" y="40" width="260" height="140" fill="#1e293b" opacity="0.5" rx="6" />
        <rect x="60" y="360" width="200" height="150" fill="#1e293b" opacity="0.5" rx="6" />
        <rect x="300" y="380" width="220" height="130" fill="#1e293b" opacity="0.5" rx="6" />
        <rect x="560" y="350" width="260" height="160" fill="#1e293b" opacity="0.5" rx="6" />

        {/* Park patches */}
        <ellipse cx="100" cy="210" rx="45" ry="35" fill="#059669" opacity="0.4" />
        <ellipse cx="800" cy="260" rx="55" ry="40" fill="#059669" opacity="0.4" />

        {/* River */}
        <path
          d="M 0,235 Q 300,215 620,235 Q 760,245 900,235 L 900,275 Q 760,285 620,275 Q 300,255 0,275 Z"
          fill="#1e40af"
          opacity="0.3"
        />

        {/* Rain effect */}
        {state.wave.rain && (
          <>
            {[...Array(30)].map((_, i) => (
              <line
                key={i}
                x1={Math.random() * 900}
                y1={Math.random() * 540}
                x2={Math.random() * 900 + 10}
                y2={Math.random() * 540 + 20}
                stroke="#60a5fa"
                strokeWidth="1"
                opacity="0.5"
                className="rain-streak"
                style={{ animationDelay: `${Math.random() * 2}s` }}
              />
            ))}
          </>
        )}

        {/* Road edges */}
        {state.city.edges.map(edge => {
          const fromNode = state.city.nodes.find(n => n.id === edge.from);
          const toNode = state.city.nodes.find(n => n.id === edge.to);
          if (!fromNode || !toNode) return null;

          const blocked = isEdgeBlocked(edge.id);

          return (
            <g key={edge.id}>
              <line
                x1={fromNode.x}
                y1={fromNode.y}
                x2={toNode.x}
                y2={toNode.y}
                stroke={blocked ? '#dc2626' : '#475569'}
                strokeWidth={blocked ? 8 : 6}
                opacity={blocked ? 0.9 : 0.7}
                strokeDasharray={blocked ? '12,6' : '0'}
                className={blocked ? 'blocked-road' : ''}
              />
              {/* Center dashed line for roads */}
              {!blocked && (
                <line
                  x1={fromNode.x}
                  y1={fromNode.y}
                  x2={toNode.x}
                  y2={toNode.y}
                  stroke="#94a3b8"
                  strokeWidth="1.5"
                  opacity="0.4"
                  strokeDasharray="6,8"
                />
              )}
              {blocked && (
                <text
                  x={(fromNode.x + toNode.x) / 2}
                  y={(fromNode.y + toNode.y) / 2}
                  fill="#fecaca"
                  fontSize="13"
                  fontWeight="bold"
                  textAnchor="middle"
                >
                  BLOCKED
                </text>
              )}
            </g>
          );
        })}

        {/* Hovered order path highlight */}
        {hoveredPath && (
          <polyline
            points={hoveredPath.points.map(p => `${p.x},${p.y}`).join(' ')}
            fill="none"
            stroke="#fbbf24"
            strokeWidth="6"
            opacity="0.8"
            strokeDasharray="12,8"
            className="hovered-path-pulse"
          />
        )}

        {/* Active rider paths */}
        {state.riders.filter(r => r.status === 'active' && r.path).map(rider => (
          <polyline
            key={`path-${rider.id}`}
            points={rider.path.points.map(p => `${p.x},${p.y}`).join(' ')}
            fill="none"
            stroke={rider.color}
            strokeWidth="4"
            opacity="0.6"
            strokeDasharray="10,5"
            className="rider-path"
          />
        ))}

        {/* Domino Vision SVG layer (pre-commit arcs + post-commit shockwaves) */}
        <RippleSvgLayer state={state} preview={activePreview} />

        {/* Kitchen nodes */}
        {state.kitchens.map(kitchen => {
          const stockIssues = Object.entries(kitchen.stock).filter(([, qty]) => qty === 0);
          const isOverloaded = kitchen.queueLoad > kitchen.capacity;

          return (
            <g
              key={kitchen.id}
              className="cursor-pointer"
              onClick={() => {
                onPreviewAction?.(null);
                onKitchenSelect?.(kitchen.id);
              }}
              onMouseEnter={() => {
                if (state.selectedOrderId && onPreviewAction) {
                  onPreviewAction(previewDispatch(state, state.selectedOrderId, kitchen.id));
                }
              }}
              onMouseLeave={() => {
                if (state.selectedOrderId && onPreviewAction) {
                  onPreviewAction(null);
                }
              }}
            >
              {/* Kitchen icon */}
              <rect
                x={kitchen.x - 26}
                y={kitchen.y - 26}
                width="52"
                height="52"
                fill="#f59e0b"
                stroke="#fbbf24"
                strokeWidth="3"
                rx="8"
                opacity="0.95"
              />
              <text
                x={kitchen.x}
                y={kitchen.y + 8}
                fill="#fff"
                fontSize="28"
                textAnchor="middle"
              >
                🍳
              </text>

              {/* Kitchen name with background pill */}
              <rect
                x={kitchen.x - kitchen.name.length * 3.5}
                y={kitchen.y - 42}
                width={kitchen.name.length * 7}
                height="18"
                fill="#0f172a"
                opacity="0.8"
                rx="9"
              />
              <text
                x={kitchen.x}
                y={kitchen.y - 30}
                fill="#fbbf24"
                fontSize="14"
                fontWeight="bold"
                textAnchor="middle"
              >
                {kitchen.name}
              </text>

              {/* Queue load */}
              <text
                x={kitchen.x}
                y={kitchen.y + 46}
                fill={isOverloaded ? '#ef4444' : '#94a3b8'}
                fontSize="12"
                fontWeight="bold"
                textAnchor="middle"
              >
                {kitchen.queueLoad}/{kitchen.capacity}
              </text>

              {/* Stockout alerts */}
              {stockIssues.length > 0 && (
                <g>
                  {stockIssues.map(([item], idx) => (
                    <g key={item}>
                      <rect
                        x={kitchen.x + 30}
                        y={kitchen.y - 20 + idx * 18}
                        width={item.length * 6.5 + 24}
                        height="14"
                        fill="#dc2626"
                        rx="7"
                        className="pulse-alert"
                      />
                      <text
                        x={kitchen.x + 42}
                        y={kitchen.y - 10 + idx * 18}
                        fill="#fff"
                        fontSize="10"
                        fontWeight="bold"
                      >
                        {item.toUpperCase()} 0!
                      </text>
                    </g>
                  ))}
                </g>
              )}
            </g>
          );
        })}

        {/* Customer nodes */}
        {state.city.nodes.filter(n => n.type === 'customer').map(customer => {
          // Find active pending order for this customer
          const activeOrder = state.orders.find(
            o => o.customerId === customer.id && 
                 o.spawnedAt !== null && 
                 (o.status === 'pending' || o.status === 'queued' || o.status === 'active')
          );

          return (
            <g
              key={customer.id}
              className={activeOrder ? 'cursor-pointer' : ''}
              onClick={() => activeOrder && onOrderSelect?.(activeOrder.id)}
            >
              {/* Customer pin */}
              <circle
                cx={customer.x}
                cy={customer.y}
                r="10"
                fill="#3b82f6"
                stroke="#60a5fa"
                strokeWidth="3"
              />
              <path
                d={`M ${customer.x} ${customer.y - 10} L ${customer.x} ${customer.y - 24}`}
                stroke="#3b82f6"
                strokeWidth="3"
              />

              {/* Customer name with background */}
              <rect
                x={customer.x - customer.name.length * 2.8}
                y={customer.y + 16}
                width={customer.name.length * 5.6}
                height="16"
                fill="#0f172a"
                opacity="0.85"
                rx="8"
              />
              <text
                x={customer.x}
                y={customer.y + 28}
                fill="#cbd5e1"
                fontSize="11"
                fontWeight="600"
                textAnchor="middle"
              >
                {customer.name}
              </text>

              {/* Active order countdown ring */}
              {activeOrder && (
                <g>
                  <circle
                    cx={customer.x}
                    cy={customer.y}
                    r="18"
                    fill="none"
                    stroke={getCountdownColor(activeOrder)}
                    strokeWidth="4"
                    strokeDasharray={`${(activeOrder.timeRemaining / activeOrder.deadlineSec) * 113} 113`}
                    transform={`rotate(-90 ${customer.x} ${customer.y})`}
                    className={activeOrder.timeRemaining < activeOrder.deadlineSec * 0.25 ? 'pulse-urgent' : ''}
                  />
                  <text
                    x={customer.x}
                    y={customer.y - 30}
                    fill="#fbbf24"
                    fontSize="13"
                    fontWeight="bold"
                    textAnchor="middle"
                  >
                    {Math.ceil(activeOrder.timeRemaining)}s
                  </text>
                </g>
              )}

              {/* Selected indicator */}
              {activeOrder && (state.selectedOrderId === activeOrder.id || hoveredOrderId === activeOrder.id) && (
                <circle
                  cx={customer.x}
                  cy={customer.y}
                  r="25"
                  fill="none"
                  stroke="#fbbf24"
                  strokeWidth="3"
                  strokeDasharray="6,4"
                  className="pulse-select"
                />
              )}
            </g>
          );
        })}

        {/* Riders */}
        {state.riders.map(rider => {
          const pos = getRiderPosition(rider);
          
          return (
            <g key={rider.id}>
              {/* Rider trail glow */}
              {rider.status === 'active' && (
                <circle
                  cx={pos.x}
                  cy={pos.y}
                  r="16"
                  fill={rider.color}
                  opacity="0.25"
                  className="rider-glow"
                />
              )}

              {/* Rider icon */}
              <circle
                cx={pos.x}
                cy={pos.y}
                r="11"
                fill={rider.color}
                stroke="#fff"
                strokeWidth="2.5"
              />
              <text
                x={pos.x}
                y={pos.y + 5}
                fill="#fff"
                fontSize="12"
                fontWeight="bold"
                textAnchor="middle"
              >
                🏍
              </text>

              {/* Rider name with background */}
              <rect
                x={pos.x - rider.name.length * 2.5}
                y={pos.y - 28}
                width={rider.name.length * 5}
                height="14"
                fill="#0f172a"
                opacity="0.85"
                rx="7"
              />
              <text
                x={pos.x}
                y={pos.y - 18}
                fill={rider.color}
                fontSize="11"
                fontWeight="bold"
                textAnchor="middle"
              >
                {rider.name}
              </text>

              {/* Idle badge */}
              {rider.status === 'idle' && (
                <rect
                  x={pos.x + 14}
                  y={pos.y - 6}
                  width="32"
                  height="12"
                  fill="#475569"
                  rx="6"
                  opacity="0.9"
                />
              )}
            </g>
          );
        })}

        {/* Floating popups */}
        {state.popups.map(popup => (
          <text
            key={popup.id}
            x={popup.x}
            y={popup.y - popup.age * 20}
            fill={popup.color}
            fontSize="16"
            fontWeight="bold"
            textAnchor="middle"
            opacity={1 - popup.age / 2}
            className="popup-float"
          >
            {popup.text}
          </text>
        ))}
      </svg>

      {/* Domino Vision floating HUD pill */}
      <RippleBanner preview={activePreview} />
    </div>
  );
}
