-- Track actual performers for each song occurrence in a specific list/date.
-- Names are snapshots and remain stable if a member later changes their profile.

CREATE TABLE public.band_list_item_singers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  list_item_id uuid NOT NULL
    REFERENCES public.band_list_items(id) ON DELETE CASCADE,
  singer_user_id uuid NOT NULL,
  singer_name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT band_list_item_singers_unique UNIQUE (list_item_id, singer_user_id),
  CONSTRAINT band_list_item_singers_name_nonempty
    CHECK (nullif(btrim(singer_name), '') IS NOT NULL)
);

CREATE INDEX band_list_item_singers_user_created_idx
  ON public.band_list_item_singers (singer_user_id, created_at DESC);

ALTER TABLE public.band_list_item_singers ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.band_list_item_singers FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, DELETE
  ON TABLE public.band_list_item_singers TO authenticated;

CREATE POLICY band_list_item_singers_select_band_member
  ON public.band_list_item_singers FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.band_list_items AS i
      JOIN public.band_lists AS l ON l.id = i.list_id
      WHERE i.id = band_list_item_singers.list_item_id
        AND i.item_type = 'song'
        AND i.song_id IS NOT NULL
        AND public.is_band_member(l.band_id)
        AND (
          l.deleted_at IS NULL
          OR l.deleted_by = (SELECT auth.uid())
          OR public.is_band_admin(l.band_id)
        )
    )
  );

CREATE POLICY band_list_item_singers_insert_list_editor
  ON public.band_list_item_singers FOR INSERT TO authenticated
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
        AND (
          l.created_by = (SELECT auth.uid())
          OR public.is_band_admin(l.band_id)
        )
        AND EXISTS (
          SELECT 1 FROM public.band_members AS bm
          WHERE bm.band_id = l.band_id
            AND bm.user_id = band_list_item_singers.singer_user_id
            AND bm.active = true
        )
    )
  );

CREATE POLICY band_list_item_singers_delete_list_editor
  ON public.band_list_item_singers FOR DELETE TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.band_list_items AS i
      JOIN public.band_lists AS l ON l.id = i.list_id
      WHERE i.id = band_list_item_singers.list_item_id
        AND i.item_type = 'song'
        AND i.song_id IS NOT NULL
        AND l.deleted_at IS NULL
        AND public.is_band_member(l.band_id)
        AND (
          l.created_by = (SELECT auth.uid())
          OR public.is_band_admin(l.band_id)
        )
    )
  );

-- Never trust a name sent by the browser: validate the member and take a
-- display-name snapshot inside PostgreSQL.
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

  SELECT l.band_id
    INTO v_band_id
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
    SELECT 1 FROM public.band_members AS bm
    WHERE bm.band_id = v_band_id
      AND bm.user_id = NEW.singer_user_id
      AND bm.active = true
  ) THEN
    RAISE EXCEPTION 'Solo podés asignar integrantes activos de esta banda';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.band_lists AS l
    WHERE l.id = (
      SELECT i.list_id FROM public.band_list_items AS i
      WHERE i.id = NEW.list_item_id
    )
      AND (
        l.created_by = (SELECT auth.uid())
        OR public.is_band_admin(l.band_id)
      )
  ) THEN
    RAISE EXCEPTION 'Solo quien creó la Lista o un administrador puede editar sus cantantes';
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
  RETURN NEW;
END;
$function$;

CREATE TRIGGER band_list_item_singers_snapshot
  BEFORE INSERT ON public.band_list_item_singers
  FOR EACH ROW EXECUTE FUNCTION private.set_band_list_item_singer_snapshot();

-- SECURITY INVOKER keeps table grants and RLS in force.
CREATE OR REPLACE FUNCTION public.replace_band_list_item_singers(
  p_list_item_id uuid,
  p_singer_user_ids uuid[]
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
  v_requested_ids uuid[] := coalesce(p_singer_user_ids, '{}'::uuid[]);
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'No hay un usuario autenticado';
  END IF;

  SELECT l.band_id, l.created_by, i.item_type, i.song_id
    INTO v_band_id, v_created_by, v_item_type, v_song_id
    FROM public.band_list_items AS i
    JOIN public.band_lists AS l ON l.id = i.list_id
   WHERE i.id = p_list_item_id
     AND l.deleted_at IS NULL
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
    SELECT requested.user_id
    FROM unnest(v_requested_ids) AS requested(user_id)
    GROUP BY requested.user_id
    HAVING requested.user_id IS NULL OR count(*) > 1
  ) THEN
    RAISE EXCEPTION 'La selección de cantantes contiene IDs duplicados o vacíos';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM unnest(v_requested_ids) AS requested(user_id)
    WHERE NOT EXISTS (
      SELECT 1 FROM public.band_members AS bm
      WHERE bm.band_id = v_band_id
        AND bm.user_id = requested.user_id
        AND bm.active = true
    )
    AND NOT EXISTS (
      SELECT 1 FROM public.band_list_item_singers AS existing
      WHERE existing.list_item_id = p_list_item_id
        AND existing.singer_user_id = requested.user_id
    )
  ) THEN
    RAISE EXCEPTION 'Solo podés agregar integrantes activos de esta banda';
  END IF;

  DELETE FROM public.band_list_item_singers AS existing
   WHERE existing.list_item_id = p_list_item_id
     AND NOT (existing.singer_user_id = ANY(v_requested_ids));

  INSERT INTO public.band_list_item_singers (
    list_item_id, singer_user_id, singer_name
  )
  SELECT p_list_item_id, requested.user_id, ''
  FROM unnest(v_requested_ids) AS requested(user_id)
  WHERE NOT EXISTS (
    SELECT 1 FROM public.band_list_item_singers AS existing
    WHERE existing.list_item_id = p_list_item_id
      AND existing.singer_user_id = requested.user_id
  );

  RETURN QUERY
  SELECT *
  FROM public.band_list_item_singers AS singer
  WHERE singer.list_item_id = p_list_item_id
  ORDER BY singer.created_at, singer.id;
END;
$function$;

REVOKE ALL ON FUNCTION public.replace_band_list_item_singers(uuid, uuid[])
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.replace_band_list_item_singers(uuid, uuid[])
  TO authenticated;

DO $publication$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime')
     AND NOT EXISTS (
       SELECT 1 FROM pg_publication_tables
       WHERE pubname = 'supabase_realtime'
         AND schemaname = 'public'
         AND tablename = 'band_list_item_singers'
     ) THEN
    EXECUTE 'ALTER PUBLICATION supabase_realtime ADD TABLE public.band_list_item_singers';
  END IF;
END;
$publication$;
