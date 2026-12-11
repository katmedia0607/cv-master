CREATE TABLE analysis_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  resume_id uuid REFERENCES resumes(id) ON DELETE SET NULL,
  resume_version integer CHECK (resume_version > 0),
  kind text NOT NULL CHECK (kind IN ('ats', 'jd')),
  source_label text NOT NULL,
  input jsonb NOT NULL,
  result jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX analysis_runs_owner_created ON analysis_runs(owner_id, created_at DESC, id);
