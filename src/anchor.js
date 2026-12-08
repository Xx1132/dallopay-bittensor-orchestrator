// /anchor: send the two frozen proofs to Base Sepolia from your own browser wallet (EIP-1193).
// The page never sees a key; the wallet signs. Testnet only.
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function anchorHtml(proofs) {
  const card = (k, p) => {
    if (!p || p.pending) return `<div class="card"><h2>${esc(k)}</h2><p>Not frozen yet (run <code>node scripts/freeze-proofs.mjs</code>).</p></div>`;
    const sent = p.txHash ? `<p class="ok">On-chain: <a href="https://sepolia.basescan.org/tx/${esc(p.txHash)}" target="_blank" rel="noopener">${esc(p.txHash)}</a></p>` : `<button data-k="${esc(k)}">Send with my wallet (Base Sepolia)</button><p class="out" data-out="${esc(k)}"></p>`;
    return `<div class="card"><h2>${esc(p.title)}</h2>
      <dl><dt>to</dt><dd>${esc(p.to)}</dd><dt>value</dt><dd>${Number(p.valueWei) / 1e18} ETH</dd><dt>calldata memo</dt><dd>${esc(p.memo)}</dd></dl>${sent}</div>`;
  };
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Anchor proofs · DalloPay orchestrator</title>
<style>body{font:15px/1.5 system-ui,sans-serif;background:#071426;color:#e6edf6;margin:0;padding:32px}main{max-width:820px;margin:auto}.card{background:#0d1f38;border:1px solid #1f3a60;border-radius:16px;padding:20px;margin:16px 0}
dt{color:#8aa0bd;font-size:12px;margin-top:8px}dd{margin:0;font-family:ui-monospace,monospace;word-break:break-all}button{background:#14b8a6;color:#04121f;border:0;border-radius:10px;padding:12px 18px;font-weight:700;cursor:pointer;margin-top:12px}
.ok{color:#5eead4}a{color:#7cc4ff}.out{font-family:ui-monospace,monospace;word-break:break-all}</style></head><body><main>
<h1>Anchor the proofs on Base Sepolia</h1><p>Each button asks your browser wallet to send one testnet transaction whose calldata is the memo below. Nothing else is signed. <a href="/">Back to the dashboard</a></p>
${card('settle', proofs.settle)}${card('block', proofs.block)}
<script>
const P=${JSON.stringify({ settle: proofs.settle?.pending ? null : { to: proofs.settle.to, valueWei: proofs.settle.valueWei, data: proofs.settle.data }, block: proofs.block?.pending ? null : { to: proofs.block.to, valueWei: proofs.block.valueWei, data: proofs.block.data } })};
document.querySelectorAll('button[data-k]').forEach(b=>b.onclick=async()=>{const out=document.querySelector('[data-out="'+b.dataset.k+'"]');const p=P[b.dataset.k];
 try{if(!window.ethereum)throw new Error('No browser wallet found');const [from]=await ethereum.request({method:'eth_requestAccounts'});
 try{await ethereum.request({method:'wallet_switchEthereumChain',params:[{chainId:'0x14a34'}]})}catch(e){if(e.code===4902)await ethereum.request({method:'wallet_addEthereumChain',params:[{chainId:'0x14a34',chainName:'Base Sepolia',nativeCurrency:{name:'ETH',symbol:'ETH',decimals:18},rpcUrls:['https://sepolia.base.org'],blockExplorerUrls:['https://sepolia.basescan.org']}]});else throw e}
 const hash=await ethereum.request({method:'eth_sendTransaction',params:[{from,to:p.to,value:'0x'+BigInt(p.valueWei).toString(16),data:p.data}]});
 out.innerHTML='Sent: <a target="_blank" rel="noopener" href="https://sepolia.basescan.org/tx/'+hash+'">'+hash+'</a>';b.disabled=true}catch(e){out.textContent='Not sent: '+(e.message||e)}});
</script></main></body></html>`;
}
