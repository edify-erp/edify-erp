
"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

type AcademicYear = {
  id: string;
  name: string;
  start_date: string;
  end_date: string;
  is_current: boolean;
};

type Student = {
  id: string;
  full_name: string;
  student_code: string;
  is_active: boolean;
};

type SchoolClass = {
  id: string;
  name: string;
};

type Section = {
  id: string;
  class_id: string;
  name: string;
};

type Enrollment = {
  student_id: string;
  academic_year_id: string;
  class_id: string;
  section_id: string | null;
  roll_number: string | null;
};

type Examination = {
  id: string;
  institution_id: string;
  academic_year_id: string;
  name: string;
  exam_type: string | null;
  start_date: string | null;
  end_date: string | null;
  class_id: string | null;
  subject_id: string | null;
};

type ExamResult = {
  id: string;
  institution_id: string;
  examination_id: string;
  student_id: string;
  subject_id: string;
  marks_obtained: number;
  maximum_marks: number;
  remarks: string | null;
  academic_year_id: string | null;
  class_id: string | null;
  grade: string | null;
};

type ExaminationSubject = {
  id: string;
  examination_id: string;
  subject_id: string;
  maximum_marks: number;
  passing_marks: number;
  status: string | null;
};

type Subject = {
  id: string;
  name: string;
  code: string | null;
  category: string | null;
  is_active: boolean;
};

type ResultRow = {
  result: ExamResult;
  student: Student;
  examination: Examination | undefined;
  subject: Subject | undefined;
  enrollment: Enrollment | undefined;
  className: string;
  sectionName: string;
  rollNumber: string;
  obtained: number;
  maximum: number;
  percentage: number;
  passingMarks: number;
  isPassed: boolean;
};

type StudentRanking = {
  student: Student;
  className: string;
  sectionName: string;
  rollNumber: string;
  obtained: number;
  maximum: number;
  percentage: number;
  subjectCount: number;
  passed: number;
  failed: number;
};

type SubjectSummary = {
  subjectId: string;
  subjectName: string;
  subjectCode: string;
  studentCount: number;
  totalObtained: number;
  totalMaximum: number;
  averagePercentage: number;
  highestPercentage: number;
  lowestPercentage: number;
  passed: number;
  failed: number;
  passPercentage: number;
};

type ClassSummary = {
  className: string;
  students: number;
  averagePercentage: number;
  passed: number;
  failed: number;
};

const inputClass =
  "w-full rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-sm text-gray-800 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100";

const numberValue = (value: number | string | null | undefined) =>
  Number(value || 0);

const formatDate = (value: string | null | undefined) => {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";

  return date.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
};

const formatPercent = (value: number) => `${value.toFixed(1)}%`;

const csvCell = (value: unknown) => {
  let text = String(value ?? "");
  if (/^[=+\-@]/.test(text)) text = "'" + text;
  return `"${text.replace(/"/g, '""')}"`;
};

const downloadCSV = (
  filename: string,
  headers: string[],
  rows: unknown[][]
) => {
  const content = [
    headers.map(csvCell).join(","),
    ...rows.map((row) => row.map(csvCell).join(",")),
  ].join("\r\n");

  const blob = new Blob(["\uFEFF" + content], {
    type: "text/csv;charset=utf-8;",
  });

  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
};

const xmlCell = (value: unknown, type: "String" | "Number" = "String") => {
  const safeValue = String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");

  return `<Cell><Data ss:Type="${type}">${safeValue}</Data></Cell>`;
};

const downloadExcel = (
  filename: string,
  headers: string[],
  rows: unknown[][]
) => {
  const header = `<Row>${headers.map((item) => xmlCell(item)).join("")}</Row>`;

  const body = rows
    .map(
      (row) =>
        `<Row>${row
          .map((value) =>
            typeof value === "number"
              ? xmlCell(value, "Number")
              : xmlCell(value)
          )
          .join("")}</Row>`
    )
    .join("");

  const workbook = `<?xml version="1.0"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
 xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
 <Worksheet ss:Name="Academic Performance">
  <Table>${header}${body}</Table>
 </Worksheet>
</Workbook>`;

  const blob = new Blob([workbook], {
    type: "application/vnd.ms-excel;charset=utf-8;",
  });

  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
};

export default function AcademicPerformancePage() {
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [institutionName, setInstitutionName] = useState("");

  const [academicYears, setAcademicYears] = useState<AcademicYear[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [classes, setClasses] = useState<SchoolClass[]>([]);
  const [sections, setSections] = useState<Section[]>([]);
  const [enrollments, setEnrollments] = useState<Enrollment[]>([]);
  const [examinations, setExaminations] = useState<Examination[]>([]);
  const [examResults, setExamResults] = useState<ExamResult[]>([]);
  const [examSubjects, setExamSubjects] = useState<ExaminationSubject[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);

  const [selectedYear, setSelectedYear] = useState("");
  const [selectedExam, setSelectedExam] = useState("all");
  const [selectedClass, setSelectedClass] = useState("all");
  const [selectedSection, setSelectedSection] = useState("all");
  const [search, setSearch] = useState("");

  const [activeTab, setActiveTab] = useState<
    "overview" | "results" | "subjects" | "rankings"
  >("overview");

  const loadData = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const {
        data: { user },
        error: userError,
      } = await supabase.auth.getUser();

      if (userError || !user) {
        router.replace("/login");
        return;
      }

      const { data: profile, error: profileError } = await supabase
        .from("profiles")
        .select("must_change_password")
        .eq("id", user.id)
        .maybeSingle();

      if (profileError) throw profileError;

      if (profile?.must_change_password) {
        router.replace("/change-password");
        return;
      }

      const { data: memberships, error: membershipError } = await supabase
        .from("institution_memberships")
        .select("institution_id, role")
        .eq("user_id", user.id)
        .eq("role", "institution_admin");

      if (membershipError) throw membershipError;

      if (!memberships || memberships.length !== 1) {
        throw new Error(
          "Your account must have exactly one institution administrator membership."
        );
      }

      const institutionId = memberships[0].institution_id;

      const { data: institution, error: institutionError } = await supabase
        .from("institutions")
        .select("name")
        .eq("id", institutionId)
        .maybeSingle();

      if (institutionError) throw institutionError;

      setInstitutionName(institution?.name || "Institution");

      const [
        yearsResult,
        studentsResult,
        classesResult,
        sectionsResult,
        enrollmentsResult,
        examinationsResult,
        resultsResult,
        examSubjectsResult,
        subjectsResult,
      ] = await Promise.all([
        supabase
          .from("academic_years")
          .select("id, name, start_date, end_date, is_current")
          .eq("institution_id", institutionId)
          .order("start_date", { ascending: false }),

        supabase
          .from("students")
          .select("id, full_name, student_code, is_active")
          .eq("institution_id", institutionId),

        supabase
          .from("classes")
          .select("id, name")
          .eq("institution_id", institutionId)
          .order("name"),

        supabase
          .from("sections")
          .select("id, class_id, name")
          .eq("institution_id", institutionId)
          .order("name"),

        supabase
          .from("enrollments")
          .select(
            "student_id, academic_year_id, class_id, section_id, roll_number"
          )
          .eq("institution_id", institutionId),

        supabase
          .from("examinations")
          .select("*")
          .eq("institution_id", institutionId)
          .order("start_date", { ascending: false }),

        supabase
          .from("exam_results")
          .select("*")
          .eq("institution_id", institutionId),

        supabase
          .from("examination_subjects")
          .select("*")
          .eq("institution_id", institutionId),

        supabase
          .from("subjects")
          .select("id, name, code, category, is_active")
          .eq("institution_id", institutionId)
          .order("name"),
      ]);

      const results = [
        yearsResult,
        studentsResult,
        classesResult,
        sectionsResult,
        enrollmentsResult,
        examinationsResult,
        resultsResult,
        examSubjectsResult,
        subjectsResult,
      ];

      const failed = results.find((result) => result.error);
      if (failed?.error) throw failed.error;

      const years = (yearsResult.data || []) as AcademicYear[];

      setAcademicYears(years);
      setStudents((studentsResult.data || []) as Student[]);
      setClasses((classesResult.data || []) as SchoolClass[]);
      setSections((sectionsResult.data || []) as Section[]);
      setEnrollments((enrollmentsResult.data || []) as Enrollment[]);
      setExaminations((examinationsResult.data || []) as Examination[]);
      setExamResults((resultsResult.data || []) as ExamResult[]);
      setExamSubjects(
        (examSubjectsResult.data || []) as ExaminationSubject[]
      );
      setSubjects((subjectsResult.data || []) as Subject[]);

      const currentYear = years.find((year) => year.is_current);

      setSelectedYear((previous) => {
        if (previous && years.some((year) => year.id === previous)) {
          return previous;
        }

        return currentYear?.id || years[0]?.id || "";
      });
    } catch (err: unknown) {
      console.error("Academic performance loading error:", err);

      setError(
        err instanceof Error
          ? err.message
          : "Unable to load academic performance data."
      );
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const studentMap = useMemo(
    () => new Map(students.map((student) => [student.id, student])),
    [students]
  );

  const classMap = useMemo(
    () => new Map(classes.map((item) => [item.id, item.name])),
    [classes]
  );

  const sectionMap = useMemo(
    () => new Map(sections.map((item) => [item.id, item.name])),
    [sections]
  );

  const subjectMap = useMemo(
    () => new Map(subjects.map((subject) => [subject.id, subject])),
    [subjects]
  );

  const examinationMap = useMemo(
    () => new Map(examinations.map((exam) => [exam.id, exam])),
    [examinations]
  );

  const enrollmentMap = useMemo(() => {
    const map = new Map<string, Enrollment>();

    enrollments.forEach((item) => {
      if (item.academic_year_id === selectedYear) {
        map.set(item.student_id, item);
      }
    });

    return map;
  }, [enrollments, selectedYear]);

  const examSubjectMap = useMemo(() => {
    const map = new Map<string, ExaminationSubject>();

    examSubjects.forEach((item) => {
      map.set(`${item.examination_id}_${item.subject_id}`, item);
    });

    return map;
  }, [examSubjects]);

  const availableExaminations = useMemo(
    () =>
      examinations.filter((exam) => exam.academic_year_id === selectedYear),
    [examinations, selectedYear]
  );

  const availableClasses = useMemo(() => {
    const classIds = new Set(
      examResults
        .filter((result) => {
          if (result.academic_year_id) {
            return result.academic_year_id === selectedYear;
          }

          return (
            examinationMap.get(result.examination_id)?.academic_year_id ===
            selectedYear
          );
        })
        .map((result) => result.class_id)
        .filter(Boolean)
    );

    return classes.filter((item) => classIds.has(item.id));
  }, [examResults, examinationMap, selectedYear, classes]);

  const availableSections = useMemo(() => {
    if (selectedClass === "all") {
      const sectionIds = new Set(
        enrollments
          .filter((item) => item.academic_year_id === selectedYear)
          .map((item) => item.section_id)
          .filter(Boolean)
      );

      return sections.filter((item) => sectionIds.has(item.id));
    }

    return sections.filter((item) => item.class_id === selectedClass);
  }, [enrollments, sections, selectedClass, selectedYear]);

  const resultRows = useMemo<ResultRow[]>(() => {
    return examResults
      .map((result) => {
        const examination = examinationMap.get(result.examination_id);
        const student = studentMap.get(result.student_id);

        if (!student || !examination) return null;

        const yearId = result.academic_year_id || examination.academic_year_id;

        if (yearId !== selectedYear) return null;

        if (
          selectedExam !== "all" &&
          result.examination_id !== selectedExam
        ) {
          return null;
        }

        const enrollment = enrollmentMap.get(result.student_id);
        const subject = subjectMap.get(result.subject_id);

        const obtained = numberValue(result.marks_obtained);
        const maximum = numberValue(result.maximum_marks);

        const examSubject = examSubjectMap.get(
          `${result.examination_id}_${result.subject_id}`
        );

        const passingMarks = numberValue(examSubject?.passing_marks);

        const percentage =
          maximum > 0 ? (obtained / maximum) * 100 : 0;

        const grade = (result.grade || "").trim().toUpperCase();

        const isPassed =
          passingMarks > 0
            ? obtained >= passingMarks
            : grade
              ? !["F", "FAIL", "FAILED"].includes(grade)
              : obtained > 0;

        return {
          result,
          student,
          examination,
          subject,
          enrollment,
          className:
            classMap.get(result.class_id || enrollment?.class_id || "") ||
            "—",
          sectionName: enrollment?.section_id
            ? sectionMap.get(enrollment.section_id) || "—"
            : "—",
          rollNumber: enrollment?.roll_number || "—",
          obtained,
          maximum,
          percentage,
          passingMarks,
          isPassed,
        } as ResultRow;
      })
      .filter((row): row is ResultRow => row !== null)
      .filter((row) => {
        if (
          selectedClass !== "all" &&
          row.result.class_id !== selectedClass &&
          row.enrollment?.class_id !== selectedClass
        ) {
          return false;
        }

        if (
          selectedSection !== "all" &&
          row.enrollment?.section_id !== selectedSection
        ) {
          return false;
        }

        const term = search.trim().toLowerCase();

        if (term) {
          const matches =
            row.student.full_name.toLowerCase().includes(term) ||
            (row.student.student_code || "").toLowerCase().includes(term) ||
            row.subject?.name.toLowerCase().includes(term) ||
            row.className.toLowerCase().includes(term);

          if (!matches) return false;
        }

        return true;
      });
  }, [
    examResults,
    examinationMap,
    studentMap,
    selectedYear,
    selectedExam,
    enrollmentMap,
    subjectMap,
    examSubjectMap,
    classMap,
    sectionMap,
    selectedClass,
    selectedSection,
    search,
  ]);

  const studentRankings = useMemo<StudentRanking[]>(() => {
    const totals = new Map<
      string,
      {
        student: Student;
        className: string;
        sectionName: string;
        rollNumber: string;
        obtained: number;
        maximum: number;
        subjectCount: number;
        passed: number;
        failed: number;
      }
    >();

    resultRows.forEach((row) => {
      const existing = totals.get(row.student.id) || {
        student: row.student,
        className: row.className,
        sectionName: row.sectionName,
        rollNumber: row.rollNumber,
        obtained: 0,
        maximum: 0,
        subjectCount: 0,
        passed: 0,
        failed: 0,
      };

      existing.obtained += row.obtained;
      existing.maximum += row.maximum;
      existing.subjectCount += 1;

      if (row.isPassed) existing.passed += 1;
      else existing.failed += 1;

      totals.set(row.student.id, existing);
    });

    return Array.from(totals.values())
      .map((item) => ({
        ...item,
        percentage:
          item.maximum > 0 ? (item.obtained / item.maximum) * 100 : 0,
      }))
      .sort((a, b) => b.percentage - a.percentage);
  }, [resultRows]);

  const subjectSummaries = useMemo<SubjectSummary[]>(() => {
    const groups = new Map<string, ResultRow[]>();

    resultRows.forEach((row) => {
      const subjectId = row.result.subject_id;
      const current = groups.get(subjectId) || [];
      current.push(row);
      groups.set(subjectId, current);
    });

    return Array.from(groups.entries())
      .map(([subjectId, rows]) => {
        const totalObtained = rows.reduce(
          (sum, row) => sum + row.obtained,
          0
        );

        const totalMaximum = rows.reduce(
          (sum, row) => sum + row.maximum,
          0
        );

        const percentages = rows.map((row) => row.percentage);

        const passed = rows.filter((row) => row.isPassed).length;
        const failed = rows.length - passed;

        const subject = subjectMap.get(subjectId);

        return {
          subjectId,
          subjectName: subject?.name || "Unknown Subject",
          subjectCode: subject?.code || "",
          studentCount: rows.length,
          totalObtained,
          totalMaximum,
          averagePercentage:
            rows.length > 0
              ? percentages.reduce((sum, value) => sum + value, 0) /
                rows.length
              : 0,
          highestPercentage: Math.max(...percentages),
          lowestPercentage: Math.min(...percentages),
          passed,
          failed,
          passPercentage:
            rows.length > 0 ? (passed / rows.length) * 100 : 0,
        };
      })
      .sort((a, b) =>
        a.subjectName.localeCompare(b.subjectName)
      );
  }, [resultRows, subjectMap]);

  const classSummaries = useMemo<ClassSummary[]>(() => {
    const groups = new Map<string, ResultRow[]>();

    resultRows.forEach((row) => {
      const current = groups.get(row.className) || [];
      current.push(row);
      groups.set(row.className, current);
    });

    return Array.from(groups.entries())
      .map(([className, rows]) => {
        const studentsInClass = new Map<string, number>();

        rows.forEach((row) => {
          const current = studentsInClass.get(row.student.id) || 0;
          studentsInClass.set(
            row.student.id,
            current + row.percentage
          );
        });

        const studentAverages = Array.from(studentsInClass.values()).map(
          (total) => {
            const count = rows.filter(
              (row) =>
                row.student.id &&
                studentsInClass.has(row.student.id)
            ).length;

            return count > 0 ? total / count : 0;
          }
        );

        const passed = rows.filter((row) => row.isPassed).length;
        const failed = rows.length - passed;

        return {
          className,
          students: studentsInClass.size,
          averagePercentage:
            studentAverages.length > 0
              ? studentAverages.reduce((sum, value) => sum + value, 0) /
                studentAverages.length
              : 0,
          passed,
          failed,
        };
      })
      .sort((a, b) => a.className.localeCompare(b.className));
  }, [resultRows]);

  const summary = useMemo(() => {
    const totalStudents = studentRankings.length;
    const totalSubjects = resultRows.length;

    const totalObtained = resultRows.reduce(
      (sum, row) => sum + row.obtained,
      0
    );

    const totalMaximum = resultRows.reduce(
      (sum, row) => sum + row.maximum,
      0
    );

    const passed = resultRows.filter((row) => row.isPassed).length;
    const failed = resultRows.length - passed;

    const averagePercentage =
      resultRows.length > 0
        ? resultRows.reduce((sum, row) => sum + row.percentage, 0) /
          resultRows.length
        : 0;

    const passPercentage =
      resultRows.length > 0 ? (passed / resultRows.length) * 100 : 0;

    const topStudent = studentRankings[0];

    return {
      totalStudents,
      totalSubjects,
      totalObtained,
      totalMaximum,
      passed,
      failed,
      averagePercentage,
      passPercentage,
      topStudent,
    };
  }, [resultRows, studentRankings]);

  const yearName =
    academicYears.find((year) => year.id === selectedYear)?.name ||
    "Academic Performance";

  const examName =
    selectedExam === "all"
      ? "All Examinations"
      : examinations.find((exam) => exam.id === selectedExam)?.name ||
        "Examination";

  const exportData = useMemo(() => {
    if (activeTab === "results") {
      return {
        headers: [
          "Student",
          "Admission Code",
          "Examination",
          "Class",
          "Section",
          "Subject",
          "Marks Obtained",
          "Maximum Marks",
          "Percentage",
          "Grade",
          "Result",
        ],
        rows: resultRows.map((row) => [
          row.student.full_name,
          row.student.student_code,
          row.examination?.name || "",
          row.className,
          row.sectionName,
          row.subject?.name || "",
          row.obtained,
          row.maximum,
          Number(row.percentage.toFixed(2)),
          row.result.grade || "",
          row.isPassed ? "Pass" : "Fail",
        ]),
      };
    }

    if (activeTab === "subjects") {
      return {
        headers: [
          "Subject",
          "Subject Code",
          "Students",
          "Average Percentage",
          "Highest Percentage",
          "Lowest Percentage",
          "Passed",
          "Failed",
          "Pass Percentage",
        ],
        rows: subjectSummaries.map((item) => [
          item.subjectName,
          item.subjectCode,
          item.studentCount,
          Number(item.averagePercentage.toFixed(2)),
          Number(item.highestPercentage.toFixed(2)),
          Number(item.lowestPercentage.toFixed(2)),
          item.passed,
          item.failed,
          Number(item.passPercentage.toFixed(2)),
        ]),
      };
    }

    if (activeTab === "rankings") {
      return {
        headers: [
          "Rank",
          "Student",
          "Admission Code",
          "Class",
          "Section",
          "Roll Number",
          "Marks Obtained",
          "Maximum Marks",
          "Percentage",
          "Subjects",
          "Passed",
          "Failed",
        ],
        rows: studentRankings.map((item, index) => [
          index + 1,
          item.student.full_name,
          item.student.student_code,
          item.className,
          item.sectionName,
          item.rollNumber,
          item.obtained,
          item.maximum,
          Number(item.percentage.toFixed(2)),
          item.subjectCount,
          item.passed,
          item.failed,
        ]),
      };
    }

    return {
      headers: [
        "Class",
        "Students",
        "Average Percentage",
        "Passed Subject Entries",
        "Failed Subject Entries",
      ],
      rows: classSummaries.map((item) => [
        item.className,
        item.students,
        Number(item.averagePercentage.toFixed(2)),
        item.passed,
        item.failed,
      ]),
    };
  }, [
    activeTab,
    resultRows,
    subjectSummaries,
    studentRankings,
    classSummaries,
  ]);

  const filename = `Edify_Academic_Performance_${yearName.replace(
    /[^a-zA-Z0-9-_]/g,
    "_"
  )}`;

  const handleExportCSV = () => {
    downloadCSV(
      `${filename}.csv`,
      exportData.headers,
      exportData.rows
    );
  };

  const handleExportExcel = () => {
    downloadExcel(
      `${filename}.xls`,
      exportData.headers,
      exportData.rows
    );
  };

  const handleSignOut = async () => {
    await supabase.auth.signOut();
    router.replace("/login");
  };

  const clearFilters = () => {
    setSelectedExam("all");
    setSelectedClass("all");
    setSelectedSection("all");
    setSearch("");
  };

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-gray-50">
        <div className="text-center">
          <div className="mx-auto h-10 w-10 animate-spin rounded-full border-4 border-blue-600 border-t-transparent" />
          <p className="mt-4 text-sm text-gray-600">
            Loading academic performance...
          </p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-screen bg-gray-50">
        <header className="flex items-center justify-between border-b bg-white px-5 py-3 shadow-sm md:px-8">
          <Image
            src="/edify-logo.png"
            alt="Edify"
            width={150}
            height={55}
            className="h-12 w-auto object-contain"
            priority
          />
          <button
            onClick={handleSignOut}
            className="rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700"
          >
            Sign Out
          </button>
        </header>

        <main className="mx-auto max-w-5xl px-5 py-8">
          <Link
            href="/admin"
            className="text-sm font-medium text-blue-600 hover:text-blue-800"
          >
            ← Back to Dashboard
          </Link>

          <h1 className="mt-5 text-2xl font-bold text-gray-900">
            Academic Performance
          </h1>

          <div className="mt-6 rounded-xl border border-red-200 bg-red-50 p-5 text-sm text-red-700">
            {error}
          </div>

          <button
            onClick={loadData}
            className="mt-4 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700"
          >
            Try Again
          </button>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <header className="flex items-center justify-between border-b bg-white px-5 py-3 shadow-sm md:px-8 print:hidden">
        <Image
          src="/edify-logo.png"
          alt="Edify"
          width={150}
          height={55}
          className="h-12 w-auto object-contain"
          priority
        />

        <button
          onClick={handleSignOut}
          className="rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-red-700"
        >
          Sign Out
        </button>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-6 md:px-8">
        <div className="print:hidden">
          <Link
            href="/admin"
            className="text-sm font-medium text-blue-600 hover:text-blue-800"
          >
            ← Back to Dashboard
          </Link>

          <div className="mt-4 flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
            <div>
              <h1 className="text-2xl font-bold text-gray-900 md:text-3xl">
                Academic Performance
              </h1>
              <p className="mt-1 text-sm text-gray-500">
                {institutionName} · Examination analysis and student results
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                onClick={loadData}
                className="rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
              >
                Refresh
              </button>

              <button
                onClick={handleExportCSV}
                className="rounded-lg border border-green-600 bg-white px-4 py-2 text-sm font-semibold text-green-700 hover:bg-green-50"
              >
                Export CSV
              </button>

              <button
                onClick={handleExportExcel}
                className="rounded-lg bg-green-700 px-4 py-2 text-sm font-semibold text-white hover:bg-green-800"
              >
                Export Excel
              </button>

              <button
                onClick={() => window.print()}
                className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
              >
                Print / Save PDF
              </button>
            </div>
          </div>
        </div>

        <div className="mt-6 rounded-xl border border-gray-200 bg-white p-4 shadow-sm print:hidden">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-gray-600">
                Academic Year
              </label>
              <select
                className={inputClass}
                value={selectedYear}
                onChange={(event) => {
                  setSelectedYear(event.target.value);
                  setSelectedExam("all");
                  setSelectedClass("all");
                  setSelectedSection("all");
                }}
              >
                {academicYears.map((year) => (
                  <option key={year.id} value={year.id}>
                    {year.name}
                    {year.is_current ? " (Current)" : ""}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-gray-600">
                Examination
              </label>
              <select
                className={inputClass}
                value={selectedExam}
                onChange={(event) => setSelectedExam(event.target.value)}
              >
                <option value="all">All Examinations</option>
                {availableExaminations.map((exam) => (
                  <option key={exam.id} value={exam.id}>
                    {exam.name}
                    {exam.exam_type ? ` (${exam.exam_type})` : ""}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-gray-600">
                Class
              </label>
              <select
                className={inputClass}
                value={selectedClass}
                onChange={(event) => {
                  setSelectedClass(event.target.value);
                  setSelectedSection("all");
                }}
              >
                <option value="all">All Classes</option>
                {availableClasses.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-gray-600">
                Section
              </label>
              <select
                className={inputClass}
                value={selectedSection}
                onChange={(event) =>
                  setSelectedSection(event.target.value)
                }
              >
                <option value="all">All Sections</option>
                {availableSections.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-2 lg:col-span-4">
              <label className="mb-1.5 block text-xs font-semibold text-gray-600">
                Search Student / Admission Code / Subject
              </label>
              <input
                className={inputClass}
                placeholder="Enter student name, admission code or subject..."
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </div>
          </div>

          <div className="mt-3 flex justify-end">
            <button
              onClick={clearFilters}
              className="text-sm font-semibold text-blue-600 hover:text-blue-800"
            >
              Clear Filters
            </button>
          </div>
        </div>

        {!selectedYear ? (
          <div className="mt-6 rounded-xl border border-amber-200 bg-amber-50 p-6 text-sm text-amber-800">
            No academic year is available for this institution.
          </div>
        ) : (
          <>
            <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
                <p className="text-sm font-medium text-gray-500">
                  Students Appeared
                </p>
                <p className="mt-2 text-2xl font-bold text-gray-900">
                  {summary.totalStudents}
                </p>
                <p className="mt-1 text-xs text-gray-500">
                  Unique students with results
                </p>
              </div>

              <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
                <p className="text-sm font-medium text-gray-500">
                  Average Performance
                </p>
                <p className="mt-2 text-2xl font-bold text-blue-700">
                  {formatPercent(summary.averagePercentage)}
                </p>
                <p className="mt-1 text-xs text-gray-500">
                  Average across subject results
                </p>
              </div>

              <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
                <p className="text-sm font-medium text-gray-500">
                  Pass Percentage
                </p>
                <p className="mt-2 text-2xl font-bold text-green-700">
                  {formatPercent(summary.passPercentage)}
                </p>
                <p className="mt-1 text-xs text-gray-500">
                  Based on subject result entries
                </p>
              </div>

              <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
                <p className="text-sm font-medium text-gray-500">
                  Top Performer
                </p>
                <p className="mt-2 truncate text-xl font-bold text-purple-700">
                  {summary.topStudent?.student.full_name || "—"}
                </p>
                <p className="mt-1 text-xs text-gray-500">
                  {summary.topStudent
                    ? formatPercent(summary.topStudent.percentage)
                    : "No results available"}
                </p>
              </div>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-4 lg:grid-cols-4">
              <div className="rounded-xl border border-gray-200 bg-white p-4">
                <p className="text-xs text-gray-500">Result Entries</p>
                <p className="mt-1 text-xl font-bold text-gray-900">
                  {summary.totalSubjects}
                </p>
              </div>

              <div className="rounded-xl border border-gray-200 bg-white p-4">
                <p className="text-xs text-gray-500">Passed Entries</p>
                <p className="mt-1 text-xl font-bold text-green-700">
                  {summary.passed}
                </p>
              </div>

              <div className="rounded-xl border border-gray-200 bg-white p-4">
                <p className="text-xs text-gray-500">Failed Entries</p>
                <p className="mt-1 text-xl font-bold text-red-600">
                  {summary.failed}
                </p>
              </div>

              <div className="rounded-xl border border-gray-200 bg-white p-4">
                <p className="text-xs text-gray-500">Marks Obtained</p>
                <p className="mt-1 text-xl font-bold text-gray-900">
                  {summary.totalObtained.toLocaleString("en-IN")} /{" "}
                  {summary.totalMaximum.toLocaleString("en-IN")}
                </p>
              </div>
            </div>

            <div className="mt-6 flex flex-wrap gap-2 border-b border-gray-200 print:hidden">
              {[
                { id: "overview", label: "Overview" },
                { id: "results", label: "Student Results" },
                { id: "subjects", label: "Subject Analysis" },
                { id: "rankings", label: "Student Rankings" },
              ].map((tab) => (
                <button
                  key={tab.id}
                  onClick={() =>
                    setActiveTab(
                      tab.id as
                        | "overview"
                        | "results"
                        | "subjects"
                        | "rankings"
                    )
                  }
                  className={`border-b-2 px-4 py-3 text-sm font-semibold transition ${
                    activeTab === tab.id
                      ? "border-blue-600 text-blue-700"
                      : "border-transparent text-gray-500 hover:text-gray-800"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="hidden print:block">
              <h2 className="mt-6 text-xl font-bold">
                Academic Performance Report
              </h2>
              <p className="mt-1 text-sm text-gray-500">
                {institutionName} · {yearName} · {examName}
              </p>
            </div>

            {activeTab === "overview" && (
              <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-2">
                <section className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
                  <h2 className="text-lg font-bold text-gray-900">
                    Class-wise Performance
                  </h2>
                  <p className="mt-1 text-xs text-gray-500">
                    Average student percentage by class
                  </p>

                  {classSummaries.length === 0 ? (
                    <p className="py-8 text-center text-sm text-gray-500">
                      No class results found.
                    </p>
                  ) : (
                    <div className="mt-5 space-y-5">
                      {classSummaries.map((item) => (
                        <div key={item.className}>
                          <div className="mb-2 flex items-center justify-between gap-3">
                            <div>
                              <p className="text-sm font-semibold text-gray-800">
                                {item.className}
                              </p>
                              <p className="text-xs text-gray-500">
                                {item.students} student(s)
                              </p>
                            </div>
                            <p className="text-sm font-bold text-blue-700">
                              {formatPercent(item.averagePercentage)}
                            </p>
                          </div>

                          <div className="h-3 overflow-hidden rounded-full bg-gray-100">
                            <div
                              className="h-full rounded-full bg-blue-600"
                              style={{
                                width: `${Math.min(
                                  Math.max(item.averagePercentage, 0),
                                  100
                                )}%`,
                              }}
                            />
                          </div>
                          <p className="mt-1 text-xs text-gray-500">
                            Passed entries: {item.passed} · Failed entries:{" "}
                            {item.failed}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </section>

                <section className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
                  <h2 className="text-lg font-bold text-gray-900">
                    Subject-wise Performance
                  </h2>
                  <p className="mt-1 text-xs text-gray-500">
                    Average percentage and pass percentage by subject
                  </p>

                  {subjectSummaries.length === 0 ? (
                    <p className="py-8 text-center text-sm text-gray-500">
                      No subject results found.
                    </p>
                  ) : (
                    <div className="mt-4 overflow-x-auto">
                      <table className="w-full min-w-[430px] text-left text-sm">
                        <thead>
                          <tr className="border-b bg-gray-50 text-xs uppercase text-gray-500">
                            <th className="px-3 py-3">Subject</th>
                            <th className="px-3 py-3 text-right">Average</th>
                            <th className="px-3 py-3 text-right">Pass %</th>
                          </tr>
                        </thead>
                        <tbody>
                          {subjectSummaries.map((item) => (
                            <tr
                              key={item.subjectId}
                              className="border-b last:border-0"
                            >
                              <td className="px-3 py-3 font-medium text-gray-800">
                                {item.subjectName}
                              </td>
                              <td className="px-3 py-3 text-right">
                                {formatPercent(item.averagePercentage)}
                              </td>
                              <td className="px-3 py-3 text-right font-semibold text-green-700">
                                {formatPercent(item.passPercentage)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </section>

                <section className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm lg:col-span-2">
                  <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
                    <div>
                      <h2 className="text-lg font-bold text-gray-900">
                        Top 5 Students
                      </h2>
                      <p className="mt-1 text-xs text-gray-500">
                        Highest aggregate percentage in the selected report
                      </p>
                    </div>
                    <button
                      onClick={() => setActiveTab("rankings")}
                      className="text-sm font-semibold text-blue-600 hover:text-blue-800 print:hidden"
                    >
                      View All Rankings →
                    </button>
                  </div>

                  {studentRankings.length === 0 ? (
                    <p className="py-8 text-center text-sm text-gray-500">
                      No student results available.
                    </p>
                  ) : (
                    <div className="mt-4 overflow-x-auto">
                      <table className="w-full min-w-[600px] text-left text-sm">
                        <thead>
                          <tr className="border-b bg-gray-50 text-xs uppercase text-gray-500">
                            <th className="px-3 py-3">Rank</th>
                            <th className="px-3 py-3">Student</th>
                            <th className="px-3 py-3">Class</th>
                            <th className="px-3 py-3 text-right">Marks</th>
                            <th className="px-3 py-3 text-right">
                              Percentage
                            </th>
                          </tr>
                        </thead>
                        <tbody>
                          {studentRankings.slice(0, 5).map((item, index) => (
                            <tr
                              key={item.student.id}
                              className="border-b last:border-0"
                            >
                              <td className="px-3 py-3 font-bold text-blue-700">
                                #{index + 1}
                              </td>
                              <td className="px-3 py-3">
                                <p className="font-semibold text-gray-900">
                                  {item.student.full_name}
                                </p>
                                <p className="text-xs text-gray-500">
                                  {item.student.student_code}
                                </p>
                              </td>
                              <td className="px-3 py-3 text-gray-700">
                                {item.className}
                              </td>
                              <td className="px-3 py-3 text-right">
                                {item.obtained} / {item.maximum}
                              </td>
                              <td className="px-3 py-3 text-right font-bold text-green-700">
                                {formatPercent(item.percentage)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </section>
              </div>
            )}

            {activeTab === "results" && (
              <section className="mt-6 overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
                <div className="border-b border-gray-100 p-5">
                  <h2 className="text-lg font-bold text-gray-900">
                    Student Examination Results
                  </h2>
                  <p className="mt-1 text-xs text-gray-500">
                    {resultRows.length} subject result(s) · {yearName} ·{" "}
                    {examName}
                  </p>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full min-w-[1000px] text-left text-sm">
                    <thead className="bg-gray-50 text-xs uppercase text-gray-500">
                      <tr>
                        <th className="px-4 py-3">Student</th>
                        <th className="px-4 py-3">Class / Section</th>
                        <th className="px-4 py-3">Examination</th>
                        <th className="px-4 py-3">Subject</th>
                        <th className="px-4 py-3 text-right">Obtained</th>
                        <th className="px-4 py-3 text-right">Maximum</th>
                        <th className="px-4 py-3 text-right">Percentage</th>
                        <th className="px-4 py-3">Grade</th>
                        <th className="px-4 py-3">Result</th>
                      </tr>
                    </thead>
                    <tbody>
                      {resultRows.map((row) => (
                        <tr
                          key={row.result.id}
                          className="border-t border-gray-100 hover:bg-gray-50"
                        >
                          <td className="px-4 py-3">
                            <p className="font-semibold text-gray-900">
                              {row.student.full_name}
                            </p>
                            <p className="text-xs text-gray-500">
                              {row.student.student_code}
                            </p>
                          </td>
                          <td className="px-4 py-3 text-gray-700">
                            {row.className} / {row.sectionName}
                          </td>
                          <td className="px-4 py-3">
                            {row.examination?.name || "—"}
                          </td>
                          <td className="px-4 py-3">
                            {row.subject?.name || "—"}
                          </td>
                          <td className="px-4 py-3 text-right font-medium">
                            {row.obtained}
                          </td>
                          <td className="px-4 py-3 text-right">
                            {row.maximum}
                          </td>
                          <td className="px-4 py-3 text-right font-semibold">
                            {formatPercent(row.percentage)}
                          </td>
                          <td className="px-4 py-3">
                            {row.result.grade || "—"}
                          </td>
                          <td className="px-4 py-3">
                            <span
                              className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
                                row.isPassed
                                  ? "bg-green-100 text-green-700"
                                  : "bg-red-100 text-red-700"
                              }`}
                            >
                              {row.isPassed ? "Pass" : "Fail"}
                            </span>
                          </td>
                        </tr>
                      ))}

                      {resultRows.length === 0 && (
                        <tr>
                          <td
                            colSpan={9}
                            className="px-4 py-12 text-center text-gray-500"
                          >
                            No examination results found for these filters.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </section>
            )}

            {activeTab === "subjects" && (
              <section className="mt-6 overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
                <div className="border-b border-gray-100 p-5">
                  <h2 className="text-lg font-bold text-gray-900">
                    Subject Performance Analysis
                  </h2>
                  <p className="mt-1 text-xs text-gray-500">
                    Average, highest, lowest and pass percentage for each
                    subject
                  </p>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full min-w-[900px] text-left text-sm">
                    <thead className="bg-gray-50 text-xs uppercase text-gray-500">
                      <tr>
                        <th className="px-4 py-3">Subject</th>
                        <th className="px-4 py-3 text-right">Students</th>
                        <th className="px-4 py-3 text-right">Average</th>
                        <th className="px-4 py-3 text-right">Highest</th>
                        <th className="px-4 py-3 text-right">Lowest</th>
                        <th className="px-4 py-3 text-right">Passed</th>
                        <th className="px-4 py-3 text-right">Failed</th>
                        <th className="px-4 py-3 text-right">Pass %</th>
                      </tr>
                    </thead>
                    <tbody>
                      {subjectSummaries.map((item) => (
                        <tr
                          key={item.subjectId}
                          className="border-t border-gray-100 hover:bg-gray-50"
                        >
                          <td className="px-4 py-3">
                            <p className="font-semibold text-gray-900">
                              {item.subjectName}
                            </p>
                            <p className="text-xs text-gray-500">
                              {item.subjectCode || "—"}
                            </p>
                          </td>
                          <td className="px-4 py-3 text-right">
                            {item.studentCount}
                          </td>
                          <td className="px-4 py-3 text-right font-semibold">
                            {formatPercent(item.averagePercentage)}
                          </td>
                          <td className="px-4 py-3 text-right text-green-700">
                            {formatPercent(item.highestPercentage)}
                          </td>
                          <td className="px-4 py-3 text-right text-red-600">
                            {formatPercent(item.lowestPercentage)}
                          </td>
                          <td className="px-4 py-3 text-right text-green-700">
                            {item.passed}
                          </td>
                          <td className="px-4 py-3 text-right text-red-600">
                            {item.failed}
                          </td>
                          <td className="px-4 py-3 text-right font-bold">
                            {formatPercent(item.passPercentage)}
                          </td>
                        </tr>
                      ))}

                      {subjectSummaries.length === 0 && (
                        <tr>
                          <td
                            colSpan={8}
                            className="px-4 py-12 text-center text-gray-500"
                          >
                            No subject performance data available.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </section>
            )}

            {activeTab === "rankings" && (
              <section className="mt-6 overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
                <div className="border-b border-gray-100 p-5">
                  <h2 className="text-lg font-bold text-gray-900">
                    Student Rankings
                  </h2>
                  <p className="mt-1 text-xs text-gray-500">
                    Students ranked by aggregate percentage in the selected
                    report
                  </p>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full min-w-[900px] text-left text-sm">
                    <thead className="bg-gray-50 text-xs uppercase text-gray-500">
                      <tr>
                        <th className="px-4 py-3">Rank</th>
                        <th className="px-4 py-3">Student</th>
                        <th className="px-4 py-3">Class / Section</th>
                        <th className="px-4 py-3 text-right">Marks</th>
                        <th className="px-4 py-3 text-right">Percentage</th>
                        <th className="px-4 py-3 text-right">Subjects</th>
                        <th className="px-4 py-3 text-right">Passed</th>
                        <th className="px-4 py-3 text-right">Failed</th>
                      </tr>
                    </thead>
                    <tbody>
                      {studentRankings.map((item, index) => (
                        <tr
                          key={item.student.id}
                          className="border-t border-gray-100 hover:bg-gray-50"
                        >
                          <td className="px-4 py-3 font-bold text-blue-700">
                            #{index + 1}
                          </td>
                          <td className="px-4 py-3">
                            <p className="font-semibold text-gray-900">
                              {item.student.full_name}
                            </p>
                            <p className="text-xs text-gray-500">
                              {item.student.student_code}
                            </p>
                          </td>
                          <td className="px-4 py-3">
                            {item.className} / {item.sectionName}
                            <p className="text-xs text-gray-500">
                              Roll: {item.rollNumber}
                            </p>
                          </td>
                          <td className="px-4 py-3 text-right">
                            {item.obtained} / {item.maximum}
                          </td>
                          <td className="px-4 py-3 text-right font-bold text-green-700">
                            {formatPercent(item.percentage)}
                          </td>
                          <td className="px-4 py-3 text-right">
                            {item.subjectCount}
                          </td>
                          <td className="px-4 py-3 text-right text-green-700">
                            {item.passed}
                          </td>
                          <td className="px-4 py-3 text-right text-red-600">
                            {item.failed}
                          </td>
                        </tr>
                      ))}

                      {studentRankings.length === 0 && (
                        <tr>
                          <td
                            colSpan={8}
                            className="px-4 py-12 text-center text-gray-500"
                          >
                            No student rankings available.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </section>
            )}
          </>
        )}
      </main>

      <style jsx global>{`
        @media print {
          body {
            background: white !important;
          }

          header,
          button,
          input,
          select,
          nav {
            display: none !important;
          }

          main {
            max-width: 100% !important;
            padding: 0 !important;
          }

          section,
          .rounded-xl {
            break-inside: avoid;
          }

          table {
            width: 100%;
            border-collapse: collapse;
          }

          th,
          td {
            border: 1px solid #ddd;
            padding: 6px !important;
            font-size: 10px !important;
          }
        }
      `}</style>
    </div>
  );
}
