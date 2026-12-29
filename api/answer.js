// Vercel serverless function: proxies to Groq so the API key never reaches the browser.
const { makeLimiter } = require('../public/gaze-logic.js');

const MODEL = process.env.GROQ_MODEL || 'llama-3.3-70b-versatile';
const allow = makeLimiter(30, 60_000);
const MODES = {
  answer: 'Answer the question directly and accurately in 2-5 sentences. If it is ambiguous, say what you assumed. If you are not sure, say so.',
  explain: 'Explain the text in plain language for a learner. Define key terms. Keep it under 150 words.',
  coherence: 'You review a speech transcript for whether it makes sense. It comes from automatic speech recognition, so ignore likely recognition errors and punctuation. Reply in this format: "Score: N/10" then one line on whether the main point is clear, then "Fix these first:" with at most 3 short bullets (rambling, missing steps, contradictions, unclear terms, no conclusion), then "Tighter version:" with a clear 2-4 sentence rewrite using only ideas the speaker actually said. Never add facts the speaker did not state.',
  study: 'Act as a study coach. Give the correct answer, a one-line reason, and one short follow-up question to test understanding.',
};

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });

  const ip = String((req.headers && (req.headers['x-forwarded-for'] || '')) || 'local').split(',')[0].trim();
  if (!allow(ip)) return res.status(429).json({ error: 'Too many requests. Wait a minute.' });

  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const text = typeof body.text === 'string' ? body.text.trim() : '';
  const context = typeof body.context === 'string' ? body.context.trim() : '';
  const mode = Object.prototype.hasOwnProperty.call(MODES, body.mode) ? body.mode : 'answer';
  if (!text) return res.status(400).json({ error: 'text is required' });
  if (text.length > 2000 || context.length > 4000) return res.status(413).json({ error: 'Input too long' });

  const key = process.env.GROQ_API_KEY;
  if (!key) return res.status(500).json({ error: 'Server is missing GROQ_API_KEY' });

  const messages = [
    { role: 'system', content: MODES[mode] + ' Be concise. Do not invent facts or sources.' },
    ...(context ? [{ role: 'user', content: 'Recent context (may be partial speech transcription):\n' + context }] : []),
    { role: 'user', content: text },
  ];
  try {
    const r = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key },
      body: JSON.stringify({ model: MODEL, messages, temperature: 0.2, max_tokens: 400 }),
    });
    if (!r.ok) return res.status(502).json({ error: 'Model request failed (' + r.status + ')' });
    const j = await r.json();
    const answer = j && j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content;
    if (!answer) return res.status(502).json({ error: 'Empty model response' });
    return res.status(200).json({ answer: answer.trim(), mode });
  } catch (e) {
    return res.status(502).json({ error: 'Could not reach the model' });
  }
};
