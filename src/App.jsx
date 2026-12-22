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
import CityMap from './components/CityMap';
import GameHUD from './components/GameHUD';
import OrderRail from './components/OrderRail';
import EndReport from './components/EndReport';
import ScenarioLabModal from './components/ScenarioLabModal';

function App() {
  const [phase, setPhase] = useState('title'); // title | playing | wave_clear | gameover
  const [waves, setWaves] = useState(() => verifiedScenarios.waves);
  const liveCityData = useMemo(() => ({ ...verifiedScenarios, waves }), [waves]);
  const [gameState, setGameState] = useState(null);
  const [bestScore, setBestScore] = useState(loadBestScore());
  const [isNewBest, setIsNewBest] = useState(false);
  const [hoveredOrderId, setHoveredOrderId] = useState(null);
  const [activePreview, setActivePreview] = useState(null);
  const [hasDispatched, setHasDispatched] = useState(false);
  const [hasRerouted, setHasRerouted] = useState(false);
  const [rerouteHintTimedOut, setRerouteHintTimedOut] = useState(false);
  const [showLab, setShowLab] = useState(false);
  const animationRef = useRef(null);
  const lastTimeRef = useRef(Date.now());

  // Initialize game
  const startGame = (waveId = 'wave-1', overrideWaves = null) => {
    const cityForStart = overrideWaves ? { ...verifiedScenarios, waves: overrideWaves } : liveCityData;
    const initialState = createInitialGameState(cityForStart, waveId, 'playing');
    setGameState(initialState);
    setPhase('playing');
    setHasDispatched(false);
    setHasRerouted(false);
    setRerouteHintTimedOut(false);
    setActivePreview(null);
    setIsNewBest(false);
    lastTimeRef.current = Date.now();
  };

  const handleAcceptAiWave = (aiWave) => {
    let uniqueWave = aiWave;
    setWaves(prev => {
      const existingIds = new Set(prev.map(w => w.id));
      let nextId = aiWave.id;
      let suffix = 2;
      while (existingIds.has(nextId)) {
        nextId = `${aiWave.id}-${suffix++}`;
      }
      uniqueWave = nextId === aiWave.id ? aiWave : { ...aiWave, id: nextId };
      return [...prev, uniqueWave];
    });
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

  // Start demo mode for title screen
  useEffect(() => {
    if (phase === 'title') {
      const demoState = createInitialGameState(verifiedScenarios, 'wave-1', 'demo');
      setGameState(demoState);
    }
  }, [phase]);

  // Game loop (pauses while ScenarioLabModal is open)
  useEffect(() => {
    if (!gameState || showLab || (phase !== 'playing' && phase !== 'demo')) {
      return;
    }
    lastTimeRef.current = Date.now();

    const tick = () => {
      const now = Date.now();
      const dt = Math.min((now - lastTimeRef.current) / 1000, 0.1); // Clamp dt to max 0.1s
      lastTimeRef.current = now;

      setGameState(prevState => {
        const newState = tickGame(prevState, dt);
        
        // Update phase if game ended
        if (newState.phase === 'wave_clear' && phase === 'playing') {
          setPhase('wave_clear');
          setActivePreview(null);
          if (newState.score > bestScore) {
            saveBestScore(newState.score);
            setBestScore(newState.score);
            setIsNewBest(true);
          }
        } else if (newState.phase === 'gameover' && phase === 'playing') {
          setPhase('gameover');
          setActivePreview(null);
          if (newState.score > bestScore) {
            saveBestScore(newState.score);
            setBestScore(newState.score);
            setIsNewBest(true);
          }
        }

        return newState;
      });

      animationRef.current = requestAnimationFrame(tick);
    };

    animationRef.current = requestAnimationFrame(tick);

    return () => {
      if (animationRef.current) {
        cancelAnimationFrame(animationRef.current);
      }
    };
  }, [gameState, phase, bestScore, showLab]);

  // Player actions
  const handleDispatch = (orderId, kitchenId) => {
    setActivePreview(null);
    setGameState(prevState => dispatchOrder(prevState, orderId, kitchenId));
    setHasDispatched(true);
  };

  const handleReroute = (orderId, targetKitchenId) => {
    setActivePreview(null);
    setGameState(prevState => rerouteOrder(prevState, orderId, targetKitchenId));
    setHasRerouted(true);
  };

  const handleDrop = (orderId) => {
    setActivePreview(null);
    setGameState(prevState => dropOrder(prevState, orderId));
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
      <div className="w-screen h-screen overflow-hidden bg-slate-950 flex flex-col">
        <GameHUD
          state={gameState}
          waves={waves}
          onRestart={handleRestart}
          onWaveChange={handleWaveChange}
          onOpenLab={() => setShowLab(true)}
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

        {showLab && (
          <ScenarioLabModal
            cityData={liveCityData}
            onClose={() => setShowLab(false)}
            onAcceptAiWave={handleAcceptAiWave}
            onPlayWave={(waveId) => {
              setWaves(curr => {
                startGame(waveId, curr);
                return curr;
              });
            }}
          />
        )}
      </div>
    );
  }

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
        onMainMenu={() => setPhase('title')}
      />
    );
  }

  return null;
}

export default App;
