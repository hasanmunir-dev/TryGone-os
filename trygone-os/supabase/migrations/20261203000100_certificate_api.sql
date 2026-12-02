-- =============================================================================
-- TryGone OS — 20261203000100 Certificate verification through the API
--
-- Requires 20261130000100 (certificates) and 20261202000100 (API keys).
--
-- Certificates are verified on each organization's own website, with the same
-- API key as the listings: the website sends the certificate ID, the OS answers
-- and serves the PNG stored in Drive. A key only finds the certificates its own
-- organization issued. The anonymous lookup (verify_certificate, used by the
-- OS's own /verify page) is closed, because it answered for every organization.
-- =============================================================================

create or replace function public.api_certificate(p_hash text, p_code text, p_client text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_key  public.api_keys := private.api_key(p_hash, 'read');
  v_code text := upper(regexp_replace(coalesce(p_code, ''), '\s+', '', 'g'));
  v_row  jsonb;
begin
  -- Certificate IDs must not be guessable by trying them: a few lookups per visitor.
  -- Returns null when there is no such certificate in the key's organization.
  perform private.check_rate_limit('verify:' || v_key.id || ':' || coalesce(nullif(p_client, ''), 'unknown'), 60, interval '1 hour');

  -- A miss answers null instead of raising: a raised error would roll back the
  -- count above, and misses are exactly what the limit is for.
  if v_code !~ '^TG-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}$' then
    return null;
  end if;

  select jsonb_build_object(
           'code', c.verification_code,
           'recipient_name', c.recipient_name,
           'title', c.title,
           'kind', c.kind,
           'program', coalesce(p.title, c.metadata ->> 'programName'),
           'issued_by', o.name,
           'completion_date', c.metadata ->> 'date',
           'issued_at', c.issued_at,
           'expires_at', c.expires_at,
           'status', s.status,
           'has_file', s.status = 'valid',
           -- for the server: never sent on to the website
           'file_id', case when s.status = 'valid' then c.drive_file_id end)
    into v_row
    from public.certificates c
    join public.organizations o on o.id = c.organization_id
    left join public.programs p on p.id = c.program_id
    cross join lateral (select case when c.revoked_at is not null then 'revoked'
                                    when c.expires_at is not null and c.expires_at < now() then 'expired'
                                    else 'valid' end as status) s
   where c.verification_code = v_code
     and c.organization_id = v_key.organization_id
     and c.drive_file_id is not null;

  return v_row;
end;
$$;
revoke execute on function public.api_certificate(text, text, text) from public, anon, authenticated;
grant execute on function public.api_certificate(text, text, text) to service_role;

-- No more anonymous lookups across organizations.
revoke execute on function public.verify_certificate(text) from public, anon, authenticated;
grant execute on function public.verify_certificate(text) to service_role;
