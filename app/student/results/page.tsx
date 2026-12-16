
"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Award,
  BookOpen,
  CalendarDays,
  CheckCircle2,
  ClipboardList,
  GraduationCap,
  RefreshCw,
  Search,
  TrendingUp,
} from "lucide-react";

import { supabase } from "@/lib/supabase";
import DashboardLayout from "@/app/components/dashboard/DashboardLayout";
import type { DashboardMenuGroup } from "@/app/components/dashboard/DashboardSidebar";

type AcademicYear = {
  id: string;
  name: string;
  is_current: boolean | null;
};

type Examination = {
  id: string;
  name: string;
  exam_type: string | null;
  academic_year_id: string;
  class_id: string | null;
  result_status: string | null;
};

type ExamResult = {
  examination_id: string;
  student_id: string;
  subject_id: string;
  marks_obtained: number | string | null;
  maximum_marks: number | string | null;
  grade: string | null;
  remarks: string | null;
  academic_year_id: string | null;
  class_id: string | null;
};

type Subject = {
  id: string;
  name: string;
  code: string | null;
};

type ResultRow = {
  examination_id: string;
  examination_name: string;
  exam_type: string;
  academic_year_id: string;
  academic_year_name: string;
  subject_id: string;
  subject_name: string;
  subject_code: string;
  marks_obtained: number | null;
  maximum_marks: number | null;
  grade: string;
  remarks: string;
};

type ExamSummary = {
  id: string;
  name: string;
  examType: string;
  academicYearId: string;
  academicYearName: string;
  rows: ResultRow[];
  totalObtained: number;
  totalMaximum: number;
  percentage: number | null;
};

const menuGroups: DashboardMenuGroup[] = [
  {
    label: "STUDENT PORTAL",
    items: [
      { label: "Dashboard", href: "/student" },
      { label: "My Profile", href: "/student/profile" },
      { label: "Timetable", href: "/student/timetable" },
      { label: "Attendance", href: "/student/attendance" },
      { label: "Results", href: "/student/results" },
      { label: "Homework", href: "/student/homework" },
      { label: "Study Materials", href: "/student/study-materials" },
      { label: "Online Tests", href: "/student/online-tests" },
      { label: "Academic Calendar", href: "/student/academic-calendar" },
      { label: "Fee Details", href: "/student/fee-details" },
      { label: "Notifications", href: "/student/notifications" },
    ],
  },
];

function toNumber(value: number | string | null | undefined) {
  if (value === null || value === undefined || value === "") {
    return null;
  }

  const number = Number(value);

  return Number.isFinite(number) ? number : null;
}

function formatMarks(value: number | null) {
  if (value === null) return "—";

  return Number.isInteger(value) ? String(value) : value.toFixed(2);
}

function formatPercentage(value: number | null) {
  if (value === null) return "—";

  return `${value.toFixed(2)}%`;
}

function normalizeText(value: string | null | undefined) {
  return String(value || "").trim();
}

function GradeBadge({ grade }: { grade: string }) {
  if (!grade) {
    return (
      <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-500">
        Not available
      </span>
    );
  }

  return (
    <span className="inline-flex rounded-full bg-orange-50 px-3 py-1 text-xs font-bold text-orange-700">
      {grade}
    </span>
  );
}

function SummaryCard({
  title,
  value,
  description,
  icon,
}: {
  title: string;
  value: string;
  description: string;
  icon: React.ReactNode;
}) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold text-slate-500">{title}</p>
          <p className="mt-2 text-2xl font-bold text-slate-900">{value}</p>
          <p className="mt-1 text-xs text-slate-500">{description}</p>
        </div>

        <div className="rounded-xl bg-orange-50 p-3 text-orange-600">
          {icon}
        </div>
      </div>
    </div>
  );
}

export default function StudentResultsPage() {
  const router = useRouter();

  const [userName, setUserName] = useState("Student");
  const [institutionName, setInstitutionName] = useState("");
  const [studentName, setStudentName] = useState("");

  const [academicYears, setAcademicYears] = useState<AcademicYear[]>([]);
  const [results, setResults] = useState<ResultRow[]>([]);

  const [selectedYear, setSelectedYear] = useState("all");
  const [selectedExam, setSelectedExam] = useState("all");

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadResults = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      // 1. Verify the logged-in user.
      const {
        data: { user },
        error: authError,
      } = await supabase.auth.getUser();

      if (authError || !user) {
        router.replace("/login");
        return;
      }

      // 2. Load the user's profile.
      const { data: profile, error: profileError } = await supabase
        .from("profiles")
        .select("id, full_name, must_change_password")
        .eq("id", user.id)
        .single();

      if (profileError) throw profileError;

      if (profile?.must_change_password) {
        router.replace("/change-password");
        return;
      }

      setUserName(profile?.full_name || "Student");

      // 3. Verify the student membership.
      const { data: memberships, error: membershipError } = await supabase
        .from("institution_memberships")
        .select("institution_id, role")
        .eq("user_id", user.id)
        .eq("role", "college_student");

      if (membershipError) throw membershipError;

      if (!memberships || memberships.length !== 1) {
        throw new Error(
          "Your student account does not have exactly one valid institution membership."
        );
      }

      const institutionId = memberships[0].institution_id;

      // 4. Load institution information.
      const { data: institution, error: institutionError } = await supabase
        .from("institutions")
        .select("name")
        .eq("id", institutionId)
        .single();

      if (institutionError) throw institutionError;

      setInstitutionName(institution.name || "");

      // 5. Find the student record.
      const { data: student, error: studentError } = await supabase
        .from("students")
        .select("id, full_name, is_active")
        .eq("institution_id", institutionId)
        .eq("user_id", user.id)
        .single();

      if (studentError) throw studentError;

      if (!student.is_active) {
        throw new Error("Your student account is currently inactive.");
      }

      setStudentName(student.full_name || profile.full_name || "Student");

      // 6. Load academic years.
      const { data: yearsData, error: yearsError } = await supabase
        .from("academic_years")
        .select("id, name, is_current")
        .eq("institution_id", institutionId)
        .order("name", { ascending: false });

      if (yearsError) throw yearsError;

      const years = (yearsData || []) as AcademicYear[];
      setAcademicYears(years);

      // 7. Load this student's result records.
      const { data: resultData, error: resultsError } = await supabase
        .from("exam_results")
        .select(
          "examination_id, student_id, subject_id, marks_obtained, maximum_marks, grade, remarks, academic_year_id, class_id"
        )
        .eq("student_id", student.id);

      if (resultsError) throw resultsError;

      const studentResults = (resultData || []) as ExamResult[];

      if (studentResults.length === 0) {
        setResults([]);
        return;
      }

      // 8. Load the examinations connected to these results.
      const examinationIds = [
        ...new Set(studentResults.map((result) => result.examination_id)),
      ];

      const { data: examinationsData, error: examinationsError } =
        await supabase
          .from("examinations")
          .select(
            "id, name, exam_type, academic_year_id, class_id, result_status"
          )
          .eq("institution_id", institutionId)
          .in("id", examinationIds)
          .eq("result_status", "PUBLISHED");

      if (examinationsError) throw examinationsError;

      const examinations = (examinationsData || []) as Examination[];

      if (examinations.length === 0) {
        setResults([]);
        return;
      }

      const examinationMap = new Map(
        examinations.map((exam) => [exam.id, exam])
      );

      // Only use records belonging to published examinations.
      const publishedResults = studentResults.filter((result) =>
        examinationMap.has(result.examination_id)
      );

      if (publishedResults.length === 0) {
        setResults([]);
        return;
      }

      // 9. Load the subject names.
      const subjectIds = [
        ...new Set(publishedResults.map((result) => result.subject_id)),
      ];

      const { data: subjectsData, error: subjectsError } = await supabase
        .from("subjects")
        .select("id, name, code")
        .eq("institution_id", institutionId)
        .in("id", subjectIds);

      if (subjectsError) throw subjectsError;

      const subjects = (subjectsData || []) as Subject[];

      const subjectMap = new Map(
        subjects.map((subject) => [subject.id, subject])
      );

      // 10. Create the display rows.
      const yearMap = new Map(years.map((year) => [year.id, year.name]));

      const formattedResults: ResultRow[] = publishedResults.map(
        (result) => {
          const exam = examinationMap.get(result.examination_id);
          const subject = subjectMap.get(result.subject_id);

          const yearId =
            result.academic_year_id || exam?.academic_year_id || "";

          return {
            examination_id: result.examination_id,
            examination_name: exam?.name || "Examination",
            exam_type: exam?.exam_type || "",
            academic_year_id: yearId,
            academic_year_name: yearMap.get(yearId) || "Academic Year",
            subject_id: result.subject_id,
            subject_name: subject?.name || "Subject",
            subject_code: subject?.code || "",
            marks_obtained: toNumber(result.marks_obtained),
            maximum_marks: toNumber(result.maximum_marks),
            grade: normalizeText(result.grade),
            remarks: normalizeText(result.remarks),
          };
        }
      );

      setResults(formattedResults);
    } catch (err) {
      console.error("Student results error:", err);

      setError(
        err instanceof Error
          ? err.message
          : "Unable to load your examination results."
      );
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    void loadResults();
  }, [loadResults]);

  // 11. Available academic years and examinations.
  const availableYears = useMemo(() => {
    const resultYearIds = new Set(
      results.map((result) => result.academic_year_id)
    );

    return academicYears.filter((year) => resultYearIds.has(year.id));
  }, [academicYears, results]);

  const availableExams = useMemo(() => {
    const filtered = results.filter(
      (result) =>
        selectedYear === "all" ||
        result.academic_year_id === selectedYear
    );

    const examMap = new Map<
      string,
      { id: string; name: string; yearName: string }
    >();

    filtered.forEach((result) => {
      examMap.set(result.examination_id, {
        id: result.examination_id,
        name: result.examination_name,
        yearName: result.academic_year_name,
      });
    });

    return Array.from(examMap.values()).sort((a, b) =>
      a.name.localeCompare(b.name)
    );
  }, [results, selectedYear]);

  // 12. Apply the selected filters.
  const filteredResults = useMemo(() => {
    return results.filter((result) => {
      const matchesYear =
        selectedYear === "all" ||
        result.academic_year_id === selectedYear;

      const matchesExam =
        selectedExam === "all" ||
        result.examination_id === selectedExam;

      return matchesYear && matchesExam;
    });
  }, [results, selectedYear, selectedExam]);

  // 13. Group subject results by examination.
  const examSummaries = useMemo(() => {
    const grouped = new Map<string, ResultRow[]>();

    filteredResults.forEach((result) => {
      const existing = grouped.get(result.examination_id) || [];
      existing.push(result);
      grouped.set(result.examination_id, existing);
    });

    const summaries: ExamSummary[] = [];

    grouped.forEach((rows, examinationId) => {
      const first = rows[0];

      const totalObtained = rows.reduce(
        (total, row) => total + (row.marks_obtained ?? 0),
        0
      );

      const totalMaximum = rows.reduce(
        (total, row) => total + (row.maximum_marks ?? 0),
        0
      );

      const hasCompleteMarks = rows.every(
        (row) =>
          row.marks_obtained !== null && row.maximum_marks !== null
      );

      const percentage =
        hasCompleteMarks && totalMaximum > 0
          ? (totalObtained / totalMaximum) * 100
          : null;

      summaries.push({
        id: examinationId,
        name: first.examination_name,
        examType: first.exam_type,
        academicYearId: first.academic_year_id,
        academicYearName: first.academic_year_name,
        rows: [...rows].sort((a, b) =>
          a.subject_name.localeCompare(b.subject_name)
        ),
        totalObtained,
        totalMaximum,
        percentage,
      });
    });

    return summaries.sort((a, b) =>
      a.name.localeCompare(b.name)
    );
  }, [filteredResults]);

  // 14. Overall summary for the currently selected filters.
  const overallSummary = useMemo(() => {
    const totalObtained = filteredResults.reduce(
      (total, row) => total + (row.marks_obtained ?? 0),
      0
    );

    const totalMaximum = filteredResults.reduce(
      (total, row) => total + (row.maximum_marks ?? 0),
      0
    );

    const hasCompleteMarks =
      filteredResults.length > 0 &&
      filteredResults.every(
        (row) =>
          row.marks_obtained !== null && row.maximum_marks !== null
      );

    const percentage =
      hasCompleteMarks && totalMaximum > 0
        ? (totalObtained / totalMaximum) * 100
        : null;

    return {
      totalObtained,
      totalMaximum,
      percentage,
      examinationCount: examSummaries.length,
      subjectCount: filteredResults.length,
    };
  }, [filteredResults, examSummaries.length]);

  function handleYearChange(value: string) {
    setSelectedYear(value);
    setSelectedExam("all");
  }

  return (
    <DashboardLayout
      portalLabel="STUDENT PORTAL"
      userName={userName}
      schoolName={institutionName}
      groups={menuGroups}
      theme="student"
      onSignOut={async () => {
        await supabase.auth.signOut();
        router.replace("/login");
      }}
    >
      <div className="mx-auto w-full max-w-6xl space-y-6 pb-8">
        {/* Page heading */}
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <p className="text-sm font-semibold uppercase tracking-[0.18em] text-orange-600">
              Academic performance
            </p>

            <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
              My Results
            </h1>

            <p className="mt-2 text-sm text-slate-500">
              View your published examination results and subject-wise marks.
            </p>
          </div>

          <button
            type="button"
            onClick={() => void loadResults()}
            disabled={loading}
            className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 shadow-sm transition hover:border-orange-200 hover:bg-orange-50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <RefreshCw
              size={16}
              className={loading ? "animate-spin" : ""}
            />
            Refresh Results
          </button>
        </div>

        {/* Student information */}
        <section className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:flex-row sm:items-center">
          <div className="flex items-center gap-3">
            <div className="rounded-xl bg-orange-100 p-3 text-orange-600">
              <GraduationCap size={23} />
            </div>

            <div>
              <p className="text-xs font-medium text-slate-500">
                Student
              </p>

              <p className="mt-1 font-bold text-slate-900">
                {studentName || userName}
              </p>

              <p className="mt-1 text-xs text-slate-500">
                {institutionName}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 rounded-xl bg-green-50 px-4 py-3 text-sm font-semibold text-green-700">
            <CheckCircle2 size={17} />
            Published results only
          </div>
        </section>

        {/* Error */}
        {error && (
          <div className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
            {error}
          </div>
        )}

        {/* Filters */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="mb-4 flex items-center gap-2">
            <Search size={18} className="text-orange-600" />

            <h2 className="font-bold text-slate-900">
              Filter Results
            </h2>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="academic-year"
                className="mb-1.5 block text-xs font-semibold text-slate-600"
              >
                Academic Year
              </label>

              <select
                id="academic-year"
                value={selectedYear}
                onChange={(event) => handleYearChange(event.target.value)}
                disabled={loading}
                className="w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-700 outline-none transition focus:border-orange-400 focus:ring-2 focus:ring-orange-100 disabled:opacity-50"
              >
                <option value="all">All Academic Years</option>

                {availableYears.map((year) => (
                  <option key={year.id} value={year.id}>
                    {year.name}
                    {year.is_current ? " (Current)" : ""}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="examination"
                className="mb-1.5 block text-xs font-semibold text-slate-600"
              >
                Examination
              </label>

              <select
                id="examination"
                value={selectedExam}
                onChange={(event) => setSelectedExam(event.target.value)}
                disabled={loading}
                className="w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-700 outline-none transition focus:border-orange-400 focus:ring-2 focus:ring-orange-100 disabled:opacity-50"
              >
                <option value="all">All Examinations</option>

                {availableExams.map((exam) => (
                  <option key={exam.id} value={exam.id}>
                    {exam.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </section>

        {/* Loading */}
        {loading ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center shadow-sm">
            <div className="mx-auto h-9 w-9 animate-spin rounded-full border-4 border-orange-100 border-t-orange-500" />

            <p className="mt-4 text-sm font-medium text-slate-500">
              Loading your published results...
            </p>
          </div>
        ) : (
          <>
            {/* Overall summary */}
            <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <SummaryCard
                title="Examinations"
                value={String(overallSummary.examinationCount)}
                description="Published examinations"
                icon={<ClipboardList size={22} />}
              />

              <SummaryCard
                title="Subjects"
                value={String(overallSummary.subjectCount)}
                description="Subject result records"
                icon={<BookOpen size={22} />}
              />

              <SummaryCard
                title="Marks Obtained"
                value={formatMarks(
                  overallSummary.subjectCount > 0
                    ? overallSummary.totalObtained
                    : null
                )}
                description={`Out of ${formatMarks(
                  overallSummary.subjectCount > 0
                    ? overallSummary.totalMaximum
                    : null
                )}`}
                icon={<Award size={22} />}
              />

              <SummaryCard
                title="Overall Percentage"
                value={formatPercentage(overallSummary.percentage)}
                description="For the selected filters"
                icon={<TrendingUp size={22} />}
              />
            </section>

            {/* Result cards */}
            {examSummaries.length === 0 ? (
              <section className="rounded-2xl border border-slate-200 bg-white px-6 py-14 text-center shadow-sm">
                <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-orange-50 text-orange-500">
                  <Award size={30} />
                </div>

                <h2 className="mt-5 text-lg font-bold text-slate-900">
                  No Published Results
                </h2>

                <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-slate-500">
                  There are no published examination results available for
                  the selected academic year or examination. Results will
                  appear here after your institution publishes them.
                </p>
              </section>
            ) : (
              <div className="space-y-5">
                {examSummaries.map((exam) => (
                  <section
                    key={exam.id}
                    className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"
                  >
                    {/* Examination header */}
                    <div className="flex flex-col justify-between gap-4 border-b border-slate-100 bg-gradient-to-r from-orange-50 to-white px-5 py-5 sm:flex-row sm:items-center">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <h2 className="text-lg font-bold text-slate-900">
                            {exam.name}
                          </h2>

                          <span className="rounded-full bg-green-100 px-3 py-1 text-[11px] font-bold text-green-700">
                            PUBLISHED
                          </span>
                        </div>

                        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-slate-500">
                          <span className="inline-flex items-center gap-1.5">
                            <CalendarDays size={14} />
                            {exam.academicYearName}
                          </span>

                          {exam.examType && (
                            <span className="inline-flex items-center gap-1.5">
                              <ClipboardList size={14} />
                              {exam.examType}
                            </span>
                          )}

                          <span>
                            {exam.rows.length} subjects
                          </span>
                        </div>
                      </div>

                      <div className="rounded-xl border border-orange-100 bg-white px-4 py-3">
                        <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                          Examination Percentage
                        </p>

                        <p className="mt-1 text-2xl font-bold text-orange-600">
                          {formatPercentage(exam.percentage)}
                        </p>
                      </div>
                    </div>

                    {/* Subject marks table */}
                    <div className="overflow-x-auto">
                      <table className="w-full min-w-[650px] text-left">
                        <thead>
                          <tr className="bg-slate-50 text-[11px] font-bold uppercase tracking-wide text-slate-500">
                            <th className="px-5 py-4">Subject</th>
                            <th className="px-5 py-4 text-center">
                              Marks Obtained
                            </th>
                            <th className="px-5 py-4 text-center">
                              Maximum Marks
                            </th>
                            <th className="px-5 py-4 text-center">
                              Grade
                            </th>
                            <th className="px-5 py-4">Remarks</th>
                          </tr>
                        </thead>

                        <tbody className="divide-y divide-slate-100">
                          {exam.rows.map((row) => (
                            <tr
                              key={`${row.examination_id}-${row.subject_id}`}
                              className="transition hover:bg-orange-50/40"
                            >
                              <td className="px-5 py-4">
                                <p className="text-sm font-semibold text-slate-800">
                                  {row.subject_name}
                                </p>

                                {row.subject_code && (
                                  <p className="mt-1 text-xs text-slate-400">
                                    {row.subject_code}
                                  </p>
                                )}
                              </td>

                              <td className="px-5 py-4 text-center text-sm font-bold text-slate-800">
                                {formatMarks(row.marks_obtained)}
                              </td>

                              <td className="px-5 py-4 text-center text-sm text-slate-600">
                                {formatMarks(row.maximum_marks)}
                              </td>

                              <td className="px-5 py-4 text-center">
                                <GradeBadge grade={row.grade} />
                              </td>

                              <td className="px-5 py-4 text-sm text-slate-600">
                                {row.remarks || "—"}
                              </td>
                            </tr>
                          ))}
                        </tbody>

                        <tfoot>
                          <tr className="border-t border-slate-200 bg-slate-50">
                            <td className="px-5 py-4 text-sm font-bold text-slate-900">
                              Total
                            </td>

                            <td className="px-5 py-4 text-center text-sm font-bold text-slate-900">
                              {formatMarks(exam.totalObtained)}
                            </td>

                            <td className="px-5 py-4 text-center text-sm font-bold text-slate-900">
                              {formatMarks(exam.totalMaximum)}
                            </td>

                            <td
                              colSpan={2}
                              className="px-5 py-4 text-sm font-bold text-orange-700"
                            >
                              {formatPercentage(exam.percentage)}
                            </td>
                          </tr>
                        </tfoot>
                      </table>
                    </div>

                    <div className="border-t border-slate-100 px-5 py-3">
                      <p className="text-xs leading-5 text-slate-500">
                        Grades and remarks are displayed as stored in the
                        published examination results.
                      </p>
                    </div>
                  </section>
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </DashboardLayout>
  );
}
