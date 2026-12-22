import { useState } from 'react';
import { HelpCircle, X, Sparkles } from 'lucide-react';

export default function GameHUD({ state, waves = [], onRestart, onWaveChange, onOpenLab }) {
  const [showHelp, setShowHelp] = useState(false);
  const chaosPercent = state.chaos;
  const chaosColor = chaosPercent > 70 ? '#ef4444' : chaosPercent > 40 ? '#f59e0b' : '#10b981';
  const waveBadge = state.wave.id.startsWith('wave-ai')
    ? 'AI'
    : `W${state.wave.id.split('-')[1]}`;

  return (
    <>
      <div className="bg-slate-950 border-b-2 border-slate-700 shadow-lg relative">
        {/* Mobile: 2-row layout */}
        <div className="lg:hidden">
          {/* Row 1: Wave + Timer + Help */}
          <div className="flex items-center justify-between gap-2 px-3 py-1.5 border-b border-slate-800">
            <div className="flex items-center gap-2 min-w-0">
              <div className="bg-purple-600 px-2 py-1 rounded font-bold text-xs whitespace-nowrap shrink-0">
                {waveBadge}: {state.wave.name}
              </div>
              
              {state.wave.rain && (
                <div className="bg-blue-600 px-1.5 py-0.5 rounded text-xs font-bold whitespace-nowrap shrink-0">
                  🌧
                </div>
              )}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <div className="bg-slate-800 px-2 py-1 rounded text-xs font-mono font-bold whitespace-nowrap">
                ⏱ {Math.floor(state.elapsed / 60)}:{String(Math.floor(state.elapsed % 60)).padStart(2, '0')}
              </div>

              <button
                onClick={() => setShowHelp(!showHelp)}
                className="bg-slate-800 hover:bg-slate-700 p-1 rounded transition-colors"
                title="Help"
              >
                <HelpCircle size={16} className="text-yellow-400" />
              </button>
            </div>
          </div>

          {/* Row 2: Stats + Controls */}
          <div className="flex items-center justify-between gap-2 px-3 py-1.5">
            <div className="flex items-center gap-3 min-w-0 flex-1">
              <div className="text-xs">
                <span className="text-yellow-400 font-mono font-bold">₹{state.score}</span>
              </div>

              {state.combo > 0 && (
                <div className="bg-gradient-to-r from-yellow-500 to-orange-500 px-2 py-0.5 rounded text-xs font-bold whitespace-nowrap animate-pulse">
                  x{state.combo}
                </div>
              )}

              <div className="flex items-center gap-2 text-xs">
                <span className="text-green-400 font-bold whitespace-nowrap">✓{state.deliveredCount}</span>
                <span className="text-red-400 font-bold whitespace-nowrap">✗{state.failedCount}</span>
              </div>

              <div className="flex flex-col min-w-[60px] flex-1 max-w-[90px]">
                <div className="w-full bg-slate-800 rounded-full h-2 overflow-hidden border border-slate-600">
                  <div
                    className={`h-full transition-all duration-300 ${chaosPercent > 70 ? 'animate-pulse' : ''}`}
                    style={{
                      width: `${chaosPercent}%`,
                      backgroundColor: chaosColor
                    }}
                  />
                </div>
                <span className="text-[10px] font-mono font-bold text-center" style={{ color: chaosColor }}>
                  {Math.floor(chaosPercent)}%
                </span>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <select
                value={state.wave.id}
                onChange={(e) => onWaveChange?.(e.target.value)}
                className="bg-slate-800 text-white text-xs px-1.5 py-1 rounded border border-slate-600"
              >
                {waves.map((w, idx) => (
                  <option key={w.id} value={w.id}>
                    {w.id.startsWith('wave-ai') ? `AI` : `W${idx + 1}`}
                  </option>
                ))}
              </select>

              <button
                onClick={onOpenLab}
                className="bg-purple-600 hover:bg-purple-700 px-2 py-1 rounded font-bold text-xs transition-colors whitespace-nowrap shrink-0 flex items-center gap-1"
                title="AI Scenario Lab & Validator"
              >
                <Sparkles size={12} />
                AI Lab
              </button>

              <button
                onClick={onRestart}
                className="bg-red-600 hover:bg-red-700 px-2 py-1 rounded font-bold text-xs transition-colors whitespace-nowrap"
              >
                Restart
              </button>
            </div>
          </div>
        </div>

        {/* Desktop: Single row */}
        <div className="hidden lg:flex items-center justify-between gap-4 px-4 py-2 text-white">
          {/* Left: Wave info */}
          <div className="flex items-center gap-3">
            <div className="bg-purple-600 px-3 py-1 rounded-lg font-bold text-sm whitespace-nowrap shrink-0">
              {waveBadge}: {state.wave.name}
            </div>
            
            <div className="flex items-center gap-2 bg-slate-800 px-3 py-1 rounded-lg whitespace-nowrap shrink-0">
              <span className="text-slate-400 text-xs">⏱</span>
              <span className="font-mono font-bold text-sm">
                {Math.floor(state.elapsed / 60)}:{String(Math.floor(state.elapsed % 60)).padStart(2, '0')}
              </span>
            </div>

            {state.wave.rain && (
              <div className="bg-blue-600 px-2 py-1 rounded text-xs font-bold whitespace-nowrap shrink-0">
                🌧 STORM
              </div>
            )}
          </div>

          {/* Center: Score & Stats */}
          <div className="flex items-center gap-6">
            <div className="flex flex-col items-center">
              <span className="text-xs text-slate-400">Score</span>
              <span className="font-mono font-bold text-lg text-yellow-400 whitespace-nowrap">
                ₹{state.score}
              </span>
            </div>

            {state.combo > 0 && (
              <div className="bg-gradient-to-r from-yellow-500 to-orange-500 px-3 py-1 rounded-lg animate-pulse whitespace-nowrap shrink-0">
                <span className="font-bold text-sm">x{state.combo} COMBO</span>
              </div>
            )}

            <div className="flex flex-col items-center">
              <span className="text-xs text-slate-400">Trust</span>
              <span className={`font-mono font-bold whitespace-nowrap ${state.trust < 50 ? 'text-red-400' : 'text-green-400'}`}>
                {Math.floor(state.trust)}%
              </span>
            </div>

            <div className="flex flex-col items-center min-w-[120px]">
              <span className="text-xs text-slate-400 mb-1">Chaos</span>
              <div className="w-full bg-slate-800 rounded-full h-3 overflow-hidden border border-slate-600">
                <div
                  className={`h-full transition-all duration-300 ${chaosPercent > 70 ? 'animate-pulse' : ''}`}
                  style={{
                    width: `${chaosPercent}%`,
                    backgroundColor: chaosColor
                  }}
                />
              </div>
              <span className="text-xs font-mono font-bold mt-1" style={{ color: chaosColor }}>
                {Math.floor(chaosPercent)}%
              </span>
            </div>
          </div>

          {/* Right: Controls */}
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-3 text-sm">
              <span className="text-green-400 font-bold whitespace-nowrap">✓ {state.deliveredCount}</span>
              <span className="text-red-400 font-bold whitespace-nowrap">✗ {state.failedCount}</span>
            </div>

            <button
              onClick={() => setShowHelp(!showHelp)}
              className="bg-slate-800 hover:bg-slate-700 p-1.5 rounded transition-colors"
              title="Help"
            >
              <HelpCircle size={18} className="text-yellow-400" />
            </button>

            <select
              value={state.wave.id}
              onChange={(e) => onWaveChange?.(e.target.value)}
              className="bg-slate-800 text-white text-xs px-2 py-1 rounded border border-slate-600 cursor-pointer"
            >
              {waves.map((w, idx) => (
                <option key={w.id} value={w.id}>
                  {w.id.startsWith('wave-ai') ? `AI: ${w.name}` : `Wave ${idx + 1}`}
                </option>
              ))}
            </select>

            <button
              onClick={onOpenLab}
              className="bg-purple-600 hover:bg-purple-700 px-3 py-1 rounded-lg font-bold text-sm transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5"
              title="AI Scenario Lab & Validator"
            >
              <Sparkles size={14} />
              AI Lab
            </button>

            <button
              onClick={onRestart}
              className="bg-red-600 hover:bg-red-700 px-4 py-1 rounded-lg font-bold text-sm transition-colors whitespace-nowrap"
            >
              Restart
            </button>
          </div>
        </div>
      </div>

      {/* Help popover */}
      {showHelp && (
        <div className="absolute top-full left-1/2 -translate-x-1/2 mt-2 bg-slate-900 border-2 border-yellow-400 rounded-lg p-4 shadow-2xl z-50 max-w-sm mx-auto">
          <div className="flex items-start justify-between mb-2">
            <h3 className="text-yellow-400 font-bold text-sm">Quick Guide</h3>
            <button onClick={() => setShowHelp(false)} className="text-slate-400 hover:text-white">
              <X size={16} />
            </button>
          </div>
          <div className="space-y-2 text-xs text-slate-300">
            <div className="flex items-start gap-2">
              <span className="text-green-400 font-bold shrink-0">1.</span>
              <span>Click <strong className="text-green-400">Dispatch</strong> on glowing order tickets</span>
            </div>
            <div className="flex items-start gap-2">
              <span className="text-amber-400 font-bold shrink-0">2.</span>
              <span>Use <strong className="text-amber-400">Reroute</strong> when stock is out or kitchen is overloaded</span>
            </div>
            <div className="flex items-start gap-2">
              <span className="text-red-400 font-bold shrink-0">3.</span>
              <span>Keep <strong className="text-red-400">Chaos</strong> below 100% to survive</span>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
