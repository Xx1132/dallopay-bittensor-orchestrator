// The two frozen Base Sepolia proofs: a settlement and the Adversarial Replay's block audit log.
// Written by scripts/freeze-proofs.mjs (records) and scripts/attach-proofs.mjs (tx hashes).
import settle from '../proofs/settle.json' with { type: 'json' };
import block from '../proofs/block.json' with { type: 'json' };

export const PROOFS = { settle, block };
