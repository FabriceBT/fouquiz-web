-- Fouquiz : joker 50/50 (un seul par joueur et par partie). À exécuter après 04_admin.sql.
alter table public.attempts     add column joker_q bigint, add column joker_hidden jsonb;
alter table public.game_players add column joker_q bigint, add column joker_hidden jsonb;

-- Mauvaises réponses à masquer : la moitié des choix d'un QCM de 3 réponses ou plus (interne).
create function public.joker_pick(q public.questions) returns jsonb
language sql volatile set search_path = '' as $$
  select jsonb_agg(t.i) from (
    select i from generate_series(0, jsonb_array_length(q.choices) - 1) i
    where i <> q.correct order by random() limit jsonb_array_length(q.choices) / 2) t;
$$;

create function public.use_joker(p_token uuid, p_question bigint) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a public.attempts; q public.questions; v jsonb;
begin
  select * into a from public.attempts where id = p_token for update;
  if not found then raise exception 'Partie introuvable.'; end if;
  if a.shown_id is distinct from p_question then raise exception 'Cette question n''est plus en cours.'; end if;
  if a.joker_q = p_question then return a.joker_hidden; end if;
  if a.joker_q is not null then raise exception 'Joker déjà utilisé.'; end if;
  select * into q from public.questions where id = p_question;
  if q.kind <> 'qcm' or jsonb_array_length(q.choices) < 3 then raise exception 'Pas de joker sur cette question.'; end if;
  v := public.joker_pick(q);
  update public.attempts set joker_q = q.id, joker_hidden = v where id = a.id;
  return v;
end $$;

create function public.live_joker(p_token uuid, p_question bigint) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare p public.game_players; g public.games; q public.questions; v jsonb;
begin
  select * into p from public.game_players where id = p_token for update;
  if not found then raise exception 'Joueur inconnu.'; end if;
  select * into g from public.games where id = p.game_id for share;
  if g.phase <> 'question' or g.q_ids[g.q_index] <> p_question
     or exists (select 1 from public.game_answers where player_id = p.id and question_id = p_question) then
    raise exception 'Cette question n''est plus en cours.';
  end if;
  if p.joker_q = p_question then return p.joker_hidden; end if;
  if p.joker_q is not null then raise exception 'Joker déjà utilisé.'; end if;
  select * into q from public.questions where id = p_question;
  if q.kind <> 'qcm' or jsonb_array_length(q.choices) < 3 then raise exception 'Pas de joker sur cette question.'; end if;
  v := public.joker_pick(q);
  update public.game_players set joker_q = q.id, joker_hidden = v where id = p.id;
  return v;
end $$;

create or replace function public.submit_answer(p_token uuid, p_question bigint, p_value text) returns jsonb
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
    if a.joker_q = q.id then v_pts := round(v_pts * 0.5); end if;   -- joker : points de base divisés par 2
    if v_streak >= 2 then v_bonus := least(50 * (v_streak - 1), 250); end if;
  end if;
  v_pts := v_pts + v_bonus;

  insert into public.answers values (a.id, q.id, v_ok, v_pts);
  update public.attempts set score = score + v_pts, streak = v_streak, shown_id = null where id = a.id;

  v_text := case when q.kind = 'libre' then q.accepted ->> 0 else q.choices ->> q.correct end;
  return jsonb_build_object('correct', v_ok, 'points', v_pts, 'bonus', v_bonus, 'streak', v_streak,
    'score', a.score + v_pts, 'correct_index', q.correct, 'correct_text', v_text, 'explanation', q.explanation);
end $$;

create or replace function public.live_answer(p_token uuid, p_question bigint, p_value text) returns void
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
    if p.joker_q = q.id then v_pts := round(v_pts * 0.5); end if;   -- joker : points de base divisés par 2
    if p.streak >= 1 then v_pts := v_pts + least(50 * p.streak, 250); end if;
  end if;
  insert into public.game_answers values (p.id, q.id, left(p_value, 100), v_ok, v_pts) on conflict do nothing;
end $$;

revoke execute on function public.joker_pick(public.questions), public.use_joker(uuid,bigint), public.live_joker(uuid,bigint) from public, anon, authenticated;
grant execute on function public.use_joker(uuid,bigint), public.live_joker(uuid,bigint) to anon, authenticated;
