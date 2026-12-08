// Static data the stages read. Imported (not read from disk) so the same code runs under Node and on Cloudflare Workers.
import denylist from '../data/denylist.json' with { type: 'json' };
import known from '../data/known-payees.json' with { type: 'json' };

export const DENYLIST = denylist;
export const KNOWN_PAYEES = known.payees;
