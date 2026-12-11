export const config = {
  maxDuration: 60
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");

  if (req.method === "OPTIONS") return res.status(200).end();
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });

  try {
    const { message } = req.body || {};
    if (!message) return res.status(400).json({ error: "Message is required" });

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return res.status(500).json({ error: "GEMINI_API_KEY එක Vercel තුළ සකසා නැත." });
    }

    // Google API මගින් ඔබේ Key එකට ලබා දී ඇති නිවැරදි මොඩල
    const models = ["gemini-3.8-flash", "gemini-3.8-pro", "gemini-3.5-flash-lite"];
    let lastError = "";

    for (const model of models) {
      for (let attempt = 1; attempt <= 2; attempt++) {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 25000);

        try {
          const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;
          const response = await fetch(url, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            signal: controller.signal,
            body: JSON.stringify({
              contents: [{ role: "user", parts: [{ text: message }] }],
              generationConfig: {
                temperature: 0.7,
                topP: 0.95,
                maxOutputTokens: 4096
              }
            })
          });

          clearTimeout(timeoutId);
          const data = await response.json();

          if (response.ok && data?.candidates?.[0]?.content?.parts?.[0]?.text) {
            return res.status(200).json({
              reply: data.candidates[0].content.parts[0].text
            });
          }

          lastError = `[${model}] ${data?.error?.message || `HTTP ${response.status}`}`;

          if (response.status === 503) {
            await sleep(1000);
            continue;
          }
          break;
        } catch (err) {
          clearTimeout(timeoutId);
          lastError = `[${model}] ${err.message}`;
          break;
        }
      }
    }

    return res.status(500).json({ error: lastError });
  } catch (error) {
    return res.status(500).json({ error: `Server Error: ${error.message}` });
  }
}
