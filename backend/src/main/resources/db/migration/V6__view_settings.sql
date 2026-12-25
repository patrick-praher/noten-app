-- How a user views a piece; null = default
create table piece_settings (
    owner        varchar(255) not null,
    piece_id     uuid         not null references piece (id) on delete cascade,
    transpose    integer,
    capo         integer,
    accidentals  varchar(5),
    strum        varchar(64),
    last_page    integer,
    display_mode varchar(6),
    font_size    real,
    updated_at   timestamptz  not null,
    primary key (owner, piece_id)
);
create index piece_settings_piece_idx on piece_settings (piece_id);

-- Defaults for all pieces of a user; null = built-in default
create table user_preferences (
    owner           varchar(255) primary key,
    display_mode    varchar(6),
    auto_fullscreen boolean,
    chord_font_size real,
    chord_columns   integer,
    diagrams        varchar(6),
    large_diagrams  boolean,
    updated_at      timestamptz  not null
);
