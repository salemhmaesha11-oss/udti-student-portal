import { NextResponse } from 'next/server';
import { randomUUID } from 'crypto';
import { createSupabaseAdminClient } from '../../../../lib/supabaseAdmin';
import { verifySupervisorCredentials } from '../../../../lib/supervisorAuth';

export const dynamic = 'force-dynamic';

const clean = (value: unknown) => String(value ?? '').trim();
const normalize = (value: unknown) => clean(value).replace(/\s+/g, '').toLocaleLowerCase();
const validYear = (value: unknown): value is 'أولى' | 'ثانية' => value === 'أولى' || value === 'ثانية';
const validAcademicStatus = (value: unknown): value is 'نشط' | 'متخرج' => value === 'نشط' || value === 'متخرج';
const examStaffDegrees = ['امتحانات', 'امتحان', 'exam', 'examstaff', 'exams', 'examemployee', 'موظفامتحانات'];
const gradeComponents = {
  card: { label: 'علامة البطاقة', ceiling: 'max_card', included: 'include_card' },
  activity: { label: 'علامة النشاط', ceiling: 'max_activity', included: 'include_activity' },
  theoryStudy: { label: 'مذاكرة نظرية', ceiling: 'max_theory_study', included: 'include_theory_study' },
  practicalStudy: { label: 'مذاكرة عملية', ceiling: 'max_practical_study', included: 'include_practical_study' },
  theoryExam: { label: 'امتحان نظري', ceiling: 'max_theory_exam', included: 'include_theory_exam' },
  practicalExam: { label: 'امتحان عملي', ceiling: 'max_practical_exam', included: 'include_practical_exam' },
  labCommitment: { label: 'الحضور والالتزام المخبري', ceiling: 'max_lab_commitment', included: 'include_lab_commitment' },
} as const;
type GradeComponent = keyof typeof gradeComponents;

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
    ['القسم', 'department'],
    ['نوع التسجيل', 'registrationType'],
    ['ملاحظة', 'note'],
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
      const [studentsResult, subjectsResult, classesResult, statusesResult, gradesResult, objectionsResult, teachersResult] = await Promise.all([
        supabase.from('students')
          .select('"الرقم الجامعي", "اسم الطالب", "اسم الاب", "الكنية", "رقم الهاتف", "البريد الإلكتروني", "السنه الدراسية", "الفئة", "القسم", "نوع التسجيل", "ملاحظة", academic_status, avatar_url')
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
        supabase.from('teacher_subject_grades')
          .select('id, subject_id, student_id, component, score, max_score, entered_by, updated_at')
          .order('updated_at', { ascending: false }),
        supabase.from('exam_grade_objections')
          .select('*')
          .order('created_at', { ascending: false }),
        supabase.from('teachers')
          .select('id, teacher_name')
          .order('teacher_name'),
      ]);
      const failed = [studentsResult, subjectsResult, classesResult, statusesResult, gradesResult, objectionsResult, teachersResult].find((result) => result.error);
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
          department: clean(row['القسم']),
          registrationType: clean(row['نوع التسجيل']),
          note: clean(row['ملاحظة']),
          avatarUrl: clean(row.avatar_url),
          academicStatus: validAcademicStatus(row.academic_status) ? row.academic_status : 'نشط',
        })),
        subjects: subjectsResult.data ?? [],
        classes: classesResult.data ?? [],
        statuses: statusesResult.data ?? [],
        grades: (gradesResult.data ?? []).map((grade) => ({
          ...grade,
          entered_by_name: (teachersResult.data ?? []).find((teacher) => teacher.id === grade.entered_by)?.teacher_name ?? '',
        })),
        objections: objectionsResult.data ?? [],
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
      let uploadedAvatarPath = '';
      if (body.avatar !== undefined && body.avatar !== null && body.avatar !== '') {
        const avatar = clean(body.avatar);
        const match = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(avatar);
        if (!match) return errorResponse('invalid-student-avatar', 400);
        const bytes = Buffer.from(match[2], 'base64');
        if (!bytes.length || bytes.length > 2 * 1024 * 1024) return errorResponse('student-avatar-too-large', 413);
        const extension = match[1] === 'jpeg' ? 'jpg' : match[1];
        uploadedAvatarPath = `${id}/${randomUUID()}.${extension}`;
        const { error: uploadError } = await supabase.storage.from('avatars').upload(uploadedAvatarPath, bytes, {
          contentType: `image/${match[1]}`,
          cacheControl: '3600',
          upsert: false,
        });
        if (uploadError) return errorResponse('student-avatar-upload-failed', 500);
        payload.avatar_url = supabase.storage.from('avatars').getPublicUrl(uploadedAvatarPath).data.publicUrl;
      }
      const { data, error } = await supabase.from('students')
        .update(payload)
        .eq('الرقم الجامعي', id)
        .select('الرقم الجامعي')
        .maybeSingle();
      if (error) {
        if (uploadedAvatarPath) await supabase.storage.from('avatars').remove([uploadedAvatarPath]);
        return errorResponse('student-save-failed', 500);
      }
      if (!data) {
        if (uploadedAvatarPath) await supabase.storage.from('avatars').remove([uploadedAvatarPath]);
        return errorResponse('student-not-found', 404);
      }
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
        || (hasPreviousCoursework && (previousCourseworkScore === null || !Number.isFinite(previousCourseworkScore) || previousCourseworkScore < 0))
        || (!hasPreviousCoursework && previousCourseworkScore !== null)) {
        return errorResponse('invalid-student-subject-status', 400);
      }
      const [studentResult, subjectResult] = await Promise.all([
        supabase.from('students').select('"الرقم الجامعي"').eq('الرقم الجامعي', studentId).maybeSingle(),
        supabase.from('academic_subjects').select('id').eq('id', subjectId).maybeSingle(),
      ]);
      if (studentResult.error || subjectResult.error) return errorResponse('student-subject-status-load-failed', 500);
      if (!studentResult.data) return errorResponse('student-not-found', 404);
      if (!subjectResult.data) return errorResponse('subject-not-found', 404);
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

    if (action === 'save-exam-grade') {
      const studentId = clean(body.studentId);
      const subjectId = clean(body.subjectId);
      const component = clean(body.component) as GradeComponent;
      const score = Number(body.score);
      const objectionNumber = clean(body.objectionNumber);
      if (!studentId || !subjectId || !Object.prototype.hasOwnProperty.call(gradeComponents, component)
        || !Number.isFinite(score) || score < 0) return errorResponse('invalid-exam-grade', 400);
      const [settingsResult, studentResult] = await Promise.all([
        supabase.from('teacher_subject_grade_settings').select('*').eq('subject_id', subjectId).maybeSingle(),
        supabase.from('students').select('"الرقم الجامعي"').eq('الرقم الجامعي', studentId).maybeSingle(),
      ]);
      if (settingsResult.error || studentResult.error) return errorResponse('exam-grade-load-failed', 500);
      if (!settingsResult.data || !studentResult.data) return errorResponse('exam-grade-context-not-found', 404);
      const info = gradeComponents[component];
      if (settingsResult.data[info.included] !== true) return errorResponse('grade-component-disabled', 400);
      const maxScore = Number(settingsResult.data[info.ceiling]);
      if (!Number.isFinite(maxScore) || maxScore <= 0 || score > maxScore) return errorResponse('grade-exceeds-maximum', 400);
      const enteredBy = clean(settingsResult.data.teacher_id);
      if (!enteredBy) return errorResponse('exam-grade-teacher-missing', 409);
      const existingGrade = await supabase.from('teacher_subject_grades')
        .select('score')
        .eq('subject_id', subjectId)
        .eq('student_id', studentId)
        .eq('component', component)
        .maybeSingle();
      if (existingGrade.error) return errorResponse('exam-grade-load-failed', 500);
      if (existingGrade.data && !objectionNumber) return errorResponse('grade-update-objection-required', 400);
      if (existingGrade.data) {
        const { data: objection, error: objectionLookupError } = await supabase.from('exam_grade_objections')
          .select('*').eq('objection_number', objectionNumber).maybeSingle();
        if (objectionLookupError) return errorResponse('grade-objection-load-failed', 500);
        if (objection) {
          if (clean(objection.student_id) !== studentId || clean(objection.subject_id) !== subjectId
            || clean(objection.component) !== component) return errorResponse('grade-objection-context-mismatch', 409);
        } else {
          const { error: objectionCreateError } = await supabase.from('exam_grade_objections').insert({
            objection_number: objectionNumber,
            student_id: studentId,
            subject_id: subjectId,
            component,
            old_score: Number(existingGrade.data.score),
            requested_score: score,
            reason: 'تصحيح علامة من قبل موظف الامتحانات',
            status: 'تم الحل',
            resolution_note: 'تم تصحيح العلامة المرتبطة بالاعتراض',
            resolved_score: score,
            resolved_by: username,
            resolved_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          });
          if (objectionCreateError) return errorResponse('grade-objection-save-failed', 409);
        }
      }
      const { data, error } = await supabase.from('teacher_subject_grades').upsert({
        subject_id: subjectId,
        student_id: studentId,
        component,
        score,
        max_score: maxScore,
        entered_by: enteredBy,
        updated_at: new Date().toISOString(),
      }, { onConflict: 'subject_id,student_id,component' })
        .select('id, subject_id, student_id, component, score, max_score, updated_at')
        .single();
      if (error) return errorResponse('exam-grade-save-failed', 500);
      return NextResponse.json({ success: true, grade: data });
    }

    if (action === 'create-grade-objection') {
      const studentId = clean(body.studentId);
      const subjectId = clean(body.subjectId);
      const component = clean(body.component);
      const objectionNumber = clean(body.objectionNumber);
      const reason = clean(body.reason);
      if (!studentId || !subjectId || !objectionNumber
        || !Object.prototype.hasOwnProperty.call(gradeComponents, component)) {
        return errorResponse('invalid-grade-objection', 400);
      }
      const oldScore = body.oldScore === null || body.oldScore === '' ? null : Number(body.oldScore);
      const requestedScore = body.requestedScore === null || body.requestedScore === '' ? null : Number(body.requestedScore);
      const payload = {
        objection_number: objectionNumber,
        student_id: studentId,
        subject_id: subjectId,
        component,
        old_score: oldScore,
        requested_score: requestedScore,
        reason,
        status: 'مفتوح',
        updated_at: new Date().toISOString(),
      };
      const { data, error } = await supabase.from('exam_grade_objections').upsert(payload, {
        onConflict: 'objection_number',
      }).select('*').single();
      if (error) return errorResponse('grade-objection-save-failed', 409);
      return NextResponse.json({ success: true, objection: data });
    }

    if (action === 'update-grade-by-objection') {
      const objectionNumber = clean(body.objectionNumber);
      const resolvedScore = Number(body.resolvedScore);
      const resolutionNote = clean(body.resolutionNote);
      let studentId = clean(body.studentId);
      let subjectId = clean(body.subjectId);
      let component = clean(body.component) as GradeComponent;
      if (!objectionNumber || !Number.isFinite(resolvedScore) || resolvedScore < 0) {
        return errorResponse('invalid-objection-grade-update', 400);
      }
      const objectionLookup = await supabase.from('exam_grade_objections')
        .select('*').eq('objection_number', objectionNumber).maybeSingle();
      if (objectionLookup.error) return errorResponse('grade-objection-load-failed', 500);
      let objection = objectionLookup.data;
      if (objection) {
        studentId = clean(objection.student_id) || studentId;
        subjectId = clean(objection.subject_id) || subjectId;
        component = (clean(objection.component) || component) as GradeComponent;
      } else {
        if (!studentId || !subjectId || !Object.prototype.hasOwnProperty.call(gradeComponents, component)) {
          return errorResponse('grade-objection-context-required', 400);
        }
        const { data: createdObjection, error: createError } = await supabase.from('exam_grade_objections').insert({
          objection_number: objectionNumber,
          student_id: studentId,
          subject_id: subjectId,
          component,
          old_score: null,
          requested_score: null,
          reason: 'تم إنشاء تسجيل الاعتراض عند تعديل العلامة',
          status: 'مفتوح',
          updated_at: new Date().toISOString(),
        }).select('*').single();
        if (createError) return errorResponse('grade-objection-save-failed', 409);
        objection = createdObjection;
      }
      const settingsResult = await supabase.from('teacher_subject_grade_settings')
        .select('*').eq('subject_id', subjectId).maybeSingle();
      if (settingsResult.error || !settingsResult.data) return errorResponse('exam-grade-context-not-found', 404);
      const info = gradeComponents[component];
      if (!info || settingsResult.data[info.included] !== true) return errorResponse('grade-component-disabled', 400);
      const maxScore = Number(settingsResult.data[info.ceiling]);
      if (!Number.isFinite(maxScore) || maxScore <= 0 || resolvedScore > maxScore) {
        return errorResponse('grade-exceeds-maximum', 400);
      }
      const enteredBy = clean(settingsResult.data.teacher_id);
      if (!enteredBy) return errorResponse('exam-grade-teacher-missing', 409);
      const currentGradeResult = await supabase.from('teacher_subject_grades')
        .select('score')
        .eq('subject_id', subjectId)
        .eq('student_id', studentId)
        .eq('component', component)
        .maybeSingle();
      if (currentGradeResult.error) return errorResponse('exam-grade-load-failed', 500);
      const oldScore = currentGradeResult.data?.score === undefined
        ? null
        : Number(currentGradeResult.data.score);
      const { error: gradeError } = await supabase.from('teacher_subject_grades').upsert({
        subject_id: subjectId,
        student_id: studentId,
        component,
        score: resolvedScore,
        max_score: maxScore,
        entered_by: enteredBy,
        updated_at: new Date().toISOString(),
      }, { onConflict: 'subject_id,student_id,component' });
      if (gradeError) return errorResponse('exam-grade-objection-update-failed', 500);
      const { error: closeError } = await supabase.from('exam_grade_objections').update({
        status: 'تم الحل',
        student_id: studentId,
        subject_id: subjectId,
        component,
        old_score: objection.old_score === null ? oldScore : objection.old_score,
        requested_score: resolvedScore,
        resolution_note: resolutionNote,
        resolved_score: resolvedScore,
        resolved_by: username,
        resolved_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      }).eq('id', objection.id);
      if (closeError) return errorResponse('grade-objection-close-failed', 500);
      return NextResponse.json({ success: true });
    }

    if (action === 'import-grades') {
      const rows = Array.isArray(body.rows) ? body.rows as Array<Record<string, unknown>> : [];
      if (!rows.length || rows.length > 1000) return errorResponse('invalid-grade-import', 400);
      let updated = 0;
      for (const row of rows) {
        const studentId = clean(row.studentId);
        const subjectId = clean(row.subjectId);
        const component = clean(row.component) as GradeComponent;
        const score = Number(row.score);
        if (!studentId || !subjectId || !Object.prototype.hasOwnProperty.call(gradeComponents, component)
          || !Number.isFinite(score) || score < 0) return errorResponse('invalid-grade-import-row', 400);
        const [settingsResult, studentResult] = await Promise.all([
          supabase.from('teacher_subject_grade_settings').select('*').eq('subject_id', subjectId).maybeSingle(),
          supabase.from('students').select('"الرقم الجامعي"').eq('الرقم الجامعي', studentId).maybeSingle(),
        ]);
        if (settingsResult.error || studentResult.error) return errorResponse('grade-import-load-failed', 500);
        if (!settingsResult.data || !studentResult.data) return errorResponse('grade-import-context-not-found', 404);
        const info = gradeComponents[component];
        if (settingsResult.data[info.included] !== true) return errorResponse('grade-component-disabled', 400);
        const maxScore = Number(settingsResult.data[info.ceiling]);
        if (!Number.isFinite(maxScore) || maxScore <= 0 || score > maxScore) return errorResponse('grade-exceeds-maximum', 400);
        const enteredBy = clean(settingsResult.data.teacher_id);
        if (!enteredBy) return errorResponse('exam-grade-teacher-missing', 409);
        const { error } = await supabase.from('teacher_subject_grades').upsert({
          subject_id: subjectId,
          student_id: studentId,
          component,
          score,
          max_score: maxScore,
          entered_by: enteredBy,
          updated_at: new Date().toISOString(),
        }, { onConflict: 'subject_id,student_id,component' });
        if (error) return errorResponse('grade-import-save-failed', 500);
        updated += 1;
      }
      return NextResponse.json({ success: true, updated });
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
