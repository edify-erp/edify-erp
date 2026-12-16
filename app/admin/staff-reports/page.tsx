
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

type Staff = {
  id: string;
  employee_code: string;
  full_name: string;
  designation: string;
  email: string | null;
  phone: string | null;
  is_active: boolean;
  first_name: string | null;
  last_name: string | null;
  staff_type: string | null;
  department: string | null;
  qualification: string | null;
  specialization: string | null;
  experience_years: number | null;
  joining_date: string | null;
  role_code: string | null;
  status: string | null;
  is_archived: boolean;
  archived_at: string | null;
};

type ClassRecord = {
  id: string;
  name: string;
};

type SectionRecord = {
  id: string;
  name: string;
};

type Subject = {
  id: string;
  name: string;
};

type TeacherAssignment = {
  assignment_id: string;
  staff_id: string;
  academic_year_id: string;
  class_id: string;
  section_id: string;
  subject_id: string;
  weekly_periods: number | null;
  is_class_teacher: boolean | null;
};

type TimetableEntry = {
  id: string;
  teacher_id: string;
  class_id: string;
  section_id: string | null;
  subject_id: string;
  day_of_week: number;
  start_time: string;
  end_time: string;
};

type StaffReportRow = {
  staff: Staff;
  assignmentCount: number;
  classTeacherCount: number;
  assignedWeeklyPeriods: number;
  scheduledWeeklyPeriods: number;
  assignments: TeacherAssignment[];
};

export default function StaffReportsPage() {
  const router = useRouter();

  const [institutionId, setInstitutionId] = useState("");
  const [institutionName, setInstitutionName] = useState("");

  const [academicYears, setAcademicYears] = useState<AcademicYear[]>([]);
  const [selectedYearId, setSelectedYearId] = useState("");

  const [staffList, setStaffList] = useState<Staff[]>([]);
  const [classes, setClasses] = useState<ClassRecord[]>([]);
  const [sections, setSections] = useState<SectionRecord[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [assignments, setAssignments] = useState<TeacherAssignment[]>([]);
  const [timetableEntries, setTimetableEntries] = useState<TimetableEntry[]>(
    []
  );

  const [search, setSearch] = useState("");
  const [departmentFilter, setDepartmentFilter] = useState("all");
  const [designationFilter, setDesignationFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");

  const [loading, setLoading] = useState(true);
  const [reportLoading, setReportLoading] = useState(false);
  const [error, setError] = useState("");

  const loadYearData = useCallback(
    async (institution: string, yearId: string) => {
      setReportLoading(true);
      setError("");

      try {
        const [
          staffResponse,
          classResponse,
          sectionResponse,
          subjectResponse,
          assignmentResponse,
          timetableResponse,
        ] = await Promise.all([
          supabase
            .from("staff")
            .select(
              "id,employee_code,full_name,designation,email,phone,is_active,first_name,last_name,staff_type,department,qualification,specialization,experience_years,joining_date,role_code,status,is_archived,archived_at"
            )
            .eq("institution_id", institution)
            .order("full_name", { ascending: true }),

          supabase
            .from("classes")
            .select("id,name")
            .eq("institution_id", institution),

          supabase
            .from("sections")
            .select("id,name")
            .eq("institution_id", institution),

          supabase
            .from("subjects")
            .select("id,name")
            .eq("institution_id", institution),

          supabase
            .from("teacher_assignments")
            .select(
              "assignment_id,staff_id,academic_year_id,class_id,section_id,subject_id,weekly_periods,is_class_teacher"
            )
            .eq("institution_id", institution)
            .eq("academic_year_id", yearId),

          supabase
            .from("timetable_entries")
            .select(
              "id,teacher_id,class_id,section_id,subject_id,day_of_week,start_time,end_time"
            )
            .eq("institution_id", institution)
            .eq("academic_year_id", yearId),
        ]);

        const responses = [
          staffResponse,
          classResponse,
          sectionResponse,
          subjectResponse,
          assignmentResponse,
          timetableResponse,
        ];

        const failedResponse = responses.find((response) => response.error);

        if (failedResponse?.error) {
          throw new Error(failedResponse.error.message);
        }

        setStaffList((staffResponse.data || []) as Staff[]);
        setClasses((classResponse.data || []) as ClassRecord[]);
        setSections((sectionResponse.data || []) as SectionRecord[]);
        setSubjects((subjectResponse.data || []) as Subject[]);
        setAssignments(
          (assignmentResponse.data || []) as TeacherAssignment[]
        );
        setTimetableEntries(
          (timetableResponse.data || []) as TimetableEntry[]
        );
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : "Unable to load staff reports."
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

          await loadYearData(currentInstitutionId, currentYear.id);
        } else {
          setStaffList([]);
        }
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error
              ? err.message
              : "Unable to initialize Staff Reports."
          );
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    initializePage();

    return () => {
      cancelled = true;
    };
  }, [router, loadYearData]);

  async function handleYearChange(yearId: string) {
    setSelectedYearId(yearId);

    if (institutionId && yearId) {
      await loadYearData(institutionId, yearId);
    }
  }

  const reportRows = useMemo(() => {
    const staffAssignments = new Map<string, TeacherAssignment[]>();
    const scheduledCounts = new Map<string, number>();

    assignments.forEach((assignment) => {
      const current = staffAssignments.get(assignment.staff_id) || [];
      current.push(assignment);
      staffAssignments.set(assignment.staff_id, current);
    });

    timetableEntries.forEach((entry) => {
      const current = scheduledCounts.get(entry.teacher_id) || 0;
      scheduledCounts.set(entry.teacher_id, current + 1);
    });

    return staffList.map((staff) => {
      const staffItems = staffAssignments.get(staff.id) || [];

      const assignedWeeklyPeriods = staffItems.reduce(
        (total, assignment) =>
          total + (Number(assignment.weekly_periods) || 0),
        0
      );

      const classTeacherCount = staffItems.filter(
        (assignment) => assignment.is_class_teacher
      ).length;

      return {
        staff,
        assignmentCount: staffItems.length,
        classTeacherCount,
        assignedWeeklyPeriods,
        scheduledWeeklyPeriods: scheduledCounts.get(staff.id) || 0,
        assignments: staffItems,
      };
    });
  }, [staffList, assignments, timetableEntries]);

  const departments = useMemo(
    () =>
      Array.from(
        new Set(
          staffList
            .map((staff) => staff.department?.trim())
            .filter((department): department is string => Boolean(department))
        )
      ).sort((a, b) => a.localeCompare(b)),
    [staffList]
  );

  const designations = useMemo(
    () =>
      Array.from(
        new Set(
          staffList
            .map((staff) => staff.designation?.trim())
            .filter((designation): designation is string =>
              Boolean(designation)
            )
        )
      ).sort((a, b) => a.localeCompare(b)),
    [staffList]
  );

  const filteredRows = useMemo(() => {
    const searchText = search.trim().toLowerCase();

    return reportRows.filter((row) => {
      const staff = row.staff;

      const matchesSearch =
        !searchText ||
        staff.full_name.toLowerCase().includes(searchText) ||
        staff.employee_code.toLowerCase().includes(searchText) ||
        (staff.email || "").toLowerCase().includes(searchText) ||
        (staff.phone || "").toLowerCase().includes(searchText) ||
        (staff.department || "").toLowerCase().includes(searchText);

      const matchesDepartment =
        departmentFilter === "all" ||
        staff.department === departmentFilter;

      const matchesDesignation =
        designationFilter === "all" ||
        staff.designation === designationFilter;

      const active =
        staff.is_active && !staff.is_archived &&
        (staff.status || "").toLowerCase() !== "inactive";

      const matchesStatus =
        statusFilter === "all" ||
        (statusFilter === "active" && active) ||
        (statusFilter === "inactive" && !active) ||
        (statusFilter === "archived" && staff.is_archived);

      return (
        matchesSearch &&
        matchesDepartment &&
        matchesDesignation &&
        matchesStatus
      );
    });
  }, [
    reportRows,
    search,
    departmentFilter,
    designationFilter,
    statusFilter,
  ]);

  const activeCount = staffList.filter(
    (staff) =>
      staff.is_active &&
      !staff.is_archived &&
      (staff.status || "").toLowerCase() !== "inactive"
  ).length;

  const inactiveCount = staffList.filter(
    (staff) =>
      !staff.is_active &&
      !staff.is_archived
  ).length;

  const archivedCount = staffList.filter(
    (staff) => staff.is_archived
  ).length;

  const totalAssignedPeriods = filteredRows.reduce(
    (total, row) => total + row.assignedWeeklyPeriods,
    0
  );

  const totalScheduledPeriods = filteredRows.reduce(
    (total, row) => total + row.scheduledWeeklyPeriods,
    0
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
    () => new Map(subjects.map((item) => [item.id, item.name])),
    [subjects]
  );

  function formatDate(value: string | null) {
    if (!value) return "—";

    const date = new Date(`${value}T00:00:00`);

    if (Number.isNaN(date.getTime())) return value;

    return date.toLocaleDateString("en-IN", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    });
  }

  function getStaffStatus(staff: Staff) {
    if (staff.is_archived) return "Archived";

    if (
      !staff.is_active ||
      (staff.status || "").toLowerCase() === "inactive"
    ) {
      return "Inactive";
    }

    return "Active";
  }

  function printReport() {
    window.print();
  }

  async function handleSignOut() {
    await supabase.auth.signOut();
    router.replace("/login");
  }

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50">
        <div className="text-center">
          <div className="mx-auto mb-3 h-10 w-10 animate-spin rounded-full border-4 border-blue-600 border-t-transparent" />
          <p className="text-sm font-medium text-slate-600">
            Loading Staff Reports...
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50">
      {/* HEADER */}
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
        {/* BACK LINK */}
        <div className="print:hidden">
          <Link
            href="/admin"
            className="inline-flex items-center gap-2 text-sm font-semibold text-blue-600 hover:text-blue-800"
          >
            <span aria-hidden="true">←</span>
            Back to Dashboard
          </Link>
        </div>

        {/* PAGE TITLE */}
        <div className="mb-6 mt-4 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <p className="text-sm font-medium text-blue-600">
              {institutionName || "Institution"}
            </p>

            <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
              Staff Reports
            </h1>

            <p className="mt-1 text-sm text-slate-500">
              View staff information, teaching assignments and workload.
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

        {academicYears.length === 0 ? (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-6 text-sm text-amber-800">
            No academic years were found for this institution. Please create
            an academic year before viewing staff assignment reports.
          </div>
        ) : (
          <>
            {/* FILTERS */}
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
                    onChange={(event) =>
                      handleYearChange(event.target.value)
                    }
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
                    Department
                  </label>

                  <select
                    value={departmentFilter}
                    onChange={(event) =>
                      setDepartmentFilter(event.target.value)
                    }
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                  >
                    <option value="all">All Departments</option>

                    {departments.map((department) => (
                      <option key={department} value={department}>
                        {department}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-600">
                    Designation
                  </label>

                  <select
                    value={designationFilter}
                    onChange={(event) =>
                      setDesignationFilter(event.target.value)
                    }
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                  >
                    <option value="all">All Designations</option>

                    {designations.map((designation) => (
                      <option key={designation} value={designation}>
                        {designation}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-600">
                    Employment Status
                  </label>

                  <select
                    value={statusFilter}
                    onChange={(event) => setStatusFilter(event.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                  >
                    <option value="all">All Staff</option>
                    <option value="active">Active</option>
                    <option value="inactive">Inactive</option>
                    <option value="archived">Archived</option>
                  </select>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-600">
                    Search Staff
                  </label>

                  <input
                    type="text"
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                    placeholder="Name, code, phone..."
                    className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm text-slate-800 outline-none placeholder:text-slate-400 focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                  />
                </div>
              </div>
            </section>

            {/* SUMMARY CARDS */}
            <section className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <p className="text-sm font-medium text-slate-500">
                  Total Staff
                </p>
                <p className="mt-2 text-3xl font-bold text-slate-900">
                  {staffList.length}
                </p>
                <p className="mt-1 text-xs text-slate-400">
                  All staff records
                </p>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <p className="text-sm font-medium text-slate-500">
                  Active Staff
                </p>
                <p className="mt-2 text-3xl font-bold text-green-600">
                  {activeCount}
                </p>
                <p className="mt-1 text-xs text-slate-400">
                  Currently active
                </p>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <p className="text-sm font-medium text-slate-500">
                  Inactive Staff
                </p>
                <p className="mt-2 text-3xl font-bold text-orange-600">
                  {inactiveCount}
                </p>
                <p className="mt-1 text-xs text-slate-400">
                  Not currently active
                </p>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <p className="text-sm font-medium text-slate-500">
                  Archived Staff
                </p>
                <p className="mt-2 text-3xl font-bold text-slate-600">
                  {archivedCount}
                </p>
                <p className="mt-1 text-xs text-slate-400">
                  Archived records
                </p>
              </div>
            </section>

            {/* WORKLOAD SUMMARY */}
            <section className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <p className="text-sm font-medium text-slate-500">
                  Assigned Weekly Periods
                </p>
                <p className="mt-2 text-3xl font-bold text-blue-600">
                  {totalAssignedPeriods}
                </p>
                <p className="mt-1 text-xs text-slate-400">
                  From teacher assignments in the selected academic year
                </p>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <p className="text-sm font-medium text-slate-500">
                  Scheduled Timetable Periods
                </p>
                <p className="mt-2 text-3xl font-bold text-violet-600">
                  {totalScheduledPeriods}
                </p>
                <p className="mt-1 text-xs text-slate-400">
                  Number of timetable entries in the selected academic year
                </p>
              </div>
            </section>

            {/* STAFF TABLE */}
            <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
              <div className="flex flex-col justify-between gap-2 border-b border-slate-200 px-5 py-4 sm:flex-row sm:items-center">
                <div>
                  <h2 className="font-bold text-slate-900">
                    Staff Directory and Workload
                  </h2>

                  <p className="mt-1 text-xs text-slate-500">
                    {academicYears.find(
                      (year) => year.id === selectedYearId
                    )?.name || ""}
                    {" · "}
                    {filteredRows.length} staff member(s)
                  </p>
                </div>

                <p className="print:hidden text-xs text-slate-400">
                  Use Print Report to print or save as PDF.
                </p>
              </div>

              {filteredRows.length === 0 ? (
                <div className="px-5 py-14 text-center">
                  <h3 className="font-semibold text-slate-800">
                    No staff found
                  </h3>

                  <p className="mt-1 text-sm text-slate-500">
                    No staff members match your selected filters.
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[1200px] text-left text-sm">
                    <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                      <tr>
                        <th className="px-4 py-3 font-semibold">Staff Member</th>
                        <th className="px-4 py-3 font-semibold">Employee Code</th>
                        <th className="px-4 py-3 font-semibold">Designation</th>
                        <th className="px-4 py-3 font-semibold">Department</th>
                        <th className="px-4 py-3 font-semibold">Contact</th>
                        <th className="px-4 py-3 font-semibold">Assignments</th>
                        <th className="px-4 py-3 font-semibold">Class Teacher</th>
                        <th className="px-4 py-3 font-semibold">Assigned / Week</th>
                        <th className="px-4 py-3 font-semibold">Timetable</th>
                        <th className="px-4 py-3 font-semibold">Status</th>
                      </tr>
                    </thead>

                    <tbody className="divide-y divide-slate-100">
                      {filteredRows.map((row) => {
                        const staff = row.staff;
                        const status = getStaffStatus(staff);

                        return (
                          <tr key={staff.id} className="hover:bg-slate-50">
                            <td className="px-4 py-4">
                              <p className="font-semibold text-slate-900">
                                {staff.full_name}
                              </p>

                              <p className="mt-0.5 text-xs text-slate-500">
                                {staff.qualification || "Qualification not added"}
                              </p>
                            </td>

                            <td className="px-4 py-4 font-medium text-slate-700">
                              {staff.employee_code}
                            </td>

                            <td className="px-4 py-4 text-slate-600">
                              {staff.designation || "—"}
                            </td>

                            <td className="px-4 py-4 text-slate-600">
                              {staff.department || "—"}
                            </td>

                            <td className="px-4 py-4">
                              <p className="text-slate-700">
                                {staff.phone || "—"}
                              </p>

                              <p className="mt-0.5 text-xs text-slate-500">
                                {staff.email || ""}
                              </p>
                            </td>

                            <td className="px-4 py-4 text-slate-700">
                              {row.assignmentCount}
                            </td>

                            <td className="px-4 py-4 text-slate-700">
                              {row.classTeacherCount}
                            </td>

                            <td className="px-4 py-4 font-semibold text-blue-700">
                              {row.assignedWeeklyPeriods}
                            </td>

                            <td className="px-4 py-4 font-semibold text-violet-700">
                              {row.scheduledWeeklyPeriods}
                            </td>

                            <td className="px-4 py-4">
                              <span
                                className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${
                                  status === "Active"
                                    ? "bg-green-50 text-green-700"
                                    : status === "Archived"
                                      ? "bg-slate-200 text-slate-700"
                                      : "bg-orange-50 text-orange-700"
                                }`}
                              >
                                {status}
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
                Assigned weekly periods come from teacher assignments.
                Timetable counts show the number of timetable entries, not
                the number of distinct teaching hours.
              </div>
            </section>

            {/* ASSIGNMENT DETAILS */}
            <section className="mt-6 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
              <div className="border-b border-slate-200 px-5 py-4">
                <h2 className="font-bold text-slate-900">
                  Teacher Assignment Details
                </h2>

                <p className="mt-1 text-xs text-slate-500">
                  Class, section and subject allocations for the selected
                  academic year.
                </p>
              </div>

              {filteredRows.every((row) => row.assignments.length === 0) ? (
                <div className="px-5 py-10 text-center text-sm text-slate-500">
                  No teacher assignments found for these staff members in
                  this academic year.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[900px] text-left text-sm">
                    <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                      <tr>
                        <th className="px-4 py-3 font-semibold">Teacher</th>
                        <th className="px-4 py-3 font-semibold">Class</th>
                        <th className="px-4 py-3 font-semibold">Section</th>
                        <th className="px-4 py-3 font-semibold">Subject</th>
                        <th className="px-4 py-3 font-semibold">Weekly Periods</th>
                        <th className="px-4 py-3 font-semibold">Class Teacher</th>
                      </tr>
                    </thead>

                    <tbody className="divide-y divide-slate-100">
                      {filteredRows.flatMap((row) =>
                        row.assignments.map((assignment) => (
                          <tr key={assignment.assignment_id}>
                            <td className="px-4 py-3 font-semibold text-slate-800">
                              {row.staff.full_name}
                            </td>

                            <td className="px-4 py-3 text-slate-600">
                              {classMap.get(assignment.class_id) || "—"}
                            </td>

                            <td className="px-4 py-3 text-slate-600">
                              {sectionMap.get(assignment.section_id) || "—"}
                            </td>

                            <td className="px-4 py-3 text-slate-600">
                              {subjectMap.get(assignment.subject_id) || "—"}
                            </td>

                            <td className="px-4 py-3 font-semibold text-blue-700">
                              {assignment.weekly_periods ?? 0}
                            </td>

                            <td className="px-4 py-3">
                              {assignment.is_class_teacher ? (
                                <span className="rounded-full bg-blue-50 px-2.5 py-1 text-xs font-semibold text-blue-700">
                                  Yes
                                </span>
                              ) : (
                                <span className="text-slate-400">No</span>
                              )}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            {/* ADDITIONAL STAFF INFORMATION */}
            <section className="mt-6 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
              <div className="border-b border-slate-200 px-5 py-4">
                <h2 className="font-bold text-slate-900">
                  Staff Employment Information
                </h2>

                <p className="mt-1 text-xs text-slate-500">
                  Joining date, experience and professional details.
                </p>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full min-w-[900px] text-left text-sm">
                  <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                    <tr>
                      <th className="px-4 py-3 font-semibold">Staff Member</th>
                      <th className="px-4 py-3 font-semibold">Staff Type</th>
                      <th className="px-4 py-3 font-semibold">Qualification</th>
                      <th className="px-4 py-3 font-semibold">Specialization</th>
                      <th className="px-4 py-3 font-semibold">Experience</th>
                      <th className="px-4 py-3 font-semibold">Joining Date</th>
                      <th className="px-4 py-3 font-semibold">Status</th>
                    </tr>
                  </thead>

                  <tbody className="divide-y divide-slate-100">
                    {filteredRows.map((row) => (
                      <tr key={row.staff.id}>
                        <td className="px-4 py-3 font-semibold text-slate-800">
                          {row.staff.full_name}
                        </td>

                        <td className="px-4 py-3 text-slate-600">
                          {row.staff.staff_type || "—"}
                        </td>

                        <td className="px-4 py-3 text-slate-600">
                          {row.staff.qualification || "—"}
                        </td>

                        <td className="px-4 py-3 text-slate-600">
                          {row.staff.specialization || "—"}
                        </td>

                        <td className="px-4 py-3 text-slate-600">
                          {row.staff.experience_years !== null
                            ? `${row.staff.experience_years} years`
                            : "—"}
                        </td>

                        <td className="px-4 py-3 text-slate-600">
                          {formatDate(row.staff.joining_date)}
                        </td>

                        <td className="px-4 py-3 text-slate-600">
                          {getStaffStatus(row.staff)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            <div className="mt-5 text-xs text-slate-400 print:hidden">
              Edify Staff Reports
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

          section {
            break-inside: avoid;
          }

          table {
            width: 100% !important;
            min-width: 0 !important;
            font-size: 9px !important;
          }

          th,
          td {
            padding: 6px 4px !important;
          }

          tr {
            break-inside: avoid;
          }
        }
      `}</style>
    </div>
  );
}
