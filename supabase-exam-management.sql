alter table public.students
  add column if not exists avatar_url text,
  add column if not exists "القسم" text,
  add column if not exists "نوع التسجيل" text,
  add column if not exists "ملاحظة" text;

create table if not exists public.exam_grade_objections (
  id bigint generated always as identity primary key,
  objection_number text not null,
  student_id text not null,
  subject_id uuid not null references public.academic_subjects(id) on delete cascade,
  component text not null,
  old_score numeric(7, 2),
  requested_score numeric(7, 2),
  reason text not null default '',
  status text not null default 'مفتوح'
    check (status in ('مفتوح', 'قيد المراجعة', 'تم الحل', 'مرفوض')),
  resolution_note text not null default '',
  resolved_score numeric(7, 2),
  resolved_by text not null default '',
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint exam_grade_objections_number_unique unique (objection_number)
);

create index if not exists exam_grade_objections_student_idx
  on public.exam_grade_objections (student_id, created_at desc);
create index if not exists exam_grade_objections_subject_idx
  on public.exam_grade_objections (subject_id, status);

alter table public.exam_grade_objections enable row level security;
revoke all on public.exam_grade_objections from anon, authenticated;
grant all on public.exam_grade_objections to service_role;
grant usage, select on sequence public.exam_grade_objections_id_seq to service_role;
