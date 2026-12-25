-- Half-page turns, margin crop (per user and piece) and night mode (#20)
alter table piece_settings add column half_page boolean;
alter table piece_settings add column crop_top real;
alter table piece_settings add column crop_right real;
alter table piece_settings add column crop_bottom real;
alter table piece_settings add column crop_left real;
alter table user_preferences add column night_mode boolean;
