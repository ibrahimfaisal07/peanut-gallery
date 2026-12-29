begin;

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text not null unique check (username ~ '^[a-z0-9_]{3,20}$'),
  is_private boolean not null default false
);

create table public.ratings (
  user_id uuid not null references public.profiles(id) on delete cascade,
  media_type text not null check (media_type in ('movie')),
  media_id integer not null,
  score numeric(3,1) not null check (score between 1 and 10 and score * 2 = floor(score * 2)),
  elo double precision not null default 1500,
  is_private boolean not null default false,
  primary key (user_id, media_type, media_id)
);

create table public.entries (
  user_id uuid not null references public.profiles(id) on delete cascade,
  media_type text not null check (media_type in ('movie')),
  media_id integer not null,
  status text not null check (status in ('not_seen', 'later', 'seen')),
  primary key (user_id, media_type, media_id)
);

create table public.follows (
  follower_id uuid not null references public.profiles(id) on delete cascade,
  followee_id uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'requested' check (status in ('requested', 'approved')),
  primary key (follower_id, followee_id),
  check (follower_id <> followee_id)
);
create index on public.follows (followee_id);

-- Create a profile automatically for every new user
create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, username)
  values (new.id, 'user_' || substr(replace(new.id::text, '-', ''), 1, 12));
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
for each row execute function public.handle_new_user();

insert into public.profiles (id, username)
select id, 'user_' || substr(replace(id::text, '-', ''), 1, 12) from auth.users;

alter table public.profiles enable row level security;
alter table public.ratings enable row level security;
alter table public.entries enable row level security;
alter table public.follows enable row level security;

-- Table permissions (needed as well as policies)
revoke all on public.profiles, public.ratings, public.entries, public.follows from anon, authenticated;
grant select, update (username, is_private) on public.profiles to authenticated;
grant select, insert, update, delete on public.ratings, public.entries to authenticated;
grant select, insert, delete, update (status) on public.follows to authenticated;

-- Profiles: signed-in users can search usernames
create policy "read profiles" on public.profiles for select to authenticated using (true);
create policy "update own profile" on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- Ratings and entries: full control of your own
create policy "own ratings" on public.ratings for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "own entries" on public.entries for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- Approved followers can read what isn't private
create policy "friends read ratings" on public.ratings for select to authenticated using (
  not is_private
  and exists (select 1 from public.follows f where f.follower_id = (select auth.uid())
    and f.followee_id = ratings.user_id and f.status = 'approved')
  and exists (select 1 from public.profiles p where p.id = ratings.user_id and not p.is_private)
);
create policy "friends read watch later" on public.entries for select to authenticated using (
  status = 'later'
  and exists (select 1 from public.follows f where f.follower_id = (select auth.uid())
    and f.followee_id = entries.user_id and f.status = 'approved')
  and exists (select 1 from public.profiles p where p.id = entries.user_id and not p.is_private)
);

-- Follows
create policy "see my follows" on public.follows for select to authenticated
  using ((select auth.uid()) in (follower_id, followee_id));
create policy "request follow" on public.follows for insert to authenticated
  with check (follower_id = (select auth.uid()) and status = 'requested');
create policy "answer request" on public.follows for update to authenticated
  using (followee_id = (select auth.uid())) with check (followee_id = (select auth.uid()));
create policy "remove follow" on public.follows for delete to authenticated
  using ((select auth.uid()) in (follower_id, followee_id));

commit;