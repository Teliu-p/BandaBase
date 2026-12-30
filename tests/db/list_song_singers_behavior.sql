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


-- Name-only roster entries and optional future account linking.
BEGIN;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000011',true);

INSERT INTO public.band_people (id,band_id,display_name) VALUES
 ('00000000-0000-4000-8000-000000000050','00000000-0000-4000-8000-000000000001','Ana'),
 ('00000000-0000-4000-8000-000000000051','00000000-0000-4000-8000-000000000001','Juan');

UPDATE public.band_people SET linked_user_id='00000000-0000-4000-8000-000000000012'
WHERE id='00000000-0000-4000-8000-000000000051';

DO $roster$
DECLARE v_failed boolean := false; v_linked uuid;
BEGIN
  SELECT linked_user_id INTO v_linked FROM public.band_people
  WHERE id='00000000-0000-4000-8000-000000000050';
  IF v_linked IS NOT NULL THEN RAISE EXCEPTION 'FAIL: Ana should not require an Auth user.'; END IF;

  BEGIN
    INSERT INTO public.band_people (band_id,display_name)
    VALUES ('00000000-0000-4000-8000-000000000001','  ana  ');
  EXCEPTION WHEN unique_violation THEN v_failed := true;
  END;
  IF NOT v_failed THEN RAISE EXCEPTION 'FAIL: duplicate active roster name accepted.'; END IF;

  SELECT linked_user_id INTO v_linked FROM public.band_people
  WHERE id='00000000-0000-4000-8000-000000000051';
  IF v_linked IS DISTINCT FROM '00000000-0000-4000-8000-000000000012'::uuid THEN
    RAISE EXCEPTION 'FAIL: account link did not persist.';
  END IF;
END;
$roster$;

-- Preserve a legacy account-only record while adding manual people to the same song.
SELECT * FROM public.replace_band_list_item_singers(
  '00000000-0000-4000-8000-000000000031',
  ARRAY['00000000-0000-4000-8000-000000000015'::uuid]
);
SELECT * FROM public.replace_band_list_item_performers(
  '00000000-0000-4000-8000-000000000031',
  ARRAY[
    '00000000-0000-4000-8000-000000000050'::uuid,
    '00000000-0000-4000-8000-000000000051'::uuid
  ]
);

DO $assignment$
DECLARE v_names text[]; v_count integer; v_user_id uuid;
BEGIN
  SELECT array_agg(singer_name ORDER BY singer_name) INTO v_names
  FROM public.band_list_item_singers
  WHERE list_item_id='00000000-0000-4000-8000-000000000031'
    AND band_person_id IS NOT NULL;
  IF v_names IS DISTINCT FROM ARRAY['Ana','Juan']::text[] THEN
    RAISE EXCEPTION 'FAIL: manual performer snapshots mismatch: %', v_names;
  END IF;

  SELECT singer_user_id INTO v_user_id
  FROM public.band_list_item_singers
  WHERE list_item_id='00000000-0000-4000-8000-000000000031'
    AND band_person_id='00000000-0000-4000-8000-000000000050';
  IF v_user_id IS NOT NULL THEN RAISE EXCEPTION 'FAIL: name-only singer got an Auth ID.'; END IF;

  SELECT count(*) INTO v_count
  FROM public.band_list_item_singers
  WHERE list_item_id='00000000-0000-4000-8000-000000000031'
    AND band_person_id IS NULL
    AND singer_user_id='00000000-0000-4000-8000-000000000015';
  IF v_count <> 1 THEN RAISE EXCEPTION 'FAIL: old account-only singer row was discarded.'; END IF;
END;
$assignment$;

-- Renaming a roster person preserves the previous name snapshot, while later
-- performance assignments use the updated name and linked account is on roster.
UPDATE public.band_people
SET display_name='Ana María', linked_user_id='00000000-0000-4000-8000-000000000011'
WHERE id='00000000-0000-4000-8000-000000000050';

DO $snapshot$
DECLARE v_old text; v_new text;
BEGIN
  SELECT singer_name INTO v_old
  FROM public.band_list_item_singers
  WHERE list_item_id='00000000-0000-4000-8000-000000000031'
    AND band_person_id='00000000-0000-4000-8000-000000000050';
  IF v_old IS DISTINCT FROM 'Ana' THEN RAISE EXCEPTION 'FAIL: old name snapshot changed.'; END IF;

  PERFORM * FROM public.replace_band_list_item_performers(
    '00000000-0000-4000-8000-000000000033',
    ARRAY['00000000-0000-4000-8000-000000000050'::uuid]
  );
  SELECT singer_name INTO v_new
  FROM public.band_list_item_singers
  WHERE list_item_id='00000000-0000-4000-8000-000000000033'
    AND band_person_id='00000000-0000-4000-8000-000000000050';
  IF v_new IS DISTINCT FROM 'Ana María' THEN RAISE EXCEPTION 'FAIL: new occurrence did not use updated name.'; END IF;
END;
$snapshot$;

UPDATE public.band_people SET active=false
WHERE id='00000000-0000-4000-8000-000000000051';

DO $inactive$
DECLARE v_count integer; v_failed boolean := false;
BEGIN
  SELECT count(*) INTO v_count
  FROM public.band_list_item_singers
  WHERE list_item_id='00000000-0000-4000-8000-000000000031'
    AND band_person_id='00000000-0000-4000-8000-000000000051'
    AND singer_name='Juan';
  IF v_count <> 1 THEN RAISE EXCEPTION 'FAIL: deactivation removed history.'; END IF;

  BEGIN
    PERFORM * FROM public.replace_band_list_item_performers(
      '00000000-0000-4000-8000-000000000033',
      ARRAY['00000000-0000-4000-8000-000000000051'::uuid]
    );
  EXCEPTION WHEN OTHERS THEN v_failed := true;
  END;
  IF NOT v_failed THEN RAISE EXCEPTION 'FAIL: inactive person assigned to a new occurrence.'; END IF;

  PERFORM * FROM public.replace_band_list_item_performers(
    '00000000-0000-4000-8000-000000000031',
    ARRAY[
      '00000000-0000-4000-8000-000000000050'::uuid,
      '00000000-0000-4000-8000-000000000051'::uuid
    ]
  );
END;
$inactive$;

-- A roster can only be linked to an active account from this same band.
DO $link_validation$
DECLARE v_failed boolean := false;
BEGIN
  BEGIN
    UPDATE public.band_people
    SET linked_user_id='00000000-0000-4000-8000-000000000013'
    WHERE id='00000000-0000-4000-8000-000000000050';
  EXCEPTION WHEN OTHERS THEN v_failed := true;
  END;
  IF NOT v_failed THEN RAISE EXCEPTION 'FAIL: an inactive auth member was linked.'; END IF;

  v_failed := false;
  BEGIN
    UPDATE public.band_people
    SET linked_user_id='00000000-0000-4000-8000-000000000014'
    WHERE id='00000000-0000-4000-8000-000000000050';
  EXCEPTION WHEN OTHERS THEN v_failed := true;
  END;
  IF NOT v_failed THEN RAISE EXCEPTION 'FAIL: an account from another band was linked.'; END IF;
END;
$link_validation$;

-- Only owner/admin manage the roster, and members from other bands cannot read it.
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000015',true);
DO $permissions$
DECLARE v_failed boolean := false;
BEGIN
  BEGIN
    INSERT INTO public.band_people (band_id,display_name)
    VALUES ('00000000-0000-4000-8000-000000000001','Sin permiso');
  EXCEPTION WHEN OTHERS THEN v_failed := true;
  END;
  IF NOT v_failed THEN RAISE EXCEPTION 'FAIL: regular member created a roster person.'; END IF;

  v_failed := false;
  BEGIN
    PERFORM * FROM public.replace_band_list_item_performers(
      '00000000-0000-4000-8000-000000000031',
      ARRAY['00000000-0000-4000-8000-000000000050'::uuid]
    );
  EXCEPTION WHEN OTHERS THEN v_failed := true;
  END;
  IF NOT v_failed THEN RAISE EXCEPTION 'FAIL: regular member changed performers.'; END IF;
END;
$permissions$;

SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000014',true);
DO $isolation$
DECLARE v_count integer;
BEGIN
  SELECT count(*) INTO v_count FROM public.band_people;
  IF v_count <> 0 THEN RAISE EXCEPTION 'FAIL: another band read this roster.'; END IF;
END;
$isolation$;

ROLLBACK;

DO $privileges$
BEGIN
  IF has_table_privilege('anon','public.band_people','SELECT') THEN RAISE EXCEPTION 'FAIL: anon can read roster.'; END IF;
  IF has_table_privilege('authenticated','public.band_people','DELETE') THEN RAISE EXCEPTION 'FAIL: authenticated can hard-delete roster entries.'; END IF;
  IF NOT has_table_privilege('authenticated','public.band_people','UPDATE') THEN RAISE EXCEPTION 'FAIL: authenticated cannot update roster/link.'; END IF;
  IF has_table_privilege('authenticated','public.band_list_item_singers','UPDATE') THEN RAISE EXCEPTION 'FAIL: authenticated has direct UPDATE on performance history.'; END IF;
END;
$privileges$;

SELECT 'OK: manual roster, account links, legacy rows, snapshots and RLS passed.' AS result;
