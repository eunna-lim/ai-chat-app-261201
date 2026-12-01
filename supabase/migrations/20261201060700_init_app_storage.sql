create table public.chat_sessions (
  id uuid primary key,
  title text not null,
  updated_at timestamptz not null,
  constraint chat_sessions_title_length check (char_length(title) between 1 and 80)
);

create table public.chat_messages (
  id uuid primary key,
  session_id uuid not null references public.chat_sessions (id) on delete cascade,
  position integer not null,
  role text not null,
  content text not null,
  constraint chat_messages_position_range check (position >= 0 and position < 200),
  constraint chat_messages_role_check check (role in ('user', 'assistant')),
  constraint chat_messages_content_length check (char_length(content) <= 100000),
  constraint chat_messages_session_position_key unique (session_id, position)
);

create table public.chat_tool_uses (
  message_id uuid not null references public.chat_messages (id) on delete cascade,
  position smallint not null,
  tool_id text not null,
  server_name text not null,
  tool_name text not null,
  arguments text not null default '',
  status text not null,
  preview text not null default '',
  primary key (message_id, position),
  constraint chat_tool_uses_position_range check (position >= 0 and position < 12),
  constraint chat_tool_uses_tool_id_length check (char_length(tool_id) between 1 and 80),
  constraint chat_tool_uses_status_check check (status in ('done', 'error'))
);

create table public.mcp_servers (
  id uuid primary key,
  name text not null,
  transport text not null,
  url text not null default '',
  command text not null default '',
  args text[] not null default '{}',
  cwd text not null default '',
  header_keys text[] not null default '{}',
  updated_at timestamptz not null,
  constraint mcp_servers_name_length check (char_length(name) between 1 and 80),
  constraint mcp_servers_transport_check check (transport in ('http', 'stdio'))
);

create table public.mcp_connections (
  server_id uuid primary key references public.mcp_servers (id) on delete cascade
);

create table public.app_state (
  id text primary key default 'default',
  active_session_id uuid references public.chat_sessions (id) on delete set null,
  selected_mcp_server_id uuid references public.mcp_servers (id) on delete set null,
  constraint app_state_singleton check (id = 'default')
);

create index app_state_active_session_id_idx on public.app_state (active_session_id);
create index app_state_selected_mcp_server_id_idx on public.app_state (selected_mcp_server_id);

insert into public.app_state (id) values ('default');

alter table public.chat_sessions enable row level security;
alter table public.chat_messages enable row level security;
alter table public.chat_tool_uses enable row level security;
alter table public.mcp_servers enable row level security;
alter table public.mcp_connections enable row level security;
alter table public.app_state enable row level security;

create policy chat_sessions_anon_all on public.chat_sessions
  for all to anon
  using (true)
  with check (true);

create policy chat_messages_anon_all on public.chat_messages
  for all to anon
  using (true)
  with check (true);

create policy chat_tool_uses_anon_all on public.chat_tool_uses
  for all to anon
  using (true)
  with check (true);

create policy mcp_servers_anon_all on public.mcp_servers
  for all to anon
  using (true)
  with check (true);

create policy mcp_connections_anon_all on public.mcp_connections
  for all to anon
  using (true)
  with check (true);

create policy app_state_anon_all on public.app_state
  for all to anon
  using (true)
  with check (true);

grant select, insert, update, delete on public.chat_sessions to anon;
grant select, insert, update, delete on public.chat_messages to anon;
grant select, insert, update, delete on public.chat_tool_uses to anon;
grant select, insert, update, delete on public.mcp_servers to anon;
grant select, insert, update, delete on public.mcp_connections to anon;
grant select, insert, update, delete on public.app_state to anon;

create or replace function public.save_chat_store(active_id uuid, sessions jsonb)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  session_count integer;
  session_ids uuid[];
  message_count integer;
  session_row jsonb;
  message_row jsonb;
begin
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

  insert into public.chat_sessions (id, title, updated_at)
  select
    (item->>'id')::uuid,
    item->>'title',
    to_timestamp(((item->>'updatedAt')::numeric) / 1000.0)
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

  insert into public.app_state (id, active_session_id)
  values ('default', active_id)
  on conflict (id) do update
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
  server_count integer;
  server_ids uuid[];
begin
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
    updated_at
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
    to_timestamp(((item->>'updatedAt')::numeric) / 1000.0)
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

revoke all on function public.save_chat_store(uuid, jsonb) from public;
revoke all on function public.save_mcp_servers(jsonb) from public;
grant execute on function public.save_chat_store(uuid, jsonb) to anon;
grant execute on function public.save_mcp_servers(jsonb) to anon;
