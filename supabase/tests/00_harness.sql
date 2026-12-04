-- Test yardımcıları. Her test dosyası kendi verisini kurar; bütün dosya tek işlemde çalışır ve geri alınır.
create schema if not exists t;
grant usage on schema t to anon, authenticated;

create or replace function t.as_user(p uuid) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claim.sub', p::text, true);
end $$;

create or replace function t.as_anon() returns void language plpgsql as $$
begin
  perform set_config('role', 'anon', true);
  perform set_config('request.jwt.claim.sub', '', true);
end $$;

create or replace function t.ok(p_cond boolean, p_msg text) returns void language plpgsql as $$
begin
  if p_cond is distinct from true then raise exception 'BAŞARISIZ: %', p_msg; end if;
  raise notice 'ok - %', p_msg;
end $$;

-- p_sql çalıştırılır ve hata vermesi beklenir; p_like verilirse hata mesajı onu içermelidir
create or replace function t.throws(p_sql text, p_msg text, p_like text default null) returns void language plpgsql as $$
begin
  begin
    execute p_sql;
  exception when others then
    if p_like is not null and position(p_like in sqlerrm) = 0 then
      raise exception 'BAŞARISIZ: % (beklenmeyen hata: %)', p_msg, sqlerrm;
    end if;
    raise notice 'ok - % [%]', p_msg, sqlerrm;
    return;
  end;
  raise exception 'BAŞARISIZ: % (hata bekleniyordu)', p_msg;
end $$;

create or replace function t.next_monday() returns date language sql stable as $$
  select app.today() + (8 - extract(isodow from app.today())::int);
$$;

grant execute on all functions in schema t to anon, authenticated;
