-- Page rotation, brightness and contrast per piece and user (#75)
alter table piece_settings add column rotations text;
alter table piece_settings add column brightness real;
alter table piece_settings add column contrast real;
