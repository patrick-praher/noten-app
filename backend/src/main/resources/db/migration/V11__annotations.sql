-- Drawings per user, piece and page (#19); items as a JSON array
create table annotation_page (
    owner      varchar(255) not null,
    piece_id   uuid         not null references piece (id) on delete cascade,
    page       integer      not null,
    items      text         not null,
    updated_at timestamptz  not null,
    primary key (owner, piece_id, page)
);
create index annotation_page_piece_idx on annotation_page (piece_id);

-- Layers per user and piece, as a JSON array
create table annotation_layers (
    owner      varchar(255) not null,
    piece_id   uuid         not null references piece (id) on delete cascade,
    layers     text         not null,
    updated_at timestamptz  not null,
    primary key (owner, piece_id)
);
