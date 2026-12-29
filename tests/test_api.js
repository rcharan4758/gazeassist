const assert = require('assert');
process.env.GROQ_API_KEY = 'test-key';
const handler = require('../api/answer.js');

function call(req) {
  return new Promise(resolve => {
    const res = { headers: {}, setHeader(k, v) { this.headers[k] = v; },
      status(c) { this.code = c; return this; }, json(b) { resolve({ code: this.code, body: b }); } };
    Promise.resolve(handler(Object.assign({ headers: {} }, req), res));
  });
}

(async () => {
  assert.strictEqual((await call({ method: 'GET' })).code, 405);
  assert.strictEqual((await call({ method: 'POST', body: {} })).code, 400);
  assert.strictEqual((await call({ method: 'POST', body: { text: 'x'.repeat(2001) } })).code, 413);

  let seen;
  global.fetch = async (url, opts) => { seen = { url, opts }; return { ok: true, json: async () => ({ choices: [{ message: { content: ' 42 ' } }] }) }; };
  const ok = await call({ method: 'POST', body: { text: 'What is 6 times 7?', mode: 'bogus', context: 'math' } });
  assert.strictEqual(ok.code, 200); assert.strictEqual(ok.body.answer, '42'); assert.strictEqual(ok.body.mode, 'answer');
  assert(seen.url.includes('groq.com')); assert(seen.opts.headers.Authorization === 'Bearer test-key');
  const sent = JSON.parse(seen.opts.body); assert.strictEqual(sent.messages.length, 3);

  const co = await call({ method: 'POST', headers: { 'x-forwarded-for': '5.5.5.5' }, body: { text: 'we should ship it because', mode: 'coherence' } });
  assert.strictEqual(co.body.mode, 'coherence');
  assert(JSON.parse(seen.opts.body).messages[0].content.includes('Score: N/10'));

  global.fetch = async () => ({ ok: false, status: 500 });
  assert.strictEqual((await call({ method: 'POST', headers: { 'x-forwarded-for': '9.9.9.9' }, body: { text: 'hi there' } })).code, 502);
  global.fetch = async () => { throw new Error('net'); };
  assert.strictEqual((await call({ method: 'POST', headers: { 'x-forwarded-for': '9.9.9.8' }, body: { text: 'hi there' } })).code, 502);

  delete process.env.GROQ_API_KEY;
  assert.strictEqual((await call({ method: 'POST', headers: { 'x-forwarded-for': '9.9.9.7' }, body: { text: 'hi there' } })).code, 500);
  process.env.GROQ_API_KEY = 'k';

  // rate limit: 30 per minute per IP
  global.fetch = async () => ({ ok: true, json: async () => ({ choices: [{ message: { content: 'a' } }] }) });
  let last;
  for (let i = 0; i < 31; i++) last = await call({ method: 'POST', headers: { 'x-forwarded-for': '1.2.3.4' }, body: { text: 'question ' + i } });
  assert.strictEqual(last.code, 429);
  console.log('api ok');
})().catch(e => { console.error(e); process.exit(1); });
