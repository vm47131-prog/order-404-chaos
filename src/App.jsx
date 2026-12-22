import { useState, useEffect, useRef, useMemo } from 'react';
import verifiedScenarios from './data/verifiedScenarios.json';
import {
  createInitialGameState,
  tickGame,
  dispatchOrder,
  rerouteOrder,
  dropOrder,
  loadBestScore,
  saveBestScore
} from './engine/gameEngine';
import { unlockAudio, isMuted, toggleMute, playSfx } from './engine/sound';
import CityMap from './components/CityMap';
import GameHUD from './components/GameHUD';
import OrderRail from './components/OrderRail';
import EndReport from './components/EndReport';
import ScenarioLabModal from './components/ScenarioLabModal';

function App() {
  const [phase, setPhase] = useState('title'); // title | playing | wave_clear | gameover
  const [waves, setWaves] = useState(() => verifiedScenarios.waves);
  const liveCityData = useMemo(() => ({ ...verifiedScenarios, waves }), [waves]);
  const [gameState, setGameState] = useState(() =>
    createInitialGameState(verifiedScenarios, 'wave-1', 'demo')
  );
  const [bestScore, setBestScore] = useState(() => loadBestScore());
  const [isNewBest, setIsNewBest] = useState(false);
  const [hoveredOrderId, setHoveredOrderId] = useState(null);
  const [activePreview, setActivePreview] = useState(null);
  const [hasDispatched, setHasDispatched] = useState(false);
  const [hasRerouted, setHasRerouted] = useState(false);
  const [rerouteHintTimedOut, setRerouteHintTimedOut] = useState(false);
  const [showLab, setShowLab] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  const [actionFeedback, setActionFeedback] = useState(null);
  const [muted, setMutedState] = useState(() => isMuted());
  const animationRef = useRef(null);
  const lastTimeRef = useRef(null);
  const endHandledRef = useRef(null);
  const prevAudioStatsRef = useRef({
    waveId: 'wave-1',
    delivered: 0,
    failed: 0,
    chains: 0,
    events: 0,
    phase: 'title'
  });

  // Initialize game
  const startGame = (waveId = 'wave-1', overrideWaves = null) => {
    unlockAudio();
    const cityForStart = overrideWaves ? { ...verifiedScenarios, waves: overrideWaves } : liveCityData;
    const initialState = createInitialGameState(cityForStart, waveId, 'playing');
    prevAudioStatsRef.current = {
      waveId: initialState.wave.id,
      delivered: 0,
      failed: 0,
      chains: 0,
      events: 0,
      phase: 'playing'
    };
    endHandledRef.current = null;
    lastTimeRef.current = null;
    setGameState(initialState);
    setPhase('playing');
    setHasDispatched(false);
    setHasRerouted(false);
    setRerouteHintTimedOut(false);
    setActivePreview(null);
    setActionFeedback(null);
    setShowHelp(false);
    setIsNewBest(false);
  };

  const handleAcceptAiWave = (aiWave) => {
    if (!aiWave || typeof aiWave !== 'object') return null;
    const rawId = typeof aiWave.id === 'string' ? aiWave.id.trim() : '';
    const slugSource = /^wave-ai-/i.test(rawId)
      ? rawId.slice('wave-ai-'.length)
      : rawId.replace(/^wave-/i, '');
    const slug =
      slugSource
        .toLowerCase()
        .replace(/[^a-z0-9-]+/g, '-')
        .replace(/^-+|-+$/g, '') || 'generated';
    const baseId = `wave-ai-${slug}`;
    const existingIds = new Set(waves.map(w => w.id));
    let nextId = baseId;
    let suffix = 2;
    while (existingIds.has(nextId)) {
      nextId = `${baseId}-${suffix++}`;
    }
    const uniqueWave = { ...aiWave, id: nextId };
    setWaves(prev => [...prev, uniqueWave]);
    return uniqueWave;
  };

  // Auto-hide Domino Vision reroute hint after 8 seconds once dispatch hint is cleared
  useEffect(() => {
    if (!hasDispatched || hasRerouted || rerouteHintTimedOut) return;
    const timer = setTimeout(() => {
      setRerouteHintTimedOut(true);
    }, 8000);
    return () => clearTimeout(timer);
  }, [hasDispatched, hasRerouted, rerouteHintTimedOut]);

  // Auto-hide non-blocking action feedback pill
  useEffect(() => {
    if (!actionFeedback) return;
    const timer = setTimeout(() => setActionFeedback(null), 1800);
    return () => clearTimeout(timer);
  }, [actionFeedback]);

  // Reset the frame clock only when starting/resuming/pausing/changing wave
  useEffect(() => {
    lastTimeRef.current = null;
  }, [phase, showLab, showHelp, gameState?.phase, gameState?.wave?.id]);

  // Game loop: pauses while AI Lab or Help is open. Title demo ticks with zero SFX.
  const gamePhase = gameState?.phase;
  useEffect(() => {
    const isTitleDemo = phase === 'title' && gamePhase === 'demo';
    const isPlaying = phase === 'playing' && gamePhase === 'playing';
    if (!gamePhase || showLab || showHelp || (!isTitleDemo && !isPlaying)) {
      return;
    }

    const tick = () => {
      const now = Date.now();
      if (lastTimeRef.current === null) {
        lastTimeRef.current = now;
      }
      const dt = Math.min((now - lastTimeRef.current) / 1000, 0.1); // Clamp dt to max 0.1s
      lastTimeRef.current = now;

      // Updater is strictly pure: only returns the next engine state
      setGameState(prevState => tickGame(prevState, dt));

      animationRef.current = requestAnimationFrame(tick);
    };

    animationRef.current = requestAnimationFrame(tick);

    return () => {
      if (animationRef.current) {
        cancelAnimationFrame(animationRef.current);
      }
    };
  }, [phase, gamePhase, showLab, showHelp]);

  // Handle terminal transitions and best-score persistence after state commits
  useEffect(() => {
    if (!gameState || phase !== 'playing') return;
    const terminalPhase = gameState.phase;
    if (terminalPhase !== 'wave_clear' && terminalPhase !== 'gameover') return;
    if (endHandledRef.current === terminalPhase) return;
    endHandledRef.current = terminalPhase;

    const didBeatBest = gameState.score > bestScore;
    if (didBeatBest) {
      saveBestScore(gameState.score);
    }
    setPhase(terminalPhase);
    setActivePreview(null);
    setShowHelp(false);
    setIsNewBest(didBeatBest);
    setBestScore(prev => (didBeatBest ? Math.max(prev, gameState.score) : prev));
  }, [gameState, phase, bestScore]);

  // Play SFX for tick-driven state transitions while playing (never on title/demo)
  useEffect(() => {
    if (!gameState || phase === 'title' || phase === 'demo' || gameState.phase === 'demo') return;
    const prev = prevAudioStatsRef.current;
    const currentEventCount = gameState.events?.length || 0;

    if (prev.waveId !== gameState.wave.id) {
      prevAudioStatsRef.current = {
        waveId: gameState.wave.id,
        delivered: gameState.deliveredCount,
        failed: gameState.failedCount,
        chains: gameState.dominoChains?.length || 0,
        events: currentEventCount,
        phase
      };
      return;
    }

    const newEvents = (gameState.events || []).slice(prev.events || 0);

    if (phase === 'playing') {
      if (gameState.deliveredCount > prev.delivered) {
        playSfx('deliver');
      }
      // Expiries always play expire, independent of domino chain count
      if (newEvents.some(e => e.type === 'order_expired')) {
        playSfx('expire');
      }
      // Overload/reroute cascades play domino distinctly
      if (newEvents.some(e => e.type === 'domino_overload')) {
        playSfx('domino');
      }
    } else if (phase === 'wave_clear' && prev.phase === 'playing') {
      playSfx('waveClear');
    } else if (phase === 'gameover' && prev.phase === 'playing') {
      playSfx('gameOver');
    }

    prevAudioStatsRef.current = {
      waveId: gameState.wave.id,
      delivered: gameState.deliveredCount,
      failed: gameState.failedCount,
      chains: gameState.dominoChains?.length || 0,
      events: currentEventCount,
      phase
    };
  }, [gameState, phase]);

  // Player actions
  const handleToggleMute = () => {
    const nextMuted = toggleMute();
    setMutedState(nextMuted);
  };

  const handleDispatch = (orderId, kitchenId) => {
    unlockAudio();
    setActivePreview(null);
    if (!gameState) return;
    const nextState = dispatchOrder(gameState, orderId, kitchenId);
    const action = nextState.lastAction;
    if (action?.ok) {
      playSfx('dispatch');
      setHasDispatched(true);
      setActionFeedback(null);
    } else if (action?.reason === 'no_riders') {
      playSfx('stockout');
      setActionFeedback('All riders busy!');
    } else if (action?.reason === 'stockout') {
      playSfx('stockout');
      const order = gameState.orders.find(o => o.id === orderId);
      setActionFeedback(order ? `No ${order.item} stock!` : 'Out of stock!');
    } else if (action?.reason === 'no_path') {
      playSfx('stockout');
      setActionFeedback('No route available!');
    } else if (action?.reason === 'not_pending') {
      playSfx('stockout');
      setActionFeedback('Order is no longer pending!');
    }
    setGameState(nextState);
  };

  const handleReroute = (orderId, targetKitchenId) => {
    unlockAudio();
    setActivePreview(null);
    if (!gameState) return;
    const nextState = rerouteOrder(gameState, orderId, targetKitchenId);
    const action = nextState.lastAction;
    if (action?.ok) {
      playSfx('reroute');
      setHasRerouted(true);
      setActionFeedback(null);
    } else if (action?.reason === 'stockout') {
      playSfx('stockout');
      const order = gameState.orders.find(o => o.id === orderId);
      setActionFeedback(order ? `No ${order.item} stock there!` : 'Out of stock!');
    } else if (action?.reason === 'not_pending') {
      playSfx('stockout');
      setActionFeedback('Order already en route!');
    } else if (action?.reason === 'invalid_kitchen') {
      playSfx('stockout');
      setActionFeedback('Kitchen unavailable!');
    }
    setGameState(nextState);
  };

  const handleDrop = (orderId) => {
    unlockAudio();
    setActivePreview(null);
    if (!gameState) return;
    const nextState = dropOrder(gameState, orderId);
    const action = nextState.lastAction;
    if (action?.ok) {
      playSfx('drop');
      setActionFeedback(null);
    } else if (action?.reason === 'active_order') {
      playSfx('stockout');
      setActionFeedback('Rider already en route!');
    }
    setGameState(nextState);
  };

  const handleOrderSelect = (orderId) => {
    setGameState(prevState => ({
      ...prevState,
      selectedOrderId: prevState.selectedOrderId === orderId ? null : orderId
    }));
  };

  const handleKitchenSelect = (kitchenId) => {
    if (!gameState.selectedOrderId) return;
    
    const order = gameState.orders.find(o => o.id === gameState.selectedOrderId);
    if (!order || order.status !== 'pending') return;

    handleDispatch(gameState.selectedOrderId, kitchenId);
  };

  const handleRestart = () => {
    if (gameState) {
      startGame(gameState.wave.id);
    } else {
      startGame('wave-1');
    }
  };

  const handleWaveChange = (waveId) => {
    startGame(waveId);
  };

  const handlePlayAgain = () => {
    if (gameState && phase === 'wave_clear') {
      const currentIndex = waves.findIndex(w => w.id === gameState.wave.id);
      const nextWave = currentIndex >= 0 && currentIndex + 1 < waves.length ? waves[currentIndex + 1] : null;
      startGame(nextWave ? nextWave.id : 'wave-1');
    } else {
      startGame('wave-1');
    }
  };

  // Title screen
  if (phase === 'title') {
    return (
      <div className="relative w-screen h-screen overflow-hidden bg-slate-950">
        {/* Animated background city */}
        {gameState && (
          <div className="absolute inset-0 opacity-30">
            <CityMap state={gameState} hoveredOrderId={null} />
          </div>
        )}

        {/* Title card */}
        <div className="absolute inset-0 flex items-center justify-center p-4">
          <div className="bg-slate-900/90 backdrop-blur-lg border-4 border-yellow-400 rounded-2xl p-6 sm:p-12 max-w-lg w-full text-center shadow-2xl shadow-yellow-400/20">
            <h1 className="text-4xl sm:text-6xl font-black text-yellow-400 mb-2 tracking-tight">
              ORDER 404
            </h1>
            <h2 className="text-2xl sm:text-3xl font-bold text-white mb-4 sm:mb-6">
              DOMINO RUSH
            </h2>
            <p className="text-slate-300 text-base sm:text-lg mb-6 sm:mb-8 italic">
              One wrong move. The whole city pays.
            </p>
            
            <div className="mb-6 sm:mb-8 p-3 sm:p-4 bg-slate-800 rounded-lg">
              <div className="text-slate-400 text-sm mb-1">Best Score</div>
              <div className="text-yellow-400 font-mono font-bold text-2xl sm:text-3xl">
                ₹{bestScore}
              </div>
            </div>

            {/* Quick onboarding badges */}
            <div className="mb-6 sm:mb-8 space-y-2 text-left bg-slate-800/50 p-3 sm:p-4 rounded-lg">
              <div className="flex items-start gap-2 text-xs sm:text-sm text-slate-300">
                <span className="text-green-400 font-bold shrink-0">1.</span>
                <span><strong className="text-green-400">Dispatch</strong> → Rider auto-delivers</span>
              </div>
              <div className="flex items-start gap-2 text-xs sm:text-sm text-slate-300">
                <span className="text-amber-400 font-bold shrink-0">2.</span>
                <span><strong className="text-amber-400">Reroute</strong> → Dodges stockouts & jams</span>
              </div>
              <div className="flex items-start gap-2 text-xs sm:text-sm text-slate-300">
                <span className="text-red-400 font-bold shrink-0">3.</span>
                <span>Keep <strong className="text-red-400">Chaos &lt; 100%</strong></span>
              </div>
            </div>

            <button
              onClick={() => startGame('wave-1')}
              className="bg-gradient-to-r from-yellow-400 to-orange-500 hover:from-yellow-500 hover:to-orange-600 text-black font-black text-xl sm:text-2xl px-8 sm:px-12 py-3 sm:py-4 rounded-xl transition-all transform hover:scale-105 shadow-lg w-full sm:w-auto"
            >
              PLAY
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Game screen
  if (phase === 'playing' && gameState) {
    const hasPendingOrder = gameState.orders.some(o => o.spawnedAt !== null && o.status === 'pending');
    const showDispatchHint = !hasDispatched && hasPendingOrder;
    const showRerouteHint = hasDispatched && !hasRerouted && !rerouteHintTimedOut && hasPendingOrder;

    return (
      <div className="relative w-screen h-screen overflow-hidden bg-slate-950 flex flex-col">
        <GameHUD
          state={gameState}
          waves={waves}
          muted={muted}
          onToggleMute={handleToggleMute}
          onRestart={handleRestart}
          onWaveChange={handleWaveChange}
          onOpenLab={() => setShowLab(true)}
          showHelp={showHelp}
          onToggleHelp={() => setShowHelp(prev => !prev)}
          onCloseHelp={() => setShowHelp(false)}
        />
        
        {/* Mobile & Tablet: Vertical stacked layout */}
        <div className="flex-1 flex flex-col lg:hidden min-h-0 overflow-hidden">
          {/* Map section */}
          <div className="relative h-[40vh] min-h-[230px] max-h-[340px] md:h-[46vh] md:min-h-[320px] md:max-h-[460px] shrink-0">
            <CityMap
              state={gameState}
              onOrderSelect={handleOrderSelect}
              onKitchenSelect={handleKitchenSelect}
              hoveredOrderId={hoveredOrderId}
              activePreview={activePreview}
              onPreviewAction={setActivePreview}
            />
            
            {/* First-time hint banner */}
            {showDispatchHint && (
              <div className="pointer-events-none absolute top-2 left-1/2 -translate-x-1/2 bg-green-600/95 text-white px-4 py-2 rounded-lg shadow-lg text-xs sm:text-sm font-bold max-w-[90%] text-center animate-pulse">
                👇 Tap Dispatch on a glowing ticket — watch the rider go!
              </div>
            )}
            {showRerouteHint && (
              <div className="pointer-events-none absolute top-2 left-1/2 -translate-x-1/2 bg-amber-500/95 text-slate-950 px-4 py-2 rounded-lg shadow-lg text-xs sm:text-sm font-bold max-w-[90%] text-center">
                💡 Tip: Open Reroute to preview Domino impact before clicking
              </div>
            )}
          </div>

          {/* Order Rail section */}
          <div className="flex-1 min-h-0 overflow-hidden">
            <OrderRail
              state={gameState}
              onDispatch={handleDispatch}
              onReroute={handleReroute}
              onDrop={handleDrop}
              onHoverOrder={setHoveredOrderId}
              onPreviewAction={setActivePreview}
            />
          </div>
        </div>

        {/* Desktop: Horizontal layout */}
        <div className="hidden lg:flex flex-1 min-h-0 overflow-hidden">
          <div className="flex-1 min-w-0 relative">
            <CityMap
              state={gameState}
              onOrderSelect={handleOrderSelect}
              onKitchenSelect={handleKitchenSelect}
              hoveredOrderId={hoveredOrderId}
              activePreview={activePreview}
              onPreviewAction={setActivePreview}
            />

            {/* First-time hint banner */}
            {showDispatchHint && (
              <div className="pointer-events-none absolute top-4 left-1/2 -translate-x-1/2 bg-green-600/95 text-white px-6 py-3 rounded-lg shadow-lg text-sm font-bold animate-pulse">
                👉 Click Dispatch on a glowing ticket — watch the rider go!
              </div>
            )}
            {showRerouteHint && (
              <div className="pointer-events-none absolute top-4 left-1/2 -translate-x-1/2 bg-amber-500/95 text-slate-950 px-5 py-2.5 rounded-lg shadow-lg text-sm font-bold">
                💡 Tip: Open Reroute to preview Domino impact before clicking
              </div>
            )}
          </div>
          
          <div className="w-[320px] xl:w-[350px] shrink-0 h-full overflow-hidden">
            <OrderRail
              state={gameState}
              onDispatch={handleDispatch}
              onReroute={handleReroute}
              onDrop={handleDrop}
              onHoverOrder={setHoveredOrderId}
              onPreviewAction={setActivePreview}
            />
          </div>
        </div>

        {actionFeedback && (
          <div className="pointer-events-none fixed bottom-6 left-1/2 -translate-x-1/2 z-40 bg-slate-900/95 border-2 border-amber-400 text-amber-200 px-4 py-2 rounded-full text-sm font-bold shadow-2xl whitespace-nowrap">
            {actionFeedback}
          </div>
        )}

        {showLab && (
          <ScenarioLabModal
            cityData={liveCityData}
            waves={waves}
            onClose={() => setShowLab(false)}
            onAcceptAiWave={handleAcceptAiWave}
            onPlayWave={(waveId) => {
              const targetWave = waves.find(w => w.id === waveId);
              if (targetWave) {
                startGame(targetWave.id, waves);
              } else if (waves.length > 0) {
                startGame(waves[0].id, waves);
              }
            }}
          />
        )}
      </div>
    );
  }

  const handleMainMenu = () => {
    const demoState = createInitialGameState(verifiedScenarios, 'wave-1', 'demo');
    endHandledRef.current = null;
    lastTimeRef.current = null;
    prevAudioStatsRef.current = {
      waveId: 'wave-1',
      delivered: 0,
      failed: 0,
      chains: 0,
      events: 0,
      phase: 'title'
    };
    setGameState(demoState);
    setPhase('title');
    setShowHelp(false);
    setShowLab(false);
    setActionFeedback(null);
    setActivePreview(null);
  };

  // Wave Clear / Game Over EndReport modal
  if ((phase === 'wave_clear' || phase === 'gameover') && gameState) {
    const currentIndex = waves.findIndex(w => w.id === gameState.wave.id);
    const hasNextWave = phase === 'wave_clear' && currentIndex >= 0 && currentIndex < waves.length - 1;

    return (
      <EndReport
        state={gameState}
        phase={phase}
        bestScore={bestScore}
        isNewBest={isNewBest}
        hasNextWave={hasNextWave}
        onNextWave={handlePlayAgain}
        onRetryWave={() => startGame(gameState.wave.id)}
        onPlayFullRun={() => startGame('wave-1')}
        onMainMenu={handleMainMenu}
      />
    );
  }

  return null;
}

export default App;
