-- Recordings and YouTube videos for playing along (#31)
create table piece_media (
    id         uuid         primary key,
    piece_id   uuid         not null references piece (id) on delete cascade,
    position   integer      not null,
    kind       varchar(16)  not null,
    title      varchar(200) not null,
    storage_key varchar(200),
    sha256     varchar(64),
    mime_type  varchar(50),
    size       bigint,
    video_id   varchar(11),
    start_seconds integer,
    created_at timestamp with time zone not null,
    constraint piece_media_kind check (kind in ('AUDIO', 'YOUTUBE')),
    constraint piece_media_content check ((kind = 'AUDIO' and sha256 is not null) or (kind = 'YOUTUBE' and video_id is not null))
);
create index piece_media_piece on piece_media (piece_id, position);
create index piece_media_sha on piece_media (sha256);
