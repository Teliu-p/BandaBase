\set ON_ERROR_STOP on
BEGIN;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000011',true);

DO $assign$
DECLARE v_names text[];
BEGIN
  PERFORM public.replace_band_list_item_singers(
    '00000000-0000-4000-8000-000000000031',
    ARRAY['00000000-0000-4000-8000-000000000011'::uuid,
          '00000000-0000-4000-8000-000000000012'::uuid]);
  SELECT array_agg(singer_name ORDER BY singer_name) INTO v_names
  FROM public.band_list_item_singers
  WHERE list_item_id='00000000-0000-4000-8000-000000000031';
  IF v_names IS DISTINCT FROM ARRAY['Owner Name','Singer One']::text[] THEN
    RAISE EXCEPTION 'FAIL: singer snapshot mismatch: %', v_names;
  END IF;
END;
$assign$;

RESET ROLE;
UPDATE public.band_members SET active=false,display_name='Changed Name'
WHERE band_id='00000000-0000-4000-8000-000000000001'
  AND user_id='00000000-0000-4000-8000-000000000012';
UPDATE public.profiles SET full_name='Changed Profile Name'
WHERE user_id='00000000-0000-4000-8000-000000000012';
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000011',true);

DO $history$
DECLARE v_name text; v_failed boolean;
BEGIN
  PERFORM public.replace_band_list_item_singers(
    '00000000-0000-4000-8000-000000000031',
    ARRAY['00000000-0000-4000-8000-000000000011'::uuid,
          '00000000-0000-4000-8000-000000000012'::uuid]);
  SELECT singer_name INTO v_name FROM public.band_list_item_singers
  WHERE list_item_id='00000000-0000-4000-8000-000000000031'
    AND singer_user_id='00000000-0000-4000-8000-000000000012';
  IF v_name IS DISTINCT FROM 'Singer One' THEN RAISE EXCEPTION 'FAIL: historical name changed: %', v_name; END IF;

  v_failed := false;
  BEGIN
    PERFORM * FROM public.replace_band_list_item_singers(
      '00000000-0000-4000-8000-000000000031',
      ARRAY['00000000-0000-4000-8000-000000000013'::uuid]);
  EXCEPTION WHEN OTHERS THEN v_failed := true;
  END;
  IF NOT v_failed THEN RAISE EXCEPTION 'FAIL: inactive singer was newly assigned.'; END IF;

  v_failed := false;
  BEGIN
    PERFORM * FROM public.replace_band_list_item_singers(
      '00000000-0000-4000-8000-000000000031',
      ARRAY['00000000-0000-4000-8000-000000000014'::uuid]);
  EXCEPTION WHEN OTHERS THEN v_failed := true;
  END;
  IF NOT v_failed THEN RAISE EXCEPTION 'FAIL: singer from another band was assigned.'; END IF;

  v_failed := false;
  BEGIN
    PERFORM * FROM public.replace_band_list_item_singers(
      '00000000-0000-4000-8000-000000000031',
      ARRAY['00000000-0000-4000-8000-000000000011'::uuid,
            '00000000-0000-4000-8000-000000000011'::uuid]);
  EXCEPTION WHEN OTHERS THEN v_failed := true;
  END;
  IF NOT v_failed THEN RAISE EXCEPTION 'FAIL: duplicate singer IDs were allowed.'; END IF;

  v_failed := false;
  BEGIN
    PERFORM * FROM public.replace_band_list_item_singers(
      '00000000-0000-4000-8000-000000000032',
      ARRAY['00000000-0000-4000-8000-000000000011'::uuid]);
  EXCEPTION WHEN OTHERS THEN v_failed := true;
  END;
  IF NOT v_failed THEN RAISE EXCEPTION 'FAIL: member item accepted a singer.'; END IF;
END;
$history$;

SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000015',true);
DO $permissions$
DECLARE v_failed boolean := false;
BEGIN
  BEGIN
    PERFORM * FROM public.replace_band_list_item_singers(
      '00000000-0000-4000-8000-000000000031',
      ARRAY['00000000-0000-4000-8000-000000000015'::uuid]);
  EXCEPTION WHEN OTHERS THEN v_failed := true;
  END;
  IF NOT v_failed THEN RAISE EXCEPTION 'FAIL: non-editor member changed performers.'; END IF;
END;
$permissions$;

-- A member of another band cannot read this band's singer history.
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000014',true);
DO $isolation$
DECLARE v_count integer;
BEGIN
  SELECT count(*) INTO v_count FROM public.band_list_item_singers;
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'FAIL: a member from another band read singer history.';
  END IF;
END;
$isolation$;

SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000011',true);
INSERT INTO public.band_list_item_singers (list_item_id,singer_user_id,singer_name)
VALUES ('00000000-0000-4000-8000-000000000033',
        '00000000-0000-4000-8000-000000000011','Forged Name');

DO $snapshot$
DECLARE v_name text; v_failed boolean := false;
BEGIN
  SELECT singer_name INTO v_name FROM public.band_list_item_singers
  WHERE list_item_id='00000000-0000-4000-8000-000000000033';
  IF v_name IS DISTINCT FROM 'Owner Name' THEN RAISE EXCEPTION 'FAIL: forged snapshot accepted: %', v_name; END IF;

  BEGIN
    INSERT INTO public.band_list_item_singers (list_item_id,singer_user_id,singer_name)
    VALUES ('00000000-0000-4000-8000-000000000032',
            '00000000-0000-4000-8000-000000000011','Owner Name');
  EXCEPTION WHEN OTHERS THEN v_failed := true;
  END;
  IF NOT v_failed THEN RAISE EXCEPTION 'FAIL: non-song item accepted a singer.'; END IF;
END;
$snapshot$;

DO $clear$
DECLARE v_count integer;
BEGIN
  PERFORM * FROM public.replace_band_list_item_singers(
    '00000000-0000-4000-8000-000000000031', ARRAY[]::uuid[]);
  SELECT count(*) INTO v_count FROM public.band_list_item_singers
  WHERE list_item_id='00000000-0000-4000-8000-000000000031';
  IF v_count <> 0 THEN RAISE EXCEPTION 'FAIL: empty selection did not clear singers.'; END IF;
END;
$clear$;
ROLLBACK;

DO $privileges$
BEGIN
  IF has_table_privilege('anon','public.band_list_item_singers','SELECT') THEN
    RAISE EXCEPTION 'FAIL: anon can read singer history.';
  END IF;
  IF has_table_privilege('authenticated','public.band_list_item_singers','UPDATE') THEN
    RAISE EXCEPTION 'FAIL: authenticated has direct UPDATE.';
  END IF;
END;
$privileges$;
SELECT 'OK: per-list singer history, security and snapshots passed.' AS result;
