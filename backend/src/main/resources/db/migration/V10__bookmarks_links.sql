-- Bookmarks and jump marks per user and piece (#21), as JSON arrays
alter table piece_settings add column bookmarks text;
alter table piece_settings add column links text;
