CREATE TABLE public.artworks (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL DEFAULT auth.uid(),
  name text NOT NULL DEFAULT 'Sin título',
  width integer NOT NULL,
  height integer NOT NULL,
  modified_ms bigint NOT NULL DEFAULT 0,
  storage_path text NOT NULL DEFAULT '',
  size_bytes bigint NOT NULL DEFAULT 0,
  deleted boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX artworks_user_id_modified_idx ON public.artworks (user_id, modified_ms DESC);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.artworks TO authenticated;
GRANT ALL ON public.artworks TO service_role;

ALTER TABLE public.artworks ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Artists read own artworks" ON public.artworks
  FOR SELECT TO authenticated USING (user_id = (select auth.uid()));
CREATE POLICY "Artists insert own artworks" ON public.artworks
  FOR INSERT TO authenticated WITH CHECK (user_id = (select auth.uid()));
CREATE POLICY "Artists update own artworks" ON public.artworks
  FOR UPDATE TO authenticated USING (user_id = (select auth.uid())) WITH CHECK (user_id = (select auth.uid()));
CREATE POLICY "Artists delete own artworks" ON public.artworks
  FOR DELETE TO authenticated USING (user_id = (select auth.uid()));

CREATE POLICY "Artists read own artwork files" ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id = 'artworks' AND (storage.foldername(name))[1] = (select auth.uid())::text);
CREATE POLICY "Artists upload own artwork files" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'artworks' AND (storage.foldername(name))[1] = (select auth.uid())::text);
CREATE POLICY "Artists update own artwork files" ON storage.objects
  FOR UPDATE TO authenticated
  USING (bucket_id = 'artworks' AND (storage.foldername(name))[1] = (select auth.uid())::text)
  WITH CHECK (bucket_id = 'artworks' AND (storage.foldername(name))[1] = (select auth.uid())::text);
CREATE POLICY "Artists delete own artwork files" ON storage.objects
  FOR DELETE TO authenticated
  USING (bucket_id = 'artworks' AND (storage.foldername(name))[1] = (select auth.uid())::text);

CREATE TABLE public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  display_name text NOT NULL DEFAULT '',
  avatar_path text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE ON public.profiles TO authenticated;
GRANT ALL ON public.profiles TO service_role;

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Artists read own profile" ON public.profiles
  FOR SELECT TO authenticated USING (id = (select auth.uid()));
CREATE POLICY "Artists insert own profile" ON public.profiles
  FOR INSERT TO authenticated WITH CHECK (id = (select auth.uid()));
CREATE POLICY "Artists update own profile" ON public.profiles
  FOR UPDATE TO authenticated USING (id = (select auth.uid())) WITH CHECK (id = (select auth.uid()));

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, display_name)
  VALUES (NEW.id, COALESCE(NEW.raw_user_meta_data ->> 'display_name', ''))
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM public, anon, authenticated;

CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();