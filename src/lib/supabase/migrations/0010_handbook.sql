-- =====================================================================
-- ShiftPilot · Step 13A · Company handbook + hybrid search (RAG)
-- =====================================================================
-- HR uploads the handbook. The server splits it into sections ("chunks") and
-- stores each one with:
--   embedding -> a vector that captures the MEANING (OpenAI text-embedding-3-small)
--   fts       -> the words, for exact keyword search
-- search_handbook() combines both (hybrid search), so "sick days" finds
-- "absence due to illness", and "Article 12" still finds Article 12.

create extension if not exists vector with schema extensions;

-- ---------- 1. Documents ---------------------------------------------------
create table public.handbook_documents (
  id           uuid primary key default gen_random_uuid(),
  company_id   uuid not null references public.companies (id) on delete cascade,
  title        text not null check (char_length(title) between 1 and 120),
  file_name    text not null,
  chunk_count  int  not null default 0,
  char_count   int  not null default 0,
  uploaded_by  uuid references public.employees (id) on delete set null,
  created_at   timestamptz not null default now(),
  unique (id, company_id)
);

-- ---------- 2. Chunks (the searchable pieces) -------------------------------
create table public.handbook_chunks (
  id           uuid primary key default gen_random_uuid(),
  document_id  uuid not null,
  company_id   uuid not null,
  chunk_index  int  not null,
  section      text,                                   -- the heading it belongs to
  content      text not null check (char_length(content) between 1 and 4000),
  embedding    extensions.vector(1536) not null,
  fts          tsvector generated always as
                 (to_tsvector('simple', coalesce(section, '') || ' ' || content)) stored,
  foreign key (document_id, company_id) references public.handbook_documents (id, company_id) on delete cascade
);

create index handbook_chunks_company_idx   on public.handbook_chunks (company_id);
create index handbook_chunks_fts_idx       on public.handbook_chunks using gin (fts);
create index handbook_chunks_embedding_idx on public.handbook_chunks
  using hnsw (embedding extensions.vector_cosine_ops);

-- ---------- 3. Security -------------------------------------------------------
alter table public.handbook_documents enable row level security;
alter table public.handbook_chunks    enable row level security;

-- Everyone in the company can see which documents exist.
create policy "Members view handbook documents" on public.handbook_documents for select to authenticated
  using (company_id = (select private.my_company_id()));
-- Owner/HR add and remove them.
create policy "Owner and HR add handbook documents" on public.handbook_documents for insert to authenticated
  with check (company_id = (select private.my_company_id()) and (select private.my_role()) in ('owner', 'hr'));
create policy "Owner and HR update handbook documents" on public.handbook_documents for update to authenticated
  using      (company_id = (select private.my_company_id()) and (select private.my_role()) in ('owner', 'hr'))
  with check (company_id = (select private.my_company_id()) and (select private.my_role()) in ('owner', 'hr'));
create policy "Owner and HR delete handbook documents" on public.handbook_documents for delete to authenticated
  using (company_id = (select private.my_company_id()) and (select private.my_role()) in ('owner', 'hr'));

-- Chunks: only owner/HR touch them directly. Everyone else searches through search_handbook().
create policy "Owner and HR view chunks" on public.handbook_chunks for select to authenticated
  using (company_id = (select private.my_company_id()) and (select private.my_role()) in ('owner', 'hr'));
create policy "Owner and HR add chunks" on public.handbook_chunks for insert to authenticated
  with check (company_id = (select private.my_company_id()) and (select private.my_role()) in ('owner', 'hr'));

revoke update on public.handbook_chunks from authenticated;  -- chunks are replaced, never edited
revoke all on public.handbook_documents, public.handbook_chunks from anon;

-- ---------- 4. Hybrid search ----------------------------------------------------
-- Two rankings, combined with Reciprocal Rank Fusion (RRF):
--   by meaning: closest embeddings
--   by words:   best full-text matches
-- A section high in either list ends up near the top. Only the caller's company.
create or replace function public.search_handbook(
  query_embedding extensions.vector(1536),
  query_text      text,
  match_count     int default 6
)
returns table (chunk_id uuid, document_title text, section text, content text, score double precision)
language plpgsql stable security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  comp uuid := private.my_company_id();
  q    tsquery := websearch_to_tsquery('simple', coalesce(query_text, ''));
begin
  if comp is null then raise exception 'Not allowed' using errcode = '42501'; end if;
  match_count := least(greatest(match_count, 1), 20);

  return query
  with by_meaning as (
    select c.id, row_number() over (order by c.embedding operator(extensions.<=>) query_embedding) as r
    from public.handbook_chunks c
    where c.company_id = comp
    order by c.embedding operator(extensions.<=>) query_embedding
    limit 30
  ),
  by_words as (
    select c.id, row_number() over (order by ts_rank_cd(c.fts, q) desc) as r
    from public.handbook_chunks c
    where c.company_id = comp and c.fts @@ q
    order by ts_rank_cd(c.fts, q) desc
    limit 30
  ),
  fused as (
    select coalesce(m.id, w.id) as id,
           coalesce(1.0 / (60 + m.r), 0) + coalesce(1.0 / (60 + w.r), 0) as score
    from by_meaning m
    full outer join by_words w on w.id = m.id
  )
  select c.id, d.title, c.section, c.content, f.score::double precision
  from fused f
  join public.handbook_chunks c on c.id = f.id
  join public.handbook_documents d on d.id = c.document_id
  order by f.score desc
  limit match_count;
end;
$$;

revoke execute on function public.search_handbook(extensions.vector, text, int) from public, anon;
grant  execute on function public.search_handbook(extensions.vector, text, int) to authenticated;