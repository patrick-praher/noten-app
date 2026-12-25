-- Favourites and recently played (#36)
alter table piece add column favourite boolean not null default false;
create index piece_favourite_idx on piece (owner) where favourite;
create index piece_last_played_idx on piece (owner, last_played_at desc) where last_played_at is not null;

-- Saved library searches ("smart collections")
create table collection (
    id         uuid         primary key,
    owner      varchar(255) not null,
    name       varchar(100) not null,
    filter     text         not null,
    created_at timestamptz  not null
);
create index collection_owner_idx on collection (owner);
