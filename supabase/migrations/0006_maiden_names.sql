-- Optional birth surnames for female family members.

alter table people
  add column if not exists maiden_name text not null default '',
  add column if not exists maiden_name_ar text not null default '';
