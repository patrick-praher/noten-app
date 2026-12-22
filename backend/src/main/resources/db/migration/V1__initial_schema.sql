-- Noten App – initial schema (pieces, people, files)

create extension if not exists unaccent;
create extension if not exists pg_trgm;

-- unaccent() is only STABLE; an IMMUTABLE wrapper allows using it in indexes
create or replace function f_unaccent(text) returns text
    language sql immutable parallel safe strict
as $$ select public.unaccent('public.unaccent'::regdictionary, $1) $$;

create table piece (
    id              uuid primary key,
    version         bigint       not null default 0,
    owner           varchar(255) not null,
    type            varchar(20)  not null,
    title           varchar(300) not null,
    subtitle        varchar(300),
    release_year    integer,
    musical_key     varchar(4),
    tempo           integer,
    time_signature  varchar(5),
    difficulty      integer,
    language        varchar(35),
    source          varchar(300),
    notes           text,
    rating          integer,
    search_text     text         not null default '',
    created_at      timestamptz  not null,
    updated_at      timestamptz  not null,
    last_played_at  timestamptz
);
create index piece_owner_title_idx on piece (owner, lower(title));
create index piece_search_fts_idx on piece using gin (to_tsvector('simple', f_unaccent(search_text)));
create index piece_search_trgm_idx on piece using gin (f_unaccent(search_text) gin_trgm_ops);

create table person (
    id         uuid primary key,
    owner      varchar(255) not null,
    name       varchar(200) not null,
    sort_name  varchar(200),
    mbid       uuid
);
create unique index person_owner_name_uidx on person (owner, lower(name));

create table piece_credit (
    id        uuid primary key,
    piece_id  uuid        not null references piece (id) on delete cascade,
    person_id uuid        not null references person (id),
    role      varchar(20) not null,
    position  integer     not null
);
create index piece_credit_piece_idx on piece_credit (piece_id);
create index piece_credit_person_idx on piece_credit (person_id, role);

create table piece_genre (
    piece_id uuid         not null references piece (id) on delete cascade,
    position integer      not null,
    name     varchar(100) not null,
    primary key (piece_id, position)
);
create index piece_genre_name_idx on piece_genre (lower(name));

create table piece_tag (
    piece_id uuid         not null references piece (id) on delete cascade,
    position integer      not null,
    name     varchar(100) not null,
    primary key (piece_id, position)
);
create index piece_tag_name_idx on piece_tag (lower(name));

create table piece_instrument (
    piece_id   uuid        not null references piece (id) on delete cascade,
    position   integer     not null,
    instrument varchar(20) not null,
    primary key (piece_id, position)
);

create table sheet_file (
    id           uuid primary key,
    piece_id     uuid         not null references piece (id) on delete cascade,
    position     integer      not null,
    storage_key  varchar(200) not null,
    sha256       varchar(64)  not null,
    filename     varchar(500) not null,
    mime_type    varchar(100) not null,
    size         bigint       not null,
    page_count   integer,
    created_at   timestamptz  not null
);
create index sheet_file_piece_idx on sheet_file (piece_id);
create index sheet_file_sha_idx on sheet_file (sha256);
