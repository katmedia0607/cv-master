-- Only operational metadata is stored here. No prompt, CV text or suggestions.
CREATE TABLE ai_usage_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  feature text NOT NULL,
  provider text NOT NULL,
  model text NOT NULL,
  status text NOT NULL CHECK (status IN ('pending', 'success', 'failed', 'cancelled')),
  input_tokens integer CHECK (input_tokens >= 0),
  output_tokens integer CHECK (output_tokens >= 0),
  duration_ms integer CHECK (duration_ms >= 0),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX ai_usage_by_user ON ai_usage_logs (user_id, created_at DESC);
CREATE UNIQUE INDEX ai_one_pending_per_user ON ai_usage_logs (user_id) WHERE status = 'pending';
