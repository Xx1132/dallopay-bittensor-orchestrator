// Shared stage runner: try the live subnet call, otherwise run the labelled fallback.
// A stage result always says which path produced it — fallbacks are never reported as live.
export async function runStage(ctx, stageId, { live, fallback, hasKey }) {
  const t0 = performance.now();
  const sub = ctx.subnets[stageId];
  ctx.emit?.({ type: 'stage:start', stage: stageId, netuid: sub.netuid, subnet: sub.name });
  let result, mode = 'fallback', fallbackReason = null;
  if (hasKey === false) fallbackReason = 'no API key configured';
  try {
    const r = await live(); // live() may perform keyless subnet calls even when hasKey is false
    if (r && r.ok) { result = r; mode = r.notApplicable ? 'not-applicable' : r.partial ? 'partial-live' : 'live'; fallbackReason = r.partial ? (fallbackReason || r.partialReason) : null; }
    else fallbackReason = fallbackReason || r?.error || 'live call returned no usable result';
  } catch (e) { fallbackReason = fallbackReason || e.message; }
  if (!result || mode === 'partial-live') {
    const fb = await fallback(result);
    result = mode === 'partial-live' ? { ...fb, ...result, output: { ...fb.output, ...result.output }, signals: [...(fb.signals || []), ...(result.signals || [])] } : fb;
  }
  const out = {
    stage: stageId, netuid: sub.netuid, subnet: sub.name, role: sub.role, mode, fallbackReason,
    risk: clamp(result.risk ?? 0), hardBlock: result.hardBlock || null, review: result.review || null,
    signals: result.signals || [], output: result.output || {},
    latencyMs: Math.round(performance.now() - t0),
  };
  ctx.emit?.({ type: 'stage:done', stage: stageId, result: out });
  return out;
}
export const clamp = (x) => Math.max(0, Math.min(1, Number.isFinite(x) ? x : 0));
export const meta = (ctx, stageId, call, mode = 'live') => ({ stage: stageId, subnet: ctx.subnets[stageId].name, netuid: ctx.subnets[stageId].netuid, mode, call });
