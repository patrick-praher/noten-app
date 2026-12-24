-- Sharing (#34): a piece, a setlist or the whole library of its owner with another user, to view
-- or to edit. Users are known once they have logged in (to pick them when sharing).

create table app_user
(
    id      varchar(255) primary key,
    name    varchar(255) not null,
    seen_at timestamptz  not null
);

create table share
(
    id         uuid primary key,
    owner      varchar(255) not null,
    grantee    varchar(255) not null,
    -- both empty: the owner's whole library
    piece_id   uuid references piece (id) on delete cascade,
    setlist_id uuid references setlist (id) on delete cascade,
    permission varchar(4)   not null check (permission in ('VIEW', 'EDIT')),
    created_at timestamptz  not null,
    check (piece_id is null or setlist_id is null),
    check (owner <> grantee)
);
create unique index share_library_uidx on share (owner, grantee) where piece_id is null and setlist_id is null;
create unique index share_piece_uidx on share (piece_id, grantee) where piece_id is not null;
create unique index share_setlist_uidx on share (setlist_id, grantee) where setlist_id is not null;
create index share_grantee_idx on share (grantee);

-- favourite and last played of pieces others shared with the user (the owner's stay on the piece)
create table piece_user_state
(
    user_id        varchar(255) not null,
    piece_id       uuid         not null references piece (id) on delete cascade,
    favourite      boolean      not null default false,
    last_played_at timestamptz,
    primary key (user_id, piece_id)
);
