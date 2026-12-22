import React, { useState, useEffect, useRef } from 'react';
import {
  X,
  Sparkles,
  ShieldCheck,
  ShieldAlert,
  FileCheck2,
  ArrowRight,
  Play,
  Loader2
} from 'lucide-react';
import { validateWaveScenario, validateAllWaves } from '../engine/validator';
import invalidMockScenario from '../data/invalidMockScenario.json';

const THEMES = [
  { id: 'rush', label: 'Rush' },
  { id: 'stockout', label: 'Stockout' },
  { id: 'storm', label: 'Storm' }
];

export default function ScenarioLabModal({
  cityData,
  waves = [],
  onClose,
  onAcceptAiWave,
  onPlayWave
}) {
  const [theme, setTheme] = useState('stockout');
  const [loadingAi, setLoadingAi] = useState(false);
  const [aiResult, setAiResult] = useState(null);
  const [brokenResult, setBrokenResult] = useState(null);
  const [auditResult, setAuditResult] = useState(null);
  const abortRef = useRef(null);
  const mountedRef = useRef(true);

  const fallbackWaveId =
    waves?.find(w => w.id === 'wave-2')?.id ?? waves?.[0]?.id ?? 'wave-1';

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      abortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    const handleKeyDown = e => {
      if (e.key === 'Escape') {
        onClose?.();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const handleGenerateAi = async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setLoadingAi(true);
    setAiResult(null);
    try {
      const res = await fetch('/api/scenario', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ theme }),
        signal: controller.signal
      });

      if (!mountedRef.current || controller.signal.aborted) return;

      const contentType = res.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        setAiResult({
          status: 'fallback',
          message: 'Serverless /api/scenario unavailable in local Vite mode. Verified waves ready.',
          errors: []
        });
        return;
      }

      const data = await res.json();
      if (!mountedRef.current || controller.signal.aborted) return;
      if (data.ok && data.wave) {
        const addedWave = onAcceptAiWave?.(data.wave) || data.wave;
        setAiResult({
          status: 'accepted',
          provider: data.source === 'gemini' ? 'gemini' : data.source === 'groq' ? 'groq' : 'ai',
          wave: addedWave,
          checks: data.checks || [],
          message: `${addedWave.name} (${addedWave.orders.length} orders) passed all checks.`
        });
      } else {
        setAiResult({
          status: 'fallback',
          message: data.error || 'AI output rejected or unavailable. Using verified fallback.',
          errors: data.errors || []
        });
      }
    } catch (err) {
      if (err?.name === 'AbortError' || !mountedRef.current) return;
      setAiResult({
        status: 'fallback',
        message: 'Could not reach /api/scenario. Verified fallback scenarios active.',
        errors: []
      });
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
      if (mountedRef.current) setLoadingAi(false);
    }
  };

  const handleTestBroken = () => {
    const res = validateWaveScenario(invalidMockScenario, cityData);
    setBrokenResult(res);
  };

  const handleAuditBuiltIn = () => {
    const res = validateAllWaves(cityData);
    setAuditResult(res);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-3 sm:p-4"
      onClick={e => {
        if (e.target === e.currentTarget) {
          onClose?.();
        }
      }}
    >
      <div className="bg-slate-900 border-2 border-purple-500 rounded-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto shadow-2xl p-4 sm:p-6">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 mb-4">
          <div>
            <h2 className="text-xl sm:text-2xl font-black text-white flex items-center gap-2">
              <Sparkles size={22} className="text-purple-400" />
              AI Scenario Lab &amp; Validator
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Zero unverified AI waves reach gameplay.
            </p>
          </div>
          <button
            onClick={onClose}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition-colors"
            aria-label="Close AI Lab"
          >
            <X size={18} />
          </button>
        </div>

        {/* 3-Stage Pipeline Pill */}
        <div className="mb-5 bg-slate-950/80 border border-slate-700 rounded-xl px-3 py-2.5 flex flex-wrap items-center justify-center gap-1.5 sm:gap-2 text-xs font-bold">
          <span className="px-2.5 py-1 rounded-full bg-purple-600/30 border border-purple-500/50 text-purple-200">
            Groq AI
          </span>
          <ArrowRight size={14} className="text-slate-500" />
          <span className="px-2.5 py-1 rounded-full bg-amber-500/20 border border-amber-500/50 text-amber-200">
            Zod + Solvability Validator
          </span>
          <ArrowRight size={14} className="text-slate-500" />
          <span className="px-2.5 py-1 rounded-full bg-emerald-500/20 border border-emerald-500/50 text-emerald-200">
            Verified Queue
          </span>
        </div>

        <div className="space-y-4">
          {/* 1. Generate AI Wave */}
          <div className="bg-slate-800/80 border border-slate-700 rounded-xl p-3.5 sm:p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div className="text-sm font-bold text-white flex items-center gap-1.5">
                <Sparkles size={16} className="text-purple-400" />
                1. Generate AI Wave
              </div>
              <div className="flex items-center gap-1.5">
                {THEMES.map(t => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setTheme(t.id)}
                    className={`min-h-[34px] px-2.5 py-1 rounded-lg text-xs font-bold transition-colors ${
                      theme === t.id
                        ? 'bg-purple-600 text-white'
                        : 'bg-slate-700 text-slate-300 hover:bg-slate-600'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>

            <button
              type="button"
              onClick={handleGenerateAi}
              disabled={loadingAi}
              className="w-full min-h-[40px] bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 disabled:opacity-60 text-white font-bold text-sm px-4 py-2 rounded-xl transition-all flex items-center justify-center gap-2"
            >
              {loadingAi ? (
                <>
                  <Loader2 size={16} className="animate-spin" />
                  Generating &amp; Validating...
                </>
              ) : (
                <>
                  <Sparkles size={16} />
                  Generate AI Wave ({theme.toUpperCase()})
                </>
              )}
            </button>

            {aiResult && (
              <div
                className={`mt-3 rounded-lg p-3 border text-xs ${
                  aiResult.status === 'accepted'
                    ? 'bg-emerald-950/60 border-emerald-500/60 text-emerald-200'
                    : 'bg-amber-950/60 border-amber-500/60 text-amber-200'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                  <span
                    className={`px-2 py-0.5 rounded-full font-black text-[11px] ${
                      aiResult.status === 'accepted'
                        ? 'bg-emerald-500 text-slate-950'
                        : 'bg-amber-500 text-slate-950'
                    }`}
                  >
                    {aiResult.status === 'accepted'
                      ? aiResult.provider && aiResult.provider !== 'ai'
                        ? `ACCEPTED • ${aiResult.provider.toUpperCase()}`
                        : 'ACCEPTED'
                      : 'FALLBACK ACTIVE'}
                  </span>

                  {aiResult.status === 'accepted' && aiResult.wave ? (
                    <button
                      type="button"
                      onClick={() => {
                        onPlayWave?.(aiResult.wave.id);
                        onClose?.();
                      }}
                      className="min-h-[36px] px-3 py-1 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs flex items-center gap-1"
                    >
                      <Play size={13} />
                      Play AI Wave
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        onPlayWave?.(fallbackWaveId);
                        onClose?.();
                      }}
                      className="min-h-[36px] px-3 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs flex items-center gap-1"
                    >
                      <Play size={13} />
                      Play Verified Wave
                    </button>
                  )}
                </div>
                <p>{aiResult.message}</p>
                {aiResult.status !== 'accepted' &&
                  Array.isArray(aiResult.errors) &&
                  aiResult.errors.length > 0 && (
                    <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1 mt-2">
                      {aiResult.errors.map((err, idx) => (
                        <div
                          key={`ai-${err.code}-${idx}`}
                          className="text-xs bg-slate-900/90 border border-red-500/30 rounded px-2.5 py-1.5 text-slate-200"
                        >
                          <span className="text-red-400 font-mono font-bold mr-1.5">
                            [{err.code}]
                          </span>
                          <span className="text-slate-400 font-mono mr-1.5">{err.path}:</span>
                          <span>{err.message}</span>
                        </div>
                      ))}
                    </div>
                  )}
              </div>
            )}
          </div>

          {/* 2. Test Broken AI Scenario */}
          <div className="bg-slate-800/80 border border-slate-700 rounded-xl p-3.5 sm:p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
              <div className="text-sm font-bold text-white flex items-center gap-1.5">
                <ShieldAlert size={16} className="text-red-400" />
                2. Test Broken AI Scenario
              </div>
              <button
                type="button"
                onClick={handleTestBroken}
                className="min-h-[40px] px-4 py-1.5 rounded-xl bg-red-600 hover:bg-red-500 text-white font-bold text-xs transition-colors"
              >
                Run Reject Test
              </button>
            </div>
            <p className="text-xs text-slate-400 mb-2">
              Runs <code className="text-slate-300">invalidMockScenario.json</code> through Zod + Dijkstra + Stock checks.
            </p>

            {brokenResult && (
              <div className="mt-2 bg-red-950/50 border border-red-500/60 rounded-lg p-3">
                <div className="flex items-center gap-2 mb-2">
                  <span className="px-2 py-0.5 rounded-full bg-red-600 text-white font-black text-[11px]">
                    {brokenResult.ok ? 'ACCEPTED' : 'REJECTED'}
                  </span>
                  <span className="text-xs text-red-200 font-semibold">
                    Blocked {brokenResult.errors.length} rule violation(s)
                  </span>
                </div>
                <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                  {brokenResult.errors.map((err, idx) => (
                    <div
                      key={`${err.code}-${idx}`}
                      className="text-xs bg-slate-900/90 border border-red-500/30 rounded px-2.5 py-1.5 text-slate-200"
                    >
                      <span className="text-red-400 font-mono font-bold mr-1.5">
                        [{err.code}]
                      </span>
                      <span className="text-slate-400 font-mono mr-1.5">{err.path}:</span>
                      <span>{err.message}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* 3. Audit Built-in Puzzle File */}
          <div className="bg-slate-800/80 border border-slate-700 rounded-xl p-3.5 sm:p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
              <div className="text-sm font-bold text-white flex items-center gap-1.5">
                <FileCheck2 size={16} className="text-emerald-400" />
                3. Audit Puzzle File
              </div>
              <button
                type="button"
                onClick={handleAuditBuiltIn}
                className="min-h-[40px] px-4 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs transition-colors flex items-center gap-1.5"
              >
                <ShieldCheck size={15} />
                Audit Built-In Waves
              </button>
            </div>

            {auditResult && (
              <div className="mt-2 grid grid-cols-1 sm:grid-cols-3 gap-2">
                {auditResult.map(item => (
                  <div
                    key={item.waveId}
                    className="bg-slate-900/90 border border-emerald-500/40 rounded-lg p-2.5 text-xs"
                  >
                    <div className="flex items-center justify-between gap-1 mb-1">
                      <span className="font-bold text-white truncate">{item.waveName}</span>
                      <span
                        className={`px-1.5 py-0.5 rounded-full font-black text-[10px] ${
                          item.ok
                            ? 'bg-emerald-500 text-slate-950'
                            : 'bg-red-600 text-white'
                        }`}
                      >
                        {item.ok ? 'ACCEPTED' : 'REJECTED'}
                      </span>
                    </div>
                    <div className="text-slate-400">
                      {item.orderCount} orders • {item.passedChecks}/{item.totalChecks} checks
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
