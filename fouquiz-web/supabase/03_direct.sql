-- Fouquiz, étape 2 : parties en direct. À exécuter après 01_schema.sql.
-- Aucun serveur ne tourne : la partie avance quand un écran demande son état (chaque seconde).
create table public.games (
  id          uuid primary key default gen_random_uuid(),
  host_key    uuid not null default gen_random_uuid(),  -- secret de l'organisateur
  code        text not null unique,
  quiz_id     bigint not null references public.quizzes on delete cascade,
  phase       text not null default 'lobby' check (phase in ('lobby','question','reveal','finished')),
  q_ids       bigint[] not null,          -- questions figées à la création
  q_index     int not null default 0,     -- 1 = première question
  started_at  timestamptz,
  reveal_at   timestamptz,
  auto        boolean not null default false,
  auto_delay  int not null default 8,
  auto_start  int not null default 30,
  first_join  timestamptz,
  created_at  timestamptz not null default now()
);

create table public.game_players (
  id      uuid primary key default gen_random_uuid(),   -- jeton secret du joueur
  game_id uuid not null references public.games on delete cascade,
  name    text not null,
  score   int not null default 0,
  streak  int not null default 0
);
create unique index on public.game_players (game_id, lower(name));

create table public.game_answers (
  player_id   uuid not null references public.game_players on delete cascade,
  question_id bigint not null references public.questions on delete cascade,
  value       text not null,
  correct     boolean not null,
  points      int not null,
  primary key (player_id, question_id)
);

alter table public.games        enable row level security;
alter table public.game_players enable row level security;
alter table public.game_answers enable row level security;

create function public.create_game(p_quiz bigint, p_auto boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_ids bigint[]; v_code text; g public.games;
begin
  select array_agg(x.id order by x.position, x.id) into v_ids
    from public.questions x join public.quizzes q on q.id = x.quiz_id
   where q.id = p_quiz and q.published;
  if v_ids is null then raise exception 'Quiz indisponible.'; end if;
  loop
    v_code := lpad(floor(random() * 1000000)::int::text, 6, '0');
    exit when not exists (select 1 from public.games where code = v_code);
  end loop;
  insert into public.games (code, quiz_id, q_ids, auto) values (v_code, p_quiz, v_ids, coalesce(p_auto, false))
  returning * into g;
  return jsonb_build_object('code', g.code, 'host_key', g.host_key);
end $$;

create function public.join_game(p_code text, p_name text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare g public.games; v_id uuid;
        v_name text := left(btrim(regexp_replace(coalesce(p_name,''), '\s+', ' ', 'g')), 20);
begin
  if v_name = '' then raise exception 'Entrez un prénom.'; end if;
  select * into g from public.games where code = btrim(p_code) for update;
  if not found then raise exception 'Code inconnu.'; end if;
  if g.phase = 'finished' then raise exception 'Cette partie est terminée.'; end if;
  if (select count(*) from public.game_players where game_id = g.id) >= 200 then
    raise exception 'La partie est complète.';
  end if;
  begin
    insert into public.game_players (game_id, name) values (g.id, v_name) returning id into v_id;
  exception when unique_violation then
    raise exception 'Ce prénom est déjà pris, ajoutez une initiale.';
  end;
  update public.games set first_join = coalesce(first_join, clock_timestamp()) where id = g.id;
  return v_id;
end $$;

-- Passage à la question suivante, ou fin de partie (interne).
create function public.game_next(p_game uuid) returns void
language sql security definer set search_path = '' as $$
  update public.games set
    phase      = case when q_index >= cardinality(q_ids) then 'finished' else 'question' end,
    q_index    = least(q_index + 1, cardinality(q_ids)),
    started_at = clock_timestamp(), reveal_at = null
  where id = p_game;
$$;

-- Fin d'une question : les points ne sont ajoutés aux scores qu'à ce moment (interne).
create function public.game_reveal(p_game uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare g public.games;
begin
  select * into g from public.games where id = p_game;
  update public.game_players p set
    score  = p.score + coalesce(a.points, 0),
    streak = case when coalesce(a.correct, false) then p.streak + 1 else 0 end
  from public.game_players p2
  left join public.game_answers a on a.player_id = p2.id and a.question_id = g.q_ids[g.q_index]
  where p.id = p2.id and p.game_id = g.id;
  update public.games set phase = 'reveal', reveal_at = clock_timestamp() where id = g.id;
end $$;

-- Fait avancer la partie si une échéance est atteinte (interne).
create function public.game_tick(p_game uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare g public.games; v_step int := 0; v_due text;
begin
  loop
    select * into g from public.games where id = p_game;
    if v_step = 1 then   -- une échéance est due : on verrouille puis on revérifie
      select * into g from public.games where id = p_game for update;
    end if;
    v_due := null;
    if g.phase = 'lobby' and g.auto and g.first_join is not null
       and clock_timestamp() >= g.first_join + make_interval(secs => g.auto_start) then
      v_due := 'next';
    elsif g.phase = 'question' and (
          clock_timestamp() >= g.started_at + make_interval(secs => (select time_limit + 1 from public.questions where id = g.q_ids[g.q_index]))
          or not exists (select 1 from public.game_players p where p.game_id = g.id and not exists (
                select 1 from public.game_answers a where a.player_id = p.id and a.question_id = g.q_ids[g.q_index]))) then
      v_due := 'reveal';
    elsif g.phase = 'reveal' and g.auto and clock_timestamp() >= g.reveal_at + make_interval(secs => g.auto_delay) then
      v_due := 'next';
    end if;
    exit when v_due is null;
    if v_step = 0 then v_step := 1; continue; end if;
    if v_due = 'next' then perform public.game_next(g.id); else perform public.game_reveal(g.id); end if;
    exit;
  end loop;
end $$;

create function public.host_action(p_code text, p_key uuid, p_action text, p_phase text default null, p_index int default null)
returns void language plpgsql security definer set search_path = '' as $$
declare g public.games;
begin
  select * into g from public.games where code = p_code and host_key = p_key for update;
  if not found then raise exception 'Partie introuvable.'; end if;
  if p_action = 'auto_on'  then update public.games set auto = true, first_join = case when phase = 'lobby' and first_join is not null then clock_timestamp() else first_join end, reveal_at = case when phase = 'reveal' then clock_timestamp() else reveal_at end where id = g.id; return; end if;
  if p_action = 'auto_off' then update public.games set auto = false where id = g.id; return; end if;
  -- un double clic, ou un écran en retard, ne doit pas sauter une question
  if p_phase is distinct from g.phase or p_index is distinct from g.q_index then return; end if;
  if p_action = 'next' and g.phase in ('lobby','reveal') then
    if not exists (select 1 from public.game_players where game_id = g.id) then
      raise exception 'Attendez au moins un joueur.';
    end if;
    perform public.game_next(g.id);
  elsif p_action = 'skip' and g.phase = 'question' then
    perform public.game_reveal(g.id);
  end if;
end $$;

create function public.live_answer(p_token uuid, p_question bigint, p_value text) returns void
language plpgsql security definer set search_path = '' as $$
declare p public.game_players; g public.games; q public.questions;
        v_ms numeric; v_ok boolean; v_pts int := 0;
begin
  select * into p from public.game_players where id = p_token;
  if not found then raise exception 'Joueur inconnu.'; end if;
  select * into g from public.games where id = p.game_id for share;
  if g.phase <> 'question' or g.q_ids[g.q_index] <> p_question then
    raise exception 'Cette question n''est plus en cours.';
  end if;
  select * into q from public.questions where id = p_question;
  v_ms := extract(epoch from (clock_timestamp() - g.started_at)) * 1000;
  if v_ms > q.time_limit * 1000 + 800 or coalesce(btrim(p_value), '') = '' then return; end if;
  if q.kind = 'libre' then
    v_ok := public.normalize_answer(p_value) <> '' and exists (
      select 1 from jsonb_array_elements_text(q.accepted) e
      where public.normalize_answer(e) = public.normalize_answer(p_value));
  else
    v_ok := p_value = q.correct::text;
  end if;
  if v_ok then
    v_pts := 500 + round(500 * greatest(0, q.time_limit * 1000 - v_ms) / (q.time_limit * 1000));
    if p.streak >= 1 then v_pts := v_pts + least(50 * p.streak, 250); end if;
  end if;
  insert into public.game_answers values (p.id, q.id, left(p_value, 100), v_ok, v_pts) on conflict do nothing;
end $$;

-- État complet de la partie pour un écran (joueur : p_token ; organisateur : p_key).
create function public.game_state(p_code text, p_token uuid default null, p_key uuid default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare g public.games; q public.questions; p public.game_players; a public.game_answers;
        v_host boolean; r jsonb; v_end timestamptz;
begin
  select * into g from public.games where code = btrim(p_code);
  if not found then raise exception 'Code inconnu.'; end if;
  perform public.game_tick(g.id);
  select * into g from public.games where id = g.id;
  v_host := p_key is not null and p_key = g.host_key;
  if p_token is not null then select * into p from public.game_players where id = p_token and game_id = g.id; end if;

  r := jsonb_build_object('phase', g.phase, 'index', g.q_index, 'total', cardinality(g.q_ids), 'auto', g.auto,
    'host', v_host, 'title', (select title from public.quizzes where id = g.quiz_id),
    'player_count', (select count(*) from public.game_players where game_id = g.id),
    'me', case when p.id is null then null else jsonb_build_object('name', p.name, 'score', p.score) end);

  if g.phase = 'lobby' then
    r := r || jsonb_build_object('players',
      (select coalesce(jsonb_agg(name order by name), '[]') from public.game_players where game_id = g.id));
    if g.auto and g.first_join is not null then v_end := g.first_join + make_interval(secs => g.auto_start); end if;
  elsif g.phase in ('question','reveal') then
    select * into q from public.questions where id = g.q_ids[g.q_index];
    if p.id is not null then select * into a from public.game_answers where player_id = p.id and question_id = q.id; end if;
    r := r || jsonb_build_object('answered',
        (select count(*) from public.game_answers x join public.game_players y on y.id = x.player_id
          where y.game_id = g.id and x.question_id = q.id),
      'my_value', a.value,
      'question', jsonb_build_object('id', q.id, 'kind', q.kind, 'text', q.text, 'image_url', q.image_url,
                                     'choices', q.choices, 'time_limit', q.time_limit));
    if g.phase = 'question' then
      v_end := g.started_at + make_interval(secs => q.time_limit);
    else
      r := r || jsonb_build_object('correct_index', q.correct,
        'correct_text', case when q.kind = 'libre' then q.accepted ->> 0 else q.choices ->> q.correct end,
        'explanation', q.explanation,
        'my_result', case when p.id is null then null else jsonb_build_object('correct', coalesce(a.correct, false), 'points', coalesce(a.points, 0)) end);
      if g.auto then v_end := g.reveal_at + make_interval(secs => g.auto_delay); end if;
    end if;
  end if;

  if g.phase in ('reveal','finished') then
    r := r || jsonb_build_object('ranking', (
      select coalesce(jsonb_agg(jsonb_build_object('rank', t.rk, 'name', t.name, 'score', t.score) order by t.rk, t.name), '[]')
      from (select rank() over (order by score desc) rk, name, score from public.game_players where game_id = g.id) t));
  end if;
  if v_end is not null then
    r := r || jsonb_build_object('remaining_ms', greatest(0, (extract(epoch from (v_end - clock_timestamp())) * 1000)::int));
  end if;
  return r;
end $$;

revoke execute on function public.game_next(uuid), public.game_reveal(uuid), public.game_tick(uuid) from public, anon, authenticated;
revoke execute on function public.create_game(bigint,boolean), public.join_game(text,text), public.host_action(text,uuid,text,text,int),
  public.live_answer(uuid,bigint,text), public.game_state(text,uuid,uuid) from public;
grant execute on function public.create_game(bigint,boolean), public.join_game(text,text), public.host_action(text,uuid,text,text,int),
  public.live_answer(uuid,bigint,text), public.game_state(text,uuid,uuid) to anon, authenticated;
