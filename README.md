# ORDER 404 — Domino Rush

> *One wrong move. The whole city pays.*

A fast-paced 2D arcade strategy game where you manage a live food-delivery city grid under stockouts, kitchen overloads, and storm closures. Every dispatch, reroute, or drop creates real chain-reaction ripples across the city.

- **Live Demo:** https://order-404-chaos.vercel.app/
- **Demo Video:** TBD — add after deploy

---

## What Makes It Unique

1. **Domino Vision (Live Pre-Commit Ripple Preview)**  
   Before you click **Dispatch**, **Reroute**, or **Drop**, Domino Vision calculates the exact downstream impact from live game state: kitchen queue overload (`3/2`), `+5s` prep delays on active orders, Chaos/Trust deltas, and pulsing SVG arcs to every affected customer pin.
2. **Real Chain-Reaction Consequences & Causal End Report**  
   Overloading a kitchen shrinks active order timers in real time, triggers expanding shockwave ripples, and logs causal domino chains so `EndReport` shows your **Biggest Domino Chain** and **Most Problematic Restaurant**.
3. **Groq Scenario Architect (with optional Gemini fallback) + Zod v4 Deterministic Validator**  
   An optional serverless `/api/scenario` endpoint generates themed waves (`Rush`, `Stockout`, `Storm`) via Groq (primary) or Gemini (optional fallback), then gates every AI output through a strict 7-point Zod v4 + Dijkstra reachability + stock-solvability validator. Unverified or broken waves are blocked before reaching gameplay, with seamless verified fallback.

---

## Quick Controls

- **Dispatch:** Click **Dispatch** on a glowing order ticket (or select a customer pin and click a kitchen) to send the closest idle rider.
- **Reroute:** Open **Reroute** when a kitchen hits `OUT` or approaches capacity—inspect live stock, queue load, and Domino tags (`SAFE`, `OVERLOAD`, `OUT`) before committing.
- **Drop:** Use **✕** for a controlled drop (`Trust -5`, `Chaos +6%`) to stop a cascade before **Chaos** hits `100%`.

---

## Architecture & Key Files

| File | Purpose |
| :--- | :--- |
| `src/engine/gameEngine.js` | Pure JS simulation loop, Dijkstra pathfinding (`findPath`), rider movement, ripples, and domino chain tracking |
| `src/engine/ripplePreview.js` | Pure JS pre-commit consequence engine (`previewDispatch`, `previewReroute`, `previewDrop`) shared with `gameEngine.js` |
| `src/engine/validator.js` | Pure ESM Zod v4 schema + 7-rule deterministic solvability validator (runs in both browser and Vercel Node) |
| `src/engine/sound.js` | Zero-asset Web Audio API arcade SFX synthesizer with `localStorage` mute persistence |
| `api/scenario.js` | Vercel Serverless Function calling Groq Chat Completions (primary) with optional Gemini `generateContent` fallback, validating output via `validator.js` |
| `src/data/verifiedScenarios.json` | City graph (`nodes`, `edges`, `riders`) and 3 verified waves (`Dinner Rush`, `Stockout`, `Storm Mode`) |
| `src/data/invalidMockScenario.json` | Intentionally broken scenario used in **AI Lab** to demonstrate live deterministic rejection |
| `src/components/CityMap.jsx` | Interactive SVG city map, riders, timers, and `RipplePreview` overlays |
| `src/components/OrderRail.jsx` | Responsive order queue with desktop hover preview and mobile/tablet inline Domino chips |
| `src/components/ScenarioLabModal.jsx` | In-game AI Scenario Lab & Validator modal |
| `src/components/EndReport.jsx` | Wave Clear / Game Over modal with causal domino chain breakdown |

---

## Environment Variables

AI wave generation runs strictly server-side in `api/scenario.js` (never use `VITE_*` prefixes for keys). See `.env.example` if configuring on Vercel:

- `GROQ_API_KEY` — Groq API key (server-side only)
- `GROQ_MODEL` — Groq model ID configured in your server environment (no model ID is hardcoded)
- Optional fallback: `GEMINI_API_KEY` and `GEMINI_MODEL` — used only when the Groq variables are unset

If these are unset (or when running plain `vite dev`), the app runs all verified waves and the local validator normally and falls back cleanly in **AI Lab**.

---

## Local Development

```bash
npm install
npm run dev
```

Run lint and production build:

```bash
npm run lint
npm run build
```

---

## Vercel Deployment

1. Import the repository in Vercel (framework preset: **Vite**).
2. `vercel.json` automatically bundles `src/data/verifiedScenarios.json` with `api/scenario.js`.
3. Add `GROQ_API_KEY` and `GROQ_MODEL` in Vercel **Project Settings → Environment Variables** (optionally add `GEMINI_API_KEY` and `GEMINI_MODEL` as backup), then deploy.
