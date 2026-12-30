-- Musical roster entries are separate from Supabase Auth users.
-- A person can be entered by name now and linked to an active account later.
-- Song occurrences point to stable band_people.id; singer_name is a snapshot.

CREATE TABLE public.band_people (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  band_id uuid NOT NULL REFERENCES public.bands(id) ON DELETE CASCADE,
  display_name text NOT NULL,
  linked_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  active boolean NOT NULL DEFAULT true,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT band_people_display_name_nonempty
    CHECK (nullif(btrim(display_name), '') IS NOT NULL)
);

CREATE UNIQUE INDEX band_people_active_name_unique
  ON public.band_people (band_id, lower(btrim(display_name)))
  WHERE active = true;
CREATE UNIQUE INDEX band_people_linked_user_unique
  ON public.band_people (band_id, linked_user_id)
  WHERE linked_user_id IS NOT NULL;
CREATE INDEX band_people_band_active_name_idx
  ON public.band_people (band_id, active, lower(display_name));

ALTER TABLE public.band_people ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.band_people FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.band_people TO authenticated;

CREATE POLICY band_people_select_band_member
  ON public.band_people FOR SELECT TO authenticated
  USING (public.is_band_member(band_id));
CREATE POLICY band_people_insert_band_admin
  ON public.band_people FOR INSERT TO authenticated
  WITH CHECK (public.is_band_admin(band_id));
CREATE POLICY band_people_update_band_admin
  ON public.band_people FOR UPDATE TO authenticated
  USING (public.is_band_admin(band_id))
  WITH CHECK (public.is_band_admin(band_id));

CREATE OR REPLACE FUNCTION private.prepare_band_person()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public', 'pg_catalog'
AS $function$
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_band_member(NEW.band_id) THEN
    RAISE EXCEPTION 'Necesitás acceso activo a la banda para administrar su plantel';
  END IF;

  NEW.display_name := btrim(coalesce(NEW.display_name, ''));
  IF NEW.display_name = '' THEN
    RAISE EXCEPTION 'El nombre del integrante no puede quedar vacío';
  END IF;

  IF TG_OP = 'INSERT' THEN
    NEW.created_by := auth.uid();
  ELSE
    IF NEW.id IS DISTINCT FROM OLD.id
       OR NEW.band_id IS DISTINCT FROM OLD.band_id
       OR NEW.created_by IS DISTINCT FROM OLD.created_by THEN
      RAISE EXCEPTION 'No se puede cambiar la identidad ni la banda de un integrante del plantel';
    END IF;
  END IF;

  IF NEW.linked_user_id IS NOT NULL
     AND (TG_OP = 'INSERT' OR NEW.linked_user_id IS DISTINCT FROM OLD.linked_user_id)
     AND NOT EXISTS (
       SELECT 1
       FROM public.band_members AS bm
       WHERE bm.band_id = NEW.band_id
         AND bm.user_id = NEW.linked_user_id
         AND bm.active = true
     ) THEN
    RAISE EXCEPTION 'Solo podés vincular una cuenta con acceso activo a esta banda';
  END IF;

  RETURN NEW;
END;
$function$;

CREATE TRIGGER band_people_prepare
  BEFORE INSERT OR UPDATE ON public.band_people
  FOR EACH ROW EXECUTE FUNCTION private.prepare_band_person();

ALTER TABLE public.band_list_item_singers
  ADD COLUMN band_person_id uuid
    REFERENCES public.band_people(id) ON DELETE RESTRICT;
ALTER TABLE public.band_list_item_singers
  ALTER COLUMN singer_user_id DROP NOT NULL;
ALTER TABLE public.band_list_item_singers
  ADD CONSTRAINT band_list_item_singers_identity_required
  CHECK (band_person_id IS NOT NULL OR singer_user_id IS NOT NULL);

CREATE UNIQUE INDEX band_list_item_singers_person_unique
  ON public.band_list_item_singers (list_item_id, band_person_id)
  WHERE band_person_id IS NOT NULL;

DROP POLICY band_list_item_singers_insert_list_editor
  ON public.band_list_item_singers;
CREATE POLICY band_list_item_singers_insert_list_editor
  ON public.band_list_item_singers
  FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.band_list_items AS i
      JOIN public.band_lists AS l ON l.id = i.list_id
      WHERE i.id = band_list_item_singers.list_item_id
        AND i.item_type = 'song'
        AND i.song_id IS NOT NULL
        AND l.deleted_at IS NULL
        AND public.is_band_member(l.band_id)
        AND (l.created_by = (SELECT auth.uid()) OR public.is_band_admin(l.band_id))
        AND (
          (
            band_list_item_singers.band_person_id IS NOT NULL
            AND EXISTS (
              SELECT 1
              FROM public.band_people AS person
              WHERE person.id = band_list_item_singers.band_person_id
                AND person.band_id = l.band_id
                AND person.active = true
            )
          )
          OR (
            band_list_item_singers.band_person_id IS NULL
            AND band_list_item_singers.singer_user_id IS NOT NULL
            AND EXISTS (
              SELECT 1
              FROM public.band_members AS bm
              WHERE bm.band_id = l.band_id
                AND bm.user_id = band_list_item_singers.singer_user_id
                AND bm.active = true
            )
          )
        )
    )
  );

CREATE OR REPLACE FUNCTION private.set_band_list_item_singer_snapshot()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public', 'pg_catalog'
AS $function$
DECLARE
  v_band_id uuid;
  v_singer_name text;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'No hay un usuario autenticado';
  END IF;

  SELECT l.band_id INTO v_band_id
  FROM public.band_list_items AS i
  JOIN public.band_lists AS l ON l.id = i.list_id
  WHERE i.id = NEW.list_item_id
    AND i.item_type = 'song'
    AND i.song_id IS NOT NULL
    AND l.deleted_at IS NULL;

  IF NOT FOUND OR NOT public.is_band_member(v_band_id) THEN
    RAISE EXCEPTION 'La canción de esta Lista ya no está disponible';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.band_lists AS l
    WHERE l.id = (
      SELECT i.list_id FROM public.band_list_items AS i
      WHERE i.id = NEW.list_item_id
    )
      AND (l.created_by = (SELECT auth.uid()) OR public.is_band_admin(l.band_id))
  ) THEN
    RAISE EXCEPTION 'Solo quien creó la Lista o un administrador puede editar sus cantantes';
  END IF;

  IF NEW.band_person_id IS NOT NULL THEN
    SELECT person.display_name INTO v_singer_name
    FROM public.band_people AS person
    WHERE person.id = NEW.band_person_id
      AND person.band_id = v_band_id
      AND person.active = true;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'El integrante no está activo en el plantel de esta banda';
    END IF;

    -- The roster ID is canonical; account association remains on band_people.
    NEW.singer_name := v_singer_name;
    NEW.singer_user_id := NULL;
  ELSIF NEW.singer_user_id IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.band_members AS bm
      WHERE bm.band_id = v_band_id
        AND bm.user_id = NEW.singer_user_id
        AND bm.active = true
    ) THEN
      RAISE EXCEPTION 'Solo podés asignar integrantes activos de esta banda';
    END IF;

    SELECT coalesce(
      nullif(btrim(bm.display_name), ''),
      nullif(btrim(p.full_name), ''),
      'Sin nombre'
    )
    INTO v_singer_name
    FROM public.band_members AS bm
    LEFT JOIN public.profiles AS p ON p.user_id = bm.user_id
    WHERE bm.band_id = v_band_id
      AND bm.user_id = NEW.singer_user_id
      AND bm.active = true;

    NEW.singer_name := v_singer_name;
  ELSE
    RAISE EXCEPTION 'Cada intérprete debe tener una persona o una cuenta vinculada';
  END IF;

  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.replace_band_list_item_performers(
  p_list_item_id uuid,
  p_band_person_ids uuid[]
)
RETURNS SETOF public.band_list_item_singers
LANGUAGE plpgsql
SET search_path TO 'public', 'pg_catalog'
AS $function$
DECLARE
  v_band_id uuid;
  v_created_by uuid;
  v_item_type text;
  v_song_id uuid;
  v_requested_ids uuid[] := coalesce(p_band_person_ids, '{}'::uuid[]);
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'No hay un usuario autenticado';
  END IF;

  SELECT l.band_id, l.created_by, i.item_type, i.song_id
  INTO v_band_id, v_created_by, v_item_type, v_song_id
  FROM public.band_list_items AS i
  JOIN public.band_lists AS l ON l.id = i.list_id
  WHERE i.id = p_list_item_id AND l.deleted_at IS NULL
  FOR UPDATE OF i, l;

  IF NOT FOUND OR v_item_type <> 'song' OR v_song_id IS NULL THEN
    RAISE EXCEPTION 'La canción no pertenece a una Lista activa';
  END IF;

  IF NOT public.is_band_member(v_band_id)
     OR (
       v_created_by IS DISTINCT FROM auth.uid()
       AND NOT public.is_band_admin(v_band_id)
     ) THEN
    RAISE EXCEPTION 'Solo quien creó la Lista o un administrador puede editar sus cantantes';
  END IF;

  IF EXISTS (
    SELECT requested.person_id
    FROM unnest(v_requested_ids) AS requested(person_id)
    GROUP BY requested.person_id
    HAVING requested.person_id IS NULL OR count(*) > 1
  ) THEN
    RAISE EXCEPTION 'La selección de integrantes contiene IDs duplicados o vacíos';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM unnest(v_requested_ids) AS requested(person_id)
    WHERE NOT EXISTS (
      SELECT 1 FROM public.band_people AS person
      WHERE person.id = requested.person_id
        AND person.band_id = v_band_id
        AND person.active = true
    )
    AND NOT EXISTS (
      SELECT 1 FROM public.band_list_item_singers AS existing
      WHERE existing.list_item_id = p_list_item_id
        AND existing.band_person_id = requested.person_id
    )
  ) THEN
    RAISE EXCEPTION 'Solo podés agregar integrantes activos del plantel de esta banda';
  END IF;

  DELETE FROM public.band_list_item_singers AS existing
  WHERE existing.list_item_id = p_list_item_id
    AND existing.band_person_id IS NOT NULL
    AND NOT (existing.band_person_id = ANY(v_requested_ids));

  INSERT INTO public.band_list_item_singers (
    list_item_id, band_person_id, singer_user_id, singer_name
  )
  SELECT p_list_item_id, person.id, NULL, person.display_name
  FROM public.band_people AS person
  WHERE person.band_id = v_band_id
    AND person.id = ANY(v_requested_ids)
    AND NOT EXISTS (
      SELECT 1 FROM public.band_list_item_singers AS existing
      WHERE existing.list_item_id = p_list_item_id
        AND existing.band_person_id = person.id
    );

  RETURN QUERY
  SELECT * FROM public.band_list_item_singers AS singer
  WHERE singer.list_item_id = p_list_item_id
  ORDER BY singer.created_at, singer.id;
END;
$function$;

REVOKE ALL ON FUNCTION public.replace_band_list_item_performers(uuid, uuid[])
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.replace_band_list_item_performers(uuid, uuid[])
  TO authenticated;

DO $publication$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime')
     AND NOT EXISTS (
       SELECT 1 FROM pg_publication_tables
       WHERE pubname = 'supabase_realtime'
         AND schemaname = 'public'
         AND tablename = 'band_people'
     ) THEN
    EXECUTE 'ALTER PUBLICATION supabase_realtime ADD TABLE public.band_people';
  END IF;
END;
$publication$;
