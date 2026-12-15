'use client';

import { ChangeEvent, FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import type { Worksheet } from 'exceljs';

type Student = {
  id: string;
  firstName: string;
  fatherName: string;
  familyName: string;
  phone: string;
  email: string;
  year: string;
  className: string;
  academicStatus: 'نشط' | 'متخرج';
};

type Subject = { id: string; name: string; student_year: string };
type AcademicClass = { id: string; name: string; student_year: string };
type Status = {
  student_id: string;
  subject_id: string;
  status: 'حامل' | 'مرفع';
  has_previous_coursework: boolean;
  previous_coursework_score: number | string | null;
};

type Props = {
  supervisorUsername: string;
  supervisorPassword: string;
};

const normalizeHeader = (value: unknown) => String(value ?? '')
  .trim().replace(/\s+/g, '').toLocaleLowerCase()
  .replace(/_/g, '')
  .replace(/الرقمالجامعي|studentid|id/g, 'studentid')
  .replace(/اسمالطالب|firstname|name/g, 'firstname')
  .replace(/اسماب|fathername/g, 'fathername')
  .replace(/الكنية|familyname|lastname/g, 'familyname')
  .replace(/السنهالدراسية|سنة|year/g, 'year')
  .replace(/الفئة|class|category/g, 'class')
  .replace(/متخرج|graduated|status/g, 'graduated');

export default function ExamStaffManagement({ supervisorUsername, supervisorPassword }: Props) {
  const [students, setStudents] = useState<Student[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [classes, setClasses] = useState<AcademicClass[]>([]);
  const [statuses, setStatuses] = useState<Status[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState(false);
  const [query, setQuery] = useState('');
  const [yearFilter, setYearFilter] = useState('');
  const [selectedStudent, setSelectedStudent] = useState<Student | null>(null);
  const [exportOptions, setExportOptions] = useState({ students: true, subjects: true, statuses: true });
  const [subjectDraft, setSubjectDraft] = useState({ id: '', name: '', year: 'أولى' });
  const [statusDraft, setStatusDraft] = useState({
    studentId: '', subjectId: '', status: 'حامل' as 'حامل' | 'مرفع',
    hasPreviousCoursework: false, previousCourseworkScore: '',
  });

  const request = useCallback(async (payload: Record<string, unknown>) => {
    const response = await fetch('/api/supervisor/exam-staff', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      cache: 'no-store',
      body: JSON.stringify({ ...payload, supervisorUsername, supervisorPassword }),
    });
    const result = await response.json() as Record<string, unknown>;
    if (!response.ok || result.success !== true) throw new Error(String(result.error ?? 'exam-staff-request-failed'));
    return result;
  }, [supervisorPassword, supervisorUsername]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const result = await request({ action: 'list' });
      setStudents((result.students ?? []) as Student[]);
      setSubjects((result.subjects ?? []) as Subject[]);
      setClasses((result.classes ?? []) as AcademicClass[]);
      setStatuses((result.statuses ?? []) as Status[]);
      setError(false);
    } catch (cause) {
      setNotice(cause instanceof Error ? cause.message : 'تعذر تحميل بيانات الامتحانات.');
      setError(true);
    } finally {
      setLoading(false);
    }
  }, [request]);

  useEffect(() => { void load(); }, [load]);

  const filteredStudents = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase();
    return students.filter((student) => {
      const text = [student.id, student.firstName, student.fatherName, student.familyName, student.className]
        .join(' ').toLocaleLowerCase();
      return (!needle || text.includes(needle)) && (!yearFilter || student.year === yearFilter);
    });
  }, [query, students, yearFilter]);

  const saveStudent = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selectedStudent) return;
    setSaving(true);
    setNotice('');
    try {
      await request({
        action: 'save-student',
        studentId: selectedStudent.id,
        firstName: selectedStudent.firstName,
        fatherName: selectedStudent.fatherName,
        familyName: selectedStudent.familyName,
        phone: selectedStudent.phone,
        email: selectedStudent.email,
        year: selectedStudent.year,
        className: selectedStudent.className,
        academicStatus: selectedStudent.academicStatus,
      });
      setNotice('تم حفظ بيانات الطالب.');
      setError(false);
      await load();
    } catch (cause) {
      setNotice(cause instanceof Error ? cause.message : 'تعذر حفظ الطالب.');
      setError(true);
    } finally {
      setSaving(false);
    }
  };

  const promote = async (student: Student, targetYear: 'أولى' | 'ثانية', graduated: boolean) => {
    setSaving(true);
    try {
      await request({ action: 'promote-student', studentId: student.id, targetYear, graduated });
      setNotice(graduated ? 'تم تسجيل الطالب متخرجًا.' : `تم نقل الطالب إلى السنة ${targetYear}.`);
      setError(false);
      await load();
    } catch (cause) {
      setNotice(cause instanceof Error ? cause.message : 'تعذر تغيير حالة الطالب.');
      setError(true);
    } finally {
      setSaving(false);
    }
  };

  const saveSubject = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaving(true);
    try {
      await request({ action: 'save-subject', id: subjectDraft.id, name: subjectDraft.name, year: subjectDraft.year });
      setSubjectDraft({ id: '', name: '', year: 'أولى' });
      setNotice('تم حفظ المادة.');
      setError(false);
      await load();
    } catch (cause) {
      setNotice(cause instanceof Error ? cause.message : 'تعذر حفظ المادة.');
      setError(true);
    } finally {
      setSaving(false);
    }
  };

  const saveStatus = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaving(true);
    try {
      await request({
        action: 'save-status',
        studentId: statusDraft.studentId,
        subjectId: statusDraft.subjectId,
        status: statusDraft.status,
        hasPreviousCoursework: statusDraft.hasPreviousCoursework,
        previousCourseworkScore: statusDraft.hasPreviousCoursework ? statusDraft.previousCourseworkScore : null,
      });
      setNotice(statusDraft.hasPreviousCoursework
        ? 'تم تسجيل الطالب حاملًا ويجب تسجيل حضوره عند كل حضور للمادة.'
        : 'تم تسجيل الطالب حاملًا للامتحان النظري والعملي فقط.');
      setError(false);
      await load();
    } catch (cause) {
      setNotice(cause instanceof Error ? cause.message : 'تعذر حفظ حالة المادة.');
      setError(true);
    } finally {
      setSaving(false);
    }
  };

  const importExcel = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setSaving(true);
    setNotice('');
    try {
      const ExcelJS = await import('exceljs');
      const workbook = new ExcelJS.Workbook();
      await workbook.xlsx.load(await file.arrayBuffer());
      const sheet = workbook.worksheets[0];
      if (!sheet) throw new Error('الملف لا يحتوي على ورقة بيانات.');
      const headers = (sheet.getRow(1).values as unknown[]).slice(1).map(normalizeHeader);
      const rows: Array<Record<string, unknown>> = [];
      sheet.eachRow((row, rowNumber) => {
        if (rowNumber === 1) return;
        const values = (row.values as unknown[]).slice(1);
        const record: Record<string, unknown> = {};
        headers.forEach((header, index) => {
          record[header] = values[index];
        });
        const year = String(record.year ?? '').trim();
        const normalizedYear = ['1', '١', 'أولى', 'first'].includes(year) ? 'أولى'
          : ['2', '٢', 'ثانية', 'second'].includes(year) ? 'ثانية' : '';
        if (record.studentid && normalizedYear) {
          rows.push({
            studentId: String(record.studentid).trim(),
            firstName: String(record.firstname ?? '').trim(),
            fatherName: String(record.fathername ?? '').trim(),
            familyName: String(record.familyname ?? '').trim(),
            year: normalizedYear,
            className: String(record.class ?? '').trim(),
            academicStatus: String(record.graduated ?? '').trim() === 'نعم' ? 'متخرج' : 'نشط',
          });
        }
      });
      if (!rows.length) throw new Error('لم يُعثر على صفوف صالحة. استخدم أعمدة: الرقم الجامعي، اسم الطالب، اسم الأب، الكنية، السنة، الفئة.');
      const result = await request({ action: 'import-students', rows });
      setNotice(`تم استيراد ${String(result.updated ?? rows.length)} سجلًا.`);
      setError(false);
      await load();
    } catch (cause) {
      setNotice(cause instanceof Error ? cause.message : 'تعذر استيراد ملف Excel.');
      setError(true);
    } finally {
      setSaving(false);
      event.target.value = '';
    }
  };

  const exportExcel = async () => {
    if (!Object.values(exportOptions).some(Boolean)) {
      setNotice('اختر نوعًا واحدًا على الأقل للتنزيل.');
      setError(true);
      return;
    }
    setSaving(true);
    setNotice('');
    try {
      const ExcelJS = await import('exceljs');
      const workbook = new ExcelJS.Workbook();
      workbook.creator = 'بوابة المعهد التقاني لطب الأسنان';
      workbook.created = new Date();
      const styleSheet = (sheet: Worksheet) => {
        sheet.views = [{ state: 'frozen', ySplit: 1, rightToLeft: true }];
        sheet.pageSetup = { paperSize: 9, orientation: 'landscape', fitToPage: true, fitToWidth: 1 };
        sheet.getRow(1).height = 28;
        sheet.getRow(1).eachCell((cell) => {
          cell.font = { name: 'Arial', size: 12, bold: true, color: { argb: 'FFFFFFFF' } };
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF6B5832' } };
          cell.alignment = { horizontal: 'center', vertical: 'middle', readingOrder: 'rtl' };
        });
      };
      if (exportOptions.students) {
        const sheet = workbook.addWorksheet('الطلاب');
        sheet.columns = [
          { header: 'الرقم الجامعي', key: 'id', width: 18 },
          { header: 'اسم الطالب', key: 'firstName', width: 18 },
          { header: 'اسم الأب', key: 'fatherName', width: 18 },
          { header: 'الكنية', key: 'familyName', width: 18 },
          { header: 'رقم الهاتف', key: 'phone', width: 18 },
          { header: 'البريد الإلكتروني', key: 'email', width: 28 },
          { header: 'السنة الدراسية', key: 'year', width: 16 },
          { header: 'الفئة', key: 'className', width: 14 },
          { header: 'الحالة الأكاديمية', key: 'academicStatus', width: 18 },
        ];
        filteredStudents.forEach((student) => sheet.addRow(student));
        styleSheet(sheet);
      }
      if (exportOptions.subjects) {
        const sheet = workbook.addWorksheet('المواد');
        sheet.columns = [
          { header: 'اسم المادة', key: 'name', width: 32 },
          { header: 'السنة الدراسية', key: 'student_year', width: 18 },
        ];
        subjects.forEach((subject) => sheet.addRow(subject));
        styleSheet(sheet);
      }
      if (exportOptions.statuses) {
        const sheet = workbook.addWorksheet('حالات المواد');
        sheet.columns = [
          { header: 'الرقم الجامعي', key: 'studentId', width: 18 },
          { header: 'اسم الطالب', key: 'studentName', width: 30 },
          { header: 'المادة', key: 'subjectName', width: 32 },
          { header: 'الحالة', key: 'status', width: 16 },
          { header: 'حضوره مطلوب', key: 'attendanceRequired', width: 18 },
          { header: 'درجة الأعمال السابقة', key: 'score', width: 22 },
        ];
        statuses.forEach((item) => sheet.addRow({
          studentId: item.student_id,
          studentName: students.find((student) => student.id === item.student_id)?.firstName ?? '',
          subjectName: subjects.find((subject) => subject.id === item.subject_id)?.name ?? '',
          status: item.status,
          attendanceRequired: item.has_previous_coursework ? 'نعم' : 'لا',
          score: item.previous_coursework_score ?? '',
        }));
        styleSheet(sheet);
      }
      const buffer = await workbook.xlsx.writeBuffer();
      const link = document.createElement('a');
      link.href = URL.createObjectURL(new Blob([buffer], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      }));
      link.download = `بيانات-الامتحانات-${new Date().toISOString().slice(0, 10)}.xlsx`;
      link.click();
      URL.revokeObjectURL(link.href);
      setNotice('تم تنزيل ملف Excel حسب الاختيارات المحددة.');
      setError(false);
    } catch (cause) {
      setNotice(cause instanceof Error ? cause.message : 'تعذر تنزيل ملف Excel.');
      setError(true);
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="admin-dashboard-panel exam-staff-management">
      <div className="admin-dashboard-heading">
        <div><span className="feature-panel-kicker">موظف الامتحانات</span><h1>إدارة الطلاب والمواد</h1><p>تعديل بيانات الطلاب، نقلهم بين السنتين، وتسجيل حالات المواد والحمل.</p></div>
        <button type="button" className="action-button" onClick={() => void load()} disabled={loading}>تحديث</button>
      </div>
      {notice && <p role={error ? 'alert' : 'status'} className={`teacher-account-notice ${error ? 'error' : 'success'}`}>{notice}</p>}
      {loading ? <div className="loading-box">جارٍ تحميل البيانات...</div> : (
        <>
          <div className="student-directory-actions">
            <label className="action-button"><input type="file" accept=".xlsx,.xls" onChange={(event) => void importExcel(event)} hidden />استيراد Excel للطلاب</label>
            <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="بحث بالرقم أو الاسم أو الفئة" />
            <select value={yearFilter} onChange={(event) => setYearFilter(event.target.value)}>
              <option value="">جميع السنوات</option><option value="أولى">أولى</option><option value="ثانية">ثانية</option>
            </select>
          </div>
          <div className="teacher-account-card">
            <h2>تنزيل بيانات Excel</h2>
            <p>اختر الأقسام التي تريد تضمينها في الملف.</p>
            <div className="student-directory-actions">
              {([
                ['students', 'بيانات الطلاب'],
                ['subjects', 'المواد'],
                ['statuses', 'حالات الطلاب في المواد'],
              ] as const).map(([key, label]) => (
                <label className="checkbox-label" key={key}>
                  <input type="checkbox" checked={exportOptions[key]} onChange={(event) => setExportOptions((current) => ({ ...current, [key]: event.target.checked }))} />
                  {label}
                </label>
              ))}
              <button type="button" className="action-button primary" onClick={() => void exportExcel()} disabled={saving}>
                {saving ? 'جارٍ تجهيز الملف...' : 'تنزيل Excel'}
              </button>
            </div>
          </div>
          <div className="teacher-account-list">
            {filteredStudents.map((student) => (
              <article className="teacher-account-card" key={student.id}>
                <div className="teacher-account-card-heading">
                  <strong>{[student.firstName, student.fatherName, student.familyName].filter(Boolean).join(' ') || student.id}</strong>
                  <span>{student.id} · السنة {student.year || 'غير محددة'} · الفئة {student.className || 'غير محددة'} · {student.academicStatus}</span>
                </div>
                <div className="student-directory-actions">
                  <button type="button" className="action-button" onClick={() => setSelectedStudent({ ...student })}>تعديل البيانات</button>
                  <button type="button" className="action-button" disabled={saving || student.year === 'ثانية'} onClick={() => void promote(student, 'ثانية', false)}>نقل إلى ثانية</button>
                  <button type="button" className="action-button danger" disabled={saving || student.academicStatus === 'متخرج'} onClick={() => void promote(student, student.year as 'أولى' | 'ثانية', true)}>تسجيل متخرج</button>
                  <button type="button" className="action-button" disabled={saving || student.academicStatus !== 'متخرج'} onClick={() => void promote(student, student.year as 'أولى' | 'ثانية', false)}>إلغاء التخرج</button>
                </div>
                {selectedStudent?.id === student.id && (
                  <form className="teacher-account-card" onSubmit={(event) => void saveStudent(event)}>
                    <h2>تعديل بيانات الطالب {selectedStudent.id}</h2>
                    {([
                      ['firstName', 'اسم الطالب'], ['fatherName', 'اسم الأب'], ['familyName', 'الكنية'],
                      ['phone', 'رقم الهاتف'], ['email', 'البريد الإلكتروني'],
                    ] as const).map(([key, label]) => (
                      <label key={key}><span>{label}</span><input value={selectedStudent[key]} onChange={(event) => setSelectedStudent({ ...selectedStudent, [key]: event.target.value })} /></label>
                    ))}
                    <label><span>السنة الدراسية</span><select value={selectedStudent.year} onChange={(event) => setSelectedStudent({ ...selectedStudent, year: event.target.value, className: '' })}><option value="أولى">أولى</option><option value="ثانية">ثانية</option></select></label>
                    <label><span>الفئة</span>
                      <select value={selectedStudent.className} onChange={(event) => setSelectedStudent({ ...selectedStudent, className: event.target.value })}>
                        <option value="">بدون فئة</option>
                        {classes.filter((academicClass) => academicClass.student_year === selectedStudent.year)
                          .map((academicClass) => <option key={academicClass.id} value={academicClass.name}>{academicClass.name}</option>)}
                      </select>
                    </label>
                    <label><span>حالة الطالب</span><select value={selectedStudent.academicStatus} onChange={(event) => setSelectedStudent({ ...selectedStudent, academicStatus: event.target.value as 'نشط' | 'متخرج' })}><option value="نشط">غير متخرج</option><option value="متخرج">متخرج</option></select></label>
                    <div className="student-directory-actions"><button type="submit" className="action-button primary" disabled={saving}>حفظ البيانات</button><button type="button" className="action-button" onClick={() => setSelectedStudent(null)}>إلغاء</button></div>
                  </form>
                )}
              </article>
            ))}
          </div>

          {!subjectDraft.id && (
            <form className="teacher-account-card" onSubmit={(event) => void saveSubject(event)}>
              <h2>إضافة مادة</h2>
              <label><span>اسم المادة</span><input value={subjectDraft.name} onChange={(event) => setSubjectDraft({ ...subjectDraft, name: event.target.value })} required /></label>
              <label><span>السنة الدراسية</span><select value={subjectDraft.year} onChange={(event) => setSubjectDraft({ ...subjectDraft, year: event.target.value })}><option value="أولى">أولى</option><option value="ثانية">ثانية</option></select></label>
              <button type="submit" className="action-button primary" disabled={saving}>حفظ المادة</button>
            </form>
          )}
          <div className="teacher-account-list">{subjects.map((subject) => (
            <article className="teacher-account-card" key={subject.id}>
              <div className="teacher-account-card-heading"><strong>{subject.name}</strong><span>السنة {subject.student_year}</span></div>
              {subjectDraft.id === subject.id ? (
                <form onSubmit={(event) => void saveSubject(event)}>
                  <h2>تعديل المادة</h2>
                  <label><span>اسم المادة</span><input value={subjectDraft.name} onChange={(event) => setSubjectDraft({ ...subjectDraft, name: event.target.value })} required /></label>
                  <label><span>السنة الدراسية</span><select value={subjectDraft.year} onChange={(event) => setSubjectDraft({ ...subjectDraft, year: event.target.value })}><option value="أولى">أولى</option><option value="ثانية">ثانية</option></select></label>
                  <div className="student-directory-actions"><button type="submit" className="action-button primary" disabled={saving}>حفظ المادة</button><button type="button" className="action-button" onClick={() => setSubjectDraft({ id: '', name: '', year: 'أولى' })}>إلغاء</button></div>
                </form>
              ) : (
                <button type="button" className="action-button" onClick={() => setSubjectDraft({ id: subject.id, name: subject.name, year: subject.student_year })}>تعديل</button>
              )}
            </article>
          ))}</div>

          <form className="teacher-account-card" onSubmit={(event) => void saveStatus(event)}>
            <h2>حالة طالب في مادة حامل</h2>
            <label><span>الطالب</span><select value={statusDraft.studentId} onChange={(event) => setStatusDraft({ ...statusDraft, studentId: event.target.value })} required><option value="">اختر الطالب</option>{students.map((student) => <option key={student.id} value={student.id}>{student.firstName} — {student.id}</option>)}</select></label>
            <label><span>المادة</span><select value={statusDraft.subjectId} onChange={(event) => setStatusDraft({ ...statusDraft, subjectId: event.target.value })} required><option value="">اختر المادة</option>{subjects.map((subject) => <option key={subject.id} value={subject.id}>{subject.name} — {subject.student_year}</option>)}</select></label>
            <label><span>الحالة</span><select value={statusDraft.status} onChange={(event) => setStatusDraft({ ...statusDraft, status: event.target.value as 'حامل' | 'مرفع' })}><option value="حامل">حامل</option><option value="مرفع">مرفع</option></select></label>
            <label className="checkbox-label"><input type="checkbox" checked={statusDraft.hasPreviousCoursework} onChange={(event) => setStatusDraft({ ...statusDraft, hasPreviousCoursework: event.target.checked })} />قدم الطالب أعمالًا سابقة ويجب تسجيل حضوره للمادة</label>
            {statusDraft.hasPreviousCoursework && <label><span>درجة الأعمال السابقة</span><input type="number" min="0" max="1000" step="0.01" value={statusDraft.previousCourseworkScore} onChange={(event) => setStatusDraft({ ...statusDraft, previousCourseworkScore: event.target.value })} required /></label>}
            <button type="submit" className="action-button primary" disabled={saving}>حفظ حالة المادة</button>
          </form>
          <div className="teacher-account-list">{statuses.map((item) => (
            <article className="teacher-account-card" key={`${item.student_id}-${item.subject_id}`}>
              <div className="teacher-account-card-heading"><strong>{students.find((student) => student.id === item.student_id)?.firstName || item.student_id}</strong><span>{subjects.find((subject) => subject.id === item.subject_id)?.name || item.subject_id} · {item.status} · {item.has_previous_coursework ? 'حضوره مطلوب' : 'امتحان نظري/عملي فقط'}</span></div>
            </article>
          ))}</div>
        </>
      )}
    </section>
  );
}
