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
  department: string;
  registrationType: string;
  note: string;
  avatarUrl: string;
};

type Subject = { id: string; name: string; student_year: string };
type AcademicClass = { id: string; name: string; student_year: string };
type ExamGrade = {
  id: number; subject_id: string; student_id: string; component: string;
  score: number; max_score: number; updated_at: string;
  entered_by: string; entered_by_name?: string;
};
type GradeObjection = {
  id: number; objection_number: string; student_id: string; subject_id: string; component: string;
  old_score: number | null; requested_score: number | null; reason: string; status: string;
  resolution_note: string; resolved_score: number | null; resolved_by: string;
};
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
  .replace(/متخرج|graduated|status/g, 'graduated')
  .replace(/معرفالمادة|subjectid/g, 'subjectid')
  .replace(/اسمالمادة|المادة|subjectname/g, 'subjectname')
  .replace(/نوعالعلامة|component|type/g, 'component')
  .replace(/العلامة|score|mark/g, 'score');

export default function ExamStaffManagement({ supervisorUsername, supervisorPassword }: Props) {
  const [students, setStudents] = useState<Student[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [classes, setClasses] = useState<AcademicClass[]>([]);
  const [statuses, setStatuses] = useState<Status[]>([]);
  const [grades, setGrades] = useState<ExamGrade[]>([]);
  const [objections, setObjections] = useState<GradeObjection[]>([]);
  const [studentAvatar, setStudentAvatar] = useState('');
  const [examGradeDraft, setExamGradeDraft] = useState({ studentId: '', subjectId: '', component: 'theoryExam', score: '', objectionNumber: '' });
  const [objectionUpdateDraft, setObjectionUpdateDraft] = useState({
    number: '', studentId: '', subjectId: '', component: 'theoryExam',
    resolvedScore: '', note: '', currentScore: '',
  });
  const [activeView, setActiveView] = useState<'students' | 'subjects' | 'carry' | 'grades' | 'objections' | 'export'>('students');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState(false);
  const [query, setQuery] = useState('');
  const [yearFilter, setYearFilter] = useState('');
  const [objectionQuery, setObjectionQuery] = useState('');
  const [objectionYearFilter, setObjectionYearFilter] = useState('');
  const [objectionClassFilter, setObjectionClassFilter] = useState('');
  const [objectionStudentText, setObjectionStudentText] = useState('');
  const [gradeQuery, setGradeQuery] = useState('');
  const [gradeYearFilter, setGradeYearFilter] = useState('');
  const [gradeClassFilter, setGradeClassFilter] = useState('');
  const [gradeSubjectFilter, setGradeSubjectFilter] = useState('');
  const [gradeTeacherFilter, setGradeTeacherFilter] = useState('');
  const [statusQuery, setStatusQuery] = useState('');
  const [statusSubjectFilter, setStatusSubjectFilter] = useState('');
  const [statusYearFilter, setStatusYearFilter] = useState('');
  const [statusClassFilter, setStatusClassFilter] = useState('');
  const [statusStudentText, setStatusStudentText] = useState('');
  const [statusSubjectText, setStatusSubjectText] = useState('');
  const [selectedStudent, setSelectedStudent] = useState<Student | null>(null);
  const [exportOptions, setExportOptions] = useState({ students: true, subjects: true, statuses: true, grades: true, objections: true });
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
      setGrades((result.grades ?? []) as ExamGrade[]);
      setObjections((result.objections ?? []) as GradeObjection[]);
      setError(false);
    } catch (cause) {
      setNotice(cause instanceof Error ? cause.message : 'تعذر تحميل بيانات الامتحانات.');
      setError(true);
    } finally {
      setLoading(false);
    }
  }, [request]);

  useEffect(() => { void load(); }, [load]);

  const normalizeSearch = (value: string) => value
    .normalize('NFKC')
    .replace(/[٠-٩]/g, (digit) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)))
    .replace(/[ًٌٍَُِّْـ]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLocaleLowerCase();

  const filteredStudents = useMemo(() => {
    const needle = normalizeSearch(query);
    return students.filter((student) => {
      const text = normalizeSearch([
        student.id, student.firstName, student.fatherName, student.familyName,
        student.phone, student.className, student.department,
      ].join(' '));
      return (!needle || text.includes(needle)) && (!yearFilter || student.year === yearFilter);
    });
  }, [query, students, yearFilter]);

  const filteredObjectionStudents = useMemo(() => {
    const needle = normalizeSearch(objectionQuery);
    return students.filter((student) => {
      const text = normalizeSearch([
        student.id, student.firstName, student.fatherName, student.familyName,
        student.className,
      ].join(' '));
      return (!needle || text.includes(needle))
        && (!objectionYearFilter || student.year === objectionYearFilter)
        && (!objectionClassFilter || student.className === objectionClassFilter);
    });
  }, [objectionQuery, objectionYearFilter, objectionClassFilter, students]);

  const objectionAvailableClasses = useMemo(() => {
    const names = classes
      .filter((item) => !objectionYearFilter || item.student_year === objectionYearFilter)
      .map((item) => item.name);
    return Array.from(new Set(names));
  }, [classes, objectionYearFilter]);

  const gradeRows = useMemo(() => grades.map((grade) => {
    const student = students.find((item) => item.id === grade.student_id);
    const subject = subjects.find((item) => item.id === grade.subject_id);
    return { ...grade, student, subject };
  }).filter((row) => {
    const studentName = normalizeSearch([
      row.student?.firstName, row.student?.fatherName, row.student?.familyName,
      row.student_id, row.student?.className,
    ].filter(Boolean).join(' '));
    const needle = normalizeSearch(gradeQuery);
    return (!needle || studentName.includes(needle)
      || normalizeSearch(row.subject?.name ?? '').includes(needle))
      && (!gradeYearFilter || row.student?.year === gradeYearFilter)
      && (!gradeClassFilter || row.student?.className === gradeClassFilter)
      && (!gradeSubjectFilter || row.subject_id === gradeSubjectFilter)
      && (!gradeTeacherFilter || row.entered_by_name === gradeTeacherFilter);
  }), [grades, gradeQuery, gradeYearFilter, gradeClassFilter, gradeSubjectFilter, gradeTeacherFilter, students, subjects]);

  const filteredStatuses = useMemo(() => statuses.filter((item) => {
    const student = students.find((record) => record.id === item.student_id);
    const subject = subjects.find((record) => record.id === item.subject_id);
    const needle = normalizeSearch(statusQuery);
    const searchable = normalizeSearch([
      item.student_id,
      student?.firstName,
      student?.fatherName,
      student?.familyName,
      student?.className,
      subject?.name,
      item.status,
    ].filter(Boolean).join(' '));
    return (!needle || searchable.includes(needle))
      && (!statusSubjectFilter || item.subject_id === statusSubjectFilter)
      && (!statusYearFilter || student?.year === statusYearFilter)
      && (!statusClassFilter || student?.className === statusClassFilter);
  }), [statuses, students, subjects, statusQuery, statusSubjectFilter, statusYearFilter, statusClassFilter]);

  const handleStudentAvatar = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 2 * 1024 * 1024) {
      setNotice('الصورة يجب أن تكون JPG أو PNG أو WebP وبحجم لا يتجاوز 2 ميغابايت.');
      setError(true);
      event.target.value = '';
      return;
    }
    const reader = new FileReader();
    reader.onload = () => setStudentAvatar(String(reader.result ?? ''));
    reader.readAsDataURL(file);
  };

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
        department: selectedStudent.department,
        registrationType: selectedStudent.registrationType,
        note: selectedStudent.note,
        avatar: studentAvatar || undefined,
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
    if (!statusDraft.studentId) {
      setNotice('اختر الطالب من الاقتراحات الظاهرة عند كتابة الاسم أو الرقم الجامعي.');
      setError(true);
      return;
    }
    if (!statusDraft.subjectId) {
      setNotice('اختر المادة من اقتراحات اسم المادة.');
      setError(true);
      return;
    }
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
      setStatusStudentText('');
      setStatusSubjectText('');
      setStatusDraft({
        studentId: '', subjectId: '', status: 'حامل',
        hasPreviousCoursework: false, previousCourseworkScore: '',
      });
      setError(false);
      await load();
    } catch (cause) {
      setNotice(cause instanceof Error ? cause.message : 'تعذر حفظ حالة المادة.');
      setError(true);
    } finally {
      setSaving(false);
    }
  };

  const saveExamGrade = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaving(true);
    try {
      await request({
        action: 'save-exam-grade',
        studentId: examGradeDraft.studentId,
        subjectId: examGradeDraft.subjectId,
        component: examGradeDraft.component,
        score: Number(examGradeDraft.score),
        objectionNumber: examGradeDraft.objectionNumber,
      });
      setNotice('تم حفظ علامة الطالب بنجاح.');
      setError(false);
      await load();
    } catch (cause) {
      setNotice(cause instanceof Error ? cause.message : 'تعذر حفظ العلامة.');
      setError(true);
    } finally {
      setSaving(false);
    }
  };

  const updateGradeByObjection = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaving(true);
    try {
      await request({
        action: 'update-grade-by-objection',
        objectionNumber: objectionUpdateDraft.number,
        studentId: objectionUpdateDraft.studentId,
        subjectId: objectionUpdateDraft.subjectId,
        component: objectionUpdateDraft.component,
        resolvedScore: Number(objectionUpdateDraft.resolvedScore),
        resolutionNote: objectionUpdateDraft.note,
      });
      setNotice('تم حفظ العلامة النهائية وتسجيلها في سجل اعتراضات الامتحانات.');
      setError(false);
      await load();
    } catch (cause) {
      setNotice(cause instanceof Error ? cause.message : 'تعذر تعديل العلامة بالاعتراض.');
      setError(true);
    } finally {
      setSaving(false);
    }
  };

  const syncObjectionCurrentGrade = (
    studentId: string,
    subjectId: string,
    component: string,
  ) => {
    const grade = grades.find((item) =>
      item.student_id === studentId
      && item.subject_id === subjectId
      && item.component === component
    );
    setObjectionUpdateDraft((current) => ({
      ...current,
      currentScore: grade ? String(grade.score) : '',
    }));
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

  const importGradesExcel = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setSaving(true);
    setNotice('');
    try {
      const ExcelJS = await import('exceljs');
      const workbook = new ExcelJS.Workbook();
      await workbook.xlsx.load(await file.arrayBuffer());
      const sheet = workbook.worksheets.find((item) => item.name === 'العلامات') ?? workbook.worksheets[0];
      if (!sheet) throw new Error('الملف لا يحتوي على ورقة علامات.');
      const headers = (sheet.getRow(1).values as unknown[]).slice(1).map(normalizeHeader);
      const rows: Array<Record<string, unknown>> = [];
      const componentByLabel: Record<string, string> = {
        'البطاقة': 'card', 'علامةالبطاقة': 'card', 'بطاقة': 'card',
        'النشاط': 'activity', 'علامةالنشاط': 'activity',
        'مذكرةنظرية': 'theoryStudy', 'مذاكرةنظرية': 'theoryStudy',
        'مذاكرةعملية': 'practicalStudy', 'الامتحانالنظري': 'theoryExam',
        'امتحاننظري': 'theoryExam', 'الامتحانالعملي': 'practicalExam',
        'الامتحان العملي': 'practicalExam', 'امتحانعملي': 'practicalExam',
        'الحضوروالالتزامالمخبري': 'labCommitment', 'الالتزامالمخبري': 'labCommitment',
      };
      sheet.eachRow((row, rowNumber) => {
        if (rowNumber === 1) return;
        const values = (row.values as unknown[]).slice(1);
        const record: Record<string, unknown> = {};
        headers.forEach((header, index) => { record[header] = values[index]; });
        const studentId = String(record.studentid ?? '').trim();
        let subjectId = String(record.subjectid ?? '').trim();
        const subjectName = String(record.subjectname ?? '').trim();
        if (!subjectId && subjectName) {
          subjectId = subjects.find((subject) => subject.name === subjectName)?.id ?? '';
        }
        const rawComponent = normalizeSearch(String(record.component ?? '').replace(/\s+/g, ''));
        const component = ['card', 'activity', 'theoryStudy', 'practicalStudy', 'theoryExam', 'practicalExam', 'labCommitment'].includes(rawComponent)
          ? rawComponent
          : componentByLabel[String(record.component ?? '').trim()]
            ?? componentByLabel[normalizeSearch(String(record.component ?? '').replace(/\s+/g, ''))]
            ?? '';
        const score = Number(record.score);
        if (studentId && subjectId && component && Number.isFinite(score)) {
          rows.push({ studentId, subjectId, component, score });
        }
      });
      if (!rows.length) throw new Error('لم يُعثر على صفوف علامات صالحة.');
      const result = await request({ action: 'import-grades', rows });
      setNotice(`تم استيراد وحفظ ${String(result.updated ?? rows.length)} علامة.`);
      setError(false);
      await load();
    } catch (cause) {
      setNotice(cause instanceof Error ? cause.message : 'تعذر استيراد العلامات.');
      setError(true);
    } finally {
      setSaving(false);
      event.target.value = '';
    }
  };

  const exportGradesExcel = async () => {
    if (!gradeRows.length) {
      setNotice('لا توجد علامات مطابقة للتصدير.');
      setError(true);
      return;
    }
    setSaving(true);
    try {
      const ExcelJS = await import('exceljs');
      const workbook = new ExcelJS.Workbook();
      const sheet = workbook.addWorksheet('قائمة العلامات');
      sheet.views = [{ state: 'frozen', ySplit: 1, rightToLeft: true }];
      sheet.columns = [
        { header: 'الرقم الجامعي', key: 'studentId', width: 18 },
        { header: 'اسم الطالب', key: 'studentName', width: 30 },
        { header: 'السنة', key: 'year', width: 12 },
        { header: 'الفئة', key: 'className', width: 16 },
        { header: 'المادة', key: 'subjectName', width: 32 },
        { header: 'نوع العلامة', key: 'component', width: 24 },
        { header: 'العلامة', key: 'score', width: 12 },
        { header: 'الحد الأعلى', key: 'maxScore', width: 14 },
        { header: 'المدرس', key: 'teacherName', width: 24 },
        { header: 'آخر تعديل', key: 'updatedAt', width: 22 },
      ];
      const componentLabels: Record<string, string> = {
        card: 'علامة البطاقة', activity: 'علامة النشاط', theoryStudy: 'مذاكرة نظرية',
        practicalStudy: 'مذاكرة عملية', theoryExam: 'امتحان نظري', practicalExam: 'امتحان عملي',
        labCommitment: 'الحضور والالتزام المخبري',
      };
      gradeRows.forEach((row) => sheet.addRow({
        studentId: row.student_id,
        studentName: [row.student?.firstName, row.student?.fatherName, row.student?.familyName].filter(Boolean).join(' '),
        year: row.student?.year ?? '',
        className: row.student?.className ?? '',
        subjectName: row.subject?.name ?? '',
        component: componentLabels[row.component] ?? row.component,
        score: row.score,
        maxScore: row.max_score,
        teacherName: row.entered_by_name ?? '',
        updatedAt: row.updated_at,
      }));
      sheet.getRow(1).eachCell((cell) => {
        cell.font = { name: 'Arial', bold: true, color: { argb: 'FFFFFFFF' } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF6B5832' } };
        cell.alignment = { horizontal: 'center', vertical: 'middle', readingOrder: 'rtl' };
      });
      const buffer = await workbook.xlsx.writeBuffer();
      const link = document.createElement('a');
      link.href = URL.createObjectURL(new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
      link.download = `قائمة-العلامات-${new Date().toISOString().slice(0, 10)}.xlsx`;
      link.click();
      URL.revokeObjectURL(link.href);
      setNotice(`تم تنزيل ${gradeRows.length} علامة في جدول Excel.`);
      setError(false);
    } catch (cause) {
      setNotice(cause instanceof Error ? cause.message : 'تعذر تنزيل قائمة العلامات.');
      setError(true);
    } finally {
      setSaving(false);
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
          { header: 'القسم', key: 'department', width: 18 },
          { header: 'نوع التسجيل', key: 'registrationType', width: 18 },
          { header: 'ملاحظة', key: 'note', width: 30 },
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
      if (exportOptions.grades) {
        const sheet = workbook.addWorksheet('العلامات');
        sheet.columns = [
          { header: 'الرقم الجامعي', key: 'studentId', width: 18 },
          { header: 'اسم الطالب', key: 'studentName', width: 30 },
          { header: 'معرف المادة', key: 'subjectId', width: 38 },
          { header: 'المادة', key: 'subjectName', width: 32 },
          { header: 'نوع العلامة', key: 'component', width: 24 },
          { header: 'العلامة', key: 'score', width: 14 },
          { header: 'الحد الأعلى', key: 'maxScore', width: 16 },
          { header: 'آخر تعديل', key: 'updatedAt', width: 22 },
        ];
        const componentLabels: Record<string, string> = {
          card: 'علامة البطاقة', activity: 'علامة النشاط', theoryStudy: 'مذاكرة نظرية',
          practicalStudy: 'مذاكرة عملية', theoryExam: 'امتحان نظري', practicalExam: 'امتحان عملي',
          labCommitment: 'الحضور والالتزام المخبري',
        };
        grades.forEach((grade) => sheet.addRow({
          studentId: grade.student_id,
          studentName: students.find((student) => student.id === grade.student_id)?.firstName ?? '',
          subjectId: grade.subject_id,
          subjectName: subjects.find((subject) => subject.id === grade.subject_id)?.name ?? '',
          component: componentLabels[grade.component] ?? grade.component,
          score: grade.score,
          maxScore: grade.max_score,
          updatedAt: grade.updated_at,
        }));
        styleSheet(sheet);
      }
      if (exportOptions.objections) {
        const sheet = workbook.addWorksheet('اعتراضات الامتحانات');
        sheet.columns = [
          { header: 'رقم الاعتراض', key: 'number', width: 18 },
          { header: 'الرقم الجامعي', key: 'studentId', width: 18 },
          { header: 'اسم الطالب', key: 'studentName', width: 30 },
          { header: 'المادة', key: 'subjectName', width: 32 },
          { header: 'نوع العلامة', key: 'component', width: 24 },
          { header: 'الحالة', key: 'status', width: 16 },
          { header: 'العلامة القديمة', key: 'oldScore', width: 16 },
          { header: 'العلامة المطلوبة', key: 'requestedScore', width: 18 },
          { header: 'العلامة النهائية', key: 'resolvedScore', width: 18 },
          { header: 'ملاحظة الحل', key: 'resolutionNote', width: 30 },
        ];
        const componentLabels: Record<string, string> = {
          card: 'علامة البطاقة', activity: 'علامة النشاط', theoryStudy: 'مذاكرة نظرية',
          practicalStudy: 'مذاكرة عملية', theoryExam: 'امتحان نظري', practicalExam: 'امتحان عملي',
          labCommitment: 'الحضور والالتزام المخبري',
        };
        objections.forEach((item) => sheet.addRow({
          number: item.objection_number,
          studentId: item.student_id,
          studentName: students.find((student) => student.id === item.student_id)?.firstName ?? '',
          subjectName: subjects.find((subject) => subject.id === item.subject_id)?.name ?? '',
          component: componentLabels[item.component] ?? item.component,
          status: item.status,
          oldScore: item.old_score ?? '',
          requestedScore: item.requested_score ?? '',
          resolvedScore: item.resolved_score ?? '',
          resolutionNote: item.resolution_note,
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
        <div className="exam-staff-layout">
          <aside className="exam-staff-sidebar" aria-label="قائمة موظف الامتحانات">
            <button type="button" className={activeView === 'students' ? 'active' : ''} onClick={() => setActiveView('students')}>الطلاب</button>
            <button type="button" className={activeView === 'subjects' ? 'active' : ''} onClick={() => setActiveView('subjects')}>المواد</button>
            <button type="button" className={activeView === 'carry' ? 'active' : ''} onClick={() => setActiveView('carry')}>الحمل</button>
            <button type="button" className={activeView === 'grades' ? 'active' : ''} onClick={() => setActiveView('grades')}>العلامات</button>
            <button type="button" className={activeView === 'objections' ? 'active' : ''} onClick={() => setActiveView('objections')}>الاعتراضات</button>
            <button type="button" className={activeView === 'export' ? 'active' : ''} onClick={() => setActiveView('export')}>الاستيراد والتصدير</button>
          </aside>
          <main className="exam-staff-content">
          {activeView === 'students' && (
          <>
          <div className="student-directory-actions">
            <label className="action-button"><input type="file" accept=".xlsx,.xls" onChange={(event) => void importExcel(event)} hidden />استيراد Excel للطلاب</label>
            <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="بحث بالرقم أو الاسم أو الفئة" />
            <select value={yearFilter} onChange={(event) => setYearFilter(event.target.value)}>
              <option value="">جميع السنوات</option><option value="أولى">أولى</option><option value="ثانية">ثانية</option>
            </select>
          </div>
          </>
          )}
          {activeView === 'export' && (
          <>
          <div className="teacher-account-card">
            <label className="action-button"><input type="file" accept=".xlsx,.xls" onChange={(event) => void importExcel(event)} hidden />استيراد Excel للطلاب</label>
            <label className="action-button"><input type="file" accept=".xlsx,.xls" onChange={(event) => void importGradesExcel(event)} hidden />استيراد Excel للعلامات</label>
          </div>
          <div className="teacher-account-card">
            <h2>تنزيل بيانات Excel</h2>
            <p>اختر الأقسام التي تريد تضمينها في الملف.</p>
            <div className="student-directory-actions">
              {([
                ['students', 'بيانات الطلاب'],
                ['subjects', 'المواد'],
                ['statuses', 'حالات الطلاب في المواد'],
                ['grades', 'العلامات'],
                ['objections', 'اعتراضات الامتحانات'],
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
          </>
          )}
          {activeView === 'students' && (
          <>
          <div className="exam-students-table-wrap">
            <table className="exam-students-table">
              <thead><tr><th>الصورة</th><th>الطالب</th><th>الرقم الجامعي</th><th>السنة</th><th>الفئة</th><th>الحالة</th><th>الإجراءات</th></tr></thead>
              <tbody>{filteredStudents.map((student) => (
                <tr key={student.id}>
                  <td>{student.avatarUrl ? <img src={student.avatarUrl} alt={`صورة ${student.firstName}`} /> : <span className="exam-student-avatar-placeholder">{student.firstName?.charAt(0) || '?'}</span>}</td>
                  <td><strong>{[student.firstName, student.fatherName, student.familyName].filter(Boolean).join(' ') || 'بدون اسم'}</strong><small>{student.phone || 'بدون رقم هاتف'}</small></td>
                  <td>{student.id}</td><td>{student.year || 'غير محددة'}</td><td>{student.className || 'غير محددة'}</td><td><span className={`exam-status-badge ${student.academicStatus === 'متخرج' ? 'graduated' : ''}`}>{student.academicStatus}</span></td>
                  <td><div className="exam-table-actions"><button type="button" className="action-button" onClick={() => { setSelectedStudent({ ...student }); setStudentAvatar(''); }}>تعديل</button><button type="button" className="action-button" disabled={saving || student.year === 'ثانية'} onClick={() => void promote(student, 'ثانية', false)}>نقل ثانية</button><button type="button" className="action-button" disabled={saving || student.academicStatus === 'متخرج'} onClick={() => void promote(student, student.year as 'أولى' | 'ثانية', true)}>متخرج</button></div></td>
                </tr>
              ))}</tbody>
            </table>
          </div>
          {selectedStudent && (
                  <form className="teacher-account-card exam-edit-form" onSubmit={(event) => void saveStudent(event)}>
                    <h2>تعديل بيانات الطالب {selectedStudent.id}</h2>
                    <div className="student-directory-actions">
                      {studentAvatar
                        ? <img src={studentAvatar} alt="معاينة الصورة الجديدة" style={{ width: 84, height: 84, objectFit: 'cover', borderRadius: 12 }} />
                        : selectedStudent.avatarUrl
                          ? <img src={selectedStudent.avatarUrl} alt={`صورة ${selectedStudent.firstName}`} style={{ width: 84, height: 84, objectFit: 'cover', borderRadius: 12 }} />
                          : null}
                      <label className="action-button"><input type="file" accept="image/jpeg,image/png,image/webp" onChange={handleStudentAvatar} hidden />تغيير صورة الطالب</label>
                    </div>
                    {([
                      ['firstName', 'اسم الطالب'], ['fatherName', 'اسم الأب'], ['familyName', 'الكنية'],
                      ['phone', 'رقم الهاتف'], ['email', 'البريد الإلكتروني'],
                    ] as const).map(([key, label]) => (
                      <label key={key}><span>{label}</span><input value={selectedStudent[key]} onChange={(event) => setSelectedStudent({ ...selectedStudent, [key]: event.target.value })} /></label>
                    ))}
                    <label><span>القسم</span><input value={selectedStudent.department} onChange={(event) => setSelectedStudent({ ...selectedStudent, department: event.target.value })} /></label>
                    <label><span>نوع التسجيل</span><input value={selectedStudent.registrationType} onChange={(event) => setSelectedStudent({ ...selectedStudent, registrationType: event.target.value })} /></label>
                    <label><span>ملاحظة إدارية</span><textarea value={selectedStudent.note} onChange={(event) => setSelectedStudent({ ...selectedStudent, note: event.target.value })} /></label>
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
          </>
          )}

          {activeView === 'subjects' && (
          <>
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

          </>
          )}
          {activeView === 'grades' && (
          <>
          <form className="teacher-account-card" onSubmit={(event) => void saveExamGrade(event)}>
            <h2>إدخال أو تعديل علامة يدويًا</h2>
            <label><span>الطالب</span><select value={examGradeDraft.studentId} onChange={(event) => setExamGradeDraft({ ...examGradeDraft, studentId: event.target.value })} required><option value="">اختر الطالب</option>{students.map((student) => <option key={student.id} value={student.id}>{student.firstName} — {student.id}</option>)}</select></label>
            <label><span>المادة</span><select value={examGradeDraft.subjectId} onChange={(event) => setExamGradeDraft({ ...examGradeDraft, subjectId: event.target.value })} required><option value="">اختر المادة</option>{subjects.map((subject) => <option key={subject.id} value={subject.id}>{subject.name} — {subject.student_year}</option>)}</select></label>
            <label><span>نوع العلامة</span><select value={examGradeDraft.component} onChange={(event) => setExamGradeDraft({ ...examGradeDraft, component: event.target.value })}>
              <option value="card">علامة البطاقة</option><option value="activity">علامة النشاط</option>
              <option value="theoryStudy">مذاكرة نظرية</option><option value="practicalStudy">مذاكرة عملية</option>
              <option value="theoryExam">امتحان نظري</option><option value="practicalExam">امتحان عملي</option>
              <option value="labCommitment">الحضور والالتزام المخبري</option>
            </select></label>
            <label><span>العلامة</span><input type="number" min="0" step="0.01" value={examGradeDraft.score} onChange={(event) => setExamGradeDraft({ ...examGradeDraft, score: event.target.value })} required /></label>
            <label><span>رقم الاعتراض <small>إلزامي عند تصحيح علامة مدخلة سابقًا</small></span><input value={examGradeDraft.objectionNumber} onChange={(event) => setExamGradeDraft({ ...examGradeDraft, objectionNumber: event.target.value })} placeholder="اتركه فارغًا عند الإدخال لأول مرة" /></label>
            <button type="submit" className="action-button primary" disabled={saving}>حفظ العلامة</button>
          </form>

          <section className="exam-grade-list-card">
            <div className="exam-grade-list-heading">
              <div><h2>قائمة العلامات المدخلة</h2><p>عرض تفصيلي للعلامات حسب الطالب والمادة والمدرس.</p></div>
              <button type="button" className="action-button primary" onClick={() => void exportGradesExcel()} disabled={saving || !gradeRows.length}>
                تنزيل Excel ({gradeRows.length})
              </button>
            </div>
            <div className="exam-grade-filters">
              <label><span>بحث بالاسم أو الرقم أو المادة</span><input value={gradeQuery} onChange={(event) => setGradeQuery(event.target.value)} placeholder="ابحث..." /></label>
              <label><span>السنة</span><select value={gradeYearFilter} onChange={(event) => { setGradeYearFilter(event.target.value); setGradeClassFilter(''); }}>
                <option value="">جميع السنوات</option><option value="أولى">السنة الأولى</option><option value="ثانية">السنة الثانية</option>
              </select></label>
              <label><span>الفئة</span><select value={gradeClassFilter} onChange={(event) => setGradeClassFilter(event.target.value)}>
                <option value="">جميع الفئات</option>
                {Array.from(new Set(classes.filter((item) => !gradeYearFilter || item.student_year === gradeYearFilter).map((item) => item.name))).map((name) =>
                  <option key={name} value={name}>{name}</option>)}
              </select></label>
              <label><span>المادة</span><select value={gradeSubjectFilter} onChange={(event) => setGradeSubjectFilter(event.target.value)}>
                <option value="">جميع المواد</option>{subjects.map((subject) => <option key={subject.id} value={subject.id}>{subject.name} — {subject.student_year}</option>)}
              </select></label>
              <label><span>المدرس</span><select value={gradeTeacherFilter} onChange={(event) => setGradeTeacherFilter(event.target.value)}>
                <option value="">جميع المدرسين</option>{Array.from(new Set(grades.map((grade) => grade.entered_by_name).filter(Boolean))).sort().map((name) =>
                  <option key={name} value={name}>{name}</option>)}
              </select></label>
            </div>
            <div className="exam-students-table-wrap">
              <table className="exam-students-table exam-grade-table">
                <thead><tr><th>الرقم الجامعي</th><th>اسم الطالب</th><th>السنة</th><th>الفئة</th><th>المادة</th><th>نوع العلامة</th><th>العلامة</th><th>الحد الأعلى</th><th>المدرس</th><th>آخر تعديل</th></tr></thead>
                <tbody>{gradeRows.map((row) => {
                  const componentLabels: Record<string, string> = {
                    card: 'علامة البطاقة', activity: 'علامة النشاط', theoryStudy: 'مذاكرة نظرية',
                    practicalStudy: 'مذاكرة عملية', theoryExam: 'امتحان نظري', practicalExam: 'امتحان عملي',
                    labCommitment: 'الحضور والالتزام المخبري',
                  };
                  return <tr key={row.id}>
                    <td>{row.student_id}</td>
                    <td><strong>{[row.student?.firstName, row.student?.fatherName, row.student?.familyName].filter(Boolean).join(' ') || 'غير محدد'}</strong></td>
                    <td>{row.student?.year || 'غير محدد'}</td>
                    <td>{row.student?.className || 'غير محدد'}</td>
                    <td>{row.subject?.name || 'غير محددة'}</td>
                    <td>{componentLabels[row.component] ?? row.component}</td>
                    <td><strong>{row.score}</strong></td>
                    <td>{row.max_score}</td>
                    <td>{row.entered_by_name || 'غير محدد'}</td>
                    <td>{row.updated_at ? new Date(row.updated_at).toLocaleDateString('ar-SY') : ''}</td>
                  </tr>;
                })}</tbody>
              </table>
            </div>
            {!gradeRows.length && <p className="teacher-grade-hint">لا توجد علامات مطابقة لعوامل التصفية.</p>}
          </section>

          </>
          )}
          {activeView === 'objections' && (
          <>
          <form className="teacher-account-card" onSubmit={(event) => void updateGradeByObjection(event)}>
            <h2>تعديل علامة الطالب برقم الاعتراض</h2>
            <label><span>رقم الاعتراض</span><input value={objectionUpdateDraft.number} onChange={(event) => setObjectionUpdateDraft({ ...objectionUpdateDraft, number: event.target.value })} required /></label>
            <div className="student-directory-actions">
              <input value={objectionQuery} onChange={(event) => setObjectionQuery(event.target.value)} placeholder="بحث عن الطالب بالاسم أو الرقم أو الفئة" />
              <select value={objectionYearFilter} onChange={(event) => { setObjectionYearFilter(event.target.value); setObjectionClassFilter(''); }}>
                <option value="">جميع السنوات</option><option value="أولى">السنة الأولى</option><option value="ثانية">السنة الثانية</option>
              </select>
              <select value={objectionClassFilter} onChange={(event) => setObjectionClassFilter(event.target.value)}>
                <option value="">جميع الفئات</option>{objectionAvailableClasses.map((name) => <option key={name} value={name}>{name}</option>)}
              </select>
            </div>
            <label><span>الطالب</span><input
              list="objection-student-options"
              value={objectionStudentText}
              onChange={(event) => {
                const text = event.target.value;
                setObjectionStudentText(text);
                setObjectionQuery(text);
                const needle = normalizeSearch(text);
                const matches = filteredObjectionStudents.filter((student) => {
                  const fullName = normalizeSearch([student.firstName, student.fatherName, student.familyName].filter(Boolean).join(' '));
                  return fullName === needle || normalizeSearch(student.id) === needle;
                });
                if (matches.length === 1) {
                  const studentId = matches[0].id;
                  setObjectionUpdateDraft((current) => ({ ...current, studentId }));
                  syncObjectionCurrentGrade(studentId, objectionUpdateDraft.subjectId, objectionUpdateDraft.component);
                }
              }}
              placeholder="اكتب اسم الطالب أو الرقم الجامعي"
              required
            />
              <datalist id="objection-student-options">
                {filteredObjectionStudents.map((student) => <option key={student.id} value={`${[student.firstName, student.fatherName, student.familyName].filter(Boolean).join(' ')} — ${student.id}`} />)}
              </datalist>
            </label>
            <label><span>المادة</span><select value={objectionUpdateDraft.subjectId} onChange={(event) => {
              const subjectId = event.target.value;
              setObjectionUpdateDraft((current) => ({ ...current, subjectId }));
              syncObjectionCurrentGrade(objectionUpdateDraft.studentId, subjectId, objectionUpdateDraft.component);
            }} required><option value="">اختر المادة</option>{subjects
              .filter((subject) => {
                const student = students.find((item) => item.id === objectionUpdateDraft.studentId);
                return !student || subject.student_year === student.year;
              })
              .map((subject) => <option key={subject.id} value={subject.id}>{subject.name} — {subject.student_year}</option>)}</select></label>
            <label><span>نوع العلامة</span><select value={objectionUpdateDraft.component} onChange={(event) => {
              const component = event.target.value;
              setObjectionUpdateDraft((current) => ({ ...current, component }));
              syncObjectionCurrentGrade(objectionUpdateDraft.studentId, objectionUpdateDraft.subjectId, component);
            }}>
              <option value="card">علامة البطاقة</option><option value="activity">علامة النشاط</option>
              <option value="theoryStudy">مذاكرة نظرية</option><option value="practicalStudy">مذاكرة عملية</option>
              <option value="theoryExam">امتحان نظري</option><option value="practicalExam">امتحان عملي</option>
              <option value="labCommitment">الالتزام المخبري</option>
            </select></label>
            <label><span>العلامة الحالية</span><input value={objectionUpdateDraft.currentScore} readOnly placeholder="تظهر بعد اختيار الطالب والمادة ونوع العلامة" /></label>
            <label><span>العلامة الجديدة النهائية</span><input type="number" min="0" step="0.01" value={objectionUpdateDraft.resolvedScore} onChange={(event) => setObjectionUpdateDraft({ ...objectionUpdateDraft, resolvedScore: event.target.value })} required /></label>
            <label><span>ملاحظة الحل</span><textarea value={objectionUpdateDraft.note} onChange={(event) => setObjectionUpdateDraft({ ...objectionUpdateDraft, note: event.target.value })} /></label>
            <div className="student-directory-actions">
              <button type="submit" className="action-button danger" disabled={saving}>حفظ العلامة وتسجيل الاعتراض</button>
            </div>
          </form>

          <div className="teacher-account-list">{objections.map((item) => (
            <article className="teacher-account-card" key={item.id}>
              <div className="teacher-account-card-heading"><strong>اعتراض {item.objection_number}</strong><span>{item.status} · الطالب {item.student_id} · المادة {subjects.find((subject) => subject.id === item.subject_id)?.name || item.subject_id}</span></div>
              <p>{item.reason || 'بدون سبب'}{item.resolved_score !== null ? ` · العلامة النهائية: ${item.resolved_score}` : ''}</p>
            </article>
          ))}</div>

          </>
          )}
          {activeView === 'carry' && (
          <>
          <form className="teacher-account-card" onSubmit={(event) => void saveStatus(event)}>
            <h2>حالة طالب في مادة حامل</h2>
            <label><span>الطالب</span><input
              list="carry-student-options"
              value={statusStudentText}
              onChange={(event) => {
                const text = event.target.value;
                setStatusStudentText(text);
                const needle = normalizeSearch(text);
                const idFromSelection = text.split(/\s+[—-]\s+/).pop()?.trim() ?? '';
                const match = students.find((student) => {
                  if (normalizeSearch(student.id) === normalizeSearch(idFromSelection)) return true;
                  const name = normalizeSearch([student.firstName, student.fatherName, student.familyName].filter(Boolean).join(' '));
                  return name === needle || normalizeSearch(student.id) === needle;
                });
                setStatusDraft((current) => ({ ...current, studentId: match?.id ?? '' }));
              }}
              placeholder="اكتب اسم الطالب أو الرقم الجامعي"
              required
            />
              <datalist id="carry-student-options">
                {students.map((student) => <option key={student.id} value={`${[student.firstName, student.fatherName, student.familyName].filter(Boolean).join(' ')} — ${student.id}`} />)}
              </datalist>
            </label>
            <label><span>المادة</span><input
              list="carry-subject-options"
              value={statusSubjectText || (subjects.find((subject) => subject.id === statusDraft.subjectId)?.name ?? '')}
              onChange={(event) => {
                const rawText = event.target.value;
                setStatusSubjectText(rawText);
                const selectedName = rawText.includes('—') ? rawText.split('—')[0].trim() : rawText;
                const text = normalizeSearch(selectedName);
                const exactMatches = subjects.filter((subject) => {
                  const name = normalizeSearch(subject.name);
                  return name === text;
                });
                const partialMatches = exactMatches.length ? exactMatches : subjects.filter((subject) => {
                  const name = normalizeSearch(subject.name);
                  return name.startsWith(text) || text.startsWith(name);
                });
                setStatusDraft((current) => ({ ...current, subjectId: partialMatches.length === 1 ? partialMatches[0].id : '' }));
              }}
              placeholder="اكتب اسم المادة"
              required
            />
              <datalist id="carry-subject-options">
                {subjects.map((subject) => <option key={subject.id} value={`${subject.name} — ${subject.student_year}`} />)}
              </datalist>
            </label>
            <label><span>الحالة</span><select value={statusDraft.status} onChange={(event) => setStatusDraft({ ...statusDraft, status: event.target.value as 'حامل' | 'مرفع' })}><option value="حامل">حامل</option><option value="مرفع">مرفع</option></select></label>
            <label className="checkbox-label"><input type="checkbox" checked={statusDraft.hasPreviousCoursework} onChange={(event) => setStatusDraft({ ...statusDraft, hasPreviousCoursework: event.target.checked })} />قدم الطالب أعمالًا سابقة ويجب تسجيل حضوره للمادة</label>
            {statusDraft.hasPreviousCoursework && <label><span>درجة الأعمال السابقة</span><input type="number" min="0" max="1000" step="0.01" value={statusDraft.previousCourseworkScore} onChange={(event) => setStatusDraft({ ...statusDraft, previousCourseworkScore: event.target.value })} required /></label>}
            <button type="submit" className="action-button primary" disabled={saving}>حفظ حالة المادة</button>
          </form>
          <section className="exam-grade-list-card">
            <div className="exam-grade-list-heading">
              <div><h2>جدول حالات الحمل والرفع</h2><p>النتائج تتحدث مباشرة عند كتابة الاسم أو اختيار التصفية.</p></div>
              <span>عدد النتائج: {filteredStatuses.length}</span>
            </div>
            <div className="exam-grade-filters">
              <label><span>بحث بالاسم أو الرقم أو المادة</span><input value={statusQuery} onChange={(event) => setStatusQuery(event.target.value)} placeholder="اكتب للبحث مباشرة..." /></label>
              <label><span>المادة</span><select value={statusSubjectFilter} onChange={(event) => setStatusSubjectFilter(event.target.value)}>
                <option value="">جميع المواد</option>{subjects.map((subject) => <option key={subject.id} value={subject.id}>{subject.name} — {subject.student_year}</option>)}
              </select></label>
              <label><span>السنة</span><select value={statusYearFilter} onChange={(event) => { setStatusYearFilter(event.target.value); setStatusClassFilter(''); }}>
                <option value="">جميع السنوات</option><option value="أولى">السنة الأولى</option><option value="ثانية">السنة الثانية</option>
              </select></label>
              <label><span>الفئة</span><select value={statusClassFilter} onChange={(event) => setStatusClassFilter(event.target.value)}>
                <option value="">جميع الفئات</option>{Array.from(new Set(classes.filter((item) => !statusYearFilter || item.student_year === statusYearFilter).map((item) => item.name))).map((name) =>
                  <option key={name} value={name}>{name}</option>)}
              </select></label>
              <button type="button" className="action-button" onClick={() => {
                setStatusQuery('');
                setStatusSubjectFilter('');
                setStatusYearFilter('');
                setStatusClassFilter('');
              }}>مسح التصفية</button>
            </div>
            <div className="exam-students-table-wrap">
              <table className="exam-students-table">
                <thead><tr><th>الرقم الجامعي</th><th>اسم الطالب</th><th>السنة</th><th>الفئة</th><th>المادة</th><th>الحالة</th><th>تفاصيل الحمل</th><th>الإجراء</th></tr></thead>
                <tbody>{filteredStatuses.map((item) => {
                  const student = students.find((record) => record.id === item.student_id);
                  const subject = subjects.find((record) => record.id === item.subject_id);
                  return <tr key={`${item.student_id}-${item.subject_id}`}>
                    <td>{item.student_id}</td>
                    <td><strong>{[student?.firstName, student?.fatherName, student?.familyName].filter(Boolean).join(' ') || 'غير محدد'}</strong></td>
                    <td>{student?.year || 'غير محدد'}</td>
                    <td>{student?.className || 'غير محدد'}</td>
                    <td>{subject?.name || 'غير محددة'}</td>
                    <td><span className="exam-status-badge">{item.status}</span></td>
                    <td>{item.has_previous_coursework ? `حضوره مطلوب · أعمال سابقة: ${item.previous_coursework_score ?? '-'}` : 'امتحان نظري/عملي فقط'}</td>
                    <td><button type="button" className="action-button" onClick={() => {
                      setStatusStudentText([student?.firstName, student?.fatherName, student?.familyName].filter(Boolean).join(' ') + ` — ${item.student_id}`);
                      setStatusSubjectText(subject?.name ?? '');
                      setStatusDraft({
                        studentId: item.student_id,
                        subjectId: item.subject_id,
                        status: item.status,
                        hasPreviousCoursework: item.has_previous_coursework,
                        previousCourseworkScore: item.previous_coursework_score === null ? '' : String(item.previous_coursework_score),
                      });
                      document.querySelector('.exam-staff-content form')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                    }}>تعديل الحالة</button></td>
                  </tr>;
                })}</tbody>
              </table>
            </div>
            {!filteredStatuses.length && <p className="teacher-grade-hint">لا توجد حالات حمل مطابقة لعوامل البحث.</p>}
          </section>
          </>
          )}
          </main>
        </div>
      )}
    </section>
  );
}
