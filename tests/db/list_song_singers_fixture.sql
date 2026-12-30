\set ON_ERROR_STOP on
DO $roles$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN CREATE ROLE authenticated NOLOGIN; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN CREATE ROLE anon NOLOGIN; END IF;
END;
$roles$;
CREATE SCHEMA IF NOT EXISTS auth;
CREATE SCHEMA IF NOT EXISTS private;
CREATE OR REPLACE FUNCTION auth.uid()
RETURNS uuid LANGUAGE sql STABLE AS $function$
  SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
$function$;
GRANT USAGE ON SCHEMA public, auth TO authenticated, anon;
GRANT EXECUTE ON FUNCTION auth.uid() TO authenticated, anon;

CREATE TABLE auth.users (id uuid PRIMARY KEY);
CREATE TABLE public.bands (id uuid PRIMARY KEY, name text NOT NULL);

CREATE TABLE public.band_members (
  band_id uuid NOT NULL, user_id uuid NOT NULL, active boolean NOT NULL DEFAULT true,
  role text NOT NULL DEFAULT 'member', display_name text, PRIMARY KEY (band_id,user_id)
);
CREATE TABLE public.profiles (user_id uuid PRIMARY KEY, full_name text);
CREATE TABLE public.band_lists (
  id uuid PRIMARY KEY, band_id uuid NOT NULL, created_by uuid NOT NULL,
  deleted_at timestamptz, deleted_by uuid
);
CREATE TABLE public.band_list_items (
  id uuid PRIMARY KEY, list_id uuid NOT NULL REFERENCES public.band_lists(id),
  item_type text NOT NULL, song_id uuid, title text NOT NULL DEFAULT 'Test song'
);
GRANT SELECT, UPDATE ON public.band_members, public.profiles,
  public.band_lists, public.band_list_items, public.bands TO authenticated;

CREATE OR REPLACE FUNCTION public.is_band_member(p_band_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_catalog' AS $function$
  SELECT EXISTS (
    SELECT 1 FROM public.band_members bm
    WHERE bm.band_id=p_band_id AND bm.user_id=auth.uid() AND bm.active
  );
$function$;
CREATE OR REPLACE FUNCTION public.is_band_admin(p_band_id uuid)
RETURNS boolean LANGUAGE sql STABLE
SET search_path TO 'public', 'pg_catalog' AS $function$
  SELECT EXISTS (
    SELECT 1 FROM public.band_members bm
    WHERE bm.band_id=p_band_id AND bm.user_id=auth.uid()
      AND bm.active AND bm.role IN ('owner','admin')
  );
$function$;
GRANT EXECUTE ON FUNCTION public.is_band_member(uuid),
  public.is_band_admin(uuid) TO authenticated;

INSERT INTO auth.users (id) VALUES
 ('00000000-0000-4000-8000-000000000011'),
 ('00000000-0000-4000-8000-000000000012'),
 ('00000000-0000-4000-8000-000000000013'),
 ('00000000-0000-4000-8000-000000000014'),
 ('00000000-0000-4000-8000-000000000015');
INSERT INTO public.bands (id,name) VALUES
 ('00000000-0000-4000-8000-000000000001','Primary Band'),
 ('00000000-0000-4000-8000-000000000002','Other Band');

INSERT INTO public.band_members (band_id,user_id,active,role,display_name) VALUES
 ('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000011',true,'owner','Owner Name'),
 ('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000012',true,'member','Singer One'),
 ('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000013',false,'member','Inactive Singer'),
 ('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000015',true,'member','Other Active Member'),
 ('00000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000014',true,'member','Other Band Singer');
INSERT INTO public.profiles (user_id,full_name) VALUES
 ('00000000-0000-4000-8000-000000000011','Owner Profile'),
 ('00000000-0000-4000-8000-000000000012','Singer One Profile'),
 ('00000000-0000-4000-8000-000000000013','Inactive Singer Profile'),
 ('00000000-0000-4000-8000-000000000015','Other Active Member Profile'),
 ('00000000-0000-4000-8000-000000000014','Other Band Profile');
INSERT INTO public.band_lists (id,band_id,created_by) VALUES
 ('00000000-0000-4000-8000-000000000021','00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000011');
INSERT INTO public.band_list_items (id,list_id,item_type,song_id) VALUES
 ('00000000-0000-4000-8000-000000000031','00000000-0000-4000-8000-000000000021','song','00000000-0000-4000-8000-000000000041'),
 ('00000000-0000-4000-8000-000000000032','00000000-0000-4000-8000-000000000021','member',NULL),
 ('00000000-0000-4000-8000-000000000033','00000000-0000-4000-8000-000000000021','song','00000000-0000-4000-8000-000000000042');
