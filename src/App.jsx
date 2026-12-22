import { useState, useEffect, useRef } from 'react';
import cityData from './data/verifiedScenarios.json';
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

function App() {
  const [phase, setPhase] = useState('title'); // title | playing | wave_clear | gameover
  const [gameState, setGameState] = useState(null);
  const [bestScore, setBestScore] = useState(loadBestScore());
  const [hoveredOrderId, setHoveredOrderId] = useState(null);
  const [hasDispatched, setHasDispatched] = useState(false);
  const animationRef = useRef(null);
  const lastTimeRef = useRef(Date.now());

  // Initialize game
  const startGame = (waveId = 'wave-1') => {
    const initialState = createInitialGameState(cityData, waveId, 'playing');
    setGameState(initialState);
    setPhase('playing');
    setHasDispatched(false);
    lastTimeRef.current = Date.now();
  };

  // Start demo mode for title screen
  useEffect(() => {
    if (phase === 'title') {
      const demoState = createInitialGameState(cityData, 'wave-1', 'demo');
      setGameState(demoState);
    }
  }, [phase]);

  // Game loop
  useEffect(() => {
    if (!gameState || (phase !== 'playing' && phase !== 'demo')) {
      return;
    }

    const tick = () => {
      const now = Date.now();
      const dt = Math.min((now - lastTimeRef.current) / 1000, 0.1); // Clamp dt to max 0.1s
      lastTimeRef.current = now;

      setGameState(prevState => {
        const newState = tickGame(prevState, dt);
        
        // Update phase if game ended
        if (newState.phase === 'wave_clear' && phase === 'playing') {
          setPhase('wave_clear');
          if (newState.score > bestScore) {
            saveBestScore(newState.score);
            setBestScore(newState.score);
          }
        } else if (newState.phase === 'gameover' && phase === 'playing') {
          setPhase('gameover');
          if (newState.score > bestScore) {
            saveBestScore(newState.score);
            setBestScore(newState.score);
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
  }, [gameState, phase, bestScore]);

  // Player actions
  const handleDispatch = (orderId, kitchenId) => {
    setGameState(prevState => dispatchOrder(prevState, orderId, kitchenId));
    setHasDispatched(true);
  };

  const handleReroute = (orderId, targetKitchenId) => {
    setGameState(prevState => rerouteOrder(prevState, orderId, targetKitchenId));
  };

  const handleDrop = (orderId) => {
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
      const currentWaveNum = parseInt(gameState.wave.id.split('-')[1]);
      const nextWaveId = `wave-${Math.min(currentWaveNum + 1, 3)}`;
      startGame(nextWaveId);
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
    return (
      <div className="w-screen h-screen overflow-hidden bg-slate-950 flex flex-col">
        <GameHUD
          state={gameState}
          onRestart={handleRestart}
          onWaveChange={handleWaveChange}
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
            />
            
            {/* First-time hint banner */}
            {!hasDispatched && gameState.orders.some(o => o.spawnedAt !== null && o.status === 'pending') && (
              <div className="absolute top-2 left-1/2 -translate-x-1/2 bg-green-600/95 text-white px-4 py-2 rounded-lg shadow-lg text-xs sm:text-sm font-bold max-w-[90%] text-center animate-pulse">
                👇 Tap Dispatch on a glowing ticket — watch the rider go!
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
            />

            {/* First-time hint banner */}
            {!hasDispatched && gameState.orders.some(o => o.spawnedAt !== null && o.status === 'pending') && (
              <div className="absolute top-4 left-1/2 -translate-x-1/2 bg-green-600/95 text-white px-6 py-3 rounded-lg shadow-lg text-sm font-bold animate-pulse">
                👉 Click Dispatch on a glowing ticket — watch the rider go!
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
            />
          </div>
        </div>
      </div>
    );
  }

  // Wave Clear overlay
  if (phase === 'wave_clear' && gameState) {
    const currentWaveNum = parseInt(gameState.wave.id.split('-')[1]);
    const hasNextWave = currentWaveNum < 3;

    return (
      <div className="relative w-screen h-screen overflow-hidden bg-slate-950">
        {/* Background city */}
        <div className="absolute inset-0 opacity-20">
          <CityMap state={gameState} hoveredOrderId={null} />
        </div>

        {/* Results overlay */}
        <div className="absolute inset-0 flex items-center justify-center bg-black/60 p-4">
          <div className="bg-slate-900 border-4 border-green-400 rounded-2xl p-6 sm:p-10 max-w-md w-full text-center shadow-2xl">
            <h2 className="text-4xl sm:text-5xl font-black text-green-400 mb-4">
              WAVE CLEAR!
            </h2>
            <p className="text-white text-lg sm:text-xl mb-6 sm:mb-8">
              {gameState.wave.name} Complete
            </p>

            <div className="space-y-3 mb-6 sm:mb-8">
              <div className="flex justify-between items-center px-4 py-2 bg-slate-800 rounded">
                <span className="text-slate-300">Score:</span>
                <span className="text-yellow-400 font-mono font-bold text-lg sm:text-xl">₹{gameState.score}</span>
              </div>
              <div className="flex justify-between items-center px-4 py-2 bg-slate-800 rounded">
                <span className="text-slate-300">Best Score:</span>
                <span className="text-yellow-400 font-mono font-bold text-lg sm:text-xl">₹{bestScore}</span>
              </div>
              <div className="flex justify-between items-center px-4 py-2 bg-slate-800 rounded">
                <span className="text-slate-300">Delivered:</span>
                <span className="text-green-400 font-bold">{gameState.deliveredCount}</span>
              </div>
              <div className="flex justify-between items-center px-4 py-2 bg-slate-800 rounded">
                <span className="text-slate-300">Failed:</span>
                <span className="text-red-400 font-bold">{gameState.failedCount}</span>
              </div>
            </div>

            <div className="space-y-3">
              {hasNextWave && (
                <button
                  onClick={handlePlayAgain}
                  className="w-full bg-gradient-to-r from-green-500 to-emerald-600 hover:from-green-600 hover:to-emerald-700 text-white font-black text-lg sm:text-xl px-8 py-3 rounded-xl transition-all"
                >
                  Next Wave →
                </button>
              )}
              <button
                onClick={() => startGame('wave-1')}
                className="w-full bg-blue-600 hover:bg-blue-700 text-white font-bold text-base sm:text-lg px-8 py-3 rounded-xl transition-all"
              >
                Play Again
              </button>
              <button
                onClick={() => setPhase('title')}
                className="w-full bg-slate-700 hover:bg-slate-600 text-white font-bold px-8 py-3 rounded-xl transition-all"
              >
                Main Menu
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Game Over overlay
  if (phase === 'gameover' && gameState) {
    return (
      <div className="relative w-screen h-screen overflow-hidden bg-slate-950">
        {/* Background city */}
        <div className="absolute inset-0 opacity-20">
          <CityMap state={gameState} hoveredOrderId={null} />
        </div>

        {/* Results overlay */}
        <div className="absolute inset-0 flex items-center justify-center bg-black/70 p-4">
          <div className="bg-slate-900 border-4 border-red-500 rounded-2xl p-6 sm:p-10 max-w-md w-full text-center shadow-2xl">
            <h2 className="text-4xl sm:text-5xl font-black text-red-500 mb-4">
              GAME OVER
            </h2>
            <p className="text-slate-300 text-base sm:text-lg mb-6 sm:mb-8">
              Chaos overwhelmed the city
            </p>

            <div className="space-y-3 mb-6 sm:mb-8">
              <div className="flex justify-between items-center px-4 py-2 bg-slate-800 rounded">
                <span className="text-slate-300">Score:</span>
                <span className="text-yellow-400 font-mono font-bold text-lg sm:text-xl">₹{gameState.score}</span>
              </div>
              <div className="flex justify-between items-center px-4 py-2 bg-slate-800 rounded">
                <span className="text-slate-300">Best Score:</span>
                <span className="text-yellow-400 font-mono font-bold text-lg sm:text-xl">₹{bestScore}</span>
              </div>
              <div className="flex justify-between items-center px-4 py-2 bg-slate-800 rounded">
                <span className="text-slate-300">Delivered:</span>
                <span className="text-green-400 font-bold">{gameState.deliveredCount}</span>
              </div>
              <div className="flex justify-between items-center px-4 py-2 bg-slate-800 rounded">
                <span className="text-slate-300">Failed:</span>
                <span className="text-red-400 font-bold">{gameState.failedCount}</span>
              </div>
            </div>

            <div className="space-y-3">
              <button
                onClick={() => startGame(gameState.wave.id)}
                className="w-full bg-gradient-to-r from-red-500 to-orange-600 hover:from-red-600 hover:to-orange-700 text-white font-black text-lg sm:text-xl px-8 py-3 rounded-xl transition-all"
              >
                Try Again
              </button>
              <button
                onClick={() => setPhase('title')}
                className="w-full bg-slate-700 hover:bg-slate-600 text-white font-bold px-8 py-3 rounded-xl transition-all"
              >
                Main Menu
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return null;
}

export default App;
