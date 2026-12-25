-- Auto-scroll speed per user and piece (#25): seconds from top to bottom; null = estimated
alter table piece_settings add column scroll_duration integer;
