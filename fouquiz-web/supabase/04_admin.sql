-- Fouquiz, étape 3 : organisateur. À exécuter après 03_direct.sql.
create table public.admins (user_id uuid primary key references auth.users on delete cascade);
alter table public.admins enable row level security;

create function public.is_admin() returns boolean
language sql security definer stable set search_path = '' as $$
  select exists (select 1 from public.admins where user_id = auth.uid());
$$;

create function public.admin_list()
returns table (id bigint, title text, category text, published boolean, questions bigint, first_question text)
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Accès réservé à l''organisateur.'; end if;
  return query
    select q.id, q.title, q.category, q.published, count(x.id),
           (array_agg(x.text order by x.position, x.id))[1]
      from public.quizzes q left join public.questions x on x.quiz_id = q.id
     group by q.id order by q.created_at desc, q.id desc;
end $$;

create function public.admin_get(p_id bigint) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Accès réservé à l''organisateur.'; end if;
  return (select to_jsonb(q) || jsonb_build_object('questions',
            (select coalesce(jsonb_agg(to_jsonb(x) order by x.position, x.id), '[]') from public.questions x where x.quiz_id = q.id))
          from public.quizzes q where q.id = p_id);
end $$;

-- Crée (p_id null) ou modifie un quiz. Tout est validé ici ; en cas d'erreur rien n'est enregistré.
create function public.save_quiz(p_id bigint, p_quiz jsonb) returns bigint
language plpgsql security definer set search_path = '' as $$
declare v_id bigint := p_id; item jsonb; i int := 0; n int; v_qid bigint; v_kept bigint[] := '{}';
        v_kind text; v_choices jsonb; v_accepted jsonb; v_correct int; v_time int; v_url text; v_err text;
begin
  if not public.is_admin() then raise exception 'Accès réservé à l''organisateur.'; end if;
  if length(btrim(coalesce(p_quiz->>'title',''))) not between 1 and 80 then raise exception 'Titre obligatoire (80 caractères maximum).'; end if;
  if coalesce(jsonb_array_length(p_quiz->'questions'), 0) not between 1 and 100 then raise exception 'Un quiz a de 1 à 100 questions.'; end if;

  if v_id is null then
    insert into public.quizzes (title) values (btrim(p_quiz->>'title')) returning id into v_id;
  end if;
  update public.quizzes set title = btrim(p_quiz->>'title'),
    description = left(btrim(coalesce(p_quiz->>'description','')), 300),
    category = left(btrim(coalesce(p_quiz->>'category','')), 30),
    published = coalesce((p_quiz->>'published')::boolean, true)
  where id = v_id;
  if not found then raise exception 'Quiz introuvable.'; end if;

  for item in select * from jsonb_array_elements(p_quiz->'questions') loop
    i := i + 1;
    v_kind := item->>'kind';
    v_choices := '[]'; v_accepted := '[]'; v_correct := null; v_err := null;
    v_time := coalesce((item->>'time_limit')::int, 20);
    v_url := btrim(coalesce(item->>'image_url',''));
    if v_kind in ('qcm','vf') then
      v_correct := (item->>'correct')::int;
      if v_kind = 'vf' then v_choices := '["Vrai","Faux"]';
      else
        select coalesce(jsonb_agg(left(btrim(c), 100) order by o), '[]') into v_choices
          from jsonb_array_elements_text(item->'choices') with ordinality t(c, o);
        if exists (select 1 from jsonb_array_elements_text(v_choices) c where c = '') then v_err := 'toutes les réponses doivent être remplies'; end if;
      end if;
      n := jsonb_array_length(v_choices);
      if n not between 2 and 4 then v_err := 'un QCM a de 2 à 4 réponses';
      elsif v_correct is null or v_correct not between 0 and n - 1 then v_err := 'désignez la bonne réponse'; end if;
    elsif v_kind = 'libre' then
      select coalesce(jsonb_agg(left(btrim(c), 100)), '[]') into v_accepted
        from jsonb_array_elements_text(item->'accepted') c where btrim(c) <> '';
      if jsonb_array_length(v_accepted) = 0 then v_err := 'indiquez au moins une réponse acceptée'; end if;
    else v_err := 'type de question non pris en charge';
    end if;
    if length(btrim(coalesce(item->>'text',''))) not between 1 and 300 then v_err := 'texte obligatoire (300 caractères maximum)'; end if;
    if v_url <> '' and v_url !~ '^(https?://|/)' then v_err := 'adresse du média invalide'; end if;
    if v_err is not null then raise exception 'Question % : %.', i, v_err; end if;

    v_qid := (item->>'id')::bigint;
    update public.questions set position = i, kind = v_kind, text = btrim(item->>'text'), image_url = v_url,
      choices = v_choices, correct = v_correct, accepted = v_accepted, time_limit = v_time,
      explanation = left(btrim(coalesce(item->>'explanation','')), 500)
    where id = v_qid and quiz_id = v_id;
    if not found then
      insert into public.questions (quiz_id, position, kind, text, image_url, choices, correct, accepted, time_limit, explanation)
      values (v_id, i, v_kind, btrim(item->>'text'), v_url, v_choices, v_correct, v_accepted, v_time,
              left(btrim(coalesce(item->>'explanation','')), 500))
      returning id into v_qid;
    end if;
    v_kept := v_kept || v_qid;
  end loop;

  delete from public.questions where quiz_id = v_id and id <> all (v_kept);
  if found then   -- une partie en cours ne peut pas continuer si une de ses questions disparaît
    update public.games set phase = 'finished' where quiz_id = v_id and phase <> 'finished';
  end if;
  return v_id;
end $$;

create function public.delete_quiz(p_id bigint) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Accès réservé à l''organisateur.'; end if;
  delete from public.quizzes where id = p_id;
end $$;

-- Seul l'organisateur peut désormais créer une partie en direct.
create or replace function public.create_game(p_quiz bigint, p_auto boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_ids bigint[]; v_code text; g public.games;
begin
  if not public.is_admin() then raise exception 'Accès réservé à l''organisateur.'; end if;
  select array_agg(x.id order by x.position, x.id) into v_ids from public.questions x where x.quiz_id = p_quiz;
  if v_ids is null then raise exception 'Quiz indisponible.'; end if;
  loop
    v_code := lpad(floor(random() * 1000000)::int::text, 6, '0');
    exit when not exists (select 1 from public.games where code = v_code);
  end loop;
  insert into public.games (code, quiz_id, q_ids, auto) values (v_code, p_quiz, v_ids, coalesce(p_auto, false))
  returning * into g;
  return jsonb_build_object('code', g.code, 'host_key', g.host_key);
end $$;

revoke execute on function public.is_admin(), public.admin_list(), public.admin_get(bigint), public.save_quiz(bigint,jsonb),
  public.delete_quiz(bigint), public.create_game(bigint,boolean) from public, anon;
grant execute on function public.is_admin(), public.admin_list(), public.admin_get(bigint), public.save_quiz(bigint,jsonb),
  public.delete_quiz(bigint), public.create_game(bigint,boolean) to authenticated;

-- Médias : lecture publique, écriture réservée à l'organisateur.
insert into storage.buckets (id, name, public) values ('media', 'media', true) on conflict (id) do nothing;
create policy "media organisateur" on storage.objects for insert to authenticated
  with check (bucket_id = 'media' and public.is_admin());
