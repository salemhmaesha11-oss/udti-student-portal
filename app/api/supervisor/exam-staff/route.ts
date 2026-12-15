import { NextResponse } from 'next/server';
import { createSupabaseAdminClient } from '../../../../lib/supabaseAdmin';
import { verifySupervisorCredentials } from '../../../../lib/supervisorAuth';

export const dynamic = 'force-dynamic';

const clean = (value: unknown) => String(value ?? '').trim();
const normalize = (value: unknown) => clean(value).replace(/\s+/g, '').toLocaleLowerCase();
const validYear = (value: unknown): value is 'أولى' | 'ثانية' => value === 'أولى' || value === 'ثانية';
const validAcademicStatus = (value: unknown): value is 'نشط' | 'متخرج' => value === 'نشط' || value === 'متخرج';
const examStaffDegrees = ['امتحانات', 'امتحان', 'exam', 'examstaff', 'exams', 'examemployee', 'موظفامتحانات'];

const errorResponse = (error: string, status = 400) => NextResponse.json({ success: false, error }, { status });

const isExamStaff = (degree: string) => examStaffDegrees.includes(normalize(degree))
  || normalize(degree).includes('امتحانات')
  || normalize(degree).includes('exam');

const studentPayload = (body: Record<string, unknown>) => {
  const payload: Record<string, unknown> = {};
  const fields: Array<[string, string]> = [
    ['اسم الطالب', 'firstName'],
    ['اسم الاب', 'fatherName'],
    ['الكنية', 'familyName'],
    ['رقم الهاتف', 'phone'],
    ['البريد الإلكتروني', 'email'],
  ];
  for (const [column, key] of fields) {
    if (body[key] !== undefined) payload[column] = clean(body[key]);
  }
  if (body.year !== undefined) payload['السنه الدراسية'] = clean(body.year);
  if (body.className !== undefined) payload['الفئة'] = clean(body.className);
  if (body.academicStatus !== undefined) payload.academic_status = clean(body.academicStatus);
  return payload;
};

export async function POST(request: Request) {
  try {
    let body: Record<string, unknown>;
    try {
      body = await request.json() as Record<string, unknown>;
    } catch {
      return errorResponse('invalid-json-body', 400);
    }
    const action = clean(body.action);
    const username = clean(body.supervisorUsername);
    const password = clean(body.supervisorPassword);
    if (!username || !password) return errorResponse('supervisor-credentials-required', 400);

    const supabase = createSupabaseAdminClient();
    if (!supabase) return errorResponse('exam-staff-server-key-missing', 503);
    const verification = await verifySupervisorCredentials(supabase, username, password);
    if (verification.failed) return errorResponse('supervisor-lookup-failed', 500);
    if (!verification.valid || !isExamStaff(verification.degree ?? '')) {
      return errorResponse('exam-staff-credentials-invalid', 401);
    }

    if (action === 'list') {
      const [studentsResult, subjectsResult, classesResult, statusesResult] = await Promise.all([
        supabase.from('students')
          .select('"الرقم الجامعي", "اسم الطالب", "اسم الاب", "الكنية", "رقم الهاتف", "البريد الإلكتروني", "السنه الدراسية", "الفئة", academic_status')
          .order('الرقم الجامعي'),
        supabase.from('academic_subjects')
          .select('id, name, student_year')
          .order('student_year')
          .order('name'),
        supabase.from('student_classes')
          .select('id, name, student_year')
          .order('student_year')
          .order('name'),
        supabase.from('student_subject_statuses')
          .select('student_id, subject_id, status, has_previous_coursework, previous_coursework_score, updated_at')
          .order('updated_at', { ascending: false }),
      ]);
      const failed = [studentsResult, subjectsResult, classesResult, statusesResult].find((result) => result.error);
      if (failed?.error) {
        console.error('EXAM_STAFF_LIST_FAILED:', failed.error);
        return errorResponse('exam-staff-list-failed', 500);
      }
      return NextResponse.json({
        success: true,
        students: (studentsResult.data ?? []).map((row) => ({
          id: clean(row['الرقم الجامعي']),
          firstName: clean(row['اسم الطالب']),
          fatherName: clean(row['اسم الاب']),
          familyName: clean(row['الكنية']),
          phone: clean(row['رقم الهاتف']),
          email: clean(row['البريد الإلكتروني']),
          year: clean(row['السنه الدراسية']),
          className: clean(row['الفئة']),
          academicStatus: validAcademicStatus(row.academic_status) ? row.academic_status : 'نشط',
        })),
        subjects: subjectsResult.data ?? [],
        classes: classesResult.data ?? [],
        statuses: statusesResult.data ?? [],
      });
    }

    if (action === 'save-subject') {
      const id = clean(body.id);
      const name = clean(body.name);
      const year = body.year;
      if (!name || !validYear(year)) return errorResponse('invalid-subject', 400);
      const payload = { name, student_year: year, teacher_id: null, updated_at: new Date().toISOString() };
      const result = id
        ? await supabase.from('academic_subjects').update(payload).eq('id', id).select('id').maybeSingle()
        : await supabase.from('academic_subjects').insert(payload).select('id').single();
      if (result.error) return errorResponse('subject-save-failed', 409);
      if (!result.data) return errorResponse('subject-not-found', 404);
      return NextResponse.json({ success: true, subject: result.data });
    }

    if (action === 'delete-subject') {
      const id = clean(body.id);
      if (!id) return errorResponse('invalid-subject', 400);
      const { error } = await supabase.from('academic_subjects').delete().eq('id', id);
      if (error) return errorResponse('subject-delete-failed', 500);
      return NextResponse.json({ success: true });
    }

    if (action === 'save-student') {
      const id = clean(body.studentId);
      const payload = studentPayload(body);
      if (!id || !payload['السنه الدراسية'] || !validYear(payload['السنه الدراسية'])
        || (payload.academic_status !== undefined && !validAcademicStatus(payload.academic_status))) {
        return errorResponse('invalid-student', 400);
      }
      const { data, error } = await supabase.from('students')
        .update(payload)
        .eq('الرقم الجامعي', id)
        .select('الرقم الجامعي')
        .maybeSingle();
      if (error) return errorResponse('student-save-failed', 500);
      if (!data) return errorResponse('student-not-found', 404);
      return NextResponse.json({ success: true });
    }

    if (action === 'promote-student') {
      const id = clean(body.studentId);
      const targetYear = body.targetYear;
      const graduated = body.graduated === true;
      if (!id || (targetYear !== undefined && !validYear(targetYear))) return errorResponse('invalid-promotion', 400);
      const payload: Record<string, unknown> = {
        academic_status: graduated ? 'متخرج' : 'نشط',
      };
      if (targetYear !== undefined) payload['السنه الدراسية'] = targetYear;
      const { data, error } = await supabase.from('students')
        .update(payload)
        .eq('الرقم الجامعي', id)
        .select('الرقم الجامعي')
        .maybeSingle();
      if (error) return errorResponse('student-promotion-failed', 500);
      if (!data) return errorResponse('student-not-found', 404);
      return NextResponse.json({ success: true });
    }

    if (action === 'save-status') {
      const studentId = clean(body.studentId);
      const subjectId = clean(body.subjectId);
      const status = clean(body.status);
      const hasPreviousCoursework = body.hasPreviousCoursework === true;
      const previousCourseworkScore = body.previousCourseworkScore === null || body.previousCourseworkScore === ''
        ? null
        : Number(body.previousCourseworkScore);
      if (!studentId || !subjectId || !['حامل', 'مرفع'].includes(status)
        || (hasPreviousCoursework && (previousCourseworkScore === null || !Number.isFinite(previousCourseworkScore)))
        || (!hasPreviousCoursework && previousCourseworkScore !== null)) {
        return errorResponse('invalid-student-subject-status', 400);
      }
      const payload = {
        student_id: studentId,
        subject_id: subjectId,
        status,
        has_previous_coursework: hasPreviousCoursework,
        previous_coursework_score: hasPreviousCoursework ? previousCourseworkScore : null,
        updated_at: new Date().toISOString(),
      };
      const { error } = await supabase.from('student_subject_statuses')
        .upsert(payload, { onConflict: 'student_id,subject_id' });
      if (error) return errorResponse('student-subject-status-save-failed', 500);
      return NextResponse.json({ success: true });
    }

    if (action === 'import-students') {
      const rows = Array.isArray(body.rows) ? body.rows as Array<Record<string, unknown>> : [];
      if (!rows.length || rows.length > 1000) return errorResponse('invalid-import', 400);
      let updated = 0;
      for (const row of rows) {
        const id = clean(row.studentId);
        const year = clean(row.year);
        if (!id || !validYear(year)) return errorResponse('invalid-import-row', 400);
        const payload = {
          'اسم الطالب': clean(row.firstName),
          'اسم الاب': clean(row.fatherName),
          'الكنية': clean(row.familyName),
          'السنه الدراسية': year,
          'الفئة': clean(row.className),
          academic_status: validAcademicStatus(row.academicStatus) ? row.academicStatus : 'نشط',
        };
        const { data, error } = await supabase.from('students')
          .update(payload)
          .eq('الرقم الجامعي', id)
          .select('الرقم الجامعي')
          .maybeSingle();
        if (error) return errorResponse('student-import-failed', 500);
        if (data) updated += 1;
      }
      return NextResponse.json({ success: true, updated });
    }

    return errorResponse('invalid-action', 400);
  } catch (error) {
    console.error('EXAM_STAFF_REQUEST_FAILED:', error);
    return errorResponse('exam-staff-request-failed', 500);
  }
}
