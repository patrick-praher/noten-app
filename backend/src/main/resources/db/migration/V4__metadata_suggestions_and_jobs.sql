-- Metadata suggestions extracted from files (FR-11) and the background jobs that produce them.

create table metadata_suggestion
(
    id           uuid primary key,
    piece_id     uuid         not null references piece (id) on delete cascade,
    field        varchar(20)  not null,
    value        varchar(300) not null,
    source       varchar(20)  not null,
    confidence   real         not null check (confidence between 0 and 1),
    status       varchar(10)  not null default 'PENDING',
    auto_applied boolean      not null default false,
    created_at   timestamptz  not null default now()
);
-- re-running an extraction must not repeat a value, and must keep earlier decisions
create unique index metadata_suggestion_value_uidx on metadata_suggestion (piece_id, field, lower(value));

create table job
(
    id          uuid primary key,
    owner       varchar(255) not null,
    type        varchar(30)  not null,
    status      varchar(10)  not null,
    piece_id    uuid references piece (id) on delete cascade,
    error       text,
    created_at  timestamptz  not null default now(),
    finished_at timestamptz
);
create index job_unfinished_idx on job (status) where status in ('QUEUED', 'RUNNING');
