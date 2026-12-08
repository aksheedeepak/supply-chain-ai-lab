// Vercel serverless function: a narrow proxy from the Lab's pages to the Claude API.
// The API key stays on the server (ANTHROPIC_API_KEY). The browser runs the tools;
// this function only forwards one Messages API turn at a time, with guard rails so the
// public endpoint can't be used as a general-purpose Claude endpoint.
import Anthropic from '@anthropic-ai/sdk';

const MODEL = process.env.CLAUDE_MODEL || 'claude-opus-5-5';
const FALLBACK_MODELS = new Set(['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-fable-5-2', 'claude-fable-5-1', 'claude-opus-5']);
const ALLOWED_ORIGIN = process.env.ALLOWED_ORIGIN || ''; // e.g. https://supply-chain-ai-lab.vercel.app
const LIMIT = Number(process.env.RATE_LIMIT_PER_10_MIN || 40); // requests per IP per 10 minutes, per instance
const MAX_BODY = 300_000; // bytes
const MAX_MESSAGES = 60;
const TOOL_NAMES = new Set([
  'get_network_status', 'get_inventory', 'list_inbound_shipments', 'list_customer_orders', 'check_order_risk',
  'simulate_disruption', 'clear_scenario', 'find_rebalance_options', 'get_expedite_quote', 'get_supplier_scorecard', 'log_action',
]);
const SYSTEM = `You are the AI layer of "Supply Chain AI Lab", a public portfolio demo of supply chain tools (forecasting, inventory, control tower, procurement). All company data in it is synthetic.
Only help with the supply chain task the page sends you, using the data and tools it provides. If a request is unrelated to supply chain planning, logistics or procurement in this demo, reply briefly that this demo only handles those topics.`;

const client = new Anthropic(); // reads ANTHROPIC_API_KEY
const hits = new Map();

const limited = ip => {
  const now = Date.now(), win = 10 * 60 * 1000;
  const list = (hits.get(ip) || []).filter(t => now - t < win);
  list.push(now); hits.set(ip, list);
  return list.length > LIMIT;
};

export default async function handler(req, res) {
  const origin = req.headers.origin || '';
  if (ALLOWED_ORIGIN && origin && origin !== ALLOWED_ORIGIN) return res.status(403).json({ error: 'Origin not allowed' });
  if (req.method === 'GET') return res.status(200).json({ ok: true, model: MODEL });
  if (req.method !== 'POST') return res.status(405).json({ error: 'Use POST' });

  const ip = String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || 'unknown').split(',')[0].trim();
  if (limited(ip)) return res.status(429).json({ error: 'Too many requests from this address. Try again in a few minutes.' });

  let body;
  try { body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {}; }
  catch { return res.status(400).json({ error: 'Body must be JSON' }); }
  if (JSON.stringify(body).length > MAX_BODY) return res.status(413).json({ error: 'Request too large' });
  const { messages, tools = [], tier = 'default' } = body;
  if (!Array.isArray(messages) || !messages.length || messages.length > MAX_MESSAGES) return res.status(400).json({ error: 'messages must be a non-empty array' });
  if (!messages.every(m => m && (m.role === 'user' || m.role === 'assistant'))) return res.status(400).json({ error: 'Only user and assistant messages are accepted' });
  if (!Array.isArray(tools) || tools.some(t => !TOOL_NAMES.has(t?.name))) return res.status(400).json({ error: 'Unknown tool' });

  const params = {
    model: MODEL,
    max_tokens: 16000,
    system: SYSTEM,
    messages,
    output_config: { effort: tier === 'quick' ? 'low' : 'medium' },
    ...(tools.length ? { tools: tools.map(t => ({ name: t.name, description: String(t.description || '').slice(0, 1000), input_schema: t.input_schema || { type: 'object', properties: {} } })) } : {}),
  };

  try {
    // Server-side refusal fallback where the model supports it: a declined request is retried on a fallback model.
    const response = FALLBACK_MODELS.has(MODEL)
      ? await client.beta.messages.create({ ...params, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' })
      : await client.messages.create(params);
    return res.status(200).json({ content: response.content, stop_reason: response.stop_reason, model: response.model });
  } catch (err) {
    if (err instanceof Anthropic.RateLimitError) return res.status(429).json({ error: 'Claude is busy right now. Try again in a minute.' });
    if (err instanceof Anthropic.APIConnectionError) return res.status(502).json({ error: 'Could not reach Claude.' });
    if (err instanceof Anthropic.APIError) return res.status(err.status || 500).json({ error: err.message });
    return res.status(500).json({ error: 'Unexpected server error' });
  }
}
