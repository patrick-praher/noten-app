-- A sheet file can show a page range of the stored document (songbook split into pieces).
alter table sheet_file
    add column first_page integer,
    add column last_page  integer,
    add constraint sheet_file_page_range_chk
        check (first_page is null or first_page >= 1),
    add constraint sheet_file_page_range_order_chk
        check (last_page is null or last_page >= coalesce(first_page, 1));
