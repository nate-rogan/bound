const stepsEl = document.getElementById('steps');
const addBtn = document.getElementById('add-step');
const runBtn = document.getElementById('run-chain');
const clearBtn = document.getElementById('clear-trace');
const traceEl = document.getElementById('trace');

let models = [];
let steps = [];     // { id, model_id, prompt, system, content?, input_tokens?, output_tokens?, latency_ms?, cost_usd?, error? }
let replies = [];   // { id, parent_id, model_id, prompt, content?, input_tokens?, output_tokens?, latency_ms?, cost_usd?, error? }
let running = false;
let currentStepId = null;  // which step is in-flight during runChain

function uuid() {
  return Math.random().toString(36).slice(2, 10);
}

function findModel(id) {
  return models.find(m => m.id === id);
}

function findEntry(id) {
  return steps.find(s => s.id === id) || replies.find(r => r.id === id);
}

function repliesOf(parentId) {
  return replies.filter(r => r.parent_id === parentId);
}

function stepNumber(id) {
  const i = steps.findIndex(s => s.id === id);
  return i === -1 ? null : i + 1;
}

function modelInitials(m) {
  if (!m) return '?';
  // Strip parentheticals, split on whitespace/hyphens, take first char of first 2 tokens
  const cleaned = m.name.replace(/\(.+?\)/g, '').trim();
  const tokens = cleaned.split(/[\s-]+/).filter(Boolean);
  if (tokens.length === 0) return '?';
  if (tokens.length === 1) return tokens[0].slice(0, 2).toUpperCase();
  return (tokens[0][0] + tokens[1][0]).toUpperCase();
}

function makeAvatar(model) {
  const el = document.createElement('span');
  el.className = `avatar ${model ? model.provider : ''}`;
  el.textContent = modelInitials(model);
  if (model) el.title = `${model.name} — ${model.provider}`;
  return el;
}

function makeChip(text, cls) {
  const chip = document.createElement('div');
  chip.className = 'chip' + (cls ? ' ' + cls : '');
  chip.textContent = text;
  return chip;
}

async function loadModels() {
  const r = await fetch('/v1/models');
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const data = await r.json();
  models = data.models;
}

function newStep() {
  return {
    id: uuid(),
    model_id: models[0]?.id ?? '',
    prompt: steps.length === 0 ? 'Explain quantum computing in one paragraph.' : 'Rewrite this as 3 bullet points:\n\n{{prev}}',
    system: '',
  };
}

function addStep() {
  steps.push(newStep());
  renderSteps();
}

function removeStep(id) {
  steps = steps.filter(s => s.id !== id);
  if (steps.length === 0) steps.push(newStep());
  renderSteps();
}

function populateModelSelect(sel, selectedId) {
  const groups = { cloud: null, local: null };
  for (const m of models) {
    if (!groups[m.location]) {
      groups[m.location] = document.createElement('optgroup');
      groups[m.location].label = m.location === 'local' ? 'Local (RTX 3090)' : 'Cloud';
      sel.appendChild(groups[m.location]);
    }
    const opt = document.createElement('option');
    opt.value = m.id;
    opt.textContent = `${m.name} (${m.provider})`;
    if (m.id === selectedId) opt.selected = true;
    groups[m.location].appendChild(opt);
  }
}

function stepChipClass(step) {
  if (step.error) return 'err';
  if (step.id === currentStepId) return 'running';
  if (step.content != null) return 'done';
  return '';
}

function renderSteps() {
  stepsEl.textContent = '';
  steps.forEach((step, i) => {
    const card = document.createElement('div');
    card.className = 'step';

    card.appendChild(makeChip(String(i + 1), stepChipClass(step)));

    const head = document.createElement('div');
    head.className = 'step-head';

    const model = findModel(step.model_id);
    head.appendChild(makeAvatar(model));

    const sel = document.createElement('select');
    populateModelSelect(sel, step.model_id);
    sel.addEventListener('change', () => {
      step.model_id = sel.value;
      renderSteps();   // redraw avatar + badge
    });
    head.appendChild(sel);

    const badge = document.createElement('span');
    badge.className = 'badge ' + (model?.location === 'local' ? 'badge-local' : 'badge-cloud');
    badge.textContent = model?.location ?? '';
    head.appendChild(badge);

    if (steps.length > 1) {
      const rm = document.createElement('button');
      rm.className = 'remove-btn';
      rm.textContent = '✕';
      rm.title = 'Remove step';
      rm.addEventListener('click', () => removeStep(step.id));
      head.appendChild(rm);
    }

    card.appendChild(head);

    const promptLabel = document.createElement('label');
    promptLabel.textContent = 'Prompt';
    card.appendChild(promptLabel);

    const ta = document.createElement('textarea');
    ta.rows = 4;
    ta.value = step.prompt;
    ta.addEventListener('input', () => { step.prompt = ta.value; });
    card.appendChild(ta);

    if (i > 0) {
      const hint = document.createElement('div');
      hint.className = 'hint';
      hint.textContent = 'Use {{prev}} to inject the previous step’s output, or leave it off to auto-prepend.';
      card.appendChild(hint);
    }

    stepsEl.appendChild(card);
  });
}

function buildPrompt(rawPrompt, prev) {
  if (prev == null) return rawPrompt;
  if (rawPrompt.includes('{{prev}}')) return rawPrompt.replaceAll('{{prev}}', prev);
  return `${prev}\n\n${rawPrompt}`;
}

async function postComplete(modelId, prompt, system) {
  const r = await fetch('/v1/complete', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ model: modelId, prompt, system: system || '' }),
  });
  if (!r.ok) {
    const err = await r.json().catch(() => ({ detail: r.statusText }));
    throw new Error(`${r.status} — ${err.detail || r.statusText}`);
  }
  return await r.json();
}

function clearStep(step) {
  delete step.content; delete step.input_tokens; delete step.output_tokens;
  delete step.latency_ms; delete step.cost_usd; delete step.error;
}

async function runFromStep(startIdx) {
  if (running) return;
  if (startIdx < 0 || startIdx >= steps.length) return;

  running = true;
  runBtn.disabled = true;
  runBtn.textContent = 'Running…';

  // Reset from startIdx forward; drop any replies parented to those steps.
  for (let i = startIdx; i < steps.length; i++) clearStep(steps[i]);
  const fromIds = new Set(steps.slice(startIdx).map(s => s.id));
  replies = replies.filter(r => !fromIds.has(r.parent_id));

  currentStepId = null;
  renderSteps();
  renderTrace();

  let prev = startIdx > 0 ? (steps[startIdx - 1].content ?? null) : null;
  for (let i = startIdx; i < steps.length; i++) {
    const step = steps[i];
    currentStepId = step.id;
    renderSteps();
    renderTrace(step.id);
    try {
      const r = await postComplete(step.model_id, buildPrompt(step.prompt, prev), step.system);
      Object.assign(step, r);
      prev = r.content;
    } catch (e) {
      step.error = e.message;
      currentStepId = null;
      renderSteps();
      renderTrace();
      break;
    }
  }

  currentStepId = null;
  running = false;
  runBtn.disabled = false;
  runBtn.innerHTML = '&#9654; Run chain';
  renderSteps();
  renderTrace();
}

async function runChain() {
  // Full reset, then run from step 0
  replies = [];
  for (const s of steps) clearStep(s);
  await runFromStep(0);
}

function clearAll() {
  if (running) return;
  for (const s of steps) clearStep(s);
  replies = [];
  currentStepId = null;
  renderSteps();
  renderTrace();
}

async function sendReply(parentId, modelId, promptText) {
  const parent = findEntry(parentId);
  const reply = { id: uuid(), parent_id: parentId, model_id: modelId, prompt: promptText };
  replies.push(reply);
  renderTrace(reply.id);
  try {
    const r = await postComplete(modelId, buildPrompt(promptText, parent?.content ?? ''), '');
    Object.assign(reply, r);
  } catch (e) {
    reply.error = e.message;
  }
  renderTrace();
}

function buildReplyForm(parentId) {
  const form = document.createElement('div');
  form.className = 'reply-form';

  const selRow = document.createElement('div');
  selRow.className = 'reply-sel-row';
  const sel = document.createElement('select');
  const parent = findEntry(parentId);
  populateModelSelect(sel, parent?.model_id ?? models[0]?.id ?? '');
  selRow.appendChild(sel);
  form.appendChild(selRow);

  const ta = document.createElement('textarea');
  ta.rows = 3;
  ta.placeholder = 'Reply… use {{prev}} to reference this step’s output. (Ctrl+Enter to send)';
  form.appendChild(ta);

  const btnRow = document.createElement('div');
  btnRow.className = 'reply-btn-row';

  const sendBtn = document.createElement('button');
  sendBtn.textContent = 'Send';
  sendBtn.className = 'btn-run';
  const submit = () => {
    const text = ta.value.trim();
    if (!text) return;
    form.remove();
    sendReply(parentId, sel.value, text);
  };
  sendBtn.addEventListener('click', submit);
  ta.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') submit();
  });

  const cancelBtn = document.createElement('button');
  cancelBtn.textContent = 'Cancel';
  cancelBtn.className = 'btn-add';
  cancelBtn.addEventListener('click', () => form.remove());

  btnRow.appendChild(sendBtn);
  btnRow.appendChild(cancelBtn);
  form.appendChild(btnRow);

  queueMicrotask(() => ta.focus());
  return form;
}

function traceAsMarkdown() {
  const lines = ['# Bound chain trace', ''];
  let totalMs = 0, totalCost = 0, totalIn = 0, totalOut = 0;

  const walk = (entry, depth) => {
    const m = findModel(entry.model_id);
    const header = depth === 0
      ? `## Step ${steps.indexOf(entry) + 1} — ${m ? m.name : entry.model_id}`
      : `${'  '.repeat(depth - 1)}- ↳ **Reply** — ${m ? m.name : entry.model_id}`;
    lines.push(header);
    if (m) lines.push(`${'  '.repeat(Math.max(depth - 1, 0))}  *${m.provider} · ${m.location}*`);
    if (entry.error) {
      lines.push('', '> ' + entry.error.replaceAll('\n', '\n> '), '');
    } else if (entry.content != null) {
      const prompt = depth === 0
        ? buildPrompt(entry.prompt, depth === 0 && steps.indexOf(entry) > 0 ? '…(previous step output)…' : null)
        : entry.prompt;
      lines.push('', `**Prompt:**`, '```', prompt, '```');
      lines.push(`**Output:**`, '```', entry.content, '```');
      const costStr = entry.cost_usd === 0 ? '$0.00 (local)' : `$${entry.cost_usd.toFixed(6)}`;
      lines.push(`*in ${entry.input_tokens} · out ${entry.output_tokens} · ${entry.latency_ms} ms · ${costStr}*`, '');
      totalMs += entry.latency_ms || 0;
      totalCost += entry.cost_usd || 0;
      totalIn += entry.input_tokens || 0;
      totalOut += entry.output_tokens || 0;
    }
    for (const r of repliesOf(entry.id)) walk(r, depth + 1);
  };
  for (const s of steps) {
    if (s.content == null && s.error == null) continue;
    walk(s, 0);
  }

  lines.push('---');
  lines.push(`**Totals:** ${totalIn} in · ${totalOut} out · ${totalMs} ms · $${totalCost.toFixed(6)}`);
  return lines.join('\n');
}

async function copyMarkdown(btn) {
  const md = traceAsMarkdown();
  try {
    await navigator.clipboard.writeText(md);
    const original = btn.textContent;
    btn.textContent = '✓ Copied';
    setTimeout(() => { btn.textContent = original; }, 1500);
  } catch (e) {
    btn.textContent = '✗ Failed';
    console.error(e);
  }
}

function traceChipClass(entry, inFlightId) {
  if (entry.error) return 'err';
  if (entry.id === inFlightId && entry.content == null) return 'running';
  if (entry.content != null) return 'done';
  return '';
}

function renderTrace(inFlightId) {
  traceEl.textContent = '';

  const flat = [];
  const walk = (entry, depth) => {
    flat.push({ entry, depth });
    for (const r of repliesOf(entry.id)) walk(r, depth + 1);
  };
  for (const s of steps) {
    if (s.content == null && s.error == null && s.id !== inFlightId) continue;
    walk(s, 0);
  }

  if (flat.length === 0) {
    traceEl.hidden = true;
    return;
  }
  traceEl.hidden = false;

  const headerRow = document.createElement('div');
  headerRow.className = 'trace-header';
  const h = document.createElement('h2');
  h.textContent = 'Trace';
  headerRow.appendChild(h);
  const copyBtn = document.createElement('button');
  copyBtn.className = 'reply-btn';
  copyBtn.textContent = '⧉ Copy as Markdown';
  copyBtn.addEventListener('click', () => copyMarkdown(copyBtn));
  headerRow.appendChild(copyBtn);
  traceEl.appendChild(headerRow);

  let totalMs = 0, totalCost = 0, totalIn = 0, totalOut = 0;

  flat.forEach(({ entry: s, depth }) => {
    const isReply = depth > 0;
    const item = document.createElement('div');
    item.className = 'trace-item' + (s.error ? ' err' : '') + (isReply ? ' is-reply' : '');
    if (depth > 0) item.style.marginLeft = `${depth * 20}px`;

    // chip in the rail
    let chipText;
    if (isReply) chipText = '↳';
    else chipText = String(steps.indexOf(s) + 1);
    const chip = makeChip(chipText, traceChipClass(s, inFlightId) + (isReply ? ' reply' : ''));
    item.appendChild(chip);

    const head = document.createElement('div');
    head.className = 'trace-head';

    const left = document.createElement('div');
    left.className = 'trace-head-left';
    const model = findModel(s.model_id);
    left.appendChild(makeAvatar(model));

    const title = document.createElement('span');
    title.className = 'trace-title';
    if (isReply) {
      const parentStepNum = stepNumber(s.parent_id);
      title.textContent = parentStepNum ? `Reply to Step ${parentStepNum}` : 'Reply';
    } else {
      title.textContent = `Step ${steps.indexOf(s) + 1}`;
    }
    left.appendChild(title);

    const modelLabel = document.createElement('span');
    modelLabel.className = 'trace-model';
    modelLabel.textContent = model ? model.name : s.model_id;
    left.appendChild(modelLabel);

    if (model) {
      const badge = document.createElement('span');
      badge.className = 'badge ' + (model.location === 'local' ? 'badge-local' : 'badge-cloud');
      badge.textContent = model.location;
      left.appendChild(badge);
    }
    head.appendChild(left);

    const right = document.createElement('div');
    right.className = 'meta-group';
    if (s.id === inFlightId && s.content == null && s.error == null) {
      const sp = document.createElement('span');
      sp.textContent = 'running…';
      right.appendChild(sp);
    } else if (s.content != null) {
      const a = document.createElement('span'); a.textContent = `in ${s.input_tokens}`; right.appendChild(a);
      const b = document.createElement('span'); b.textContent = `out ${s.output_tokens}`; right.appendChild(b);
      const c = document.createElement('span'); c.textContent = `${s.latency_ms} ms`; right.appendChild(c);
      const d = document.createElement('span');
      d.className = 'cost' + (s.cost_usd === 0 ? ' zero' : '');
      d.textContent = `$${s.cost_usd.toFixed(6)}`;
      right.appendChild(d);
      totalMs += s.latency_ms || 0;
      totalCost += s.cost_usd || 0;
      totalIn += s.input_tokens || 0;
      totalOut += s.output_tokens || 0;
    }
    head.appendChild(right);
    item.appendChild(head);

    if (s.error) {
      const errEl = document.createElement('div');
      errEl.className = 'trace-err';
      errEl.textContent = s.error;
      item.appendChild(errEl);

      // Retry: for a step error, resume chain from that step; for a reply, resend the reply.
      const actions = document.createElement('div');
      actions.className = 'trace-actions';
      const retryBtn = document.createElement('button');
      retryBtn.className = 'reply-btn';
      retryBtn.textContent = '↻ Retry';
      retryBtn.addEventListener('click', () => {
        if (isReply) {
          replies = replies.filter(r => r.id !== s.id);
          sendReply(s.parent_id, s.model_id, s.prompt);
        } else {
          const idx = steps.indexOf(s);
          if (idx >= 0) runFromStep(idx);
        }
      });
      actions.appendChild(retryBtn);
      item.appendChild(actions);
    } else if (s.content != null) {
      const body = document.createElement('div');
      body.className = 'trace-body';
      body.textContent = s.content;
      item.appendChild(body);

      const actions = document.createElement('div');
      actions.className = 'trace-actions';
      const replyBtn = document.createElement('button');
      replyBtn.className = 'reply-btn';
      replyBtn.textContent = '↳ Reply';
      replyBtn.addEventListener('click', () => {
        const existing = item.querySelector(':scope > .reply-form');
        if (existing) { existing.remove(); return; }
        item.appendChild(buildReplyForm(s.id));
      });
      actions.appendChild(replyBtn);
      item.appendChild(actions);
    }

    traceEl.appendChild(item);
  });

  const completed = flat.filter(({ entry }) => entry.content != null);
  if (completed.length > 0) {
    const totals = document.createElement('div');
    totals.className = 'totals';
    const completedSteps = completed.filter(({ entry }) => steps.includes(entry)).length;
    const completedReplies = completed.length - completedSteps;
    const pairs = [
      ['Steps', `${completedSteps}/${steps.length}`, ''],
      ...(completedReplies > 0 ? [['Replies', String(completedReplies), '']] : []),
      ['Tokens', `${totalIn} in / ${totalOut} out`, ''],
      ['Latency', `${totalMs} ms`, ''],
      ['Cost', `$${totalCost.toFixed(6)}`, 'total-cost'],
    ];
    for (const [k, v, cls] of pairs) {
      const span = document.createElement('span');
      if (cls) span.className = cls;
      const strong = document.createElement('strong');
      strong.textContent = v;
      span.append(`${k}: `);
      span.appendChild(strong);
      totals.appendChild(span);
    }
    traceEl.appendChild(totals);
  }
}

addBtn.addEventListener('click', addStep);
runBtn.addEventListener('click', runChain);
clearBtn.addEventListener('click', clearAll);

(async () => {
  try {
    await loadModels();
    steps.push(newStep());
    renderSteps();
  } catch (e) {
    const err = document.createElement('div');
    err.className = 'trace-err';
    err.textContent = 'Failed to load models: ' + e.message;
    traceEl.hidden = false;
    traceEl.appendChild(err);
  }
})();
