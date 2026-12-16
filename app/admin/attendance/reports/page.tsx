
"use client";

import Image from "next/image";
import Link from "next/link";
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

type AcademicYear = {
  id: string;
  name: string;
  is_current: boolean;
};

type ClassItem = {
  id: string;
  name: string;
  level_type: string | null;
};

type SectionItem = {
  id: string;
  class_id: string;
  name: string;
};

type TimetableEntry = {
  id: string;
  academic_year_id: string;
  class_id: string;
  section_id: string | null;
  subject_id: string | null;
  start_time: string;
  end_time: string;
};

type ScheduledLesson = {
  id: string;
  timetable_entry_id: string;
  lesson_date: string;
  start_time: string;
  end_time: string;
  status: string;
};

type AttendanceStatus = "present" | "absent" | "late" | "excused";

type AttendanceRow = {
  id: string;
  lesson_id: string;
  lesson_date: string;
  start_time: string;
  end_time: string;
  student_id: string;
  student_name: string;
  student_code: string;
  roll_number: string;
  class_name: string;
  section_name: string;
  subject_name: string;
  status: AttendanceStatus;
};

type StudentSummary = {
  student_id: string;
  student_name: string;
  student_code: string;
  roll_number: string;
  class_name: string;
  section_name: string;
  present: number;
  absent: number;
  late: number;
  excused: number;
  percentage: number;
  total: number;
};

type ReportTab = "history" | "students";

// --------------------------------------------------
// DATE AND DISPLAY HELPERS
// --------------------------------------------------

const getLocalDate = (date: Date): string => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
};

const formatDate = (value: string): string => {
  if (!value) return "—";

  const [year, month, day] = value.split("-").map(Number);

  if (!year || !month || !day) return "—";

  return new Date(year, month - 1, day).toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
};

const formatTime = (value: string): string => {
  if (!value) return "—";

  const [hours, minutes] = value.split(":");
  const date = new Date();

  date.setHours(Number(hours), Number(minutes), 0, 0);

  return date.toLocaleTimeString("en-IN", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });
};

const statusLabel = (status: AttendanceStatus): string => {
  const labels: Record<AttendanceStatus, string> = {
    present: "Present",
    absent: "Absent",
    late: "Late",
    excused: "Excused",
  };

  return labels[status];
};

// --------------------------------------------------
// MAIN PAGE
// --------------------------------------------------

export default function AttendanceReportsPage() {
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [loadingReport, setLoadingReport] = useState(false);

  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const [institutionId, setInstitutionId] = useState("");
  const [institutionName, setInstitutionName] = useState("");

  const [academicYears, setAcademicYears] = useState<AcademicYear[]>([]);
  const [classes, setClasses] = useState<ClassItem[]>([]);
  const [sections, setSections] = useState<SectionItem[]>([]);

  const [selectedAcademicYear, setSelectedAcademicYear] = useState("");
  const [selectedClass, setSelectedClass] = useState("");
  const [selectedSection, setSelectedSection] = useState("");

  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [currentDate, setCurrentDate] = useState("");

  const [rows, setRows] = useState<AttendanceRow[]>([]);

  const [activeTab, setActiveTab] = useState<ReportTab>("history");
  const [search, setSearch] = useState("");
  const [selectedStatus, setSelectedStatus] = useState("all");

  // --------------------------------------------------
  // SET INITIAL DATES AFTER MOUNTING
  // --------------------------------------------------

  useEffect(() => {
    const now = new Date();

    const current = getLocalDate(now);
    const firstDay = getLocalDate(
      new Date(now.getFullYear(), now.getMonth(), 1)
    );

    setCurrentDate(current);
    setStartDate(firstDay);
    setEndDate(current);
  }, []);

  // --------------------------------------------------
  // AUTHENTICATION AND INITIAL DATA
  // --------------------------------------------------

  useEffect(() => {
    let mounted = true;

    async function initialize() {
      try {
        setLoading(true);
        setError("");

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

        const { data: membership, error: membershipError } = await supabase
          .from("institution_memberships")
          .select("institution_id")
          .eq("user_id", user.id)
          .eq("role", "institution_admin")
          .maybeSingle();

        if (membershipError) throw membershipError;

        if (!membership?.institution_id) {
          throw new Error(
            "Institution Administrator access was not found for this account."
          );
        }

        const currentInstitutionId = membership.institution_id;

        const [
          institutionResult,
          yearsResult,
          classesResult,
          sectionsResult,
        ] = await Promise.all([
          supabase
            .from("institutions")
            .select("id,name")
            .eq("id", currentInstitutionId)
            .maybeSingle(),

          supabase
            .from("academic_years")
            .select("id,name,is_current")
            .eq("institution_id", currentInstitutionId)
            .order("name", { ascending: false }),

          supabase
            .from("classes")
            .select("id,name,level_type")
            .eq("institution_id", currentInstitutionId)
            .order("name"),

          supabase
            .from("sections")
            .select("id,class_id,name")
            .eq("institution_id", currentInstitutionId)
            .order("name"),
        ]);

        if (institutionResult.error) throw institutionResult.error;
        if (yearsResult.error) throw yearsResult.error;
        if (classesResult.error) throw classesResult.error;
        if (sectionsResult.error) throw sectionsResult.error;

        if (!mounted) return;

        setInstitutionId(currentInstitutionId);
        setInstitutionName(institutionResult.data?.name || "Institution");

        setAcademicYears((yearsResult.data || []) as AcademicYear[]);
        setClasses((classesResult.data || []) as ClassItem[]);
        setSections((sectionsResult.data || []) as SectionItem[]);

        const years = (yearsResult.data || []) as AcademicYear[];
        const currentYear = years.find((year) => year.is_current);

        setSelectedAcademicYear(currentYear?.id || years[0]?.id || "");
      } catch (err: unknown) {
        if (!mounted) return;

        setError(
          err instanceof Error
            ? err.message
            : "Unable to load Attendance Reports."
        );
      } finally {
        if (mounted) setLoading(false);
      }
    }

    initialize();

    return () => {
      mounted = false;
    };
  }, [router]);

  // --------------------------------------------------
  // LOAD ATTENDANCE REPORT
  // --------------------------------------------------

  const loadReport = useCallback(async () => {
    if (!institutionId || !selectedAcademicYear) return;

    if (!startDate || !endDate) {
      setError("Please select both start date and end date.");
      return;
    }

    if (startDate > endDate) {
      setError("Start date cannot be after end date.");
      return;
    }

    try {
      setLoadingReport(true);
      setError("");
      setSuccess("");

      // 1. Load timetable entries.

      let timetableQuery = supabase
        .from("timetable_entries")
        .select(
          "id,academic_year_id,class_id,section_id,subject_id,start_time,end_time"
        )
        .eq("institution_id", institutionId)
        .eq("academic_year_id", selectedAcademicYear);

      if (selectedClass) {
        timetableQuery = timetableQuery.eq("class_id", selectedClass);
      }

      if (selectedSection) {
        timetableQuery = timetableQuery.or(
          `section_id.is.null,section_id.eq.${selectedSection}`
        );
      }

      const { data: timetableData, error: timetableError } =
        await timetableQuery;

      if (timetableError) throw timetableError;

      const timetableEntries = (timetableData || []) as TimetableEntry[];

      if (timetableEntries.length === 0) {
        setRows([]);
        setSuccess("No timetable entries were found for these filters.");
        return;
      }

      const timetableIds = timetableEntries.map((entry) => entry.id);

      // 2. Load scheduled lessons.

      const { data: lessonData, error: lessonError } = await supabase
        .from("scheduled_lessons")
        .select(
          "id,timetable_entry_id,lesson_date,start_time,end_time,status"
        )
        .eq("institution_id", institutionId)
        .gte("lesson_date", startDate)
        .lte("lesson_date", endDate)
        .in("timetable_entry_id", timetableIds)
        .neq("status", "cancelled")
        .order("lesson_date", { ascending: false });

      if (lessonError) throw lessonError;

      const lessons = (lessonData || []) as ScheduledLesson[];

      if (lessons.length === 0) {
        setRows([]);
        setSuccess("No scheduled lessons were found for this date range.");
        return;
      }

      const lessonIds = lessons.map((lesson) => lesson.id);

      // 3. Load attendance records.

      const { data: attendanceData, error: attendanceError } =
        await supabase
          .from("attendance_records")
          .select(
            "id,institution_id,lesson_id,student_id,status,marked_at"
          )
          .eq("institution_id", institutionId)
          .in("lesson_id", lessonIds)
          .order("marked_at", { ascending: false });

      if (attendanceError) throw attendanceError;

      const attendanceRecords = attendanceData || [];

      if (attendanceRecords.length === 0) {
        setRows([]);
        setSuccess(
          "Lessons were found, but no attendance has been recorded for this period."
        );
        return;
      }

      const studentIds = [
        ...new Set(attendanceRecords.map((record) => record.student_id)),
      ];

      // 4. Load student details.

      const { data: studentData, error: studentError } = await supabase
        .from("students")
        .select("id,student_code,full_name")
        .eq("institution_id", institutionId)
        .in("id", studentIds);

      if (studentError) throw studentError;

      // 5. Load enrollment details.

      let enrollmentQuery = supabase
        .from("enrollments")
        .select(
          "student_id,academic_year_id,class_id,section_id,roll_number,status"
        )
        .eq("institution_id", institutionId)
        .eq("academic_year_id", selectedAcademicYear)
        .in("student_id", studentIds);

      if (selectedClass) {
        enrollmentQuery = enrollmentQuery.eq("class_id", selectedClass);
      }

      if (selectedSection) {
        enrollmentQuery = enrollmentQuery.eq("section_id", selectedSection);
      }

      const { data: enrollmentData, error: enrollmentError } =
        await enrollmentQuery;

      if (enrollmentError) throw enrollmentError;

      // 6. Load subject names.

      const subjectIds = [
        ...new Set(
          timetableEntries
            .map((entry) => entry.subject_id)
            .filter((id): id is string => Boolean(id))
        ),
      ];

      const subjectMap = new Map<string, string>();

      if (subjectIds.length > 0) {
        const { data: subjectData, error: subjectError } = await supabase
          .from("subjects")
          .select("id,name")
          .eq("institution_id", institutionId)
          .in("id", subjectIds);

        if (subjectError) throw subjectError;

        for (const subject of subjectData || []) {
          subjectMap.set(subject.id, subject.name);
        }
      }

      // 7. Create lookup maps.

      const studentMap = new Map(
        (studentData || []).map((student) => [student.id, student])
      );

      const enrollmentMap = new Map(
        (enrollmentData || []).map((enrollment) => [
          enrollment.student_id,
          enrollment,
        ])
      );

      const classMap = new Map(
        classes.map((item) => [item.id, item.name])
      );

      const sectionMap = new Map(
        sections.map((item) => [item.id, item.name])
      );

      const timetableMap = new Map(
        timetableEntries.map((entry) => [entry.id, entry])
      );

      const lessonMap = new Map(
        lessons.map((lesson) => [lesson.id, lesson])
      );

      // 8. Combine attendance information.

      const reportRows: AttendanceRow[] = [];

      for (const record of attendanceRecords) {
        const student = studentMap.get(record.student_id);
        const lesson = lessonMap.get(record.lesson_id);

        if (!student || !lesson) continue;

        const timetable = timetableMap.get(lesson.timetable_entry_id);

        if (!timetable) continue;

        const enrollment = enrollmentMap.get(record.student_id);

        if (selectedClass && enrollment?.class_id !== selectedClass) {
          continue;
        }

        if (
          selectedSection &&
          enrollment?.section_id !== selectedSection
        ) {
          continue;
        }

        const status = record.status as AttendanceStatus;

        if (
          !["present", "absent", "late", "excused"].includes(status)
        ) {
          continue;
        }

        reportRows.push({
          id: record.id,
          lesson_id: record.lesson_id,
          lesson_date: lesson.lesson_date,
          start_time: lesson.start_time || timetable.start_time,
          end_time: lesson.end_time || timetable.end_time,
          student_id: student.id,
          student_name: student.full_name,
          student_code: student.student_code || "—",
          roll_number: enrollment?.roll_number
            ? String(enrollment.roll_number)
            : "—",
          class_name: classMap.get(timetable.class_id) || "—",
          section_name: enrollment?.section_id
            ? sectionMap.get(enrollment.section_id) || "—"
            : timetable.section_id
              ? sectionMap.get(timetable.section_id) || "—"
              : "All Sections",
          subject_name: timetable.subject_id
            ? subjectMap.get(timetable.subject_id) || "Subject"
            : "—",
          status,
        });
      }

      reportRows.sort((a, b) => {
        const dateCompare = b.lesson_date.localeCompare(a.lesson_date);

        if (dateCompare !== 0) return dateCompare;

        return a.start_time.localeCompare(b.start_time);
      });

      setRows(reportRows);

      setSuccess(
        reportRows.length > 0
          ? `${reportRows.length} attendance record(s) loaded successfully.`
          : "No attendance records matched the selected filters."
      );
    } catch (err: unknown) {
      setRows([]);

      setError(
        err instanceof Error
          ? err.message
          : "Unable to load attendance reports."
      );
    } finally {
      setLoadingReport(false);
    }
  }, [
    institutionId,
    selectedAcademicYear,
    selectedClass,
    selectedSection,
    startDate,
    endDate,
    classes,
    sections,
  ]);

  // --------------------------------------------------
  // AUTOMATIC REPORT LOADING
  // --------------------------------------------------

  useEffect(() => {
    if (
      !loading &&
      institutionId &&
      selectedAcademicYear &&
      startDate &&
      endDate
    ) {
      loadReport();
    }
  }, [
    loading,
    institutionId,
    selectedAcademicYear,
    startDate,
    endDate,
    loadReport,
  ]);

  // --------------------------------------------------
  // FILTERED ATTENDANCE
  // --------------------------------------------------

  const filteredRows = useMemo(() => {
    const term = search.trim().toLowerCase();

    return rows.filter((row) => {
      const matchesSearch =
        !term ||
        row.student_name.toLowerCase().includes(term) ||
        row.student_code.toLowerCase().includes(term) ||
        row.roll_number.toLowerCase().includes(term) ||
        row.class_name.toLowerCase().includes(term) ||
        row.section_name.toLowerCase().includes(term) ||
        row.subject_name.toLowerCase().includes(term);

      const matchesStatus =
        selectedStatus === "all" || row.status === selectedStatus;

      return matchesSearch && matchesStatus;
    });
  }, [rows, search, selectedStatus]);

  // --------------------------------------------------
  // OVERALL SUMMARY
  // --------------------------------------------------

  const totals = useMemo(() => {
    const result = {
      present: 0,
      absent: 0,
      late: 0,
      excused: 0,
      total: rows.length,
      percentage: 0,
    };

    for (const row of rows) {
      result[row.status] += 1;
    }

    const denominator =
      result.present + result.absent + result.late;

    result.percentage =
      denominator > 0
        ? Math.round(
            ((result.present + result.late) / denominator) * 100
          )
        : 0;

    return result;
  }, [rows]);

  // --------------------------------------------------
  // STUDENT-WISE SUMMARY
  // --------------------------------------------------

  const studentSummaries = useMemo(() => {
    const grouped = new Map<string, StudentSummary>();

    for (const row of rows) {
      let summary = grouped.get(row.student_id);

      if (!summary) {
        summary = {
          student_id: row.student_id,
          student_name: row.student_name,
          student_code: row.student_code,
          roll_number: row.roll_number,
          class_name: row.class_name,
          section_name: row.section_name,
          present: 0,
          absent: 0,
          late: 0,
          excused: 0,
          percentage: 0,
          total: 0,
        };

        grouped.set(row.student_id, summary);
      }

      summary[row.status] += 1;
      summary.total += 1;
    }

    return Array.from(grouped.values())
      .map((summary) => {
        const denominator =
          summary.present + summary.absent + summary.late;

        summary.percentage =
          denominator > 0
            ? Math.round(
                ((summary.present + summary.late) / denominator) * 100
              )
            : 0;

        return summary;
      })
      .sort((a, b) =>
        a.student_name.localeCompare(b.student_name)
      );
  }, [rows]);

  const filteredStudentSummaries = useMemo(() => {
    const term = search.trim().toLowerCase();

    return studentSummaries.filter((student) => {
      return (
        !term ||
        student.student_name.toLowerCase().includes(term) ||
        student.student_code.toLowerCase().includes(term) ||
        student.roll_number.toLowerCase().includes(term) ||
        student.class_name.toLowerCase().includes(term) ||
        student.section_name.toLowerCase().includes(term)
      );
    });
  }, [studentSummaries, search]);

  const sectionOptions = sections.filter(
    (section) =>
      !selectedClass || section.class_id === selectedClass
  );

  // --------------------------------------------------
  // CSV EXPORT
  // --------------------------------------------------

  const exportCSV = () => {
    const csvRows =
      activeTab === "history"
        ? filteredRows.map((row) => [
            row.lesson_date,
            row.student_name,
            row.student_code,
            row.roll_number,
            row.class_name,
            row.section_name,
            row.subject_name,
            formatTime(row.start_time),
            statusLabel(row.status),
          ])
        : filteredStudentSummaries.map((student) => [
            student.student_name,
            student.student_code,
            student.roll_number,
            student.class_name,
            student.section_name,
            student.present,
            student.absent,
            student.late,
            student.excused,
            `${student.percentage}%`,
          ]);

    const headers =
      activeTab === "history"
        ? [
            "Date",
            "Student Name",
            "Student Code",
            "Roll Number",
            "Class",
            "Section",
            "Subject",
            "Time",
            "Attendance Status",
          ]
        : [
            "Student Name",
            "Student Code",
            "Roll Number",
            "Class",
            "Section",
            "Present",
            "Absent",
            "Late",
            "Excused",
            "Attendance Percentage",
          ];

    const escapeCSV = (value: unknown) =>
      `"${String(value ?? "").replace(/"/g, '""')}"`;

    const csvContent = [
      headers.map(escapeCSV).join(","),
      ...csvRows.map((row) => row.map(escapeCSV).join(",")),
    ].join("\n");

    const blob = new Blob(["\uFEFF" + csvContent], {
      type: "text/csv;charset=utf-8;",
    });

    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");

    link.href = url;

    link.download =
      activeTab === "history"
        ? "Edify-Attendance-History.csv"
        : "Edify-Student-Attendance-Summary.csv";

    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  // --------------------------------------------------
  // SIGN OUT
  // --------------------------------------------------

  const handleSignOut = async () => {
    await supabase.auth.signOut();
    router.replace("/login");
  };

  // --------------------------------------------------
  // LOADING SCREEN
  // --------------------------------------------------

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50">
        <div className="text-center">
          <div className="mx-auto h-10 w-10 animate-spin rounded-full border-4 border-blue-600 border-t-transparent" />

          <p className="mt-4 text-sm font-medium text-slate-600">
            Loading Attendance Reports...
          </p>
        </div>
      </div>
    );
  }

  // --------------------------------------------------
  // PAGE UI
  // --------------------------------------------------

  return (
    <div className="min-h-screen bg-slate-50 text-slate-800">
      {/* HEADER */}

      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-[1600px] items-center justify-between px-4 py-3 sm:px-6 lg:px-8">
          <Link href="/admin" className="flex items-center">
            <Image
              src="/edify-logo.png"
              alt="Edify"
              width={150}
              height={48}
              priority
              className="h-10 w-auto object-contain"
            />
          </Link>

          <div className="flex items-center gap-3">
            <span className="hidden text-sm font-medium text-slate-500 sm:block">
              {institutionName}
            </span>

            <button
              onClick={handleSignOut}
              className="rounded-lg border border-red-200 px-4 py-2 text-sm font-semibold text-red-600 transition hover:bg-red-50"
            >
              Sign Out
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1600px] px-4 py-6 sm:px-6 lg:px-8">
        {/* PAGE TITLE */}

        <div className="mb-6 flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <Link
              href="/admin/attendance"
              className="mb-2 inline-flex items-center gap-2 text-sm font-medium text-blue-600 hover:text-blue-800"
            >
              ← Back to Attendance Management
            </Link>

            <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
              Attendance History & Reports
            </h1>

            <p className="mt-1 text-sm text-slate-500">
              Review attendance records, student-wise summaries and attendance percentages.
            </p>
          </div>

          <button
            onClick={exportCSV}
            disabled={rows.length === 0 || loadingReport}
            className="rounded-xl bg-emerald-600 px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            ↓ Export CSV
          </button>
        </div>

        {/* ERROR */}

        {error && (
          <div className="mb-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {error}
          </div>
        )}

        {/* SUCCESS */}

        {success && !error && (
          <div className="mb-5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
            {success}
          </div>
        )}

        {/* FILTERS */}

        <section className="mb-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="mb-4">
            <h2 className="text-base font-bold text-slate-900">
              Report Filters
            </h2>

            <p className="mt-1 text-xs text-slate-500">
              Select the academic period and class details.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-600">
                Academic Year
              </label>

              <select
                value={selectedAcademicYear}
                onChange={(event) =>
                  setSelectedAcademicYear(event.target.value)
                }
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
              >
                <option value="">Select Academic Year</option>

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
                value={selectedClass}
                onChange={(event) => {
                  setSelectedClass(event.target.value);
                  setSelectedSection("");
                }}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
              >
                <option value="">All Classes</option>

                {classes.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-600">
                Section
              </label>

              <select
                value={selectedSection}
                onChange={(event) =>
                  setSelectedSection(event.target.value)
                }
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
              >
                <option value="">All Sections</option>

                {sectionOptions.map((section) => (
                  <option key={section.id} value={section.id}>
                    {section.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-600">
                From Date
              </label>

              <input
                type="date"
                value={startDate}
                max={endDate || currentDate || undefined}
                onChange={(event) =>
                  setStartDate(event.target.value)
                }
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-600">
                To Date
              </label>

              <input
                type="date"
                value={endDate}
                min={startDate || undefined}
                max={currentDate || undefined}
                onChange={(event) =>
                  setEndDate(event.target.value)
                }
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
              />
            </div>

            <div className="flex items-end">
              <button
                onClick={loadReport}
                disabled={
                  loadingReport ||
                  !selectedAcademicYear ||
                  !startDate ||
                  !endDate
                }
                className="w-full rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {loadingReport ? "Loading..." : "Apply Filters"}
              </button>
            </div>
          </div>
        </section>

        {/* SUMMARY CARDS */}

        <section className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-5">
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <p className="text-xs font-semibold text-slate-500">
              Total Records
            </p>

            <p className="mt-2 text-2xl font-bold text-slate-900">
              {totals.total}
            </p>
          </div>

          <div className="rounded-2xl border border-emerald-100 bg-white p-4 shadow-sm">
            <p className="text-xs font-semibold text-emerald-700">
              Present
            </p>

            <p className="mt-2 text-2xl font-bold text-emerald-700">
              {totals.present}
            </p>
          </div>

          <div className="rounded-2xl border border-red-100 bg-white p-4 shadow-sm">
            <p className="text-xs font-semibold text-red-700">
              Absent
            </p>

            <p className="mt-2 text-2xl font-bold text-red-700">
              {totals.absent}
            </p>
          </div>

          <div className="rounded-2xl border border-amber-100 bg-white p-4 shadow-sm">
            <p className="text-xs font-semibold text-amber-700">
              Late
            </p>

            <p className="mt-2 text-2xl font-bold text-amber-700">
              {totals.late}
            </p>
          </div>

          <div className="col-span-2 rounded-2xl border border-blue-100 bg-white p-4 shadow-sm lg:col-span-1">
            <p className="text-xs font-semibold text-blue-700">
              Attendance Percentage
            </p>

            <p className="mt-2 text-2xl font-bold text-blue-700">
              {totals.percentage}%
            </p>

            <p className="mt-1 text-xs text-slate-400">
              Excused: {totals.excused}
            </p>
          </div>
        </section>

        {/* REPORT TABLE */}

        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-col justify-between gap-3 border-b border-slate-200 p-4 sm:flex-row sm:items-center">
            <div className="flex flex-wrap gap-2">
              <button
                onClick={() => setActiveTab("history")}
                className={`rounded-xl px-4 py-2.5 text-sm font-semibold transition ${
                  activeTab === "history"
                    ? "bg-blue-600 text-white"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
              >
                Daily Attendance History
              </button>

              <button
                onClick={() => setActiveTab("students")}
                className={`rounded-xl px-4 py-2.5 text-sm font-semibold transition ${
                  activeTab === "students"
                    ? "bg-blue-600 text-white"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
              >
                Student-wise Report
              </button>
            </div>

            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                type="text"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search student, class, subject..."
                className="min-w-0 rounded-xl border border-slate-200 px-4 py-2.5 text-sm outline-none focus:border-blue-500 sm:w-72"
              />

              {activeTab === "history" && (
                <select
                  value={selectedStatus}
                  onChange={(event) =>
                    setSelectedStatus(event.target.value)
                  }
                  className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-blue-500"
                >
                  <option value="all">All Statuses</option>
                  <option value="present">Present</option>
                  <option value="absent">Absent</option>
                  <option value="late">Late</option>
                  <option value="excused">Excused</option>
                </select>
              )}
            </div>
          </div>

          {/* DAILY HISTORY */}

          {activeTab === "history" && (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[1050px] text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-5 py-4">Date / Time</th>
                    <th className="px-5 py-4">Student</th>
                    <th className="px-5 py-4">Roll No.</th>
                    <th className="px-5 py-4">Class / Section</th>
                    <th className="px-5 py-4">Subject</th>
                    <th className="px-5 py-4">Status</th>
                  </tr>
                </thead>

                <tbody className="divide-y divide-slate-100">
                  {loadingReport ? (
                    <tr>
                      <td
                        colSpan={6}
                        className="px-5 py-12 text-center text-slate-500"
                      >
                        Loading attendance history...
                      </td>
                    </tr>
                  ) : filteredRows.length === 0 ? (
                    <tr>
                      <td
                        colSpan={6}
                        className="px-5 py-12 text-center"
                      >
                        <p className="font-semibold text-slate-700">
                          No attendance records found
                        </p>

                        <p className="mt-1 text-xs text-slate-400">
                          Try changing the filters or date range.
                        </p>
                      </td>
                    </tr>
                  ) : (
                    filteredRows.map((row) => (
                      <tr
                        key={row.id}
                        className="transition hover:bg-slate-50"
                      >
                        <td className="whitespace-nowrap px-5 py-4">
                          <p className="font-semibold text-slate-800">
                            {formatDate(row.lesson_date)}
                          </p>

                          <p className="mt-1 text-xs text-slate-400">
                            {formatTime(row.start_time)} –{" "}
                            {formatTime(row.end_time)}
                          </p>
                        </td>

                        <td className="px-5 py-4">
                          <p className="font-semibold text-slate-800">
                            {row.student_name}
                          </p>

                          <p className="mt-1 text-xs text-slate-400">
                            {row.student_code}
                          </p>
                        </td>

                        <td className="px-5 py-4 text-slate-600">
                          {row.roll_number}
                        </td>

                        <td className="px-5 py-4">
                          <p className="font-medium text-slate-700">
                            {row.class_name}
                          </p>

                          <p className="mt-1 text-xs text-slate-400">
                            {row.section_name}
                          </p>
                        </td>

                        <td className="px-5 py-4 text-slate-600">
                          {row.subject_name}
                        </td>

                        <td className="px-5 py-4">
                          <span
                            className={`inline-flex rounded-full px-3 py-1 text-xs font-bold ${
                              row.status === "present"
                                ? "bg-emerald-100 text-emerald-700"
                                : row.status === "absent"
                                  ? "bg-red-100 text-red-700"
                                  : row.status === "late"
                                    ? "bg-amber-100 text-amber-700"
                                    : "bg-slate-100 text-slate-700"
                            }`}
                          >
                            {statusLabel(row.status)}
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}

          {/* STUDENT-WISE REPORT */}

          {activeTab === "students" && (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[1050px] text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-5 py-4">Student</th>
                    <th className="px-5 py-4">Roll No.</th>
                    <th className="px-5 py-4">Class / Section</th>
                    <th className="px-5 py-4">Present</th>
                    <th className="px-5 py-4">Absent</th>
                    <th className="px-5 py-4">Late</th>
                    <th className="px-5 py-4">Excused</th>
                    <th className="px-5 py-4">Attendance %</th>
                  </tr>
                </thead>

                <tbody className="divide-y divide-slate-100">
                  {loadingReport ? (
                    <tr>
                      <td
                        colSpan={8}
                        className="px-5 py-12 text-center text-slate-500"
                      >
                        Loading student summaries...
                      </td>
                    </tr>
                  ) : filteredStudentSummaries.length === 0 ? (
                    <tr>
                      <td
                        colSpan={8}
                        className="px-5 py-12 text-center"
                      >
                        <p className="font-semibold text-slate-700">
                          No student summaries found
                        </p>

                        <p className="mt-1 text-xs text-slate-400">
                          Try changing the filters or date range.
                        </p>
                      </td>
                    </tr>
                  ) : (
                    filteredStudentSummaries.map((student) => (
                      <tr
                        key={student.student_id}
                        className="transition hover:bg-slate-50"
                      >
                        <td className="px-5 py-4">
                          <p className="font-semibold text-slate-800">
                            {student.student_name}
                          </p>

                          <p className="mt-1 text-xs text-slate-400">
                            {student.student_code}
                          </p>
                        </td>

                        <td className="px-5 py-4 text-slate-600">
                          {student.roll_number}
                        </td>

                        <td className="px-5 py-4">
                          <p className="font-medium text-slate-700">
                            {student.class_name}
                          </p>

                          <p className="mt-1 text-xs text-slate-400">
                            {student.section_name}
                          </p>
                        </td>

                        <td className="px-5 py-4 font-semibold text-emerald-700">
                          {student.present}
                        </td>

                        <td className="px-5 py-4 font-semibold text-red-700">
                          {student.absent}
                        </td>

                        <td className="px-5 py-4 font-semibold text-amber-700">
                          {student.late}
                        </td>

                        <td className="px-5 py-4 font-semibold text-slate-600">
                          {student.excused}
                        </td>

                        <td className="px-5 py-4">
                          <div className="flex items-center gap-2">
                            <span
                              className={`font-bold ${
                                student.percentage >= 75
                                  ? "text-emerald-700"
                                  : "text-red-600"
                              }`}
                            >
                              {student.percentage}%
                            </span>

                            <div className="h-2 w-16 overflow-hidden rounded-full bg-slate-100">
                              <div
                                className={`h-full rounded-full ${
                                  student.percentage >= 75
                                    ? "bg-emerald-500"
                                    : "bg-red-500"
                                }`}
                                style={{
                                  width: `${Math.min(
                                    student.percentage,
                                    100
                                  )}%`,
                                }}
                              />
                            </div>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}

          <div className="flex flex-col justify-between gap-2 border-t border-slate-200 bg-slate-50 px-5 py-3 text-xs text-slate-500 sm:flex-row">
            <span>
              {activeTab === "history"
                ? `Showing ${filteredRows.length} of ${rows.length} attendance records`
                : `Showing ${filteredStudentSummaries.length} of ${studentSummaries.length} students`}
            </span>

            <span>
              Report period: {formatDate(startDate)} –{" "}
              {formatDate(endDate)}
            </span>
          </div>
        </section>

        {/* CALCULATION NOTE */}

        <p className="mt-4 text-xs leading-5 text-slate-500">
          Attendance percentage is calculated using Present + Late as
          attended sessions, divided by Present + Absent + Late.
          Excused records are displayed separately and excluded from
          the percentage calculation. This report includes recorded
          attendance entries only.
        </p>

        {/* FOOTER NAVIGATION */}

        <div className="mt-6 flex flex-wrap gap-3">
          <Link
            href="/admin/attendance"
            className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-100"
          >
            ← Attendance Management
          </Link>

          <Link
            href="/admin"
            className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-100"
          >
            Admin Dashboard
          </Link>
        </div>
      </main>
    </div>
  );
}
