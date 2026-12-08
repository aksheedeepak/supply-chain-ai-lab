# Supply Chain AI Lab

Six working AI tools that take a supply chain from forecast to purchase order, built on one synthetic home-appliance company.

| Tool | Path | What it shows |
|---|---|---|
| Demand forecasting studio | `/#forecast` | Five models per SKU (seasonal naive, moving average, exponential smoothing, damped Holt, Holt-Winters), backtested on a 6-month holdout; winner refit for an 18-month forecast with an 80% range. CSV upload. Claude planning copilot. |
| Inventory policy optimizer | `/#inventory` | ABC/XYZ segmentation, safety stock from forecast error and lead-time variability, reorder points, EOQ vs. MOQ, and the service-vs-working-capital frontier. Claude analyst copilot. |
| Cost to serve | `/#cost-to-serve` | Distribution network redesign across 3 DCs and 25 US metros: live stock visibility, customer realignment and load consolidation, with the OTIF trade-off. Claude logistics analyst. |
| Control tower agent | `/#control-tower` | Claude plans calls across 11 tools (simulate a disruption, project order risk, find DC transfers, quote expedited trucks, log actions). Actions wait for human approval; approving them updates the network. Deterministic playbooks run the same tools without an LLM. |
| Procurement intake to PO | `/#procurement` | Free-text request → Claude structured extraction (rules parser fallback) → approval policy → total-cost-of-ownership sourcing → approval routing → SAP-style or Coupa-style PO payload. |
| How I deploy | `/#how-i-deploy` | Deployment method with evidence from past programs, an SAP / Oracle integration map, and process-to-spec examples with a Claude spec drafter. |
| About | `/#about` | Background and where each tool comes from. |
| Deployment value model | `/#value-model` | Baseline, levers, ramp, payback, and measured-vs-target value validation. |

All company, supplier, customer, order and price data is synthetic. Dates are anchored to the viewer's today.

## Design

- **The model never does arithmetic.** Forecasts, safety stock, risk projection and TCO are plain JavaScript functions. Claude calls them as tools and explains the results; every tool call is shown with its inputs and outputs.
- **Agents propose; people approve.** Nothing executes until a planner clicks Approve.
- **Works without the LLM.** Playbooks and a rules parser keep every tool usable if the model is unavailable.
- **Integration-shaped tools.** Each tool has a typed JSON input schema, the same shape an MCP server or ERP API would expose.

## How the AI is wired

```
browser (index.html + *.js)            Vercel function (api/claude.js)          Claude API
  runs the tools and the agent loop  →   holds ANTHROPIC_API_KEY, forwards   →   claude-opus-5-5
  shows every tool call              ←   one Messages turn, with guard rails ←
```

`lib.js` looks for the claude.ai artifact runtime first; when the page is self-hosted it uses `/api/claude`. If neither is reachable, the tools run in rules/playbook mode.

Guard rails in `api/claude.js`: fixed system prompt scoped to this demo, an allow-list of tool names, message and body size caps, a per-IP rate limit, optional `ALLOWED_ORIGIN`, and server-side refusal fallback.

## Deploy to Vercel

1. Push this folder to a new GitHub repository.
2. In Vercel, **Add New → Project**, import the repository. Framework preset: **Other**. No build command, no output directory.
3. Under **Settings → Environment Variables**, add:
   - `ANTHROPIC_API_KEY`: a key from the Claude Console (console.anthropic.com → API keys). Required.
   - `ALLOWED_ORIGIN`: your deployed URL, e.g. `https://supply-chain-ai-lab.vercel.app`. Recommended.
   - `CLAUDE_MODEL`: optional; defaults to `claude-opus-5-5`. `claude-haiku-5-5` is far cheaper for a public demo.
   - `RATE_LIMIT_PER_10_MIN`: optional; defaults to 40 requests per IP per 10 minutes.
4. Deploy, then redeploy once after adding the variables.
5. In the Claude Console, set a **monthly spend limit** for the key. The page is public, so anyone with the link can use the AI features up to that limit.

Run locally with the Vercel CLI: `npx vercel dev` (reads `ANTHROPIC_API_KEY` from `.env.local`, which is git-ignored).

## Files

- `index.html`: layout, styles, page text
- `lib.js`: helpers, charts, the AI adapter
- `data.js`: the synthetic company
- `forecast.js`, `inventory.js`, `costserve.js`, `tower.js`, `procure.js`, `value.js`, `playbook.js`: one file per page
- `app.js`: hash router
- `api/claude.js`: serverless proxy to the Claude API

Built by Akshee Thakur as a portfolio of working prototypes.
