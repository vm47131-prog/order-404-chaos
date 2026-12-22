import fs from 'node:fs';
import { validateWaveScenario } from '../src/engine/validator.js';

const ALLOWED_THEMES = new Set(['rush', 'stockout', 'storm']);

function stripCodeFences(text) {
  return text
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
}

function buildPrompt(cityData, theme) {
  const kitchens = cityData.nodes
    .filter(n => n.type === 'kitchen')
    .map(k => `${k.id} (name: ${k.name}, cap: ${k.capacity}, baseStock: ${JSON.stringify(k.stock)})`)
    .join('\n  - ');

  const customers = cityData.nodes
    .filter(n => n.type === 'customer')
    .map(c => `${c.id} (${c.name})`)
    .join(', ');

  const themeRule =
    theme === 'storm'
      ? 'Theme: STORM. Set "rain": true and "blockedEdgeId": "e5" (bridge closed). Give tight but solvable deadlines (22-34s).'
      : theme === 'rush'
      ? 'Theme: RUSH. Set "rain": false, "blockedEdgeId": null, and create a fast-paced 8-10 order dinner rush.'
      : 'Theme: STOCKOUT. Set "rain": false, "blockedEdgeId": null, and use "kitchenStockOverrides" so one kitchen runs low on a shared item (e.g. spicehub paneer: 1) forcing smart reroutes without making total city stock < total item demand.';

  return `You are the Scenario Architect for the food-delivery dispatch game "Order 404: Domino Rush".
Generate ONE valid, solvable wave JSON object matching the exact schema below. Return ONLY raw JSON (no markdown fences, no commentary).

City Graph:
- Kitchens:
  - ${kitchens}
- Customers: ${customers}
- Valid items: ["paneer", "biryani", "tikka", "noodles", "momos"]
- Bridge edge ID: "e5"

${themeRule}

Strict Rules:
1. "id": unique string starting with "wave-ai-" (e.g. "wave-ai-${theme}-${Date.now().toString(36)}").
2. "name": punchy 2-3 word arcade wave title.
3. "durationSec": integer between 65 and 95.
4. "orders": 6 to 10 orders, staggered "spawnAtSec" starting at 0 up to durationSec - 25.
5. Every order MUST have:
   - "id": unique string starting with "ai" (e.g. "ai1", "ai2", ...)
   - "customerId": one of c1..c6
   - "item": one of ["paneer", "biryani", "tikka", "noodles", "momos"]
   - "preferredKitchenId": one of ["spicehub", "tandoorhouse", "wokstation"]
   - "deadlineSec": integer between 20 and 42
   - "spawnAtSec": integer >= 0 and < durationSec
   - "reward": integer between 160 and 260
   - "label": short dish name (e.g. "Paneer Tikka", "Biryani Box", "Hakka Noodles")
6. Stock solvability: After applying "kitchenStockOverrides" onto base kitchen stocks, total city-wide stock for EVERY item MUST be >= the number of orders requesting that item. Also every order's preferredKitchenId or at least one reachable kitchen must stock its item.`;
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ ok: false, error: 'Method not allowed. Use POST.' });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  const model = process.env.GEMINI_MODEL;

  if (!apiKey || !model) {
    return res.status(503).json({
      ok: false,
      source: 'config-missing',
      fallback: true,
      error: 'GEMINI_API_KEY or GEMINI_MODEL not configured on server. Using verified fallback scenarios.'
    });
  }

  let cityData;
  try {
    const rawCity = fs.readFileSync(
      new URL('../src/data/verifiedScenarios.json', import.meta.url),
      'utf-8'
    );
    cityData = JSON.parse(rawCity);
  } catch {
    return res.status(500).json({
      ok: false,
      source: 'server-error',
      fallback: true,
      error: 'Failed to load city scenario data.'
    });
  }

  const requestedTheme = typeof req.body?.theme === 'string' ? req.body.theme.toLowerCase() : 'stockout';
  const theme = ALLOWED_THEMES.has(requestedTheme) ? requestedTheme : 'stockout';

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 12000);

  try {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      model
    )}:generateContent`;

    const geminiRes = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey
      },
      body: JSON.stringify({
        contents: [{ parts: [{ text: buildPrompt(cityData, theme) }] }],
        generationConfig: {
          responseMimeType: 'application/json',
          temperature: 0.7
        }
      }),
      signal: controller.signal
    });

    clearTimeout(timeoutId);

    if (!geminiRes.ok) {
      return res.status(502).json({
        ok: false,
        source: 'gemini-error',
        fallback: true,
        error: `Gemini API returned HTTP ${geminiRes.status}. Using verified fallback.`
      });
    }

    const data = await geminiRes.json();
    const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!rawText || typeof rawText !== 'string') {
      return res.status(502).json({
        ok: false,
        source: 'gemini-error',
        fallback: true,
        error: 'Gemini returned an empty response. Using verified fallback.'
      });
    }

    let candidateWave;
    try {
      candidateWave = JSON.parse(stripCodeFences(rawText));
    } catch {
      return res.status(502).json({
        ok: false,
        source: 'gemini-error',
        fallback: true,
        error: 'Gemini output was not valid JSON. Using verified fallback.'
      });
    }

    const result = validateWaveScenario(candidateWave, cityData);
    if (result.ok) {
      return res.status(200).json({
        ok: true,
        source: 'gemini',
        wave: result.wave,
        checks: result.checks,
        errors: []
      });
    }

    return res.status(200).json({
      ok: false,
      source: 'gemini-rejected',
      fallback: true,
      wave: null,
      checks: result.checks,
      errors: result.errors,
      error: 'Generated scenario failed deterministic validation.'
    });
  } catch (err) {
    clearTimeout(timeoutId);
    const isTimeout = err?.name === 'AbortError';
    return res.status(502).json({
      ok: false,
      source: 'gemini-error',
      fallback: true,
      error: isTimeout
        ? 'Gemini request timed out after 12s. Using verified fallback.'
        : 'Failed to reach Gemini API. Using verified fallback.'
    });
  }
}
