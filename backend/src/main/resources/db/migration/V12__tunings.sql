-- Tuning for the chord diagrams of a song (#27) and left-handed diagrams per user
alter table chord_sheet add column tuning varchar(16) not null default 'STANDARD';
alter table user_preferences add column left_handed boolean;
