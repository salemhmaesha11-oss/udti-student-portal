alter table public.students
  add column if not exists academic_status text not null default 'نشط';

alter table public.academic_subjects
  alter column teacher_id drop not null;

create index if not exists students_academic_status_idx
  on public.students (academic_status);
