-- Repeat after schema deployment, including on a fresh database.
BEGIN;
DO $$
DECLARE
  app_table text;
  api_role text;
BEGIN
  FOREACH app_table IN ARRAY ARRAY[
    'Business', 'Customer', 'Campaign', 'CampaignRecipientSnapshot', 'MessageLog',
    'Reward', 'PointTransaction', 'RewardRedemption', 'BusinessNotification',
    'AdminAuditLog', 'EmailReservation', 'EmailSuppression', 'ConsentEvent'
  ] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', app_table);
    EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC', app_table);
    FOR api_role IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon', 'authenticated') LOOP
      EXECUTE format('REVOKE ALL ON public.%I FROM %I', app_table, api_role);
      IF has_table_privilege(api_role, format('public.%I', app_table),
                             'SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER') THEN
        RAISE EXCEPTION 'Unexpected inherited privileges on % for %', app_table, api_role;
      END IF;
    END LOOP;
  END LOOP;
END $$;

-- All write paths, including imports and portal enrollment, share these invariants.
CREATE OR REPLACE FUNCTION public.direconnect_normalize_email() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  NEW.email := nullif(lower(trim(NEW.email)), '');
  RETURN NEW;
END $$;
CREATE OR REPLACE TRIGGER direconnect_normalize_email
BEFORE INSERT OR UPDATE OF email ON public."Customer"
FOR EACH ROW EXECUTE FUNCTION public.direconnect_normalize_email();

-- AFTER prevents creating a phantom event when an import skips a duplicate.
CREATE OR REPLACE FUNCTION public.direconnect_customer_change() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  IF TG_OP = 'INSERT' OR NEW."emailOptIn" IS DISTINCT FROM OLD."emailOptIn"
     OR NEW.email IS DISTINCT FROM OLD.email THEN
    INSERT INTO public."ConsentEvent" ("businessId", "customerId", "emailOptIn", origin)
    VALUES (NEW."businessId", NEW.id, NEW."emailOptIn", coalesce(NEW."consentOrigin", 'unknown'));
  END IF;
  RETURN NEW;
END $$;
CREATE OR REPLACE TRIGGER direconnect_customer_change
AFTER INSERT OR UPDATE OF email, "emailOptIn" ON public."Customer"
FOR EACH ROW EXECUTE FUNCTION public.direconnect_customer_change();
COMMIT;
