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
      return res.status(500).json({ error: "API Key සකසා නැත." });
    }

    // සම්පූර්ණ වාර්තාවක් හෝ දීර්ඝ විග්‍රහයක් ඉල්ලූ විට Pro මොඩල පළමුව උත්සාහ කරයි
    const isDeepReport =
      message.includes("සම්පූර්ණ ජීවිත පලාපල වාර්තාව") ||
      message.includes("முழுமையான வாழ்க்கை ஜாதக") ||
      message.includes("දීර්ඝ විග්‍රහයක්");

    const models = isDeepReport
      ? ["gemini-2.5-pro", "gemini-3.5-pro", "gemini-3.5-flash", "gemini-2.5-flash"]
      : ["gemini-3.5-flash", "gemini-2.5-flash", "gemini-2.5-pro", "gemini-3.5-flash-lite"];

    for (const model of models) {
      for (let attempt = 1; attempt <= 2; attempt++) {
        const controller = new AbortController();
        // Pro මොඩල සඳහා තත්පර 28ක් දක්වා කාලය ලබා දේ
        const timeoutMs = model.includes("pro") ? 28000 : 16000;
        const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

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
              reply: data.candidates[0].content.parts[0].text,
              modelUsed: model
            });
          }

          if (response.status === 503) {
            await sleep(1000);
            continue;
          }
          break; // වෙනත් දෝෂයක් නම් වහාම ඊළඟ මොඩලයට මාරු වේ
        } catch (err) {
          clearTimeout(timeoutId);
          break;
        }
      }
    }

    return res.status(503).json({
      error: "දැනට AI සර්වර් වල තාවකාලික තදබදයක් පවතී. කරුණාකර තත්පර කිහිපයකින් නැවත උත්සාහ කරන්න."
    });
  } catch (error) {
    return res.status(500).json({ error: "තාක්ෂණික දෝෂයකි. නැවත උත්සාහ කරන්න." });
  }
}
