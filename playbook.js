// "How I deploy": engineering specs that turn a supply chain process into an AI-native workflow
{
  const L = window.LAB;
  const $ = L.$;
  const SPECS = {
    req: {
      label: 'Purchase requisition intake',
      today: 'Requests arrive by email and chat. Buyers retype them into the ERP, chase missing fields, look up approval rules by hand and pick suppliers mostly on unit price. Cycle time is measured in days.',
      steps: [
        ['System', 'Capture the request from email, chat or a portal form; attach requester, cost center and site from the directory.'],
        ['Claude', 'Extract a typed requisition (item, quantity, unit, need-by date, budget, site, urgency). Every field is validated against a schema; anything missing goes back to the requester as one question.'],
        ['System', 'Apply policy rules in code: approval tier by amount, number of quotes required, preferred-supplier list, budget variance, lead-time feasibility.'],
        ['System', 'Score quotes on total cost of ownership: price, freight, duty, expected late-delivery and quality cost, with weights set by the category manager.'],
        ['Claude', 'Draft the approval memo and the supplier RFQ from the structured facts only.'],
        ['Human', 'Approvers sign off in order. Nothing posts to the ERP until the chain is complete.'],
        ['System', 'Create the PO through the ERP API (SAP BAPI_PO_CREATE1 or a Coupa/Oracle REST endpoint) and write the decision trail to the audit log.'],
      ],
      data: 'Reads: requisitions (SAP EBAN / Oracle POR_REQUISITION_HEADERS_ALL), suppliers (SAP LFA1 or Business Partner / Oracle POZ_SUPPLIERS), price lists and contracts. Writes: purchase orders (SAP EKKO/EKPO / Oracle PO_HEADERS_ALL).',
      guard: 'The model never sets prices, approvers or suppliers; code does. Extraction confidence below threshold routes to a buyer. PII stays out of prompts. Every draft is editable before it is sent.',
      kpis: [['Requisition-to-PO cycle time', '9.5 days', '3 days'], ['Touches per requisition', '6', '2'], ['Spend through preferred suppliers', '61%', '80%']],
      rollout: 'Pilot on one category (MRO) at one site for 4 weeks with two buyers; compare cycle time against the baseline sample; expand by category.',
      lab: '#procurement',
    },
    risk: {
      label: 'Order-at-risk triage',
      today: 'A planner learns about a supplier or carrier delay from an email, exports open orders and inbound shipments to a spreadsheet, and works out which customer orders break. It takes most of a day; key accounts hear about it late.',
      steps: [
        ['System', 'Ingest disruption signals: carrier ETAs, supplier advisories, weather and road closures, order changes.'],
        ['System', 'Project available stock by DC and day: on hand plus inbound by ETA minus customer orders by due date.'],
        ['Claude', 'Plan the investigation: simulate the delay, list the orders newly at risk, check DC-to-DC transfers and expedite options, compare cost against OTIF fines.'],
        ['Claude', 'Propose actions (transfer, expedite, customer call) with cost and the orders each protects.'],
        ['Human', 'Planner approves or rejects each action in a queue.'],
        ['System', 'Approved actions create transfer orders or expedite requests in the ERP/TMS and update the projection.'],
      ],
      data: 'Reads: sales orders (SAP VBAK/VBAP / Oracle DOO_HEADERS_ALL, DOO_LINES_ALL), on-hand stock (SAP MARD / Oracle INV_ONHAND_QUANTITIES_DETAIL), inbound POs and receipts (SAP EKKO/EKPO / Oracle PO_HEADERS_ALL, RCV_SHIPMENT_HEADERS), carrier status from the TMS. Exposed to the agent as typed tools, the same shape as an MCP server.',
      guard: 'Every number in an answer comes from a tool result shown to the planner. Actions are proposals until approved. A deterministic playbook runs the same tools if the model is unavailable.',
      kpis: [['Time from alert to decision', '6 hours', '20 minutes'], ['Key-account OTIF', '89%', '94%'], ['Expedite spend per month', '$350k', '$245k']],
      rollout: 'Shadow mode for 2 weeks (agent proposes, planners decide as before, both logged), then live on one region with daily review.',
      lab: '#control-tower',
    },
    ss: {
      label: 'Safety stock review',
      today: 'Safety stock is a flat "weeks of cover" rule set years ago. Steady items carry too much stock, volatile items run out, and nobody can explain a number to finance.',
      steps: [
        ['System', 'Backtest forecast models per SKU on held-out months; record error and bias.'],
        ['System', 'Segment SKUs by revenue (ABC) and forecast error (XYZ); compute safety stock from error and lead-time variability for each segment’s service target.'],
        ['Claude', 'Explain each proposed change in planner language and flag SKUs where the data is thin.'],
        ['Human', 'Planners and sales agree service targets by segment; finance signs off the working-capital change.'],
        ['System', 'Load reorder points and safety stock to the ERP for one DC; monitor fill rate weekly.'],
      ],
      data: 'Reads: demand history (SAP VBAP or billing / Oracle DOO_LINES_ALL), item master (SAP MARA/MARC / Oracle EGP_SYSTEM_ITEMS_B), supplier lead times from receipts. Writes: planning parameters (SAP MARC safety stock and reorder point / Oracle Supply Planning item attributes).',
      guard: 'Math runs in code with the formula shown. Changes above a set dollar amount need finance approval. Easy rollback to the previous parameters.',
      kpis: [['Average inventory', '$68M', '$57.8M'], ['Revenue-weighted service level', '96%', '97%'], ['SKUs with documented targets', '0%', '100%']],
      rollout: 'One DC, A and B items first, for one replenishment cycle; compare fill rate and inventory against the other DCs.',
      lab: '#inventory',
    },
  };

  const render = id => {
    const s = SPECS[id];
    $('#pb-spec').innerHTML = `
      <h3>${L.esc(s.label)}</h3>
      <div class="specgrid">
        <div><h4>Today</h4><p>${L.esc(s.today)}</p></div>
        <div><h4>Value baseline → target</h4><table class="tbl"><tbody>${s.kpis.map(k => `<tr><td>${L.esc(k[0])}</td><td class="n nw">${L.esc(k[1])}</td><td class="n nw"><b>${L.esc(k[2])}</b></td></tr>`).join('')}</tbody></table><p class="note">Illustrative targets for a pilot; agreed with the customer before go-live.</p></div>
      </div>
      <h4>AI-native workflow</h4>
      <ol class="flow">${s.steps.map(([who, t]) => `<li><span class="who w-${who.toLowerCase()}">${who}</span>${L.esc(t)}</li>`).join('')}</ol>
      <div class="specgrid">
        <div><h4>Data and integrations</h4><p>${L.esc(s.data)}</p></div>
        <div><h4>Guardrails</h4><p>${L.esc(s.guard)}</p><h4>Rollout</h4><p>${L.esc(s.rollout)}</p></div>
      </div>
      <p><a href="${s.lab}">See it working in the lab</a></p>`;
  };

  const draft = async () => {
    const box = $('#pb-out'), text = $('#pb-in').value.trim();
    if (!text) return;
    const s = await L.ai();
    if (!s) { box.innerHTML = '<p class="note">Live AI is off in this view. The three specs above show the format.</p>'; return; }
    box.innerHTML = '<p class="note">Drafting…</p>';
    const btn = $('#pb-go'); btn.disabled = true;
    const prompt = `You are a deployment strategist turning a customer's supply chain or procurement process into an AI-native workflow spec for an engineering team.
Write the spec with these headings, each as a "## " line: Today; AI-native workflow; Data and integrations; Guardrails; Value baseline and target; Rollout.
Under "AI-native workflow", use a numbered list and start each step with System:, Claude: or Human:. Code does all math, rules and system writes; the LLM extracts, plans, explains and drafts; people approve anything that commits money or changes a system of record.
Under "Data and integrations", name likely source objects in SAP and Oracle Cloud and say they must be confirmed in discovery. Mark every baseline and target number as an assumption to validate. Under 350 words.

PROCESS DESCRIBED BY THE CUSTOMER:
${text}`;
    try { await s(prompt, { modelTier: 'default', onText: ({ text: t }) => { box.innerHTML = L.md(t); } }); }
    catch (e) { box.innerHTML = `<p class="note">${L.esc(L.aiErr(e))}</p>`; }
    btn.disabled = false;
  };

  let inited = false;
  L.initPlaybook = () => {
    if (inited) return;
    inited = true;
    $('#pb-pick').innerHTML = Object.entries(SPECS).map(([k, s], i) => `<button class="chip" aria-pressed="${i === 0}" data-s="${k}">${L.esc(s.label)}</button>`).join('');
    render('req');
    $('#pb-pick').addEventListener('click', e => { const b = e.target.closest('[data-s]'); if (!b) return; for (const x of L.$$('#pb-pick .chip')) x.setAttribute('aria-pressed', x === b); render(b.dataset.s); });
    $('#pb-go').addEventListener('click', draft);
  };
}
