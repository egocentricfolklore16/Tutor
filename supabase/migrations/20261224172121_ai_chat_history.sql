create table if not exists public.ai_conversations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  session_id bigint,
  title text not null default 'New chat',
  archived boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  last_message_at timestamptz not null default now()
);

create table if not exists public.ai_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.ai_conversations(id) on delete cascade,
  role text not null check (role in ('user', 'assistant')),
  content text not null,
  actions jsonb not null default '[]'::jsonb,
  is_event boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_ai_conversations_user_recent
  on public.ai_conversations (user_id, archived, last_message_at desc);

create index if not exists idx_ai_messages_conversation_recent
  on public.ai_messages (conversation_id, created_at desc);

alter table public.ai_conversations enable row level security;
alter table public.ai_messages enable row level security;

drop policy if exists "Users manage their AI conversations" on public.ai_conversations;
create policy "Users manage their AI conversations"
  on public.ai_conversations for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users manage messages in their AI conversations" on public.ai_messages;
create policy "Users manage messages in their AI conversations"
  on public.ai_messages for all
  using (
    exists (
      select 1
      from public.ai_conversations
      where ai_conversations.id = ai_messages.conversation_id
        and ai_conversations.user_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1
      from public.ai_conversations
      where ai_conversations.id = ai_messages.conversation_id
        and ai_conversations.user_id = auth.uid()
    )
  );
