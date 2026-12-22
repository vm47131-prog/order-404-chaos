import { useState } from 'react';
import { Clock, Package, AlertCircle, RefreshCw } from 'lucide-react';

export default function OrderRail({ state, onDispatch, onReroute, onDrop, onHoverOrder }) {
  const [rerouteOrderId, setRerouteOrderId] = useState(null);

  // Get active orders (pending, queued, or active) sorted by urgency
  const activeOrders = state.orders
    .filter(o => o.spawnedAt !== null && (o.status === 'pending' || o.status === 'queued' || o.status === 'active'))
    .sort((a, b) => {
      // Pending first, then by remaining time
      if (a.status === 'pending' && b.status !== 'pending') return -1;
      if (b.status === 'pending' && a.status !== 'pending') return 1;
      return a.timeRemaining - b.timeRemaining;
    });

  const getItemEmoji = (item) => {
    const emojiMap = {
      paneer: '🧀',
      biryani: '🍛',
      tikka: '🍗',
      noodles: '🍜',
      momos: '🥟'
    };
    return emojiMap[item] || '🍴';
  };

  const getKitchenStock = (kitchenId, item) => {
    const kitchen = state.kitchens.find(k => k.id === kitchenId);
    return kitchen?.stock[item] || 0;
  };

  const getAlternateKitchens = (order) => {
    return state.kitchens.filter(k => 
      k.stock[order.item] && k.stock[order.item] > 0 && k.id !== order.preferredKitchenId
    );
  };

  const handleDispatch = (order) => {
    onDispatch(order.id, order.preferredKitchenId);
  };

  const handleReroute = (order, targetKitchenId) => {
    onReroute(order.id, targetKitchenId);
    setRerouteOrderId(null);
  };

  const firstPendingOrder = activeOrders.find(o => o.status === 'pending');

  return (
    <div className="bg-slate-900 h-full flex flex-col">
      <div className="p-3 border-b border-slate-700 bg-slate-950 shrink-0">
        <h2 className="text-white font-bold text-sm flex items-center gap-2">
          <Package size={16} className="text-yellow-400" />
          Active Orders ({activeOrders.length})
        </h2>
      </div>

      <div className="flex-1 overflow-y-auto p-2">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-2">
          {activeOrders.length === 0 ? (
            <div className="text-center text-slate-500 text-sm py-8 col-span-full">
              No active orders
            </div>
          ) : (
            activeOrders.map(order => {
              const customer = state.city.nodes.find(n => n.id === order.customerId);
              const preferredKitchen = state.kitchens.find(k => k.id === order.preferredKitchenId);
              const stock = getKitchenStock(order.preferredKitchenId, order.item);
              const timeRatio = order.timeRemaining / order.deadlineSec;
              const isUrgent = timeRatio < 0.3;
              const alternates = getAlternateKitchens(order);
              const showingReroute = rerouteOrderId === order.id;
              const isFirstPending = order.id === firstPendingOrder?.id;

              return (
                <div
                  key={order.id}
                  className={`bg-slate-800 rounded-lg p-3 border-2 transition-all ${
                    state.selectedOrderId === order.id
                      ? 'border-yellow-400 shadow-lg shadow-yellow-400/20'
                      : isUrgent
                      ? 'border-red-500'
                      : isFirstPending && order.status === 'pending'
                      ? 'border-green-500 shadow-lg shadow-green-500/20'
                      : 'border-slate-700'
                  }`}
                  onMouseEnter={() => onHoverOrder?.(order.id)}
                  onMouseLeave={() => onHoverOrder?.(null)}
                >
                  {/* Order header */}
                  <div className="flex items-start justify-between mb-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-2xl shrink-0">{getItemEmoji(order.item)}</span>
                      <div className="min-w-0">
                        <div className="text-white font-bold text-sm truncate">{order.label}</div>
                        <div className="text-slate-400 text-xs truncate">{customer?.name}</div>
                        {customer?.tag && (
                          <div className="text-purple-400 text-xs italic truncate">{customer.tag}</div>
                        )}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-green-400 font-bold text-sm whitespace-nowrap">₹{order.reward}</div>
                    </div>
                  </div>

                  {/* Kitchen & Stock info */}
                  <div className="flex items-center gap-2 mb-2 text-xs">
                    <span className="text-slate-400">From:</span>
                    <span className="text-white font-semibold truncate">{preferredKitchen?.name}</span>
                    {stock === 0 ? (
                      <span className="bg-red-600 text-white px-2 py-0.5 rounded-full font-bold flex items-center gap-1 shrink-0">
                        <AlertCircle size={10} />
                        OUT
                      </span>
                    ) : (
                      <span className="text-slate-400 shrink-0">({stock} left)</span>
                    )}
                  </div>

                  {/* Countdown bar */}
                  <div className="mb-3">
                    <div className="flex items-center justify-between text-xs mb-1">
                      <span className="text-slate-400 flex items-center gap-1">
                        <Clock size={12} />
                        {Math.ceil(order.timeRemaining)}s
                      </span>
                      <span className={`font-bold ${isUrgent ? 'text-red-400' : 'text-slate-400'}`}>
                        {Math.floor((timeRatio) * 100)}%
                      </span>
                    </div>
                    <div className="w-full bg-slate-700 rounded-full h-2 overflow-hidden">
                      <div
                        className="h-full transition-all duration-300"
                        style={{
                          width: `${timeRatio * 100}%`,
                          backgroundColor: timeRatio > 0.5 ? '#10b981' : timeRatio > 0.25 ? '#f59e0b' : '#ef4444'
                        }}
                      />
                    </div>
                  </div>

                  {/* Status badge */}
                  {order.status !== 'pending' && (
                    <div className="mb-2">
                      <span className={`text-xs px-2 py-1 rounded-full font-bold ${
                        order.status === 'active' ? 'bg-green-600 text-white' : 'bg-blue-600 text-white'
                      }`}>
                        {order.status === 'active' ? '🏍 EN ROUTE' : '📋 QUEUED'}
                      </span>
                    </div>
                  )}

                  {/* Reroute options */}
                  {showingReroute && alternates.length > 0 && (
                    <div className="mb-2 p-2 bg-slate-700 rounded">
                      <div className="text-xs text-slate-300 mb-1 font-semibold">Reroute to:</div>
                      <div className="space-y-1">
                        {alternates.map(kitchen => (
                          <button
                            key={kitchen.id}
                            onClick={() => handleReroute(order, kitchen.id)}
                            className="w-full text-left px-2 py-1 bg-slate-600 hover:bg-slate-500 rounded text-xs text-white transition-colors"
                          >
                            {kitchen.name} ({kitchen.stock[order.item]} {order.item})
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Action buttons */}
                  {order.status === 'pending' && (
                    <div className="flex gap-2">
                      <button
                        onClick={() => handleDispatch(order)}
                        disabled={stock === 0}
                        className={`flex-1 py-2 rounded-lg font-bold text-xs transition-all ${
                          stock === 0
                            ? 'bg-slate-700 text-slate-500 cursor-not-allowed'
                            : isFirstPending
                            ? 'bg-green-600 hover:bg-green-700 text-white animate-pulse'
                            : 'bg-green-600 hover:bg-green-700 text-white'
                        }`}
                      >
                        {stock === 0 ? '⚠ NO STOCK' : '🏍 Dispatch'}
                      </button>
                      
                      <button
                        onClick={() => setRerouteOrderId(showingReroute ? null : order.id)}
                        className="px-3 py-2 bg-amber-600 hover:bg-amber-700 text-white rounded-lg font-bold text-xs transition-colors flex items-center gap-1"
                        title="Reroute to another kitchen"
                      >
                        <RefreshCw size={14} />
                        <span className="hidden sm:inline">Reroute</span>
                      </button>

                      <button
                        onClick={() => onDrop(order.id)}
                        className="px-3 py-2 bg-red-600 hover:bg-red-700 text-white rounded-lg font-bold text-xs transition-colors border border-red-500"
                        title="Drop order (small penalty)"
                      >
                        ✕
                      </button>
                    </div>
                  )}

                  {order.status === 'queued' && alternates.length > 0 && (
                    <div className="flex gap-2">
                      <button
                        onClick={() => setRerouteOrderId(showingReroute ? null : order.id)}
                        className="flex-1 py-2 bg-amber-600 hover:bg-amber-700 text-white rounded-lg font-bold text-xs transition-colors flex items-center justify-center gap-1"
                      >
                        <RefreshCw size={14} />
                        {showingReroute ? 'Cancel' : 'Reroute'}
                      </button>

                      <button
                        onClick={() => onDrop(order.id)}
                        className="px-3 py-2 bg-red-600 hover:bg-red-700 text-white rounded-lg font-bold text-xs transition-colors border border-red-500"
                        title="Drop order (small penalty)"
                      >
                        ✕
                      </button>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
