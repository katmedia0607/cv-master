CREATE TABLE template_favorites (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  template_id smallint NOT NULL CHECK (template_id BETWEEN 1 AND 50),
  PRIMARY KEY (user_id, template_id)
);
