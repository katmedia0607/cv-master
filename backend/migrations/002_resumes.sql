CREATE TABLE resumes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  label text NOT NULL CHECK (char_length(label) BETWEEN 1 AND 100),
  document jsonb NOT NULL CHECK (jsonb_typeof(document) = 'object'),
  avatar_bytes bytea,
  avatar_media_type text,
  version integer NOT NULL DEFAULT 1 CHECK (version >= 1),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((avatar_bytes IS NULL) = (avatar_media_type IS NULL)),
  CHECK (avatar_bytes IS NULL OR octet_length(avatar_bytes) BETWEEN 1 AND 524288),
  CHECK (avatar_media_type IS NULL OR avatar_media_type IN ('image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/avif'))
);

CREATE INDEX resumes_owner_updated_idx ON resumes (owner_id, updated_at DESC, id);
