-- Backward compatible: prior reviews keep image_path as their original image.
-- New reviews may associate one to four labelled, private Storage objects.
alter table public.trade_analysis_reviews
  add column if not exists chart_images jsonb not null default '[]'::jsonb
  check (jsonb_typeof(chart_images) = 'array' and jsonb_array_length(chart_images) <= 4);
notify pgrst, 'reload schema';
