export const config = {
  maxDuration: 60
};

export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");

  if (req.method === "OPTIONS") {
    return res.status(200).end();
  }

  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  try {
    const { message } = req.body || {};
    if (!message) {
      return res.status(400).json({ error: "Message is required" });
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return res.status(500).json({
        error: "GEMINI_API_KEY එක Vercel Environment Variables තුළ සකසා නැත."
      });
    }

    // කෙලින්ම ඔබේ API Key එකට වලංගු වේගවත්ම මොඩලය භාවිතා කිරීම
    const model = "gemini-3.5-flash-lite";
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 25000); // තත්පර 25 සීමාව

    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: controller.signal,
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: message }] }],
        generationConfig: {
          temperature: 0.75,
          topP: 0.95,
          maxOutputTokens: 4096
        }
      })
    });

    clearTimeout(timeoutId);

    const data = await response.json();

    if (!response.ok) {
      return res.status(response.status).json({
        error: data?.error?.message || `Gemini API HTTP ${response.status}`
      });
    }

    const reply = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!reply) {
      return res.status(500).json({ error: "AI වෙතින් හිස් පිළිතුරක් ලැබුණි." });
    }

    return res.status(200).json({ reply });
  } catch (error) {
    if (error.name === "AbortError") {
      return res.status(504).json({ error: "පිළිතුර ලැබීමට වැඩි වේලාවක් ගත විය. කරුණාකර නැවත උත්සාහ කරන්න." });
    }
    return res.status(500).json({ error: `Server Error: ${error.message}` });
  }
}
