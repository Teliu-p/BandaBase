-- Supabase default privileges grant all table operations to authenticated.
-- This table must be explicitly limited to read, add and remove only.
REVOKE ALL ON TABLE public.band_list_item_singers
  FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, DELETE ON TABLE public.band_list_item_singers
  TO authenticated;
