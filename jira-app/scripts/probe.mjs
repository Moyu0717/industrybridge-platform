// Prints raw answers of the backend tools the app uses (for development).
const KEY = 'sb_publishable_LTsjlR8bK_M3-Sp3PhnZdA_ymeDNm5i';
const base = 'https://iobdfmahakcpimtktvbv.supabase.co/functions/v1/';
async function call(fn, name, args) {
  const t0 = Date.now();
  const r = await fetch(base + fn, { method: 'POST', headers: { 'content-type': 'application/json', apikey: KEY },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }) });
  const b = await r.json();
  console.log(`== ${fn}/${name} ${r.status} ${Date.now() - t0}ms`);
  console.log(JSON.stringify(b.result?.structuredContent ?? b, null, 1).slice(0, 3500));
}
const q = 'Cut false calls on solder joint inspection. AOI machine flags solder joints on PCB assembly SMT line; computer vision deep learning defect detection, on-premise';
await call('ib-match', 'search_partners', { query: q, limit: 3 });
await call('ib-match', 'search_partners', { query: 'machine vision PCB inspection', limit: 3 });
await call('ib-research', 'search_papers', { query: 'solder joint defect detection deep learning', malaysia: true, limit: 3 });
await call('ib-match', 'search_experts', { query: q, confidential: true, limit: 3 });
