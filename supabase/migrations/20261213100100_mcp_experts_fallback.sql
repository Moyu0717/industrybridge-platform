-- IndustryBridge · mcp_search_experts: experts without a vector in the asked column fall back to keywords (T1.4, #13).
-- Why: confidential search text (a challenge brief) skips Gemini and is embedded with ILMU bge-m3 (embedding_bge),
-- but experts are embedded by Gemini (embedding) only. Before this fix a bge search returned no experts at all,
-- so the Matchmaker shortlisted 0 experts. Now: vector matches first, then keyword matches with no vector.
-- Safe to run again.

create or replace function public.mcp_search_experts(p_query text default null, p_vec extensions.vector(768) default null,
  p_vec_bge extensions.vector(1024) default null, p_limit int default 10) returns jsonb
language sql stable security definer set search_path = public, extensions as $$
  with visible as (
    select e.* from public.experts e where not e.hidden or e.claimed_by = auth.uid() or public.is_admin()
  ), scored as (
    select v.*, case
        when p_vec is not null then 1 - (x.embedding <=> p_vec)
        when p_vec_bge is not null then 1 - (x.embedding_bge <=> p_vec_bge)
      end as similarity,
      public.mcp_hits(concat_ws(' ', v.name, v.title, v.faculty, v.department, v.university, array_to_string(v.fields, ' '),
        (select string_agg(title, ' ') from public.publications pb where pb.expert_id = v.id)), p_query) as hits
    from visible v left join public.expert_embeddings x on x.expert_id = v.id
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', s.id, 'code', s.code, 'name', s.name, 'title', s.title, 'university', s.university, 'faculty', s.faculty,
      'department', s.department, 'fields', s.fields, 'h_index', s.h_index, 'citations', s.citations,
      'open_to_industry', s.open_to_industry, 'profile_url', s.profile_url,
      'similarity', round(s.similarity::numeric, 4), 'keyword_hits', s.hits,
      'method', case when s.similarity is not null then 'vector' else 'keyword' end,
      'top_publications', (select coalesce(jsonb_agg(t.title), '[]'::jsonb) from (select title from public.publications pb
                           where pb.expert_id = s.id order by citations desc nulls last limit 3) t))
    order by s.similarity desc nulls last, s.hits desc, s.citations desc nulls last), '[]'::jsonb)
  from (select * from scored
        where similarity is not null or hits > 0 or coalesce(trim(p_query), '') = ''
        order by similarity desc nulls last, hits desc, citations desc nulls last
        limit public.mcp_limit(p_limit)) s
$$;

revoke execute on function public.mcp_search_experts(text, extensions.vector, extensions.vector, int) from public;
grant execute on function public.mcp_search_experts(text, extensions.vector, extensions.vector, int) to anon, authenticated, service_role;
