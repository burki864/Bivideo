-- ============================================================================
-- BIVIDEO - Tam Supabase PostgreSQL Şeması, RLS Politikaları, Triggerlar & Depolama
-- Bu dosyayı Supabase Dashboard > SQL Editor bölümünde tek seferde çalıştırın.
-- ============================================================================

create extension if not exists "pgcrypto";

-- ----------------------------------------------------------------------------
-- 1. TABLOLAR
-- ----------------------------------------------------------------------------

-- Kullanıcı Profilleri (auth.users ile 1-e-1 bağlı)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text not null unique,
  full_name text not null default '',
  bio text not null default '',
  avatar_url text,
  is_online boolean not null default false,
  last_seen timestamptz not null default now(),
  theme_preference text not null default 'dark' check (theme_preference in ('dark', 'light')),
  followers_count integer not null default 0,
  following_count integer not null default 0,
  posts_count integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint username_format check (username ~ '^[a-z0-9_.]{3,30}$')
);

create unique index if not exists idx_profiles_username_lower
  on public.profiles (lower(username));

-- Gönderiler (Fotoğraf ve Video / Reels)
create table if not exists public.posts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  media_url text not null,
  media_type text not null check (media_type in ('image', 'video')),
  aspect_ratio text not null default '4:5' check (aspect_ratio in ('1:1', '4:5', '16:9', '9:16')),
  caption text not null default '',
  location text,
  likes_count integer not null default 0,
  comments_count integer not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists idx_posts_user_id on public.posts(user_id);
create index if not exists idx_posts_created_at on public.posts(created_at desc);

-- Beğeniler
create table if not exists public.likes (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (post_id, user_id)
);

create index if not exists idx_likes_post_id on public.likes(post_id);
create index if not exists idx_likes_user_id on public.likes(user_id);

-- Yorumlar (İç içe yanıt destekli: parent_id)
create table if not exists public.comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  parent_id uuid references public.comments(id) on delete cascade,
  content text not null check (char_length(trim(content)) > 0 and char_length(content) <= 1000),
  created_at timestamptz not null default now()
);

create index if not exists idx_comments_post_id on public.comments(post_id, created_at asc);

-- Kaydedilen Gönderiler
create table if not exists public.saved_posts (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (post_id, user_id)
);

create index if not exists idx_saved_posts_user_id on public.saved_posts(user_id, created_at desc);

-- Takip İlişkileri
create table if not exists public.follows (
  id uuid primary key default gen_random_uuid(),
  follower_id uuid not null references public.profiles(id) on delete cascade,
  following_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (follower_id, following_id),
  check (follower_id <> following_id)
);

create index if not exists idx_follows_follower on public.follows(follower_id);
create index if not exists idx_follows_following on public.follows(following_id);

-- Hikayeler (24 saatlik)
create table if not exists public.stories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  media_url text not null,
  media_type text not null check (media_type in ('image', 'video')),
  caption text default '',
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '24 hours')
);

create index if not exists idx_stories_expires_at on public.stories(expires_at desc);

-- Hikaye Görüntülemeleri
create table if not exists public.story_views (
  id uuid primary key default gen_random_uuid(),
  story_id uuid not null references public.stories(id) on delete cascade,
  viewer_id uuid not null references public.profiles(id) on delete cascade,
  viewed_at timestamptz not null default now(),
  unique (story_id, viewer_id)
);

-- Birebir Sohbet Odaları
create table if not exists public.conversations (
  id uuid primary key default gen_random_uuid(),
  user_one_id uuid not null references public.profiles(id) on delete cascade,
  user_two_id uuid not null references public.profiles(id) on delete cascade,
  last_message_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  check (user_one_id < user_two_id),
  unique (user_one_id, user_two_id)
);

create index if not exists idx_conversations_users on public.conversations(user_one_id, user_two_id);

-- Gerçek Zamanlı Direkt Mesajlar
create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  sender_id uuid not null references public.profiles(id) on delete cascade,
  receiver_id uuid not null references public.profiles(id) on delete cascade,
  content text not null check (char_length(trim(content)) > 0 and char_length(content) <= 2000),
  is_read boolean not null default false,
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_messages_conversation_created
  on public.messages(conversation_id, created_at asc);
create index if not exists idx_messages_receiver_unread
  on public.messages(receiver_id, is_read);

-- Bildirimler
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_id uuid not null references public.profiles(id) on delete cascade,
  actor_id uuid not null references public.profiles(id) on delete cascade,
  type text not null check (type in ('like', 'comment', 'follow')),
  post_id uuid references public.posts(id) on delete cascade,
  comment_id uuid references public.comments(id) on delete cascade,
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_notifications_recipient
  on public.notifications(recipient_id, created_at desc);

-- ----------------------------------------------------------------------------
-- 2. FONKSİYONLAR & TRİGGERLAR
-- ----------------------------------------------------------------------------

-- Gerçek zamanlı benzersiz kullanıcı adı kontrolü (anon + authenticated erişebilir)
create or replace function public.check_username_available(
  requested_username text,
  exclude_user_id uuid default null
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  cleaned text := lower(trim(coalesce(requested_username, '')));
begin
  if cleaned !~ '^[a-z0-9_.]{3,30}$' then
    return false;
  end if;

  return not exists (
    select 1
    from public.profiles
    where lower(username) = cleaned
      and (exclude_user_id is null or id <> exclude_user_id)
  );
end;
$$;

grant execute on function public.check_username_available(text, uuid) to anon, authenticated;

-- Yeni kullanıcı kaydında otomatik profil oluşturma
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  base_username text;
  candidate_username text;
begin
  base_username := lower(regexp_replace(coalesce(new.raw_user_meta_data->>'username', split_part(new.email, '@', 1)), '[^a-z0-9_.]', '', 'g'));
  if char_length(base_username) < 3 then
    base_username := 'kullanici_' || substr(replace(new.id::text, '-', ''), 1, 6);
  end if;
  candidate_username := left(base_username, 30);

  if exists (select 1 from public.profiles where lower(username) = lower(candidate_username)) then
    candidate_username := left(base_username, 23) || '_' || substr(replace(new.id::text, '-', ''), 1, 6);
  end if;

  insert into public.profiles (id, username, full_name, avatar_url)
  values (
    new.id,
    candidate_username,
    coalesce(new.raw_user_meta_data->>'full_name', ''),
    new.raw_user_meta_data->>'avatar_url'
  )
  on conflict (id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- updated_at otomatik güncelleme
create or replace function public.touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute function public.touch_updated_at();

-- Gönderi sayısı güncelleme
create or replace function public.handle_post_count_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if (tg_op = 'INSERT') then
    update public.profiles set posts_count = posts_count + 1 where id = new.user_id;
    return new;
  elsif (tg_op = 'DELETE') then
    update public.profiles set posts_count = greatest(0, posts_count - 1) where id = old.user_id;
    return old;
  end if;
  return null;
end;
$$;

drop trigger if exists trg_posts_count on public.posts;
create trigger trg_posts_count
  after insert or delete on public.posts
  for each row execute function public.handle_post_count_change();

-- Beğeni sayacı + Bildirim
create or replace function public.handle_like_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  post_owner uuid;
begin
  if (tg_op = 'INSERT') then
    update public.posts set likes_count = likes_count + 1 where id = new.post_id
      returning user_id into post_owner;

    if post_owner is not null and post_owner <> new.user_id then
      insert into public.notifications (recipient_id, actor_id, type, post_id)
      values (post_owner, new.user_id, 'like', new.post_id);
    end if;
    return new;
  elsif (tg_op = 'DELETE') then
    update public.posts set likes_count = greatest(0, likes_count - 1) where id = old.post_id;
    return old;
  end if;
  return null;
end;
$$;

drop trigger if exists trg_likes_change on public.likes;
create trigger trg_likes_change
  after insert or delete on public.likes
  for each row execute function public.handle_like_change();

-- Yorum sayacı + Bildirim
create or replace function public.handle_comment_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  post_owner uuid;
begin
  if (tg_op = 'INSERT') then
    update public.posts set comments_count = comments_count + 1 where id = new.post_id
      returning user_id into post_owner;

    if post_owner is not null and post_owner <> new.user_id then
      insert into public.notifications (recipient_id, actor_id, type, post_id, comment_id)
      values (post_owner, new.user_id, 'comment', new.post_id, new.id);
    end if;
    return new;
  elsif (tg_op = 'DELETE') then
    update public.posts set comments_count = greatest(0, comments_count - 1) where id = old.post_id;
    return old;
  end if;
  return null;
end;
$$;

drop trigger if exists trg_comments_change on public.comments;
create trigger trg_comments_change
  after insert or delete on public.comments
  for each row execute function public.handle_comment_change();

-- Takip sayacı + Bildirim
create or replace function public.handle_follow_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if (tg_op = 'INSERT') then
    update public.profiles set following_count = following_count + 1 where id = new.follower_id;
    update public.profiles set followers_count = followers_count + 1 where id = new.following_id;

    insert into public.notifications (recipient_id, actor_id, type)
    values (new.following_id, new.follower_id, 'follow');
    return new;
  elsif (tg_op = 'DELETE') then
    update public.profiles set following_count = greatest(0, following_count - 1) where id = old.follower_id;
    update public.profiles set followers_count = greatest(0, followers_count - 1) where id = old.following_id;
    return old;
  end if;
  return null;
end;
$$;

drop trigger if exists trg_follows_change on public.follows;
create trigger trg_follows_change
  after insert or delete on public.follows
  for each row execute function public.handle_follow_change();

-- Mesaj gönderildiğinde konuşma zamanını güncelleme
create or replace function public.handle_new_message()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.conversations
  set last_message_at = new.created_at
  where id = new.conversation_id;
  return new;
end;
$$;

drop trigger if exists trg_messages_touch_conversation on public.messages;
create trigger trg_messages_touch_conversation
  after insert on public.messages
  for each row execute function public.handle_new_message();

-- ----------------------------------------------------------------------------
-- 3. ROW LEVEL SECURITY (RLS) POLİTİKALARI
-- ----------------------------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.posts enable row level security;
alter table public.likes enable row level security;
alter table public.comments enable row level security;
alter table public.saved_posts enable row level security;
alter table public.follows enable row level security;
alter table public.stories enable row level security;
alter table public.story_views enable row level security;
alter table public.conversations enable row level security;
alter table public.messages enable row level security;
alter table public.notifications enable row level security;

-- Profiles
drop policy if exists "Profiller herkese açık okunabilir" on public.profiles;
create policy "Profiller herkese açık okunabilir"
  on public.profiles for select using (true);

drop policy if exists "Kullanıcı kendi profilini ekleyebilir" on public.profiles;
create policy "Kullanıcı kendi profilini ekleyebilir"
  on public.profiles for insert with check (auth.uid() = id);

drop policy if exists "Kullanıcı kendi profilini güncelleyebilir" on public.profiles;
create policy "Kullanıcı kendi profilini güncelleyebilir"
  on public.profiles for update using (auth.uid() = id);

-- Posts
drop policy if exists "Gönderiler herkese açık okunabilir" on public.posts;
create policy "Gönderiler herkese açık okunabilir"
  on public.posts for select using (true);

drop policy if exists "Giriş yapmış kullanıcı gönderi paylaşabilir" on public.posts;
create policy "Giriş yapmış kullanıcı gönderi paylaşabilir"
  on public.posts for insert with check (auth.uid() = user_id);

drop policy if exists "Kullanıcı kendi gönderisini silebilir" on public.posts;
create policy "Kullanıcı kendi gönderisini silebilir"
  on public.posts for delete using (auth.uid() = user_id);

-- Likes
drop policy if exists "Beğeniler okunabilir" on public.likes;
create policy "Beğeniler okunabilir"
  on public.likes for select using (true);

drop policy if exists "Kullanıcı beğeni ekleyebilir" on public.likes;
create policy "Kullanıcı beğeni ekleyebilir"
  on public.likes for insert with check (auth.uid() = user_id);

drop policy if exists "Kullanıcı kendi beğenisini kaldırabilir" on public.likes;
create policy "Kullanıcı kendi beğenisini kaldırabilir"
  on public.likes for delete using (auth.uid() = user_id);

-- Comments
drop policy if exists "Yorumlar okunabilir" on public.comments;
create policy "Yorumlar okunabilir"
  on public.comments for select using (true);

drop policy if exists "Kullanıcı yorum yapabilir" on public.comments;
create policy "Kullanıcı yorum yapabilir"
  on public.comments for insert with check (auth.uid() = user_id);

drop policy if exists "Kullanıcı kendi yorumunu silebilir" on public.comments;
create policy "Kullanıcı kendi yorumunu silebilir"
  on public.comments for delete using (auth.uid() = user_id);

-- Saved Posts
drop policy if exists "Kullanıcı sadece kendi kaydettiklerini görür" on public.saved_posts;
create policy "Kullanıcı sadece kendi kaydettiklerini görür"
  on public.saved_posts for select using (auth.uid() = user_id);

drop policy if exists "Kullanıcı gönderi kaydedebilir" on public.saved_posts;
create policy "Kullanıcı gönderi kaydedebilir"
  on public.saved_posts for insert with check (auth.uid() = user_id);

drop policy if exists "Kullanıcı kaydı kaldırabilir" on public.saved_posts;
create policy "Kullanıcı kaydı kaldırabilir"
  on public.saved_posts for delete using (auth.uid() = user_id);

-- Follows
drop policy if exists "Takip ilişkileri okunabilir" on public.follows;
create policy "Takip ilişkileri okunabilir"
  on public.follows for select using (true);

drop policy if exists "Kullanıcı takip edebilir" on public.follows;
create policy "Kullanıcı takip edebilir"
  on public.follows for insert with check (auth.uid() = follower_id);

drop policy if exists "Kullanıcı takibi bırakabilir" on public.follows;
create policy "Kullanıcı takibi bırakabilir"
  on public.follows for delete using (auth.uid() = follower_id);

-- Stories
drop policy if exists "Aktif hikayeler okunabilir" on public.stories;
create policy "Aktif hikayeler okunabilir"
  on public.stories for select using (expires_at > now());

drop policy if exists "Kullanıcı hikaye paylaşabilir" on public.stories;
create policy "Kullanıcı hikaye paylaşabilir"
  on public.stories for insert with check (auth.uid() = user_id);

drop policy if exists "Kullanıcı kendi hikayesini silebilir" on public.stories;
create policy "Kullanıcı kendi hikayesini silebilir"
  on public.stories for delete using (auth.uid() = user_id);

-- Story Views
drop policy if exists "Hikaye görüntülemeleri okunabilir" on public.story_views;
create policy "Hikaye görüntülemeleri okunabilir"
  on public.story_views for select using (auth.uid() = viewer_id);

drop policy if exists "Kullanıcı hikaye görüntüleme kaydı ekleyebilir" on public.story_views;
create policy "Kullanıcı hikaye görüntüleme kaydı ekleyebilir"
  on public.story_views for insert with check (auth.uid() = viewer_id);

-- Conversations
drop policy if exists "Katılımcılar sohbetleri görebilir" on public.conversations;
create policy "Katılımcılar sohbetleri görebilir"
  on public.conversations for select
  using (auth.uid() = user_one_id or auth.uid() = user_two_id);

drop policy if exists "Katılımcılar sohbet başlatabilir" on public.conversations;
create policy "Katılımcılar sohbet başlatabilir"
  on public.conversations for insert
  with check (auth.uid() = user_one_id or auth.uid() = user_two_id);

-- Messages
drop policy if exists "Katılımcılar mesajları görebilir" on public.messages;
create policy "Katılımcılar mesajları görebilir"
  on public.messages for select
  using (auth.uid() = sender_id or auth.uid() = receiver_id);

drop policy if exists "Gönderen mesaj atabilir" on public.messages;
create policy "Gönderen mesaj atabilir"
  on public.messages for insert
  with check (
    auth.uid() = sender_id
    and exists (
      select 1 from public.conversations c
      where c.id = conversation_id
        and (c.user_one_id = auth.uid() or c.user_two_id = auth.uid())
    )
  );

drop policy if exists "Alıcı okundu bilgisini güncelleyebilir" on public.messages;
create policy "Alıcı okundu bilgisini güncelleyebilir"
  on public.messages for update
  using (auth.uid() = receiver_id);

-- Notifications
drop policy if exists "Kullanıcı kendi bildirimlerini görebilir" on public.notifications;
create policy "Kullanıcı kendi bildirimlerini görebilir"
  on public.notifications for select using (auth.uid() = recipient_id);

drop policy if exists "Kullanıcı kendi bildirimlerini okundu yapabilir" on public.notifications;
create policy "Kullanıcı kendi bildirimlerini okundu yapabilir"
  on public.notifications for update using (auth.uid() = recipient_id);

-- ----------------------------------------------------------------------------
-- 4. DEPOLAMA KOVALARI (STORAGE BUCKETS) & POLİTİKALARI
-- ----------------------------------------------------------------------------

insert into storage.buckets (id, name, public)
values
  ('avatars', 'avatars', true),
  ('posts', 'posts', true),
  ('stories', 'stories', true)
on conflict (id) do nothing;

drop policy if exists "Medya dosyaları herkese açık okunabilir" on storage.objects;
create policy "Medya dosyaları herkese açık okunabilir"
  on storage.objects for select
  using (bucket_id in ('avatars', 'posts', 'stories'));

drop policy if exists "Kullanıcı kendi klasörüne yükleme yapabilir" on storage.objects;
create policy "Kullanıcı kendi klasörüne yükleme yapabilir"
  on storage.objects for insert
  with check (
    auth.role() = 'authenticated'
    and bucket_id in ('avatars', 'posts', 'stories')
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "Kullanıcı kendi dosyalarını güncelleyebilir" on storage.objects;
create policy "Kullanıcı kendi dosyalarını güncelleyebilir"
  on storage.objects for update
  using (
    auth.role() = 'authenticated'
    and bucket_id in ('avatars', 'posts', 'stories')
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "Kullanıcı kendi dosyalarını silebilir" on storage.objects;
create policy "Kullanıcı kendi dosyalarını silebilir"
  on storage.objects for delete
  using (
    auth.role() = 'authenticated'
    and bucket_id in ('avatars', 'posts', 'stories')
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- ----------------------------------------------------------------------------
-- 5. SUPABASE REALTIME YAYINLARI VE İZİNLER
-- ----------------------------------------------------------------------------

grant usage on schema public to anon, authenticated;
grant select on public.profiles to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;

alter publication supabase_realtime add table
  public.profiles,
  public.posts,
  public.likes,
  public.comments,
  public.follows,
  public.messages,
  public.notifications;

notify pgrst, 'reload schema';
