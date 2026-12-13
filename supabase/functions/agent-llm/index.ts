// agent-llm (T2.1, #23): OpenAI-compatible default router for the browser agent network. Logic: _shared/agent_llm.ts.
// URL for the runtime: https://<project>.supabase.co/functions/v1/agent-llm (it appends /chat/completions).
import { handleAgentLlm } from "../_shared/agent_llm.ts";
import { SupabaseStore } from "../_shared/llm/store.ts";

const url = Deno.env.get("SUPABASE_URL")!;
const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const store = new SupabaseStore(url, service);

async function countBrowserCalls(agent: string, sinceIso: string, prefix: boolean): Promise<number> {
  const who = prefix ? `agent=like.${encodeURIComponent(agent + "*")}` : `agent=eq.${encodeURIComponent(agent)}`;
  const res = await fetch(`${url}/rest/v1/ai_calls?select=id&${who}&created_at=gte.${encodeURIComponent(sinceIso)}`, {
    method: "HEAD",
    headers: { apikey: service, authorization: `Bearer ${service}`, prefer: "count=exact" },
  });
  return Number(res.headers.get("content-range")?.split("/")[1] ?? 0);
}

Deno.serve((req) => handleAgentLlm(req, { env: (n) => Deno.env.get(n), store, countBrowserCalls }));
