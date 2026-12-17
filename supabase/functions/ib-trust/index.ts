// IndustryBridge · MCP server ib-trust (T2.6, #28, PLAN 8.7.5). Tool: verify_agent (supabase/functions/_shared/mcp/trust.ts).
// Streamable HTTP: POST JSON-RPC to /functions/v1/ib-trust. Anyone may ask for a trust card (visitors have no login), so it
// is deployed without the gateway JWT check. It reads and writes only the pin and check log, with the service role,
// through public.trust_pin / public.trust_record; callers cannot re-pin (public.trust_pin_set is for the team's setup).
import { handleMcp, type ToolCtx } from '../_shared/mcp/server.ts';
import { IB_TRUST } from '../_shared/mcp/trust.ts';

Deno.serve((req) => handleMcp(IB_TRUST, req, (): ToolCtx => {
  const env = (n: string) => Deno.env.get(n);
  const url = env('SUPABASE_URL')!;
  const service = env('SUPABASE_SERVICE_ROLE_KEY')!;
  return {
    env, fetch,
    async rpc(fn, args) {
      if (fn !== 'trust_pin' && fn !== 'trust_record') throw new Error(`ib-trust may not call ${fn}`);
      const res = await fetch(`${url}/rest/v1/rpc/${fn}`, {
        method: 'POST',
        headers: { apikey: service, authorization: `Bearer ${service}`, 'content-type': 'application/json' },
        body: JSON.stringify(args),
      });
      const text = await res.text();
      if (!res.ok) throw new Error(`${fn}: ${res.status} ${text.slice(0, 200)}`);
      return text ? JSON.parse(text) : null;
    },
  };
}));
