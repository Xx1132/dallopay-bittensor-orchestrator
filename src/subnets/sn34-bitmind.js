// Stage D — BitMind (SN34, on-chain identity "Yugos" by BitMind-AI): AI-generated / forged
// receipt & evidence image detection via POST https://api.bitmind.ai/detect-image.
// Fallback: local provenance forensics on the image bytes (generator metadata, editing
// software tags, missing camera EXIF) — clearly labelled, never reported as SN34.
import { loggedFetch } from '../lib/calllog.js';
import { runStage, meta } from './stage.js';

const GENERATOR_MARKERS = [
  [/stable[\s_-]?diffusion|sd_xl|comfyui|automatic1111|"?parameters"?\s*:?\s*.*steps:/i, 'Stable Diffusion / ComfyUI generation parameters'],
  [/dall[\s·-]?e|openai/i, 'OpenAI image-generation marker'],
  [/midjourney/i, 'Midjourney marker'],
  [/firefly|adobe generative/i, 'Adobe Firefly generative marker'],
  [/imagen|gemini|nano[\s-]?banana/i, 'Google generative marker'],
  [/trainedAlgorithmicMedia|c2pa.*(ai|generat)/i, 'C2PA / IPTC "trained algorithmic media" assertion'],
];
const EDITOR_MARKERS = [[/photoshop|gimp|pixelmator|canva|picsart|snapseed|affinity/i, 'edited with image software']];

/** Decode a data URI into bytes; returns null for URLs. */
export function dataUriBytes(image) {
  const m = /^data:([^;,]+)?(;base64)?,(.*)$/s.exec(image || '');
  if (!m) return null;
  return m[2] ? Buffer.from(m[3], 'base64') : Buffer.from(decodeURIComponent(m[3]));
}

/** Local provenance forensics over raw image bytes. */
export function localForensics(bytes) {
  const findings = [];
  if (!bytes || !bytes.length) return { findings, risk: 0, isAI: null };
  const ascii = bytes.toString('latin1');
  for (const [re, msg] of GENERATOR_MARKERS) if (re.test(ascii)) findings.push({ sev: 'critical', msg });
  for (const [re, msg] of EDITOR_MARKERS) if (re.test(ascii)) findings.push({ sev: 'medium', msg });
  const isJpeg = bytes[0] === 0xff && bytes[1] === 0xd8;
  const isPng = bytes[0] === 0x89 && ascii.slice(1, 4) === 'PNG';
  if (isJpeg && !/Exif\0\0/.test(ascii)) findings.push({ sev: 'low', msg: 'JPEG without camera EXIF block' });
  if (!isJpeg && !isPng && !/^GIF8|^RIFF|^BM/.test(ascii.slice(0, 4))) findings.push({ sev: 'medium', msg: 'unrecognised image container' });
  const w = { low: 0.08, medium: 0.25, critical: 0.9 };
  const risk = Math.min(1, findings.reduce((a, f) => a + w[f.sev], 0));
  return { findings, risk, isAI: findings.some((f) => f.sev === 'critical') ? true : null };
}

export function runEvidenceStage(ctx, invoice, request) {
  const image = request.evidenceImage || invoice.evidence_url || null;
  const amountUsd = ctx.amountUsd ?? invoice.amount ?? 0;
  const threshold = ctx.policy.evidenceRequiredAboveUsd;
  const noEvidence = () => ({
    risk: amountUsd > threshold ? 0.35 : 0.05,
    review: amountUsd > threshold ? `no receipt/evidence for a $${Math.round(amountUsd).toLocaleString('en-US')} payment (policy: > $${threshold})` : null,
    signals: ['no evidence image supplied'], output: { evaluated: false },
  });

  return runStage(ctx, 'D', {
    hasKey: !!ctx.cfg.bitmind.key,
    live: async () => {
      if (!image) return { ok: true, notApplicable: true, ...noEvidence(), output: { evaluated: false, note: 'no evidence image — SN34 not called' } };
      if (!ctx.cfg.bitmind.key) return { ok: false, error: 'no API key configured' };
      const r = await loggedFetch(ctx.log, meta(ctx, 'D', 'detect-image'), ctx.cfg.bitmind.url, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${ctx.cfg.bitmind.key}`, 'x-bitmind-application': 'oracle-api' },
        body: JSON.stringify({ image }),
      }, ctx.cfg.stageTimeoutMs, ctx.fetch);
      if (!r.ok || typeof r.data?.isAI !== 'boolean') return { ok: false, error: r.error || 'unexpected SN34 payload' };
      const { isAI, confidence = 0, similarity = null } = r.data;
      const aiProb = isAI ? confidence : 1 - confidence; // confidence is in the returned label
      return {
        ok: true,
        risk: isAI ? Math.max(0.5, confidence) : Math.min(0.3, aiProb),
        hardBlock: isAI && confidence >= ctx.policy.aiImageBlockConfidence ? `SN34: evidence image AI-generated (confidence ${(confidence * 100).toFixed(0)}%)` : null,
        review: isAI && confidence < ctx.policy.aiImageBlockConfidence ? `SN34: possible synthetic evidence (confidence ${(confidence * 100).toFixed(0)}%)` : null,
        signals: [`SN34 verdict: ${isAI ? 'AI-generated' : 'authentic'} (confidence ${(confidence * 100).toFixed(1)}%)`],
        output: { evaluated: true, isAI, confidence, similarity, source: 'SN34 BitMind detect-image' },
      };
    },
    fallback: async () => {
      if (!image) return noEvidence();
      const bytes = dataUriBytes(image);
      if (!bytes) {
        return { risk: 0.3, review: 'evidence is a remote URL and SN34 is unavailable — manual check required', signals: ['remote evidence URL not inspected locally'], output: { evaluated: false, source: 'local forensics (fallback)' } };
      }
      const f = localForensics(bytes);
      const crit = f.findings.find((x) => x.sev === 'critical');
      return {
        risk: f.risk, hardBlock: crit ? `local forensics: ${crit.msg}` : null,
        signals: f.findings.length ? f.findings.map((x) => `[${x.sev}] ${x.msg}`) : ['no generator/editor markers in image bytes'],
        output: { evaluated: true, isAI: f.isAI, findings: f.findings, source: 'local provenance forensics (fallback)' },
      };
    },
  });
}
