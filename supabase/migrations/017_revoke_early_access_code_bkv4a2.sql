-- ============================================================================
-- Migration 017: Permanently revoke & remove Early Access code COZEL-BKV4A2
-- Ensures COZEL-BKV4A2 cannot be redeemed or used even if cached locally.
-- ============================================================================

update public.early_access_config
set
  links = coalesce(
    (
      select jsonb_agg(elem)
      from jsonb_array_elements(coalesce(public.early_access_config.links, '[]'::jsonb)) as elem
      where upper(coalesce(elem->>'code', '')) <> 'COZEL-BKV4A2'
    ),
    '[]'::jsonb
  ),
  updated_at = timezone('utc'::text, now())
where id = 'default'
  and exists (
    select 1
    from jsonb_array_elements(coalesce(public.early_access_config.links, '[]'::jsonb)) as elem
    where upper(coalesce(elem->>'code', '')) = 'COZEL-BKV4A2'
  );

create or replace function public.verify_early_access_code(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  clean_code text := upper(trim(coalesce(p_code, '')));
  cfg record;
  elem jsonb;
  idx integer := 0;
  found_idx integer := -1;
  found_link jsonb := null;
  v_active boolean;
  v_exp text;
  v_max integer;
  v_uses integer;
  now_utc timestamptz := timezone('utc'::text, now());
  updated_links jsonb;
begin
  if clean_code = '' then
    return jsonb_build_object('ok', false, 'reason', 'Masukkan kode Early Access terlebih dahulu.');
  end if;

  if clean_code = 'COZEL-BKV4A2' then
    return jsonb_build_object(
      'ok', false,
      'reason', 'Link Early Access ini telah ditutup oleh pemilik workspace.'
    );
  end if;

  select * into cfg
  from public.early_access_config
  where id = 'default'
  for update;

  if not found or jsonb_typeof(cfg.links) <> 'array' then
    return jsonb_build_object('ok', false, 'reason', 'Kode Early Access tidak ditemukan.');
  end if;

  for elem in select value from jsonb_array_elements(cfg.links) loop
    if upper(coalesce(elem->>'code', '')) = clean_code then
      found_idx := idx;
      found_link := elem;
      exit;
    end if;
    idx := idx + 1;
  end loop;

  if found_idx < 0 or found_link is null then
    return jsonb_build_object('ok', false, 'reason', 'Kode Early Access tidak ditemukan.');
  end if;

  v_active := coalesce((found_link->>'active')::boolean, false);
  if not v_active then
    return jsonb_build_object('ok', false, 'reason', 'Link Early Access ini telah dinonaktifkan oleh Admin.');
  end if;

  v_exp := nullif(trim(coalesce(found_link->>'expiresAt', '')), '');
  if v_exp is not null and (v_exp::timestamptz) <= now_utc then
    return jsonb_build_object('ok', false, 'reason', 'Masa aktif link Early Access ini sudah habis.');
  end if;

  v_uses := coalesce((found_link->>'uses')::integer, 0);
  v_max := nullif(trim(coalesce(found_link->>'maxUses', '')), '')::integer;
  if v_max is not null and v_max > 0 and v_uses >= v_max then
    return jsonb_build_object('ok', false, 'reason', 'Batas pemakaian link Early Access ini sudah tercapai.');
  end if;

  found_link := jsonb_set(found_link, '{uses}', to_jsonb(v_uses + 1), true);
  found_link := jsonb_set(found_link, '{lastUsedAt}', to_jsonb(now_utc), true);
  updated_links := jsonb_set(cfg.links, array[found_idx::text], found_link, false);

  update public.early_access_config
  set links = updated_links, updated_at = now_utc
  where id = 'default';

  return jsonb_build_object(
    'ok', true,
    'code', coalesce(found_link->>'code', clean_code),
    'label', coalesce(found_link->>'label', clean_code),
    'granted_at', now_utc
  );
end;
$$;

create or replace function public.check_early_access_grant(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  clean_code text := upper(trim(coalesce(p_code, '')));
  cfg record;
  elem jsonb;
  v_active boolean;
  v_exp text;
  now_utc timestamptz := timezone('utc'::text, now());
begin
  if clean_code = 'COZEL-BKV4A2' then
    return jsonb_build_object('allowed', false);
  end if;

  select gate_enabled, links into cfg
  from public.early_access_config
  where id = 'default'
  limit 1;

  if not found or not cfg.gate_enabled then
    return jsonb_build_object('allowed', true);
  end if;

  if clean_code = '' or jsonb_typeof(cfg.links) <> 'array' then
    return jsonb_build_object('allowed', false);
  end if;

  for elem in select value from jsonb_array_elements(cfg.links) loop
    if upper(coalesce(elem->>'code', '')) = clean_code then
      v_active := coalesce((elem->>'active')::boolean, false);
      v_exp := nullif(trim(coalesce(elem->>'expiresAt', '')), '');
      if v_active and (v_exp is null or (v_exp::timestamptz) > now_utc) then
        return jsonb_build_object('allowed', true);
      end if;
      return jsonb_build_object('allowed', false);
    end if;
  end loop;

  return jsonb_build_object('allowed', false);
end;
$$;

grant execute on function public.verify_early_access_code(text) to anon, authenticated;
grant execute on function public.check_early_access_grant(text) to anon, authenticated;

notify pgrst, 'reload schema';
