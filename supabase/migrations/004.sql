begin;

-- Remove individual hardcoded year decks now that any year is generated dynamically via `year-YYYY`
delete from public.decks
where slug in ('2025', '2024', '2019', '2016');

commit;
