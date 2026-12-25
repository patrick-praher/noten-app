-- ChordPro text of a chord sheet (one per piece)
create table chord_sheet (
    piece_id   uuid primary key references piece (id) on delete cascade,
    source     text        not null,
    updated_at timestamptz not null
);
