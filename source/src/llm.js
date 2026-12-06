// Small wrapper around the Google Gemini REST API (no SDK needed, Node 22 has fetch).

export class AppError extends Error {
  constructor(message, code = 'ERROR', status = 500) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function getModelName() {
  return process.env.MODEL_NAME || 'gemini-2.5-flash';
}

export async function callGemini({ prompt, image, mimeType, json = true, thinking }) {
  const key = process.env.GEMINI_API_KEY;
  if (!key || key === 'your-api-key-here') {
    throw new AppError('Missing GEMINI_API_KEY. Copy .env.example to .env and add your key from Google AI Studio.', 'NO_API_KEY', 500);
  }
  const model = getModelName();
  const parts = [{ text: prompt }];
  if (image) parts.unshift({ inline_data: { mime_type: mimeType, data: image.toString('base64') } });

  const generationConfig = { temperature: 0, responseMimeType: json ? 'application/json' : 'text/plain' };
  const budget = thinking ?? process.env.THINKING_BUDGET;
  if (budget !== undefined && budget !== '' && model.includes('2.5')) {
    generationConfig.thinkingConfig = { thinkingBudget: Number(budget) };
  }

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
  const body = JSON.stringify({ contents: [{ role: 'user', parts }], generationConfig });

  // Retry on rate limits / temporary server errors (free tier has low limits).
  const waits = [5000, 15000, 30000];
  for (let attempt = 0; ; attempt++) {
    let res;
    try {
      res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key }, body });
    } catch (e) {
      if (attempt < waits.length) { await sleep(waits[attempt]); continue; }
      throw new AppError(`Could not reach the model API: ${e.message}`, 'NETWORK', 502);
    }
    if (res.ok) {
      const data = await res.json();
      const text = data?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || '';
      if (!text) throw new AppError('The model returned an empty response (it may have been blocked).', 'EMPTY', 502);
      return json ? parseJson(text) : text.trim();
    }
    const errText = await res.text();
    if ([429, 500, 503].includes(res.status) && attempt < waits.length) { await sleep(waits[attempt]); continue; }
    if (res.status === 400 && /API key/i.test(errText)) throw new AppError('Your GEMINI_API_KEY is invalid.', 'BAD_API_KEY', 401);
    throw new AppError(`Model error (${res.status}): ${errText.slice(0, 300)}`, 'MODEL_ERROR', 502);
  }
}

function parseJson(text) {
  const cleaned = text.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '').trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    throw new AppError('The model did not return valid JSON.', 'BAD_JSON', 502);
  }
}
