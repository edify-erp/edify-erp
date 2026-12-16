
"use client";

import Image from "next/image";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

type Guardian = {
  id: string;
  full_name: string;
};

type Student = {
  id: string;
  student_code: string;
  full_name: string;
  is_active: boolean;
};

type AcademicYear = {
  id: string;
  name: string;
  is_current: boolean;
  start_date: string | null;
  end_date: string | null;
  status: string | null;
};

type Examination = {
  id: string;
  name: string;
  academic_year_id: string;
  exam_type: string | null;
  start_date: string | null;
  end_date: string | null;
  class_id: string;
  result_status: string | null;
};

type ExamResult = {
  id: string;
  examination_id: string;
  student_id: string;
  subject_id: string;
  marks_obtained: number | null;
  maximum_marks: number | null;
  grade: string | null;
  remarks: string | null;
  academic_year_id: string;
  class_id: string | null;
};

type Subject = {
  id: string;
  name: string;
  code: string | null;
};

type ResultRow = ExamResult & {
  subject_name: string;
  subject_code: string;
};

function formatDate(value: string | null) {
  if (!value) return "—";

  const date = new Date(`${value.slice(0, 10)}T00:00:00`);

  if (Number.isNaN(date.getTime())) return "—";

  return date.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function formatMarks(value: number | null) {
  if (value === null || value === undefined) return "—";

  return Number(value).toLocaleString("en-IN", {
    maximumFractionDigits: 2,
  });
}

function getExamStatus(exam: Examination) {
  return (exam.result_status || "").trim().toUpperCase();
}

export default function ParentMarksResultsPage() {
  const router = useRouter();

  const [guardian, setGuardian] = useState<Guardian | null>(null);
  const [students, setStudents] = useState<Student[]>([]);
  const [selectedStudentId, setSelectedStudentId] = useState("");

  const [institutionId, setInstitutionId] = useState("");
  const [institutionName, setInstitutionName] = useState("School");

  const [academicYears, setAcademicYears] = useState<AcademicYear[]>([]);
  const [selectedAcademicYearId, setSelectedAcademicYearId] = useState("");

  const [classId, setClassId] = useState("");
  const [className, setClassName] = useState("");
  const [sectionName, setSectionName] = useState("");

  const [examinations, setExaminations] = useState<Examination[]>([]);
  const [selectedExaminationId, setSelectedExaminationId] = useState("");

  const [results, setResults] = useState<ResultRow[]>([]);

  const [loading, setLoading] = useState(true);
  const [classLoading, setClassLoading] = useState(false);
  const [resultsLoading, setResultsLoading] = useState(false);

  const [error, setError] = useState("");
  const [examinationError, setExaminationError] = useState("");
  const [resultsError, setResultsError] = useState("");
  const [resultsMessage, setResultsMessage] = useState("");

  const selectedStudent =
    students.find((student) => student.id === selectedStudentId) || null;

  const selectedAcademicYear =
    academicYears.find((year) => year.id === selectedAcademicYearId) || null;

  const selectedExamination =
    examinations.find((exam) => exam.id === selectedExaminationId) || null;

  const isPublished =
    selectedExamination !== null &&
    getExamStatus(selectedExamination) === "PUBLISHED";

  const totalObtained = useMemo(
    () =>
      results.reduce(
        (total, item) => total + Number(item.marks_obtained ?? 0),
        0
      ),
    [results]
  );

  const totalMaximum = useMemo(
    () =>
      results.reduce(
        (total, item) => total + Number(item.maximum_marks ?? 0),
        0
      ),
    [results]
  );

  const percentage =
    totalMaximum > 0 ? (totalObtained / totalMaximum) * 100 : 0;

  // Load parent account, linked children and academic years.
  const loadParentData = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const {
        data: { user },
        error: authError,
      } = await supabase.auth.getUser();

      if (authError || !user) {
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
        .select("institution_id")
        .eq("user_id", user.id)
        .eq("role", "parent")
        .limit(2);

      if (membershipError) throw membershipError;

      if (!memberships || memberships.length !== 1) {
        throw new Error(
          "Your parent account must have exactly one school membership."
        );
      }

      const currentInstitutionId = memberships[0].institution_id;
      setInstitutionId(currentInstitutionId);

      const { data: institution, error: institutionError } = await supabase
        .from("institutions")
        .select("name")
        .eq("id", currentInstitutionId)
        .maybeSingle();

      if (institutionError) throw institutionError;

      setInstitutionName(institution?.name || "School");

      const { data: guardianData, error: guardianError } = await supabase
        .from("guardians")
        .select("id, full_name")
        .eq("institution_id", currentInstitutionId)
        .eq("user_id", user.id)
        .maybeSingle();

      if (guardianError) throw guardianError;

      if (!guardianData) {
        throw new Error("No parent profile was found for this account.");
      }

      setGuardian(guardianData);

      const { data: guardianLinks, error: linksError } = await supabase
        .from("student_guardians")
        .select("student_id")
        .eq("institution_id", currentInstitutionId)
        .eq("guardian_id", guardianData.id);

      if (linksError) throw linksError;

      const studentIds = [
        ...new Set((guardianLinks || []).map((link) => link.student_id)),
      ];

      if (studentIds.length === 0) {
        setStudents([]);
        setSelectedStudentId("");
        setAcademicYears([]);
        setSelectedAcademicYearId("");
        return;
      }

      const { data: studentData, error: studentsError } = await supabase
        .from("students")
        .select("id, student_code, full_name, is_active")
        .eq("institution_id", currentInstitutionId)
        .in("id", studentIds)
        .order("full_name");

      if (studentsError) throw studentsError;

      const activeStudents = (studentData || []).filter(
        (student) => student.is_active !== false
      );

      setStudents(activeStudents);

      const searchParams = new URLSearchParams(window.location.search);
      const requestedStudentId = searchParams.get("student");

      const initialStudent =
        activeStudents.find(
          (student) => student.id === requestedStudentId
        ) || activeStudents[0];

      setSelectedStudentId(initialStudent?.id || "");

      const { data: yearData, error: yearsError } = await supabase
        .from("academic_years")
        .select("id, name, is_current, start_date, end_date, status")
        .eq("institution_id", currentInstitutionId)
        .order("start_date", { ascending: false });

      if (yearsError) throw yearsError;

      const years = yearData || [];
      setAcademicYears(years);

      const currentYear =
        years.find((year) => year.is_current) || years[0];

      setSelectedAcademicYearId(currentYear?.id || "");
    } catch (err) {
      console.error("Parent marks/results page error:", err);

      setError(
        err instanceof Error
          ? err.message
          : "Unable to load your parent account details."
      );
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    loadParentData();
  }, [loadParentData]);

  // Find the selected student's class and section, then load
  // examinations belonging to that exact class and academic year.
  useEffect(() => {
    let cancelled = false;

    async function loadClassAndExaminations() {
      setClassId("");
      setClassName("");
      setSectionName("");
      setExaminations([]);
      setSelectedExaminationId("");
      setResults([]);
      setResultsMessage("");
      setExaminationError("");
      setResultsError("");

      if (
        !institutionId ||
        !selectedStudentId ||
        !selectedAcademicYearId
      ) {
        setClassLoading(false);
        return;
      }

      setClassLoading(true);

      try {
        const { data: enrollment, error: enrollmentError } = await supabase
          .from("enrollments")
          .select("class_id, section_id")
          .eq("institution_id", institutionId)
          .eq("student_id", selectedStudentId)
          .eq("academic_year_id", selectedAcademicYearId)
          .limit(1)
          .maybeSingle();

        if (enrollmentError) throw enrollmentError;

        if (!enrollment) {
          if (!cancelled) {
            setExaminationError(
              "No class enrollment was found for this child in the selected academic year."
            );
          }
          return;
        }

        const [classResult, sectionResult] = await Promise.all([
          supabase
            .from("classes")
            .select("name")
            .eq("id", enrollment.class_id)
            .maybeSingle(),

          supabase
            .from("sections")
            .select("name")
            .eq("id", enrollment.section_id)
            .maybeSingle(),
        ]);

        if (classResult.error) throw classResult.error;
        if (sectionResult.error) throw sectionResult.error;

        // Important: filter examinations by the child's enrolled class.
        // Do not filter only by PUBLISHED here.
        const { data: examData, error: examsError } = await supabase
          .from("examinations")
          .select(
            "id, name, academic_year_id, exam_type, start_date, end_date, class_id, result_status"
          )
          .eq("institution_id", institutionId)
          .eq("academic_year_id", selectedAcademicYearId)
          .eq("class_id", enrollment.class_id)
          .order("start_date", { ascending: true });

        if (examsError) throw examsError;

        if (cancelled) return;

        setClassId(enrollment.class_id);
        setClassName(classResult.data?.name || "");
        setSectionName(sectionResult.data?.name || "");

        const examList = (examData || []) as Examination[];

        setExaminations(examList);

        // Select the first examination in date order.
        setSelectedExaminationId(examList[0]?.id || "");

        if (examList.length === 0) {
          setExaminationError(
            "No examinations were found for this class and academic year."
          );
        }
      } catch (err) {
        console.error("Class/examination loading error:", err);

        if (!cancelled) {
          setExaminationError(
            err instanceof Error
              ? err.message
              : "Unable to load examinations."
          );
        }
      } finally {
        if (!cancelled) {
          setClassLoading(false);
        }
      }
    }

    loadClassAndExaminations();

    return () => {
      cancelled = true;
    };
  }, [institutionId, selectedStudentId, selectedAcademicYearId]);

  // Load marks only when the selected examination is published.
  useEffect(() => {
    let cancelled = false;

    async function loadExamResults() {
      setResults([]);
      setResultsError("");
      setResultsMessage("");

      if (
        !institutionId ||
        !selectedStudentId ||
        !selectedAcademicYearId ||
        !selectedExaminationId
      ) {
        setResultsLoading(false);
        return;
      }

      const exam = examinations.find(
        (item) => item.id === selectedExaminationId
      );

      if (!exam) {
        setResultsLoading(false);
        return;
      }

      if (getExamStatus(exam) !== "PUBLISHED") {
        setResultsMessage(
          "The school has not published the results for this examination yet. Marks will be available here after publication."
        );
        setResultsLoading(false);
        return;
      }

      setResultsLoading(true);

      try {
        const { data: resultData, error: resultQueryError } = await supabase
          .from("exam_results")
          .select(
            "id, examination_id, student_id, subject_id, marks_obtained, maximum_marks, grade, remarks, academic_year_id, class_id"
          )
          .eq("institution_id", institutionId)
          .eq("student_id", selectedStudentId)
          .eq("academic_year_id", selectedAcademicYearId)
          .eq("examination_id", selectedExaminationId);

        if (resultQueryError) throw resultQueryError;

        const rows = (resultData || []) as ExamResult[];

        if (rows.length === 0) {
          if (!cancelled) {
            setResultsMessage(
              "This examination is published, but marks have not been entered for this student yet."
            );
          }
          return;
        }

        const subjectIds = [
          ...new Set(
            rows
              .map((item) => item.subject_id)
              .filter((id): id is string => Boolean(id))
          ),
        ];

        const { data: subjectData, error: subjectError } =
          subjectIds.length > 0
            ? await supabase
                .from("subjects")
                .select("id, name, code")
                .eq("institution_id", institutionId)
                .in("id", subjectIds)
            : { data: [], error: null };

        if (subjectError) throw subjectError;

        const subjectMap = new Map<string, Subject>(
          ((subjectData || []) as Subject[]).map((subject) => [
            subject.id,
            subject,
          ])
        );

        const mappedResults: ResultRow[] = rows.map((item) => {
          const subject = subjectMap.get(item.subject_id);

          return {
            ...item,
            subject_name: subject?.name || "Subject",
            subject_code: subject?.code || "",
          };
        });

        mappedResults.sort((a, b) =>
          a.subject_name.localeCompare(b.subject_name)
        );

        if (!cancelled) {
          setResults(mappedResults);
        }
      } catch (err) {
        console.error("Exam results loading error:", err);

        if (!cancelled) {
          setResultsError(
            err instanceof Error
              ? err.message
              : "Unable to load examination results."
          );
        }
      } finally {
        if (!cancelled) {
          setResultsLoading(false);
        }
      }
    }

    loadExamResults();

    return () => {
      cancelled = true;
    };
  }, [
    institutionId,
    selectedStudentId,
    selectedAcademicYearId,
    selectedExaminationId,
    examinations,
  ]);

  async function handleSignOut() {
    await supabase.auth.signOut();
    router.replace("/login");
  }

  if (loading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-50">
        <div className="text-center">
          <div className="mx-auto h-10 w-10 animate-spin rounded-full border-4 border-emerald-100 border-t-emerald-600" />
          <p className="mt-4 text-sm font-medium text-slate-500">
            Loading parent portal...
          </p>
        </div>
      </main>
    );
  }

  if (error) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-50 p-5">
        <div className="w-full max-w-md rounded-2xl border border-red-100 bg-white p-7 text-center shadow-sm">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-red-50 text-xl text-red-600">
            !
          </div>
          <h1 className="mt-4 text-lg font-bold text-slate-900">
            Unable to load parent portal
          </h1>
          <p className="mt-2 text-sm text-slate-500">{error}</p>
          <button
            onClick={() => loadParentData()}
            className="mt-5 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700"
          >
            Try Again
          </button>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <Image
              src="/edify-logo.png"
              alt="Edify"
              width={150}
              height={48}
              priority
              className="h-10 w-auto object-contain"
            />

            <div className="hidden min-w-0 border-l border-slate-200 pl-3 sm:block">
              <p className="truncate text-sm font-semibold text-slate-800">
                {institutionName}
              </p>
              <p className="text-xs text-slate-500">Parent Portal</p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-3">
            <div className="hidden text-right sm:block">
              <p className="text-sm font-semibold text-slate-800">
                {guardian?.full_name || "Parent"}
              </p>
              <p className="text-xs text-slate-500">Guardian Account</p>
            </div>

            <button
              onClick={handleSignOut}
              className="rounded-xl border border-slate-200 px-3.5 py-2 text-sm font-semibold text-slate-600 transition hover:border-red-200 hover:bg-red-50 hover:text-red-600"
            >
              Sign Out
            </button>
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
        <button
          onClick={() => router.push("/parent")}
          className="mb-5 inline-flex items-center gap-2 rounded-lg text-sm font-semibold text-emerald-700 transition hover:text-emerald-900"
        >
          <span aria-hidden="true">←</span>
          Back to Dashboard
        </button>

        <div className="mb-6">
          <p className="text-sm font-semibold uppercase tracking-wider text-emerald-700">
            Parent Portal
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            Marks & Results
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            View your child&apos;s examination marks and published results.
          </p>
        </div>

        {/* Filters */}
        <section className="mb-6 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
          <div className="grid gap-4 md:grid-cols-3">
            <div>
              <label
                htmlFor="student"
                className="mb-2 block text-sm font-semibold text-slate-700"
              >
                Select Child
              </label>
              <select
                id="student"
                value={selectedStudentId}
                onChange={(event) =>
                  setSelectedStudentId(event.target.value)
                }
                disabled={students.length === 0}
                className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-3 text-sm text-slate-800 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 disabled:bg-slate-100"
              >
                {students.length === 0 ? (
                  <option value="">No linked students</option>
                ) : (
                  students.map((student) => (
                    <option key={student.id} value={student.id}>
                      {student.full_name} ({student.student_code})
                    </option>
                  ))
                )}
              </select>
            </div>

            <div>
              <label
                htmlFor="academicYear"
                className="mb-2 block text-sm font-semibold text-slate-700"
              >
                Academic Year
              </label>
              <select
                id="academicYear"
                value={selectedAcademicYearId}
                onChange={(event) =>
                  setSelectedAcademicYearId(event.target.value)
                }
                disabled={academicYears.length === 0}
                className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-3 text-sm text-slate-800 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 disabled:bg-slate-100"
              >
                {academicYears.length === 0 ? (
                  <option value="">No academic year available</option>
                ) : (
                  academicYears.map((year) => (
                    <option key={year.id} value={year.id}>
                      {year.name}
                      {year.is_current ? " (Current)" : ""}
                    </option>
                  ))
                )}
              </select>
            </div>

            <div>
              <label
                htmlFor="examination"
                className="mb-2 block text-sm font-semibold text-slate-700"
              >
                Examination
              </label>
              <select
                id="examination"
                value={selectedExaminationId}
                onChange={(event) =>
                  setSelectedExaminationId(event.target.value)
                }
                disabled={classLoading || examinations.length === 0}
                className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-3 text-sm text-slate-800 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 disabled:bg-slate-100"
              >
                {classLoading ? (
                  <option value="">Loading examinations...</option>
                ) : examinations.length === 0 ? (
                  <option value="">No examinations available</option>
                ) : (
                  examinations.map((exam) => {
                    const published =
                      getExamStatus(exam) === "PUBLISHED";

                    return (
                      <option key={exam.id} value={exam.id}>
                        {exam.name} —{" "}
                        {published ? "Published" : "Not Published"}
                      </option>
                    );
                  })
                )}
              </select>
            </div>
          </div>
        </section>

        {/* Student and class details */}
        {selectedStudent && (
          <section className="mb-6 rounded-2xl border border-emerald-100 bg-emerald-50/60 p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-emerald-700">
                  Student
                </p>
                <h2 className="mt-1 text-lg font-bold text-slate-900">
                  {selectedStudent.full_name}
                </h2>
                <p className="mt-0.5 text-sm text-slate-600">
                  Admission No: {selectedStudent.student_code}
                </p>
              </div>

              <div className="text-left sm:text-right">
                <p className="text-xs font-semibold uppercase tracking-wider text-emerald-700">
                  Class & Section
                </p>
                <p className="mt-1 text-base font-bold text-slate-900">
                  {className || "—"}
                  {sectionName ? ` - ${sectionName}` : ""}
                </p>
                <p className="mt-0.5 text-sm text-slate-600">
                  {selectedAcademicYear?.name || ""}
                </p>
              </div>
            </div>
          </section>
        )}

        {/* Result details */}
        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-slate-900">
                Subject-wise Marks
              </h2>
              <p className="mt-1 text-xs text-slate-500">
                Examination results provided by the school.
              </p>
            </div>

            {selectedExamination && (
              <span
                className={`rounded-full px-3 py-1.5 text-xs font-semibold ${
                  isPublished
                    ? "bg-emerald-50 text-emerald-700"
                    : "bg-amber-50 text-amber-700"
                }`}
              >
                {isPublished ? "Published Result" : "Not Published"}
              </span>
            )}
          </div>

          {classLoading ? (
            <div className="py-12 text-center text-sm text-slate-500">
              Loading class examinations...
            </div>
          ) : examinationError ? (
            <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-5 text-center">
              <p className="text-sm font-semibold text-amber-800">
                Examinations unavailable
              </p>
              <p className="mt-1 text-sm text-amber-700">
                {examinationError}
              </p>
            </div>
          ) : resultsLoading ? (
            <div className="flex items-center justify-center py-16">
              <div className="text-center">
                <div className="mx-auto h-8 w-8 animate-spin rounded-full border-4 border-emerald-100 border-t-emerald-600" />
                <p className="mt-3 text-sm text-slate-500">
                  Loading examination marks...
                </p>
              </div>
            </div>
          ) : resultsError ? (
            <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-5 text-center">
              <p className="text-sm font-semibold text-red-800">
                Unable to load results
              </p>
              <p className="mt-1 text-sm text-red-700">
                {resultsError}
              </p>
            </div>
          ) : resultsMessage ? (
            <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-6 text-center">
              <div className="text-3xl">
                {isPublished ? "📝" : "🔒"}
              </div>
              <h3 className="mt-3 text-sm font-bold text-amber-900">
                {isPublished
                  ? "Marks not available yet"
                  : "Results are not published"}
              </h3>
              <p className="mx-auto mt-1 max-w-xl text-sm text-amber-800">
                {resultsMessage}
              </p>
            </div>
          ) : results.length > 0 ? (
            <>
              {/* Summary cards */}
              <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-3">
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                  <p className="text-xs font-medium text-slate-500">
                    Marks Obtained
                  </p>
                  <p className="mt-1.5 text-xl font-bold text-slate-900">
                    {formatMarks(totalObtained)}
                  </p>
                </div>

                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                  <p className="text-xs font-medium text-slate-500">
                    Maximum Marks
                  </p>
                  <p className="mt-1.5 text-xl font-bold text-slate-900">
                    {formatMarks(totalMaximum)}
                  </p>
                </div>

                <div className="col-span-2 rounded-xl border border-emerald-100 bg-emerald-50 p-3.5 sm:col-span-1">
                  <p className="text-xs font-medium text-emerald-700">
                    Overall Percentage
                  </p>
                  <p className="mt-1.5 text-xl font-bold text-emerald-800">
                    {totalMaximum > 0
                      ? `${percentage.toFixed(2)}%`
                      : "—"}
                  </p>
                </div>
              </div>

              {/* Subject marks table */}
              <div className="overflow-x-auto rounded-xl border border-slate-200">
                <table className="w-full min-w-[650px] border-collapse text-left">
                  <thead>
                    <tr className="bg-slate-100">
                      <th className="px-4 py-3 text-xs font-bold uppercase tracking-wide text-slate-600">
                        Subject
                      </th>
                      <th className="px-4 py-3 text-right text-xs font-bold uppercase tracking-wide text-slate-600">
                        Marks
                      </th>
                      <th className="px-4 py-3 text-right text-xs font-bold uppercase tracking-wide text-slate-600">
                        Maximum
                      </th>
                      <th className="px-4 py-3 text-center text-xs font-bold uppercase tracking-wide text-slate-600">
                        Grade
                      </th>
                      <th className="px-4 py-3 text-left text-xs font-bold uppercase tracking-wide text-slate-600">
                        Remarks
                      </th>
                    </tr>
                  </thead>

                  <tbody>
                    {results.map((item, index) => (
                      <tr
                        key={item.id}
                        className={
                          index % 2 === 0 ? "bg-white" : "bg-slate-50/70"
                        }
                      >
                        <td className="border-t border-slate-100 px-4 py-3">
                          <p className="text-sm font-semibold text-slate-800">
                            {item.subject_name}
                          </p>
                          {item.subject_code && (
                            <p className="mt-0.5 text-xs text-slate-400">
                              {item.subject_code}
                            </p>
                          )}
                        </td>

                        <td className="border-t border-slate-100 px-4 py-3 text-right text-sm font-semibold tabular-nums text-slate-800">
                          {formatMarks(item.marks_obtained)}
                        </td>

                        <td className="border-t border-slate-100 px-4 py-3 text-right text-sm tabular-nums text-slate-600">
                          {formatMarks(item.maximum_marks)}
                        </td>

                        <td className="border-t border-slate-100 px-4 py-3 text-center">
                          {item.grade ? (
                            <span className="inline-flex min-w-10 justify-center rounded-lg bg-emerald-50 px-2.5 py-1 text-xs font-bold text-emerald-700">
                              {item.grade}
                            </span>
                          ) : (
                            <span className="text-sm text-slate-400">—</span>
                          )}
                        </td>

                        <td className="border-t border-slate-100 px-4 py-3 text-sm text-slate-600">
                          {item.remarks || "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>

                  <tfoot>
                    <tr className="border-t-2 border-slate-200 bg-slate-100">
                      <td className="px-4 py-3 text-sm font-bold text-slate-800">
                        Total
                      </td>
                      <td className="px-4 py-3 text-right text-sm font-bold text-slate-900">
                        {formatMarks(totalObtained)}
                      </td>
                      <td className="px-4 py-3 text-right text-sm font-bold text-slate-900">
                        {formatMarks(totalMaximum)}
                      </td>
                      <td colSpan={2} className="px-4 py-3 text-center">
                        <span className="text-xs font-bold text-emerald-700">
                          {totalMaximum > 0
                            ? `${percentage.toFixed(2)}%`
                            : "Percentage unavailable"}
                        </span>
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>

              <p className="mt-3 text-[11px] text-slate-400">
                Marks and grades are displayed as published by the school.
              </p>
            </>
          ) : (
            <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-12 text-center">
              <div className="text-3xl">📋</div>
              <h3 className="mt-3 text-sm font-bold text-slate-800">
                Select an examination
              </h3>
              <p className="mt-1 text-xs text-slate-500">
                Choose an examination above to view its result.
              </p>
            </div>
          )}
        </section>

        <footer className="py-6 text-center">
          <p className="text-xs text-slate-400">
            {institutionName} · Powered by Edify
          </p>
        </footer>
      </div>
    </main>
  );
}
