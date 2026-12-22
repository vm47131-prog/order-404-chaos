import React from 'react';
import { Trophy, AlertTriangle, Flame, CheckCircle2, ArrowRight, RotateCcw, Play } from 'lucide-react';
import CityMap from './CityMap';

export default function EndReport({
  state,
  phase,
  bestScore,
  isNewBest,
  hasNextWave = false,
  onNextWave,
  onRetryWave,
  onPlayFullRun,
  onMainMenu
}) {
  const isClear = phase === 'wave_clear';
  const waveId = typeof state.wave?.id === 'string' ? state.wave.id : '';
  const isAiWave = waveId.startsWith('wave-ai');
  const numericWaveMatch = /^wave-(\d+)$/i.exec(waveId);
  const waveTitleLabel = isAiWave
    ? 'AI Wave'
    : numericWaveMatch
    ? `Wave ${numericWaveMatch[1]}`
    : 'Custom Wave';
  const showNewBest = isNewBest && state.score > 0;

  // Find biggest domino chain by chaosImpact
  const chains = state.dominoChains || [];
  const biggestChain =
    chains.length > 0
      ? chains.reduce((best, c) => ((c.chaosImpact || 0) > (best.chaosImpact || 0) ? c : best), chains[0])
      : null;

  // Find most problematic restaurant from kitchenIncidents
  const incidents = state.kitchenIncidents || {};
  let worstKitchen = null;
  let worstCounts = null;
  let worstTotal = 0;

  state.kitchens.forEach(k => {
    const counts = incidents[k.id] || { overloads: 0, stockouts: 0, expiries: 0 };
    const total = (counts.overloads || 0) + (counts.stockouts || 0) + (counts.expiries || 0);
    if (total > worstTotal) {
      worstTotal = total;
      worstKitchen = k;
      worstCounts = counts;
    }
  });

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-slate-950">
      {/* Background city */}
      <div className="absolute inset-0 opacity-20 pointer-events-none">
        <CityMap state={state} hoveredOrderId={null} />
      </div>

      {/* Centered responsive modal */}
      <div className="absolute inset-0 flex items-center justify-center bg-black/70 p-3 sm:p-4">
        <div
          className={`bg-slate-900 border-4 ${
            isClear ? 'border-emerald-400' : 'border-red-500'
          } rounded-2xl p-5 sm:p-7 max-w-lg w-full max-h-[90vh] overflow-y-auto shadow-2xl`}
        >
          {/* Status header */}
          <div className="text-center mb-5">
            <div className="inline-flex items-center justify-center gap-2 mb-1">
              {isClear ? (
                <Trophy size={28} className="text-emerald-400" />
              ) : (
                <Flame size={28} className="text-red-500" />
              )}
              <h2
                className={`text-2xl sm:text-4xl font-black tracking-tight ${
                  isClear ? 'text-emerald-400' : 'text-red-500'
                }`}
              >
                {isClear ? 'WAVE CLEARED' : 'CITY IN CHAOS — GAME OVER'}
              </h2>
            </div>
            <p className="text-slate-300 text-sm sm:text-base">
              {waveTitleLabel}: {state.wave.name}
            </p>
          </div>

          {/* Core stats grid */}
          <div className="grid grid-cols-2 gap-2.5 mb-5">
            <div className="bg-slate-800 rounded-xl p-3 flex flex-col">
              <span className="text-xs text-slate-400">Score</span>
              <span className="text-yellow-400 font-mono font-black text-xl">₹{state.score}</span>
            </div>

            <div className="bg-slate-800 rounded-xl p-3 flex flex-col">
              <div className="flex items-center justify-between gap-1">
                <span className="text-xs text-slate-400">Best Score</span>
                {showNewBest && (
                  <span className="bg-yellow-400 text-slate-950 text-[10px] font-black px-1.5 py-0.5 rounded-full animate-pulse">
                    NEW BEST!
                  </span>
                )}
              </div>
              <span className="text-yellow-400 font-mono font-black text-xl">₹{bestScore}</span>
            </div>

            <div className="bg-slate-800 rounded-xl p-3 flex flex-col">
              <span className="text-xs text-slate-400">Peak Combo</span>
              <span className="text-orange-400 font-mono font-bold text-lg">
                x{state.peakCombo || 0}
              </span>
            </div>

            <div className="bg-slate-800 rounded-xl p-3 flex flex-col">
              <span className="text-xs text-slate-400">Delivered / Failed</span>
              <div className="flex items-center gap-3 font-bold text-lg">
                <span className="text-emerald-400">✓ {state.deliveredCount}</span>
                <span className="text-red-400">✗ {state.failedCount}</span>
              </div>
            </div>
          </div>

          {/* Biggest Domino Chain */}
          <div className="mb-4 bg-slate-800/80 border border-slate-700 rounded-xl p-3.5">
            <div className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-2 flex items-center gap-1.5">
              <AlertTriangle size={14} className="text-amber-400" />
              Biggest Domino Chain
            </div>

            {biggestChain ? (
              <div className="flex flex-wrap items-center gap-1.5">
                {biggestChain.steps.map((step, idx) => (
                  <React.Fragment key={idx}>
                    <span
                      className={`px-2.5 py-1 rounded-lg text-xs font-semibold ${
                        idx === biggestChain.steps.length - 1
                          ? 'bg-red-600/90 text-white font-bold'
                          : 'bg-slate-700 text-slate-200'
                      }`}
                    >
                      {step}
                    </span>
                    {idx < biggestChain.steps.length - 1 && (
                      <ArrowRight size={14} className="text-slate-500 shrink-0" />
                    )}
                  </React.Fragment>
                ))}
              </div>
            ) : state.failedCount > 0 ? (
              <div className="inline-flex items-center gap-1.5 bg-amber-500/20 border border-amber-500/40 text-amber-300 px-3 py-1.5 rounded-lg text-xs font-bold">
                <CheckCircle2 size={14} />
                No overload cascades — {state.failedCount} order{state.failedCount === 1 ? '' : 's'} expired or dropped.
              </div>
            ) : (
              <div className="inline-flex items-center gap-1.5 bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 px-3 py-1.5 rounded-lg text-xs font-bold">
                <CheckCircle2 size={14} />
                Clean run — zero domino disasters!
              </div>
            )}
          </div>

          {/* Most Problematic Restaurant */}
          <div className="mb-6 bg-slate-800/80 border border-slate-700 rounded-xl p-3.5">
            <div className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-2">
              Most Problematic Restaurant
            </div>

            {worstKitchen && worstCounts ? (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-white font-bold text-sm">🍳 {worstKitchen.name}</span>
                <div className="flex flex-wrap items-center gap-1.5 text-xs">
                  <span className="bg-amber-500/20 text-amber-300 border border-amber-500/40 px-2 py-0.5 rounded-full font-semibold">
                    {worstCounts.overloads} overloads
                  </span>
                  <span className="bg-red-500/20 text-red-300 border border-red-500/40 px-2 py-0.5 rounded-full font-semibold">
                    {worstCounts.stockouts} stockouts
                  </span>
                  <span className="bg-rose-500/20 text-rose-300 border border-rose-500/40 px-2 py-0.5 rounded-full font-semibold">
                    {worstCounts.expiries} expiries
                  </span>
                </div>
              </div>
            ) : (
              <div className="text-emerald-300 text-xs font-semibold">
                All kitchens ran smoothly — 0 incidents
              </div>
            )}
          </div>

          {/* Action buttons */}
          <div className="space-y-2.5">
            {hasNextWave && (
              <button
                onClick={onNextWave}
                className="w-full min-h-[44px] bg-gradient-to-r from-emerald-500 to-green-600 hover:from-emerald-600 hover:to-green-700 text-white font-black text-base sm:text-lg px-6 py-3 rounded-xl transition-all flex items-center justify-center gap-2"
              >
                Next Wave
                <ArrowRight size={18} />
              </button>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                onClick={onRetryWave}
                className="w-full min-h-[44px] bg-amber-600 hover:bg-amber-700 text-white font-bold text-sm sm:text-base px-4 py-2.5 rounded-xl transition-all flex items-center justify-center gap-1.5"
              >
                <RotateCcw size={16} />
                Retry Wave
              </button>

              <button
                onClick={onPlayFullRun}
                className="w-full min-h-[44px] bg-blue-600 hover:bg-blue-700 text-white font-bold text-sm sm:text-base px-4 py-2.5 rounded-xl transition-all flex items-center justify-center gap-1.5"
              >
                <Play size={16} />
                Play Full Run
              </button>
            </div>

            <button
              onClick={onMainMenu}
              className="w-full min-h-[40px] bg-slate-700 hover:bg-slate-600 text-slate-200 font-bold text-sm px-6 py-2.5 rounded-xl transition-all"
            >
              Main Menu
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
