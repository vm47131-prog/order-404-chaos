import fs from 'node:fs';
import { validateWaveScenario } from '../src/engine/validator.js';

const ALLOWED_THEMES = new Set(['rush', 'stockout', 'storm']);

function extractJsonText(text) {
  if (typeof text !== 'string') return '';
  let cleaned = text.trim();
  const fenced = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced && fenced[1]) {
    cleaned = fenced[1].trim();
  } else {
    cleaned = cleaned
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim();
  }
  const firstBrace = cleaned.indexOf('{');
  const lastBrace = cleaned.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    return cleaned.slice(firstBrace, lastBrace + 1);
  }
  return cleaned;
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

  const skeleton = {
    id: `wave-ai-${theme}-example`,
    name: 'Example Wave',
    durationSec: 80,
    rain: theme === 'storm',
    blockedEdgeId: theme === 'storm' ? 'e5' : null,
    kitchenStockOverrides: theme === 'stockout' ? { spicehub: { paneer: 1 } } : {},
    orders: [
      { id: 'ai1', customerId: 'c1', item: 'paneer', preferredKitchenId: 'spicehub', deadlineSec: 30, spawnAtSec: 0, reward: 200, label: 'Paneer Tikka' },
      { id: 'ai2', customerId: 'c2', item: 'biryani', preferredKitchenId: 'spicehub', deadlineSec: 32, spawnAtSec: 6, reward: 210, label: 'Biryani Box' },
      { id: 'ai3', customerId: 'c3', item: 'biryani', preferredKitchenId: 'spicehub', deadlineSec: 32, spawnAtSec: 12, reward: 210, label: 'Biryani Box' },
      { id: 'ai4', customerId: 'c1', item: 'tikka', preferredKitchenId: 'tandoorhouse', deadlineSec: 30, spawnAtSec: 18, reward: 200, label: 'Tandoori Tikka' },
      { id: 'ai5', customerId: 'c2', item: 'tikka', preferredKitchenId: 'tandoorhouse', deadlineSec: 34, spawnAtSec: 24, reward: 220, label: 'Tikka Roll' },
      { id: 'ai6', customerId: 'c3', item: 'noodles', preferredKitchenId: 'wokstation', deadlineSec: 30, spawnAtSec: 30, reward: 200, label: 'Hakka Noodles' },
      { id: 'ai7', customerId: 'c4', item: 'momos', preferredKitchenId: 'wokstation', deadlineSec: 32, spawnAtSec: 36, reward: 210, label: 'Steamed Momos' },
      { id: 'ai8', customerId: 'c5', item: 'momos', preferredKitchenId: 'wokstation', deadlineSec: 34, spawnAtSec: 42, reward: 220, label: 'Momo Platter' }
    ]
  };

  return `You are the Scenario Architect for the food-delivery dispatch game "Order 404: Domino Rush".
Generate ONE valid, solvable wave JSON object matching the exact schema below. Return ONLY raw JSON (no markdown fences, no commentary).

City Graph:
- Kitchens:
  - ${kitchens}
- Customers: ${customers}
- Valid items: ["paneer", "biryani", "tikka", "noodles", "momos"]
- Bridge edge ID: "e5"

${themeRule}

Mandatory JSON skeleton (ALL top-level keys and ALL order keys; adapt values to the requested theme):
${JSON.stringify(skeleton, null, 2)}

**"NEVER omit ANY top-level key — always include \`"rain"\` (boolean), \`"blockedEdgeId"\` (string or \`null\`), and \`"kitchenStockOverrides"\` (object, \`{}\` if none)."**

Strict Rules:
1. "id": unique string matching ^wave-ai-[a-z0-9-]+$ (lowercase letters, numbers, and hyphens only; no underscores or spaces), e.g. "wave-ai-${theme}-${Date.now().toString(36)}".
2. "name": punchy 2-3 word arcade wave title.
3. "durationSec": integer between 65 and 95.
4. "orders": 6 to 10 orders. Stagger "spawnAtSec" integers with at least a 5s gap (e.g., 0, 6, 12, 18, 24, ...) starting at 0 up to durationSec - 25. NEVER put multiple orders at the same "spawnAtSec".
5. Every order MUST have:
   - "id": unique string starting with "ai" (e.g. "ai1", "ai2", ...)
   - "customerId": one of c1..c6
   - "item": one of ["paneer", "biryani", "tikka", "noodles", "momos"]
   - "preferredKitchenId": one of ["spicehub", "tandoorhouse", "wokstation"]
   - "deadlineSec": integer between 20 and 42
   - "spawnAtSec": integer >= 0 and < durationSec, with at least a 5s gap between orders
   - "reward": integer between 160 and 260
   - "label": short dish name (e.g. "Paneer Tikka", "Biryani Box", "Hakka Noodles")
6. "kitchenStockOverrides": optional nested object shaped exactly like { "spicehub": { "paneer": 1 } } — outer keys are valid kitchen IDs, inner keys are valid item IDs, and values are integers >= 0. Omit it or use {} for "rush" and "storm" themes.
7. Stock solvability: After applying "kitchenStockOverrides" onto base kitchen stocks, total city-wide stock for EVERY item MUST be >= the number of orders requesting that item. Also every order's preferredKitchenId or at least one reachable kitchen must stock its item.`;
}

function getProviderLabel(provider) {
  return provider === 'groq' ? 'Groq' : 'Gemini';
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ ok: false, error: 'Method not allowed. Use POST.' });
  }

  const groqKey = process.env.GROQ_API_KEY;
  const groqModel = process.env.GROQ_MODEL;
  const geminiKey = process.env.GEMINI_API_KEY;
  const geminiModel = process.env.GEMINI_MODEL;
  const hasGroq = Boolean(groqKey && groqModel);
  const hasGemini = Boolean(geminiKey && geminiModel);

  if (!hasGroq && !hasGemini) {
    return res.status(503).json({
      ok: false,
      source: 'config-missing',
      fallback: true,
      error:
        'Set GROQ_API_KEY and GROQ_MODEL (or Gemini fallback vars) on server. Using verified fallback scenarios.'
    });
  }

  const provider = hasGroq ? 'groq' : 'gemini';
  const providerLabel = getProviderLabel(provider);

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

  let parsedBody = { theme: 'stockout' };
  if (req.body && typeof req.body === 'object') {
    parsedBody = req.body;
  } else if (typeof req.body === 'string' && req.body.trim()) {
    try {
      const json = JSON.parse(req.body);
      if (json && typeof json === 'object') {
        parsedBody = json;
      }
    } catch {
      parsedBody = { theme: 'stockout' };
    }
  }

  const requestedTheme =
    typeof parsedBody?.theme === 'string' ? parsedBody.theme.toLowerCase() : 'stockout';
  const theme = ALLOWED_THEMES.has(requestedTheme) ? requestedTheme : 'stockout';

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 12000);

  try {
    const prompt = buildPrompt(cityData, theme);
    let response;
    let rawText;

    if (provider === 'groq') {
      const endpoint = 'https://api.groq.com/openai/v1/chat/completions';
      response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${groqKey}`
        },
        body: JSON.stringify({
          model: groqModel,
          messages: [
            { role: 'system', content: 'Return ONLY valid raw JSON. No markdown fences, no commentary.' },
            { role: 'user', content: prompt }
          ],
          response_format: { type: 'json_object' },
          temperature: 0.4
        }),
        signal: controller.signal
      });

      if (!response.ok) {
        return res.status(502).json({
          ok: false,
          source: 'groq-error',
          fallback: true,
          error: `Groq API returned HTTP ${response.status}. Using verified fallback.`
        });
      }

      const data = await response.json();
      rawText = data?.choices?.[0]?.message?.content;
    } else {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
        geminiModel
      )}:generateContent`;
      response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': geminiKey
        },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            responseMimeType: 'application/json',
            temperature: 0.4
          }
        }),
        signal: controller.signal
      });

      if (!response.ok) {
        return res.status(502).json({
          ok: false,
          source: 'gemini-error',
          fallback: true,
          error: `Gemini API returned HTTP ${response.status}. Using verified fallback.`
        });
      }

      const data = await response.json();
      const parts = data?.candidates?.[0]?.content?.parts;
      rawText = Array.isArray(parts)
        ? parts
            .filter(part => part && !part.thought && typeof part.text === 'string')
            .map(part => part.text)
            .join('')
        : null;
    }

    if (!rawText || typeof rawText !== 'string') {
      return res.status(502).json({
        ok: false,
        source: `${provider}-error`,
        fallback: true,
        error: `${providerLabel} returned an empty response. Using verified fallback.`
      });
    }

    let candidateWave;
    try {
      candidateWave = JSON.parse(extractJsonText(rawText));
    } catch {
      return res.status(502).json({
        ok: false,
        source: `${provider}-error`,
        fallback: true,
        error: `${providerLabel} output was not valid JSON. Using verified fallback.`
      });
    }

    const result = validateWaveScenario(candidateWave, cityData);
    if (result.ok) {
      return res.status(200).json({
        ok: true,
        source: provider,
        wave: result.wave,
        checks: result.checks,
        errors: []
      });
    }

    return res.status(200).json({
      ok: false,
      source: `${provider}-rejected`,
      fallback: true,
      wave: null,
      checks: result.checks,
      errors: result.errors,
      error: 'Generated scenario failed deterministic validation.'
    });
  } catch (err) {
    const isTimeout = err?.name === 'AbortError';
    return res.status(502).json({
      ok: false,
      source: `${provider}-error`,
      fallback: true,
      error: isTimeout
        ? `${providerLabel} request timed out after 12s. Using verified fallback.`
        : `Failed to reach ${providerLabel} API. Using verified fallback.`
    });
  } finally {
    clearTimeout(timeoutId);
  }
}
