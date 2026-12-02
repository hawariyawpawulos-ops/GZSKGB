CREATE TABLE IF NOT EXISTS public_announcements (
  id BIGSERIAL PRIMARY KEY,
  title VARCHAR(160) NOT NULL,
  body TEXT NOT NULL,
  category VARCHAR(20) NOT NULL DEFAULT 'notice'
    CHECK (category IN ('notice', 'event', 'update')),
  image_path TEXT,
  document_path TEXT,
  created_by BIGINT REFERENCES admin_accounts(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS public_announcements_created_idx
ON public_announcements (created_at DESC);
