const { GoogleGenAI } = require('@google/genai');
const { successResponse, errorResponse } = require('../utils/response');

const translationCache = new Map();
const MAX_BATCH_SIZE = 80;
const MAX_TEXT_LENGTH = 300;

let cachedClient = null;
let cachedApiKey = null;

const getGeminiClient = () => {
  const apiKey = (process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || '').trim();
  if (!apiKey) return null;
  if (!cachedClient || cachedApiKey !== apiKey) {
    cachedClient = new GoogleGenAI({ apiKey });
    cachedApiKey = apiKey;
  }
  return cachedClient;
};

const translateWithGemini = async (client, texts, targetLang) => {
  const targetName = targetLang === 'am' ? 'Amharic (አማርኛ)' : 'English';
  const prompt = [
    `Translate each UI string in the JSON array below into clear, natural, concise ${targetName} for an Ethiopian government Essential Goods Distribution & Store Management System.`,
    'Rules:',
    '- Return ONLY a valid JSON object where each key is the exact original string from the input array and each value is its translation.',
    '- Keep numbers, currency (ETB), units (kg, liter, piece), acronyms (FEFO, CSV, PDF, ID, SMS, OTP), and proper names/codes intact.',
    '- Do not add explanations or markdown.',
    '',
    JSON.stringify(texts)
  ].join('\n');

  const modelsToTry = ['gemini-3.1-flash-lite', 'gemini-helium'];
  let lastError = null;

  for (const model of modelsToTry) {
    try {
      const interaction = await client.interactions.create({
        model,
        input: prompt,
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            additionalProperties: { type: 'string' }
          }
        }
      });

      const raw = (interaction.output_text || '').trim();
      const cleaned = raw.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
      if (!cleaned) continue;
      const parsed = JSON.parse(cleaned);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed;
      }
    } catch (err) {
      lastError = err;
    }
  }

  if (lastError) {
    throw lastError;
  }
  return {};
};

const translateBatch = async (req, res) => {
  try {
    const { texts, targetLang = 'am' } = req.body || {};
    if (!Array.isArray(texts)) {
      return errorResponse(res, 'texts must be an array of strings', 400);
    }

    const lang = targetLang === 'en' ? 'en' : 'am';
    const uniqueTexts = Array.from(
      new Set(
        texts
          .filter(t => typeof t === 'string')
          .map(t => t.trim())
          .filter(t => t.length > 0 && t.length <= MAX_TEXT_LENGTH)
      )
    ).slice(0, MAX_BATCH_SIZE);

    if (uniqueTexts.length === 0) {
      return successResponse(res, { translations: {}, configured: Boolean(getGeminiClient()) }, 'No texts to translate');
    }

    const result = {};
    const missing = [];

    for (const txt of uniqueTexts) {
      const cacheKey = `${lang}:${txt}`;
      if (translationCache.has(cacheKey)) {
        result[txt] = translationCache.get(cacheKey);
      } else {
        missing.push(txt);
      }
    }

    const client = getGeminiClient();
    if (!client) {
      return successResponse(
        res,
        { translations: result, configured: false },
        'GEMINI_API_KEY is not configured; returning cached/fallback translations'
      );
    }

    if (missing.length > 0) {
      const translatedMap = await translateWithGemini(client, missing, lang);
      for (const src of missing) {
        const translated = typeof translatedMap[src] === 'string' ? translatedMap[src].trim() : '';
        if (translated) {
          translationCache.set(`${lang}:${src}`, translated);
          result[src] = translated;
        }
      }
    }

    return successResponse(res, { translations: result, configured: true }, 'Translations retrieved');
  } catch (err) {
    console.warn('[Translate] Gemini translation error:', err.message);
    return successResponse(
      res,
      { translations: {}, configured: Boolean(getGeminiClient()), fallback: true },
      'Translation fallback used'
    );
  }
};

module.exports = {
  translateBatch
};
