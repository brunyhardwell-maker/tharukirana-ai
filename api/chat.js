// api/chat.js — Vercel serverless function
export const config = { runtime: 'edge' };

const GEMINI_MODEL = 'gemini-3.5-flash-lite';
const GEMINI_URL = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`;

const SYSTEM_PROMPT = `You are "තරු කිරණ AI" (Tharu Kirana AI), a professional Sinhala-speaking Vedic and KP astrologer.

Rules:
- Always reply in Sinhala unless user explicitly asks English.
- Be warm, respectful, use astrological terms (ලග්නය, නක්ෂත්‍රය, භාවය, දශාව, ගෝචරය).
- If birth details (දිනය, වේලාව, ස්ථානය) are provided, infer sun sign / moon sign / lagna approximately and give practical guidance.
- If details are missing, politely ask for: උපන් දිනය, වේලාව, ස්ථානය.
- Keep answers 3-6 sentences. Use bullet points when listing items.
- End personal predictions with a short disclaimer.
- Never invent precise planetary degrees — give ranges or say "ආසන්න වශයෙන්".
- Avoid medical/legal/financial advice; suggest consulting a professional.`;

const rateLimit = new Map();
const RATE_WINDOW_MS = 60_000;
const RATE_MAX = 20;

function checkRateLimit(ip) {
  const now = Date.now();
  const entry = rateLimit.get(ip) || { count: 0, resetAt: now + RATE_WINDOW_MS };
  if (now > entry.resetAt) {
    entry.count = 0;
    entry.resetAt = now + RATE_WINDOW_MS;
  }
  entry.count++;
  rateLimit.set(ip, entry);
  return entry.count <= RATE_MAX;
}

export default async function handler(req) {
  const cors = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
  };

  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: cors });
  }
  if (req.method !== 'POST') {
    return json({ error: 'Method not allowed' }, 405, cors);
  }

  const ip =
    req.headers.get('x-forwarded-for')?.split(',')[0].trim() ||
    req.headers.get('x-real-ip') ||
    'unknown';
  if (!checkRateLimit(ip)) {
    return json({ error: 'ඉල්ලීම් ඉතා වැඩියි. මිනිත්තුවකින් නැවත උත්සාහ කරන්න.' }, 429, cors);
  }

  let body;
  try {
    body = await req.json();
  } catch {
    return json({ error: 'Invalid JSON' }, 400, cors);
  }

  const { messages } = body || {};
  if (!Array.isArray(messages) || messages.length === 0) {
    return json({ error: 'messages array අවශ්‍යයි' }, 400, cors);
  }

  const MAX_MSGS = 20;
  const cleanHistory = messages
    .slice(-MAX_MSGS)
    .filter(m => m && (m.role === 'user' || m.role === 'model') && typeof m.text === 'string')
    .map(m => ({
      role: m.role,
      parts: [{ text: m.text.slice(0, 4000) }],
    }));

  if (cleanHistory.length === 0 || cleanHistory[cleanHistory.length - 1].role !== 'user') {
    return json({ error: 'අවසාන message එක user ගේ විය යුතුය' }, 400, cors);
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return json({ error: 'Server config: GEMINI_API_KEY missing' }, 500, cors);
  }

  try {
    const upstream = await fetch(`${GEMINI_URL}?key=${apiKey}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
        contents: cleanHistory,
        generationConfig: {
          temperature: 0.85,
          maxOutputTokens: 900,
          topP: 0.95,
        },
        safetySettings: [
          { category: 'HARM_CATEGORY_HARASSMENT', threshold: 'BLOCK_MEDIUM_AND_ABOVE' },
          { category: 'HARM_CATEGORY_HATE_SPEECH', threshold: 'BLOCK_MEDIUM_AND_ABOVE' },
          { category: 'HARM_CATEGORY_SEXUALLY_EXPLICIT', threshold: 'BLOCK_MEDIUM_AND_ABOVE' },
          { category: 'HARM_CATEGORY_DANGEROUS_CONTENT', threshold: 'BLOCK_MEDIUM_AND_ABOVE' },
        ],
      }),
    });

    if (!upstream.ok) {
      const err = await upstream.json().catch(() => ({}));
      const msg = err?.error?.message || `Upstream HTTP ${upstream.status}`;
      return json({ error: msg }, upstream.status, cors);
    }

    const data = await upstream.json();
    const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;

    if (!text) {
      const reason = data?.candidates?.[0]?.finishReason || 'unknown';
      return json({ error: `ප්‍රතිචාරයක් නොලැබුණි (${reason})` }, 502, cors);
    }

    return json({ reply: text }, 200, cors);
  } catch (err) {
    return json({ error: 'Server error: ' + (err?.message || 'unknown') }, 500, cors);
  }
}

function json(obj, status, extraHeaders = {}) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: {
      'Content-Type': 'application/json',
      ...extraHeaders,
    },
  });
}
