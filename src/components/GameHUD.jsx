import { HelpCircle, X, Sparkles, Volume2, VolumeX } from 'lucide-react';

function isAiWave(wave) {
  return typeof wave?.id === 'string' && wave.id.startsWith('wave-ai');
}

function getWaveNumber(wave) {
  const match = /^wave-(\d+)$/i.exec(wave?.id || '');
  return match ? match[1] : null;
}

function getWaveBadge(wave) {
  if (isAiWave(wave)) return 'AI';
  const num = getWaveNumber(wave);
  return num ? `W${num}` : 'WAVE';
}

function getWaveOptionLabel(wave, idx, compact = false) {
  if (isAiWave(wave)) {
    const name = (wave.name || 'Generated').trim();
    const maxLen = compact ? 14 : 22;
    const short = name.length > maxLen ? `${name.slice(0, maxLen - 1)}…` : name;
    return `AI: ${short}`;
  }
  const num = getWaveNumber(wave);
  if (num) return compact ? `W${num}` : `Wave ${num}`;
  const name = (wave.name || `Custom ${idx + 1}`).trim();
  return compact ? `W: ${name}` : `Wave: ${name}`;
}

export default function GameHUD({
  state,
  waves = [],
  muted = false,
  onToggleMute,
  onRestart,
  onWaveChange,
  onOpenLab,
  showHelp = false,
  onToggleHelp,
  onCloseHelp
}) {
  const chaosPercent = state.chaos;
  const chaosColor = chaosPercent > 70 ? '#ef4444' : chaosPercent > 40 ? '#f59e0b' : '#10b981';
  const waveBadge = getWaveBadge(state.wave);

  const rawRemaining = (state.wave.durationSec || 0) - state.elapsed;
  const isOvertime = rawRemaining < 0;
  const remainingSec = Math.max(0, Math.ceil(rawRemaining));
  const isLowTime = !isOvertime && remainingSec <= 15;
  const clockText = isOvertime
    ? 'OVERTIME'
    : `${Math.floor(remainingSec / 60)}:${String(remainingSec % 60).padStart(2, '0')}`;
  const clockClass = isOvertime
    ? 'bg-red-600/90 text-white animate-pulse'
    : isLowTime
    ? 'bg-amber-500/20 border border-amber-400 text-amber-300'
    : 'bg-slate-800 text-white';

  return (
    <>
      <div className="bg-slate-950 border-b-2 border-slate-700 shadow-lg relative">
        {/* Mobile: 2-row layout (shown through 1024px; single-row starts at xl/1280px) */}
        <div className="xl:hidden">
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
              <div className={`px-2 py-1 rounded text-xs font-mono font-bold whitespace-nowrap ${clockClass}`}>
                ⏱ {isOvertime ? 'OT' : clockText}
              </div>

              <button
                onClick={onToggleHelp}
                className="bg-slate-800 hover:bg-slate-700 rounded transition-colors min-h-[44px] min-w-[44px] flex items-center justify-center"
                title="Help"
                aria-label="Toggle help"
              >
                <HelpCircle size={18} className="text-yellow-400" />
              </button>
            </div>
          </div>

          {/* Row 2: Stats + Controls (wraps cleanly on 360px screens) */}
          <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5 px-3 py-1.5">
            <div className="flex items-center gap-3 min-w-0 flex-1 flex-wrap">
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

            <div className="flex flex-wrap items-center justify-end gap-1.5 min-w-0">
              <select
                value={state.wave.id}
                onChange={(e) => onWaveChange?.(e.target.value)}
                className="bg-slate-800 text-white text-xs px-1.5 py-1 rounded border border-slate-600 min-h-[40px] min-w-0 max-w-[130px]"
                aria-label="Select wave"
              >
                {waves.map((w, idx) => (
                  <option key={w.id} value={w.id}>
                    {getWaveOptionLabel(w, idx, true)}
                  </option>
                ))}
              </select>

              <button
                onClick={onOpenLab}
                className="bg-purple-600 hover:bg-purple-700 px-2 py-1 rounded font-bold text-xs transition-colors whitespace-nowrap flex items-center gap-1 min-h-[40px]"
                title="AI Scenario Lab & Validator"
              >
                <Sparkles size={12} />
                AI Lab
              </button>

              <button
                onClick={onToggleMute}
                className="bg-slate-800 hover:bg-slate-700 rounded transition-colors min-h-[44px] min-w-[44px] flex items-center justify-center"
                aria-label={muted ? 'Unmute sound' : 'Mute sound'}
                title={muted ? 'Unmute sound' : 'Mute sound'}
              >
                {muted ? (
                  <VolumeX size={16} className="text-slate-400" />
                ) : (
                  <Volume2 size={16} className="text-emerald-400" />
                )}
              </button>

              <button
                onClick={onRestart}
                className="bg-red-600 hover:bg-red-700 px-2 py-1 rounded font-bold text-xs transition-colors whitespace-nowrap min-h-[40px]"
              >
                Restart
              </button>
            </div>
          </div>
        </div>

        {/* Desktop: Single row (xl+ only to avoid 1024px clipping) */}
        <div className="hidden xl:flex items-center justify-between gap-2 px-3 py-2 text-white">
          {/* Left: Wave info */}
          <div className="flex items-center gap-2">
            <div className="bg-purple-600 px-2.5 py-1 rounded-lg font-bold text-sm whitespace-nowrap shrink-0">
              {waveBadge}: {state.wave.name}
            </div>

            <div className={`flex items-center gap-2 px-2.5 py-1 rounded-lg whitespace-nowrap shrink-0 ${clockClass}`}>
              <span className="text-xs">⏱</span>
              <span className="font-mono font-bold text-sm">
                {clockText}
              </span>
            </div>

            {state.wave.rain && (
              <div className="bg-blue-600 px-2 py-1 rounded text-xs font-bold whitespace-nowrap shrink-0">
                🌧 STORM
              </div>
            )}
          </div>

          {/* Center: Score & Stats */}
          <div className="flex items-center gap-3">
            <div className="flex flex-col items-center">
              <span className="text-xs text-slate-400">Score</span>
              <span className="font-mono font-bold text-lg text-yellow-400 whitespace-nowrap">
                ₹{state.score}
              </span>
            </div>

            {state.combo > 0 && (
              <div className="bg-gradient-to-r from-yellow-500 to-orange-500 px-2.5 py-1 rounded-lg animate-pulse whitespace-nowrap shrink-0">
                <span className="font-bold text-sm">x{state.combo} COMBO</span>
              </div>
            )}

            <div className="flex flex-col items-center">
              <span className="text-xs text-slate-400">Trust</span>
              <span className={`font-mono font-bold whitespace-nowrap ${state.trust < 50 ? 'text-red-400' : 'text-green-400'}`}>
                {Math.floor(state.trust)}%
              </span>
            </div>

            <div className="flex flex-col items-center min-w-[100px]">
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
          <div className="flex items-center gap-2">
            <div className="flex items-center gap-2 text-sm">
              <span className="text-green-400 font-bold whitespace-nowrap">✓ {state.deliveredCount}</span>
              <span className="text-red-400 font-bold whitespace-nowrap">✗ {state.failedCount}</span>
            </div>

            <button
              onClick={onToggleHelp}
              className="bg-slate-800 hover:bg-slate-700 rounded transition-colors min-h-[34px] min-w-[34px] flex items-center justify-center"
              title="Help"
              aria-label="Toggle help"
            >
              <HelpCircle size={18} className="text-yellow-400" />
            </button>

            <button
              onClick={onToggleMute}
              className="bg-slate-800 hover:bg-slate-700 rounded transition-colors min-h-[34px] min-w-[34px] flex items-center justify-center"
              aria-label={muted ? 'Unmute sound' : 'Mute sound'}
              title={muted ? 'Unmute sound' : 'Mute sound'}
            >
              {muted ? (
                <VolumeX size={18} className="text-slate-400" />
              ) : (
                <Volume2 size={18} className="text-emerald-400" />
              )}
            </button>

            <select
              value={state.wave.id}
              onChange={(e) => onWaveChange?.(e.target.value)}
              className="bg-slate-800 text-white text-xs px-2 py-1 rounded border border-slate-600 cursor-pointer min-w-0 max-w-[170px]"
              aria-label="Select wave"
            >
              {waves.map((w, idx) => (
                <option key={w.id} value={w.id}>
                  {getWaveOptionLabel(w, idx, false)}
                </option>
              ))}
            </select>

            <button
              onClick={onOpenLab}
              className="bg-purple-600 hover:bg-purple-700 px-2.5 py-1 rounded-lg font-bold text-sm transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5"
              title="AI Scenario Lab & Validator"
            >
              <Sparkles size={14} />
              AI Lab
            </button>

            <button
              onClick={onRestart}
              className="bg-red-600 hover:bg-red-700 px-3 py-1 rounded-lg font-bold text-sm transition-colors whitespace-nowrap shrink-0"
            >
              Restart
            </button>
          </div>
        </div>

        {/* Help popover (inside positioned HUD wrapper so it is never clipped off-screen) */}
        {showHelp && (
          <div className="absolute top-full right-2 sm:right-3 mt-2 z-50 w-[calc(100vw-1rem)] max-w-sm bg-slate-900 border-2 border-yellow-400 rounded-lg p-4 shadow-2xl">
            <div className="flex items-start justify-between mb-2">
              <h3 className="text-yellow-400 font-bold text-sm">Quick Guide</h3>
              <button
                onClick={onCloseHelp || onToggleHelp}
                className="text-slate-400 hover:text-white min-h-[32px] min-w-[32px] flex items-center justify-center -mr-1 -mt-1"
                aria-label="Close help"
              >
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
            <p className="mt-2 text-[11px] text-slate-500">Game is paused while this guide is open.</p>
          </div>
        )}
      </div>
    </>
  );
}
