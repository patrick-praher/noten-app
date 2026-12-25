-- Text of all pages of a piece for the search: text layer, or OCR for scans (#23).
-- Written only by the background job (a bulk update, so the piece version stays).
alter table piece add column page_text text not null default '';
alter table piece add column text_indexed_at timestamptz;
create index piece_page_text_fts_idx on piece using gin (to_tsvector('simple', f_unaccent(page_text)));
