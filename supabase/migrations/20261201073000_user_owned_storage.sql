delete from public.chat_sessions;
delete from public.mcp_servers;

drop table public.app_state;
drop table public.mcp_connections;

alter table public.chat_sessions
  add column user_id uuid not null references auth.users (id) on delete cascade;

alter table public.mcp_servers
  add column user_id uuid not null references auth.users (id) on delete cascade;

create table public.user_state (
  user_id uuid primary key references auth.users (id) on delete cascade,
  active_session_id uuid references public.chat_sessions (id) on delete set null,
  selected_mcp_server_id uuid references public.mcp_servers (id) on delete set null
);

create table public.mcp_connections (
  user_id uuid not null references auth.users (id) on delete cascade,
  server_id uuid not null references public.mcp_servers (id) on delete cascade,
  primary key (user_id, server_id)
);

create index chat_sessions_user_id_updated_at_idx
  on public.chat_sessions (user_id, updated_at desc);

create index mcp_servers_user_id_idx
  on public.mcp_servers (user_id);

create index user_state_active_session_id_idx
  on public.user_state (active_session_id);

create index user_state_selected_mcp_server_id_idx
  on public.user_state (selected_mcp_server_id);

create index mcp_connections_server_id_idx
  on public.mcp_connections (server_id);

drop policy if exists chat_sessions_anon_all on public.chat_sessions;
drop policy if exists chat_messages_anon_all on public.chat_messages;
drop policy if exists chat_tool_uses_anon_all on public.chat_tool_uses;
drop policy if exists mcp_servers_anon_all on public.mcp_servers;

alter table public.user_state enable row level security;
alter table public.mcp_connections enable row level security;

create policy chat_sessions_owner on public.chat_sessions
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy chat_messages_owner on public.chat_messages
  for all to authenticated
  using (
    exists (
      select 1
      from public.chat_sessions
      where chat_sessions.id = chat_messages.session_id
        and chat_sessions.user_id = (select auth.uid())
    )
  )
  with check (
    exists (
      select 1
      from public.chat_sessions
      where chat_sessions.id = chat_messages.session_id
        and chat_sessions.user_id = (select auth.uid())
    )
  );

create policy chat_tool_uses_owner on public.chat_tool_uses
  for all to authenticated
  using (
    exists (
      select 1
      from public.chat_messages
      join public.chat_sessions on chat_sessions.id = chat_messages.session_id
      where chat_messages.id = chat_tool_uses.message_id
        and chat_sessions.user_id = (select auth.uid())
    )
  )
  with check (
    exists (
      select 1
      from public.chat_messages
      join public.chat_sessions on chat_sessions.id = chat_messages.session_id
      where chat_messages.id = chat_tool_uses.message_id
        and chat_sessions.user_id = (select auth.uid())
    )
  );

create policy mcp_servers_owner on public.mcp_servers
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy mcp_connections_owner on public.mcp_connections
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1
      from public.mcp_servers
      where mcp_servers.id = mcp_connections.server_id
        and mcp_servers.user_id = (select auth.uid())
    )
  );

create policy user_state_owner on public.user_state
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check (
    (select auth.uid()) = user_id
    and (
      active_session_id is null
      or exists (
        select 1
        from public.chat_sessions
        where chat_sessions.id = active_session_id
          and chat_sessions.user_id = (select auth.uid())
      )
    )
    and (
      selected_mcp_server_id is null
      or exists (
        select 1
        from public.mcp_servers
        where mcp_servers.id = selected_mcp_server_id
          and mcp_servers.user_id = (select auth.uid())
      )
    )
  );

revoke all on table public.chat_sessions from anon, authenticated;
revoke all on table public.chat_messages from anon, authenticated;
revoke all on table public.chat_tool_uses from anon, authenticated;
revoke all on table public.mcp_servers from anon, authenticated;

grant select, insert, update, delete on table public.chat_sessions to authenticated;
grant select, insert, update, delete on table public.chat_messages to authenticated;
grant select, insert, update, delete on table public.chat_tool_uses to authenticated;
grant select, insert, update, delete on table public.mcp_servers to authenticated;
grant select, insert, update, delete on table public.user_state to authenticated;
grant select, insert, update, delete on table public.mcp_connections to authenticated;

create or replace function public.save_chat_store(active_id uuid, sessions jsonb)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  owner_id uuid;
  session_count integer;
  session_ids uuid[];
  message_count integer;
  session_row jsonb;
  message_row jsonb;
begin
  owner_id := auth.uid();
  if owner_id is null then
    raise exception 'sign in required';
  end if;

  if sessions is null or jsonb_typeof(sessions) <> 'array' then
    raise exception 'sessions must be an array';
  end if;

  session_count := jsonb_array_length(sessions);
  if session_count > 20 then
    raise exception 'too many sessions';
  end if;

  session_ids := coalesce(
    array(
      select (item->>'id')::uuid
      from jsonb_array_elements(sessions) as item
    ),
    '{}'::uuid[]
  );

  if session_count <> coalesce(array_length(session_ids, 1), 0)
    or exists (
      select id
      from unnest(session_ids) as id
      group by id
      having count(*) > 1
    ) then
    raise exception 'duplicate session id';
  end if;

  if session_count = 0 then
    if active_id is not null then
      raise exception 'active session is missing';
    end if;
  elsif active_id is null or not active_id = any (session_ids) then
    raise exception 'active session is missing';
  end if;

  for session_row in
    select item
    from jsonb_array_elements(sessions) as item
  loop
    if jsonb_typeof(session_row->'messages') <> 'array' then
      raise exception 'messages must be an array';
    end if;
    message_count := jsonb_array_length(session_row->'messages');
    if message_count > 200 then
      raise exception 'too many messages';
    end if;
    for message_row in
      select item
      from jsonb_array_elements(session_row->'messages') as item
    loop
      if jsonb_typeof(message_row->'tools') = 'array'
        and jsonb_array_length(message_row->'tools') > 12 then
        raise exception 'too many tools';
      end if;
    end loop;
  end loop;

  delete from public.chat_sessions
  where id <> all (session_ids);

  insert into public.chat_sessions (id, title, updated_at, user_id)
  select
    (item->>'id')::uuid,
    item->>'title',
    to_timestamp(((item->>'updatedAt')::numeric) / 1000.0),
    owner_id
  from jsonb_array_elements(sessions) as item
  on conflict (id) do update
  set title = excluded.title,
      updated_at = excluded.updated_at;

  delete from public.chat_messages
  where session_id = any (session_ids);

  insert into public.chat_messages (id, session_id, position, role, content)
  select
    (message.value->>'id')::uuid,
    (item->>'id')::uuid,
    (message.ordinality - 1)::integer,
    message.value->>'role',
    coalesce(message.value->>'content', '')
  from jsonb_array_elements(sessions) as item
  cross join lateral jsonb_array_elements(item->'messages') with ordinality as message(value, ordinality);

  insert into public.chat_tool_uses (
    message_id,
    position,
    tool_id,
    server_name,
    tool_name,
    arguments,
    status,
    preview
  )
  select
    (message.value->>'id')::uuid,
    (tool.ordinality - 1)::smallint,
    tool.value->>'id',
    coalesce(nullif(btrim(tool.value->>'server'), ''), 'MCP'),
    tool.value->>'name',
    coalesce(tool.value->>'arguments', ''),
    tool.value->>'status',
    coalesce(tool.value->>'preview', '')
  from jsonb_array_elements(sessions) as item
  cross join lateral jsonb_array_elements(item->'messages') with ordinality as message(value, ordinality)
  cross join lateral jsonb_array_elements(
    case
      when jsonb_typeof(message.value->'tools') = 'array' then message.value->'tools'
      else '[]'::jsonb
    end
  ) with ordinality as tool(value, ordinality);

  insert into public.user_state (user_id, active_session_id)
  values (owner_id, active_id)
  on conflict (user_id) do update
  set active_session_id = excluded.active_session_id;
end;
$$;

create or replace function public.save_mcp_servers(servers jsonb)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  owner_id uuid;
  server_count integer;
  server_ids uuid[];
begin
  owner_id := auth.uid();
  if owner_id is null then
    raise exception 'sign in required';
  end if;

  if servers is null or jsonb_typeof(servers) <> 'array' then
    raise exception 'servers must be an array';
  end if;

  server_count := jsonb_array_length(servers);
  if server_count > 30 then
    raise exception 'too many servers';
  end if;

  server_ids := coalesce(
    array(
      select (item->>'id')::uuid
      from jsonb_array_elements(servers) as item
    ),
    '{}'::uuid[]
  );

  if server_count <> coalesce(array_length(server_ids, 1), 0)
    or exists (
      select id
      from unnest(server_ids) as id
      group by id
      having count(*) > 1
    ) then
    raise exception 'duplicate server id';
  end if;

  delete from public.mcp_servers
  where id <> all (server_ids);

  insert into public.mcp_servers (
    id,
    name,
    transport,
    url,
    command,
    args,
    cwd,
    header_keys,
    updated_at,
    user_id
  )
  select
    (item->>'id')::uuid,
    item->>'name',
    item->>'transport',
    coalesce(item->>'url', ''),
    coalesce(item->>'command', ''),
    (
      select coalesce(array_agg(arg.value order by arg.ordinality), '{}'::text[])
      from jsonb_array_elements_text(
        case
          when jsonb_typeof(item->'args') = 'array' then item->'args'
          else '[]'::jsonb
        end
      ) with ordinality as arg(value, ordinality)
    ),
    coalesce(item->>'cwd', ''),
    (
      select coalesce(array_agg(header_key.value order by header_key.ordinality), '{}'::text[])
      from jsonb_array_elements_text(
        case
          when jsonb_typeof(item->'headerKeys') = 'array' then item->'headerKeys'
          else '[]'::jsonb
        end
      ) with ordinality as header_key(value, ordinality)
    ),
    to_timestamp(((item->>'updatedAt')::numeric) / 1000.0),
    owner_id
  from jsonb_array_elements(servers) as item
  on conflict (id) do update
  set name = excluded.name,
      transport = excluded.transport,
      url = excluded.url,
      command = excluded.command,
      args = excluded.args,
      cwd = excluded.cwd,
      header_keys = excluded.header_keys,
      updated_at = excluded.updated_at;
end;
$$;

revoke all on function public.save_chat_store(uuid, jsonb) from public, anon, authenticated;
revoke all on function public.save_mcp_servers(jsonb) from public, anon, authenticated;
grant execute on function public.save_chat_store(uuid, jsonb) to authenticated;
grant execute on function public.save_mcp_servers(jsonb) to authenticated;
