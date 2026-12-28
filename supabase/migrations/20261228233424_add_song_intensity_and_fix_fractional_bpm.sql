ALTER TABLE public.songs
  ADD COLUMN intensity smallint;

ALTER TABLE public.songs
  ADD CONSTRAINT songs_intensity_range_check
  CHECK (intensity IS NULL OR intensity BETWEEN 1 AND 5);

-- songs uses column-level grants; permit members to read/write only the new field.
GRANT SELECT (intensity), INSERT (intensity), UPDATE (intensity)
  ON TABLE public.songs
  TO authenticated;

-- Keep song + singer changes atomic while accepting the decimal BPM precision
-- already supported by public.songs.bpm and public.songs.original_bpm.
CREATE OR REPLACE FUNCTION public.save_song_with_singers(
  p_song_id uuid,
  p_song_data jsonb,
  p_singers jsonb
)
RETURNS void
LANGUAGE plpgsql
SET search_path TO 'public', 'pg_catalog'
AS $function$
DECLARE
  v_band_id uuid;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'No hay un usuario autenticado';
  END IF;

  IF jsonb_typeof(p_song_data) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'Los datos de la canción no son válidos';
  END IF;

  SELECT s.band_id
    INTO v_band_id
    FROM public.songs AS s
   WHERE s.id = p_song_id
     AND s.deleted_at IS NULL
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'La canción no existe o fue enviada a la papelera';
  END IF;

  IF NOT public.is_band_member(v_band_id) THEN
    RAISE EXCEPTION 'No pertenecés a la banda de esta canción';
  END IF;

  UPDATE public.songs
     SET name = btrim(coalesce(p_song_data->>'name', '')),
         artist = nullif(btrim(coalesce(p_song_data->>'artist', '')), ''),
         genre = CASE
           WHEN jsonb_typeof(p_song_data->'genre') = 'array'
             THEN ARRAY(
               SELECT jsonb_array_elements_text(p_song_data->'genre')
             )
           ELSE NULL
         END,
         bpm = nullif(p_song_data->>'bpm', '')::numeric(5,2),
         duration = nullif(p_song_data->>'duration', '')::integer,
         meter = nullif(btrim(coalesce(p_song_data->>'meter', '')), ''),
         color = nullif(btrim(coalesce(p_song_data->>'color', '')), ''),
         intensity = CASE
           WHEN p_song_data ? 'intensity'
             THEN nullif(p_song_data->>'intensity', '')::smallint
           ELSE intensity
         END,
         status = coalesce(nullif(btrim(p_song_data->>'status'), ''), 'Pendiente'),
         active_status = coalesce(nullif(btrim(p_song_data->>'active_status'), ''), 'Activa'),
         singer = nullif(btrim(coalesce(p_song_data->>'singer', '')), ''),
         song_key = nullif(btrim(coalesce(p_song_data->>'song_key', '')), ''),
         original_bpm = nullif(p_song_data->>'original_bpm', '')::numeric(5,2),
         original_key = nullif(btrim(coalesce(p_song_data->>'original_key', '')), ''),
         original_duration = nullif(p_song_data->>'original_duration', '')::integer,
         original_meter = nullif(btrim(coalesce(p_song_data->>'original_meter', '')), ''),
         updated_at = now()
   WHERE id = p_song_id
     AND deleted_at IS NULL;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'No se pudo actualizar la canción';
  END IF;

  -- A failure inside the singer replacement rolls back the song-field UPDATE too.
  PERFORM public.replace_song_singers(
    p_song_id,
    coalesce(p_singers, '[]'::jsonb)
  );
END;
$function$;
