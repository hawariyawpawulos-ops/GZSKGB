ALTER TABLE public_announcements
  DROP CONSTRAINT IF EXISTS public_announcements_category_check;

ALTER TABLE public_announcements
  ADD CONSTRAINT public_announcements_category_check
  CHECK (category IN ('notice', 'event', 'update', 'law'));
