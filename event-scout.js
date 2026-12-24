/* IndustryBridge · Event Scout for an admin (Review queue): "Find competitions now".
 *
 * The server does the work (scout_events, 20261225100000_event_scout.sql) and runs once a day by itself. Where that is not
 * deployed yet, the same agent (trial/agents.js, built from the server's code) runs in this tab: the admin's own sign-in
 * reads and writes the rows, the public ib-research tools search and read the web, the public router answers.
 * Either way a find only waits in the queue: nothing is published without an admin.
 */
(function () {
  const CFG = window.IB_SUPABASE || {}, db = () => IB.api.client(), HERE = new URL('.', document.currentScript.src).href;
  const wait = ms => new Promise(r => setTimeout(r, ms));

  async function inThisTab(say) {
    const A = await import(HERE + 'trial/agents.js'), { data } = await db().auth.getSession(), token = data.session && data.session.access_token;
    if (!token) throw new Error('Sign in again first.');
    const head = { 'content-type': 'application/json', accept: 'application/json', apikey: CFG.key };
    const tool = async (name, args, ms) => {
      const r = await fetch(`${CFG.url}/functions/v1/ib-research`, { method: 'POST', headers: head, signal: AbortSignal.timeout(ms), body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }) });
      const res = (await r.json()).result || {};
      if (res.isError || !res.structuredContent) throw new A.WebError(((res.content || [])[0] || {}).text || 'Web search is busy. Try again later.');
      return res.structuredContent.result;
    };
    let read = 0;
    const llm = A.createLlm({ store: new A.MemoryStore(), env: n => n === 'GROQ_API_KEY' ? 'public-router' : undefined, timeoutMs: 60000,
      fetch: async (u, init) => {
        for (let i = 0; ; i++) {
          const r = await fetch(`${CFG.url}/functions/v1/agent-llm/chat/completions`, { method: 'POST', headers: head, body: init.body, signal: init.signal });
          if (r.ok || i >= 2 || ![429, 503].includes(r.status)) return r;
          await wait(8000 * (i + 1));
        }
      } });
    const rows = A.restDb(CFG.url, CFG.key, (u, init) => fetch(u, { ...init, headers: { ...init.headers, Authorization: 'Bearer ' + token } }));
    say('Searching the web…');
    return A.eventScout.run({}, { db: rows, web: { search: a => tool('search_companies_web', a, 150000), read: a => tool('read_company_page', a, 30000) },
      llm: ({ as, ...req }) => { say(`Reading page ${++read}…`); return llm({ ...req, models: [{ provider: 'groq', model: 'openai/gpt-oss-120b' }] }); } });
  }

  /** Runs once; says what happens through say(). Returns { found, added }. */
  async function run(say) {
    const { data: id, error } = await db().rpc('scout_events');
    if (error) {
      if (error.code !== 'PGRST202') throw new Error(error.message);   // PGRST202: this server does not have the function yet
      return inThisTab(say);
    }
    say('Searching the web…');
    for (let i = 0; i < 150; i++) {
      await wait(i < 5 ? 1000 : 4000);
      const { data: r } = await db().from('scrape_runs').select('finished_at,found,added,error').eq('id', id).maybeSingle();
      if (r && r.finished_at && r.error) throw new Error('The free AI search is busy. Try again later.');
      if (r && r.finished_at) return r;
    }
    throw new Error('It is taking long. New finds will appear here.');
  }
  window.IB.scout = { run };
})();
