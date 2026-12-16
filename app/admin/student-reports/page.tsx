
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
  student_code: string;
  admission_no: string | null;
  full_name: string;
  first_name: string | null;
  middle_name: string | null;
  last_name: string | null;
  date_of_birth: string | null;
  gender: string | null;
  phone: string | null;
  email: string | null;
  is_active: boolean;
  status: string | null;
  is_withdrawn: boolean;
  is_archived: boolean;
};

type Enrollment = {
  id: string;
  student_id: string;
  academic_year_id: string;
  class_id: string;
  section_id: string | null;
  roll_number: string | null;
  status: string | null;
};

type ClassRecord = {
  id: string;
  name: string;
};

type SectionRecord = {
  id: string;
  name: string;
};

type AttendanceRecord = {
  student_id: string;
  status: string;
};

type ExamResult = {
  student_id: string;
  examination_id: string;
  subject_id: string;
  marks_obtained: number;
  maximum_marks: number;
  grade: string | null;
};

type Examination = {
  id: string;
  name: string;
  exam_type: string;
};

type Subject = {
  id: string;
  name: string;
};

type ReportRow = {
  student: Student;
  enrollment: Enrollment;
  className: string;
  sectionName: string;
  attendancePresent: number;
  attendanceAbsent: number;
  attendanceLate: number;
  attendanceExcused: number;
  attendanceTotal: number;
  attendancePercentage: number | null;
  marksObtained: number;
  maximumMarks: number;
  examPercentage: number | null;
  examCount: number;
};

export default function StudentReportsPage() {
  const router = useRouter();

  const [institutionId, setInstitutionId] = useState("");
  const [institutionName, setInstitutionName] = useState("");
  const [academicYears, setAcademicYears] = useState<AcademicYear[]>([]);
  const [selectedYearId, setSelectedYearId] = useState("");

  const [students, setStudents] = useState<Student[]>([]);
  const [enrollments, setEnrollments] = useState<Enrollment[]>([]);
  const [classes, setClasses] = useState<ClassRecord[]>([]);
  const [sections, setSections] = useState<SectionRecord[]>([]);
  const [attendance, setAttendance] = useState<AttendanceRecord[]>([]);
  const [examResults, setExamResults] = useState<ExamResult[]>([]);
  const [examinations, setExaminations] = useState<Examination[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);

  const [search, setSearch] = useState("");
  const [classFilter, setClassFilter] = useState("all");
  const [sectionFilter, setSectionFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");

  const [loading, setLoading] = useState(true);
  const [reportLoading, setReportLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const loadReportData = useCallback(
    async (institution: string, yearId: string) => {
      setReportLoading(true);
      setError("");

      try {
        const [
          enrollmentResponse,
          studentResponse,
          classResponse,
          sectionResponse,
          attendanceResponse,
          examinationResponse,
          subjectResponse,
        ] = await Promise.all([
          supabase
            .from("enrollments")
            .select(
              "id,student_id,academic_year_id,class_id,section_id,roll_number,status"
            )
            .eq("institution_id", institution)
            .eq("academic_year_id", yearId),

          supabase
            .from("students")
            .select(
              "id,student_code,admission_no,full_name,first_name,middle_name,last_name,date_of_birth,gender,phone,email,is_active,status,is_withdrawn,is_archived"
            )
            .eq("institution_id", institution),

          supabase
            .from("classes")
            .select("id,name")
            .eq("institution_id", institution),

          supabase
            .from("sections")
            .select("id,name")
            .eq("institution_id", institution),

          supabase
            .from("student_daily_attendance")
            .select("student_id,status")
            .eq("institution_id", institution)
            .eq("academic_year_id", yearId),

          supabase
            .from("examinations")
            .select("id,name,exam_type")
            .eq("institution_id", institution)
            .eq("academic_year_id", yearId),

          supabase
            .from("subjects")
            .select("id,name")
            .eq("institution_id", institution),
        ]);

        const responses = [
          enrollmentResponse,
          studentResponse,
          classResponse,
          sectionResponse,
          attendanceResponse,
          examinationResponse,
          subjectResponse,
        ];

        const failedResponse = responses.find((response) => response.error);

        if (failedResponse?.error) {
          throw new Error(failedResponse.error.message);
        }

        const enrollmentData = (enrollmentResponse.data || []) as Enrollment[];
        const studentData = (studentResponse.data || []) as Student[];
        const classData = (classResponse.data || []) as ClassRecord[];
        const sectionData = (sectionResponse.data || []) as SectionRecord[];
        const attendanceData = (attendanceResponse.data ||
          []) as AttendanceRecord[];
        const examinationData = (examinationResponse.data ||
          []) as Examination[];
        const subjectData = (subjectResponse.data || []) as Subject[];

        setEnrollments(enrollmentData);
        setStudents(studentData);
        setClasses(classData);
        setSections(sectionData);
        setAttendance(attendanceData);
        setExaminations(examinationData);
        setSubjects(subjectData);

        const examinationIds = examinationData.map((exam) => exam.id);

        if (examinationIds.length > 0) {
          const { data, error: resultsError } = await supabase
            .from("exam_results")
            .select(
              "student_id,examination_id,subject_id,marks_obtained,maximum_marks,grade"
            )
            .eq("institution_id", institution)
            .in("examination_id", examinationIds);

          if (resultsError) {
            throw new Error(resultsError.message);
          }

          setExamResults((data || []) as ExamResult[]);
        } else {
          setExamResults([]);
        }
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : "Unable to load student reports."
        );
      } finally {
        setReportLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    let cancelled = false;

    async function initializePage() {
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

        const { data: memberships, error: membershipError } = await supabase
          .from("institution_memberships")
          .select("institution_id,role")
          .eq("user_id", user.id)
          .eq("role", "institution_admin");

        if (membershipError) {
          throw new Error(membershipError.message);
        }

        if (!memberships || memberships.length !== 1) {
          router.replace("/login");
          return;
        }

        const currentInstitutionId = memberships[0].institution_id;

        const { data: institution, error: institutionError } = await supabase
          .from("institutions")
          .select("name")
          .eq("id", currentInstitutionId)
          .maybeSingle();

        if (institutionError) {
          throw new Error(institutionError.message);
        }

        const { data: years, error: yearsError } = await supabase
          .from("academic_years")
          .select("id,name,start_date,end_date,is_current")
          .eq("institution_id", currentInstitutionId)
          .order("start_date", { ascending: false });

        if (yearsError) {
          throw new Error(yearsError.message);
        }

        if (cancelled) return;

        const yearData = (years || []) as AcademicYear[];
        setInstitutionId(currentInstitutionId);
        setInstitutionName(institution?.name || "");
        setAcademicYears(yearData);

        if (yearData.length > 0) {
          const currentYear =
            yearData.find((year) => year.is_current) || yearData[0];

          setSelectedYearId(currentYear.id);
          await loadReportData(currentInstitutionId, currentYear.id);
        }
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error
              ? err.message
              : "Unable to initialize Student Reports."
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    initializePage();

    return () => {
      cancelled = true;
    };
  }, [router, loadReportData]);

  async function handleYearChange(yearId: string) {
    setSelectedYearId(yearId);
    setClassFilter("all");
    setSectionFilter("all");

    if (institutionId && yearId) {
      await loadReportData(institutionId, yearId);
    }
  }

  const reportRows = useMemo(() => {
    const studentMap = new Map(students.map((student) => [student.id, student]));
    const classMap = new Map(classes.map((item) => [item.id, item.name]));
    const sectionMap = new Map(sections.map((item) => [item.id, item.name]));

    const attendanceMap = new Map<
      string,
      {
        present: number;
        absent: number;
        late: number;
        excused: number;
      }
    >();

    attendance.forEach((record) => {
      const current = attendanceMap.get(record.student_id) || {
        present: 0,
        absent: 0,
        late: 0,
        excused: 0,
      };

      const status = (record.status || "").trim().toLowerCase();

      if (status === "present") current.present += 1;
      else if (status === "absent") current.absent += 1;
      else if (status === "late") current.late += 1;
      else if (status === "excused") current.excused += 1;

      attendanceMap.set(record.student_id, current);
    });

    const examMap = new Map<
      string,
      {
        obtained: number;
        maximum: number;
        exams: Set<string>;
      }
    >();

    examResults.forEach((result) => {
      const current = examMap.get(result.student_id) || {
        obtained: 0,
        maximum: 0,
        exams: new Set<string>(),
      };

      current.obtained += Number(result.marks_obtained) || 0;
      current.maximum += Number(result.maximum_marks) || 0;
      current.exams.add(result.examination_id);

      examMap.set(result.student_id, current);
    });

    return enrollments
      .map((enrollment) => {
        const student = studentMap.get(enrollment.student_id);
        if (!student) return null;

        const attendanceCounts = attendanceMap.get(student.id) || {
          present: 0,
          absent: 0,
          late: 0,
          excused: 0,
        };

        const attendanceTotal =
          attendanceCounts.present +
          attendanceCounts.absent +
          attendanceCounts.late;

        const attended =
          attendanceCounts.present + attendanceCounts.late;

        const attendancePercentage =
          attendanceTotal > 0 ? (attended / attendanceTotal) * 100 : null;

        const marks = examMap.get(student.id) || {
          obtained: 0,
          maximum: 0,
          exams: new Set<string>(),
        };

        const examPercentage =
          marks.maximum > 0
            ? (marks.obtained / marks.maximum) * 100
            : null;

        return {
          student,
          enrollment,
          className: classMap.get(enrollment.class_id) || "—",
          sectionName: enrollment.section_id
            ? sectionMap.get(enrollment.section_id) || "—"
            : "—",
          attendancePresent: attendanceCounts.present,
          attendanceAbsent: attendanceCounts.absent,
          attendanceLate: attendanceCounts.late,
          attendanceExcused: attendanceCounts.excused,
          attendanceTotal,
          attendancePercentage,
          marksObtained: marks.obtained,
          maximumMarks: marks.maximum,
          examPercentage,
          examCount: marks.exams.size,
        } satisfies ReportRow;
      })
      .filter((row): row is ReportRow => row !== null);
  }, [
    enrollments,
    students,
    classes,
    sections,
    attendance,
    examResults,
  ]);

  const filteredRows = useMemo(() => {
    const searchText = search.trim().toLowerCase();

    return reportRows.filter((row) => {
      const matchesSearch =
        !searchText ||
        row.student.full_name.toLowerCase().includes(searchText) ||
        row.student.student_code.toLowerCase().includes(searchText) ||
        (row.student.admission_no || "").toLowerCase().includes(searchText) ||
        (row.enrollment.roll_number || "").toLowerCase().includes(searchText);

      const matchesClass =
        classFilter === "all" || row.enrollment.class_id === classFilter;

      const matchesSection =
        sectionFilter === "all" ||
        row.enrollment.section_id === sectionFilter;

      const isActive =
        row.student.is_active &&
        !row.student.is_withdrawn &&
        !row.student.is_archived;

      const matchesStatus =
        statusFilter === "all" ||
        (statusFilter === "active" && isActive) ||
        (statusFilter === "inactive" && !isActive);

      return (
        matchesSearch &&
        matchesClass &&
        matchesSection &&
        matchesStatus
      );
    });
  }, [
    reportRows,
    search,
    classFilter,
    sectionFilter,
    statusFilter,
  ]);

  const totalStudents = filteredRows.length;

  const activeStudents = filteredRows.filter(
    (row) =>
      row.student.is_active &&
      !row.student.is_withdrawn &&
      !row.student.is_archived
  ).length;

  const attendanceRows = filteredRows.filter(
    (row) => row.attendancePercentage !== null
  );

  const averageAttendance =
    attendanceRows.length > 0
      ? attendanceRows.reduce(
          (sum, row) => sum + (row.attendancePercentage || 0),
          0
        ) / attendanceRows.length
      : null;

  const examRows = filteredRows.filter(
    (row) => row.examPercentage !== null
  );

  const averagePerformance =
    examRows.length > 0
      ? examRows.reduce(
          (sum, row) => sum + (row.examPercentage || 0),
          0
        ) / examRows.length
      : null;

  const availableSections = useMemo(() => {
    if (classFilter === "all") return sections;

    const sectionIds = new Set(
      enrollments
        .filter((item) => item.class_id === classFilter && item.section_id)
        .map((item) => item.section_id as string)
    );

    return sections.filter((section) => sectionIds.has(section.id));
  }, [sections, enrollments, classFilter]);

  function printReport() {
    setSuccess("");
    window.print();
  }

  async function handleSignOut() {
    await supabase.auth.signOut();
    router.replace("/login");
  }

  function formatPercentage(value: number | null) {
    return value === null ? "—" : `${value.toFixed(1)}%`;
  }

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <div className="text-center">
          <div className="mx-auto mb-3 h-10 w-10 animate-spin rounded-full border-4 border-blue-600 border-t-transparent" />
          <p className="text-sm font-medium text-slate-600">
            Loading Student Reports...
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="print:hidden border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3 sm:px-6 lg:px-8">
          <Link href="/admin" className="flex items-center">
            <Image
              src="/edify-logo.png"
              alt="Edify"
              width={150}
              height={55}
              priority
              className="h-auto w-[130px] object-contain"
            />
          </Link>

          <button
            onClick={handleSignOut}
            className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-100"
          >
            Sign Out
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-7 sm:px-6 lg:px-8">
        <div className="print:hidden">
          <Link
            href="/admin"
            className="inline-flex items-center gap-2 text-sm font-semibold text-blue-600 hover:text-blue-800"
          >
            <span aria-hidden="true">←</span>
            Back to Dashboard
          </Link>
        </div>

        <div className="mb-6 mt-4 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <p className="text-sm font-medium text-blue-600">
              {institutionName || "Institution"}
            </p>
            <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
              Student Reports
            </h1>
            <p className="mt-1 text-sm text-slate-500">
              View student details, attendance and examination performance.
            </p>
          </div>

          <button
            onClick={printReport}
            disabled={filteredRows.length === 0}
            className="print:hidden inline-flex items-center justify-center rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Print Report
          </button>
        </div>

        {error && (
          <div className="mb-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {error}
          </div>
        )}

        {success && (
          <div className="mb-5 rounded-xl border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-700">
            {success}
          </div>
        )}

        {academicYears.length === 0 ? (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-6 text-sm text-amber-800">
            No academic years were found for this institution. Please create
            an academic year before viewing Student Reports.
          </div>
        ) : (
          <>
            <section className="print:hidden mb-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="mb-4 flex items-center justify-between gap-3">
                <h2 className="text-base font-bold text-slate-900">
                  Report Filters
                </h2>
                {reportLoading && (
                  <span className="text-xs font-medium text-blue-600">
                    Updating report...
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-600">
                    Academic Year
                  </label>
                  <select
                    value={selectedYearId}
                    onChange={(event) => handleYearChange(event.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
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
                  <label className="mb-1.5 block text-xs font-semibold text-slate-600">
                    Class
                  </label>
                  <select
                    value={classFilter}
                    onChange={(event) => {
                      setClassFilter(event.target.value);
                      setSectionFilter("all");
                    }}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                  >
                    <option value="all">All Classes</option>
                    {classes
                      .filter((classItem) =>
                        enrollments.some(
                          (enrollment) =>
                            enrollment.class_id === classItem.id
                        )
                      )
                      .map((classItem) => (
                        <option key={classItem.id} value={classItem.id}>
                          {classItem.name}
                        </option>
                      ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-600">
                    Section
                  </label>
                  <select
                    value={sectionFilter}
                    onChange={(event) => setSectionFilter(event.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                  >
                    <option value="all">All Sections</option>
                    {availableSections.map((section) => (
                      <option key={section.id} value={section.id}>
                        {section.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-600">
                    Student Status
                  </label>
                  <select
                    value={statusFilter}
                    onChange={(event) => setStatusFilter(event.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                  >
                    <option value="all">All Students</option>
                    <option value="active">Active</option>
                    <option value="inactive">Inactive / Withdrawn</option>
                  </select>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-600">
                    Search Student
                  </label>
                  <input
                    type="text"
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                    placeholder="Name, code or roll no."
                    className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm text-slate-800 outline-none placeholder:text-slate-400 focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                  />
                </div>
              </div>
            </section>

            <section className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <p className="text-sm font-medium text-slate-500">
                  Total Students
                </p>
                <p className="mt-2 text-3xl font-bold text-slate-900">
                  {totalStudents}
                </p>
                <p className="mt-1 text-xs text-slate-400">
                  In selected filters
                </p>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <p className="text-sm font-medium text-slate-500">
                  Active Students
                </p>
                <p className="mt-2 text-3xl font-bold text-green-600">
                  {activeStudents}
                </p>
                <p className="mt-1 text-xs text-slate-400">
                  Currently active
                </p>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <p className="text-sm font-medium text-slate-500">
                  Average Attendance
                </p>
                <p className="mt-2 text-3xl font-bold text-blue-600">
                  {formatPercentage(averageAttendance)}
                </p>
                <p className="mt-1 text-xs text-slate-400">
                  Students with attendance records
                </p>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <p className="text-sm font-medium text-slate-500">
                  Average Exam Performance
                </p>
                <p className="mt-2 text-3xl font-bold text-violet-600">
                  {formatPercentage(averagePerformance)}
                </p>
                <p className="mt-1 text-xs text-slate-400">
                  Based on recorded examination marks
                </p>
              </div>
            </section>

            <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
              <div className="flex flex-col justify-between gap-2 border-b border-slate-200 px-5 py-4 sm:flex-row sm:items-center">
                <div>
                  <h2 className="font-bold text-slate-900">
                    Student Performance Details
                  </h2>
                  <p className="mt-1 text-xs text-slate-500">
                    {academicYears.find((year) => year.id === selectedYearId)
                      ?.name || ""}
                    {" · "}
                    {filteredRows.length} student(s)
                  </p>
                </div>
                <p className="print:hidden text-xs text-slate-400">
                  Use Print Report to print or save as PDF.
                </p>
              </div>

              {filteredRows.length === 0 ? (
                <div className="px-5 py-14 text-center">
                  <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-slate-400">
                    <span className="text-xl">⌕</span>
                  </div>
                  <h3 className="font-semibold text-slate-800">
                    No students found
                  </h3>
                  <p className="mt-1 text-sm text-slate-500">
                    There are no matching enrollments for the selected year
                    and filters.
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[1100px] text-left text-sm">
                    <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                      <tr>
                        <th className="px-4 py-3 font-semibold">Student</th>
                        <th className="px-4 py-3 font-semibold">Admission No.</th>
                        <th className="px-4 py-3 font-semibold">Class</th>
                        <th className="px-4 py-3 font-semibold">Section</th>
                        <th className="px-4 py-3 font-semibold">Roll No.</th>
                        <th className="px-4 py-3 font-semibold">Attendance</th>
                        <th className="px-4 py-3 font-semibold">Present / Total</th>
                        <th className="px-4 py-3 font-semibold">Exam Score</th>
                        <th className="px-4 py-3 font-semibold">Exams</th>
                        <th className="px-4 py-3 font-semibold">Status</th>
                      </tr>
                    </thead>

                    <tbody className="divide-y divide-slate-100">
                      {filteredRows.map((row) => {
                        const active =
                          row.student.is_active &&
                          !row.student.is_withdrawn &&
                          !row.student.is_archived;

                        return (
                          <tr
                            key={row.enrollment.id}
                            className="hover:bg-slate-50"
                          >
                            <td className="px-4 py-4">
                              <p className="font-semibold text-slate-900">
                                {row.student.full_name}
                              </p>
                              <p className="mt-0.5 text-xs text-slate-500">
                                {row.student.student_code}
                              </p>
                            </td>

                            <td className="px-4 py-4 text-slate-600">
                              {row.student.admission_no || "—"}
                            </td>

                            <td className="px-4 py-4 text-slate-600">
                              {row.className}
                            </td>

                            <td className="px-4 py-4 text-slate-600">
                              {row.sectionName}
                            </td>

                            <td className="px-4 py-4 text-slate-600">
                              {row.enrollment.roll_number || "—"}
                            </td>

                            <td className="px-4 py-4">
                              <span
                                className={`font-semibold ${
                                  row.attendancePercentage === null
                                    ? "text-slate-400"
                                    : row.attendancePercentage >= 75
                                      ? "text-green-700"
                                      : "text-red-600"
                                }`}
                              >
                                {formatPercentage(row.attendancePercentage)}
                              </span>
                            </td>

                            <td className="px-4 py-4 text-slate-600">
                              {row.attendancePercentage === null
                                ? "—"
                                : `${row.attendancePresent + row.attendanceLate} / ${row.attendanceTotal}`}
                            </td>

                            <td className="px-4 py-4">
                              <span className="font-semibold text-slate-800">
                                {formatPercentage(row.examPercentage)}
                              </span>
                              {row.maximumMarks > 0 && (
                                <p className="mt-0.5 text-xs text-slate-500">
                                  {row.marksObtained.toFixed(1)} /{" "}
                                  {row.maximumMarks.toFixed(1)}
                                </p>
                              )}
                            </td>

                            <td className="px-4 py-4 text-slate-600">
                              {row.examCount}
                            </td>

                            <td className="px-4 py-4">
                              <span
                                className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${
                                  active
                                    ? "bg-green-50 text-green-700"
                                    : "bg-slate-100 text-slate-600"
                                }`}
                              >
                                {active ? "Active" : "Inactive"}
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}

              <div className="border-t border-slate-200 bg-slate-50 px-5 py-3 text-xs text-slate-500">
                Attendance percentage counts Present and Late as attended.
                Excused records are excluded from the attendance calculation.
                Examination performance is calculated from total marks obtained
                divided by total maximum marks recorded.
              </div>
            </section>

            <div className="mt-5 text-xs text-slate-400 print:hidden">
              Edify Student Reports
            </div>
          </>
        )}
      </main>

      <style jsx global>{`
        @media print {
          @page {
            size: landscape;
            margin: 12mm;
          }

          body {
            background: white !important;
          }

          .print\\:hidden {
            display: none !important;
          }

          main {
            max-width: none !important;
            padding: 0 !important;
          }

          table {
            width: 100% !important;
            min-width: 0 !important;
            font-size: 10px !important;
          }

          th,
          td {
            padding: 7px 5px !important;
          }

          tr {
            break-inside: avoid;
          }
        }
      `}</style>
    </div>
  );
}
