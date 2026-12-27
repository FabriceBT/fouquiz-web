-- Fouquiz : à exécuter dans Supabase > SQL Editor (une seule fois).
create table public.quizzes (
  id          bigint generated always as identity primary key,
  title       text not null check (length(title) between 1 and 80),
  description text not null default '',
  category    text not null default '',
  published   boolean not null default true,
  created_at  timestamptz not null default now()
);

create table public.questions (
  id          bigint generated always as identity primary key,
  quiz_id     bigint not null references public.quizzes on delete cascade,
  position    int  not null default 0,
  kind        text not null check (kind in ('qcm','vf','libre')),
  text        text not null,
  image_url   text not null default '',
  choices     jsonb not null default '[]',   -- qcm / vf
  correct     int,                           -- index (commence à 0)
  accepted    jsonb not null default '[]',   -- réponses libres acceptées
  time_limit  int  not null default 20 check (time_limit between 5 and 120),
  explanation text not null default ''
);
create index on public.questions (quiz_id, position);

create table public.attempts (
  id          uuid primary key default gen_random_uuid(),  -- jeton secret du joueur
  quiz_id     bigint not null references public.quizzes on delete cascade,
  name        text not null,
  score       int not null default 0,
  streak      int not null default 0,
  shown_id    bigint,          -- question en cours
  shown_at    timestamptz,     -- début du chrono (côté serveur)
  created_at  timestamptz not null default now(),
  finished_at timestamptz
);
create index on public.attempts (quiz_id, created_at);

create table public.answers (
  attempt_id  uuid   not null references public.attempts on delete cascade,
  question_id bigint not null references public.questions on delete cascade,
  correct     boolean not null,
  points      int not null,
  primary key (attempt_id, question_id)
);

-- Aucune table n'est lisible ni modifiable depuis le navigateur : tout passe par les fonctions ci-dessous.
alter table public.quizzes   enable row level security;
alter table public.questions enable row level security;
alter table public.attempts  enable row level security;
alter table public.answers   enable row level security;

-- « L'Océan Pacifique » -> « ocean pacifique »
create function public.normalize_answer(t text) returns text
language sql immutable set search_path = '' as $$
  select btrim(regexp_replace(
           regexp_replace(
             regexp_replace(
               translate(lower(coalesce(t,'')), 'àâäáãéèêëíìîïóòôöõúùûüçñÿÀÂÄÉÈÊËÎÏÔÖÙÛÜÇ',
                                                'aaaaaeeeeiiiiooooouuuucnyaaaeeeeiioouuuc'),
               '[^a-z0-9 ]+', ' ', 'g'),
             '\y(le|la|les|l|un|une|des|du|de|d|the)\y', ' ', 'g'),
           '\s+', ' ', 'g'));
$$;

create function public.list_quizzes()
returns table (id bigint, title text, description text, category text, questions bigint)
language sql security definer stable set search_path = '' as $$
  select q.id, q.title, q.description, q.category, count(x.id)
  from public.quizzes q join public.questions x on x.quiz_id = q.id
  where q.published
  group by q.id order by q.created_at desc, q.id desc;
$$;

create function public.start_attempt(p_quiz bigint, p_name text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_name text := left(btrim(regexp_replace(coalesce(p_name,''), '\s+', ' ', 'g')), 20);
        v_id uuid;
begin
  if v_name = '' then raise exception 'Entrez un prénom.'; end if;
  if not exists (select 1 from public.quizzes q join public.questions x on x.quiz_id = q.id
                 where q.id = p_quiz and q.published) then
    raise exception 'Quiz indisponible.';
  end if;
  insert into public.attempts (quiz_id, name) values (p_quiz, v_name) returning id into v_id;
  return v_id;
end $$;

-- Question suivante. La bonne réponse n'est jamais envoyée ici.
create function public.get_question(p_token uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a public.attempts; q public.questions; v_total int; v_done int; v_left int;
begin
  select * into a from public.attempts where id = p_token for update;
  if not found then raise exception 'Partie introuvable.'; end if;
  select count(*) into v_total from public.questions where quiz_id = a.quiz_id;

  loop
    select * into q from public.questions x
     where x.quiz_id = a.quiz_id
       and not exists (select 1 from public.answers r where r.attempt_id = a.id and r.question_id = x.id)
     order by x.position, x.id limit 1;
    exit when not found;
    -- question affichée puis abandonnée (onglet fermé) : 0 point
    exit when a.shown_id is distinct from q.id
           or clock_timestamp() <= a.shown_at + make_interval(secs => q.time_limit + 1);
    insert into public.answers values (a.id, q.id, false, 0);
    update public.attempts set streak = 0, shown_id = null where id = a.id;
    a.streak := 0; a.shown_id := null;
  end loop;

  select count(*) into v_done from public.answers where attempt_id = a.id;
  if q.id is null then
    update public.attempts set finished_at = coalesce(finished_at, now()) where id = a.id;
    return jsonb_build_object('done', true, 'score', a.score, 'quiz_id', a.quiz_id);
  end if;

  if a.shown_id is distinct from q.id then
    a.shown_at := clock_timestamp();
    update public.attempts set shown_id = q.id, shown_at = a.shown_at where id = a.id;
  end if;
  v_left := greatest(0, (extract(epoch from (a.shown_at + make_interval(secs => q.time_limit) - clock_timestamp())) * 1000)::int);

  return jsonb_build_object('done', false, 'id', q.id, 'index', v_done, 'total', v_total,
    'kind', q.kind, 'text', q.text, 'image_url', q.image_url, 'choices', q.choices,
    'time_limit', q.time_limit, 'remaining_ms', v_left, 'score', a.score, 'quiz_id', a.quiz_id);
end $$;

-- Correction et points calculés par la base : 500 à 1000 selon la rapidité + bonus de série.
create function public.submit_answer(p_token uuid, p_question bigint, p_value text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a public.attempts; q public.questions;
        v_ms numeric; v_ok boolean := false; v_pts int := 0; v_bonus int := 0; v_streak int := 0; v_text text;
begin
  select * into a from public.attempts where id = p_token for update;
  if not found then raise exception 'Partie introuvable.'; end if;
  if a.shown_id is distinct from p_question
     or exists (select 1 from public.answers where attempt_id = a.id and question_id = p_question) then
    raise exception 'Cette question n''est plus en cours.';
  end if;
  select * into q from public.questions where id = p_question;
  v_ms := extract(epoch from (clock_timestamp() - a.shown_at)) * 1000;

  if v_ms <= q.time_limit * 1000 + 800 and p_value is not null then   -- 800 ms de tolérance réseau
    if q.kind = 'libre' then
      v_ok := public.normalize_answer(p_value) <> '' and exists (
        select 1 from jsonb_array_elements_text(q.accepted) e
        where public.normalize_answer(e) = public.normalize_answer(p_value));
    else
      v_ok := p_value = q.correct::text;
    end if;
  end if;

  if v_ok then
    v_streak := a.streak + 1;
    v_pts := 500 + round(500 * greatest(0, q.time_limit * 1000 - v_ms) / (q.time_limit * 1000));
    if v_streak >= 2 then v_bonus := least(50 * (v_streak - 1), 250); end if;
  end if;
  v_pts := v_pts + v_bonus;

  insert into public.answers values (a.id, q.id, v_ok, v_pts);
  update public.attempts set score = score + v_pts, streak = v_streak, shown_id = null where id = a.id;

  v_text := case when q.kind = 'libre' then q.accepted ->> 0 else q.choices ->> q.correct end;
  return jsonb_build_object('correct', v_ok, 'points', v_pts, 'bonus', v_bonus, 'streak', v_streak,
    'score', a.score + v_pts, 'correct_index', q.correct, 'correct_text', v_text, 'explanation', q.explanation);
end $$;

-- Classement de la semaine (remis à zéro chaque lundi, heure de Paris). Les jetons ne sont jamais exposés.
create function public.leaderboard(p_quiz bigint)
returns table (rank bigint, name text, score int)
language sql security definer stable set search_path = '' as $$
  select rank() over (order by a.score desc), a.name, a.score
  from public.attempts a
  where a.quiz_id = p_quiz and a.finished_at is not null
    and a.created_at >= date_trunc('week', now() at time zone 'Europe/Paris') at time zone 'Europe/Paris'
  order by a.score desc, a.finished_at limit 50;
$$;

revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function public.list_quizzes(), public.start_attempt(bigint,text), public.get_question(uuid),
  public.submit_answer(uuid,bigint,text), public.leaderboard(bigint) to anon, authenticated;
