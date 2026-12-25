-- Setlists: ordered pieces for a gig, rehearsal or service
create table setlist (
    id         uuid primary key,
    version    bigint       not null default 0,
    owner      varchar(255) not null,
    name       varchar(200) not null,
    event_date date,
    created_at timestamptz  not null,
    updated_at timestamptz  not null
);
create index setlist_owner_idx on setlist (owner);

-- a piece may stand in a setlist more than once (reprise); deleting the piece removes its entries
create table setlist_entry (
    id         uuid primary key,
    setlist_id uuid    not null references setlist (id) on delete cascade,
    position   integer not null,
    piece_id   uuid    not null references piece (id) on delete cascade,
    notes      varchar(500)
);
create index setlist_entry_setlist_idx on setlist_entry (setlist_id, position);
create index setlist_entry_piece_idx on setlist_entry (piece_id);
