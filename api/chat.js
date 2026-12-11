// api/chat.js — Vercel serverless function
export const config = { runtime: 'edge' };

const GEMINI_MODEL = 'gemini-3.5-flash-lite';
const GEMINI_URL = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`;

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

  let body;
  try {
    body = await req.json();
  } catch {
    return json({ error: 'Invalid JSON' }, 400, cors);
  }

  // Frontend sends: { message, chartContext, systemInstruction }
  const { message, chartContext, systemInstruction } = body || {};

  if (!message || typeof message !== 'string') {
    return json({ error: 'message field අවශ්‍යයි' }, 400, cors);
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return json({ error: 'Server config: GEMINI_API_KEY missing' }, 500, cors);
  }

  // Build system instruction: default + chart context
  const sysText = [
    systemInstruction || 'You are an expert Sri Lankan Vedic and Krishnamurti Paddhati (KP System) Astrologer.',
    chartContext ? `Here is the user's full astrological chart context:\n\n${chartContext}` : '',
    'Always respond in clear, respectful Sinhala. Use the KP Sub-Lords, Significators, Shadbala, and Vimshottari Dasha data provided above to give specific, practical answers. Keep answers 4-8 sentences. Use bullet points where helpful. End personal predictions with a short disclaimer.'
  ].filter(Boolean).join('\n\n');

  try {
    const upstream = await fetch(`${GEMINI_URL}?key=${apiKey}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: sysText }] },
        contents: [
          { role: 'user', parts: [{ text: message }] }
        ],
        generationConfig: {
          temperature: 0.85,
          maxOutputTokens: 1200,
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
