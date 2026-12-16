
"use client";

import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

type TeacherAssignment = {
  assignment_id: string;
  institution_id: string;
  academic_year_id: string;
  class_id: string;
  section_id: string | null;
  subject_id: string;
  staff_id: string;
  weekly_periods: number | null;
  is_class_teacher: boolean;
};

type AcademicYear = {
  id: string;
  name: string;
  is_current: boolean;
};

type ClassInfo = {
  id: string;
  name: string;
};

type SectionInfo = {
  id: string;
  name: string;
};

type SubjectInfo = {
  id: string;
  name: string;
  code: string | null;
};

type AssignmentDisplay = {
  assignment_id: string;
  class_name: string;
  section_name: string;
  subject_name: string;
  subject_code: string;
  academic_year_name: string;
  weekly_periods: number;
  is_class_teacher: boolean;
  is_current_year: boolean;
};

export default function TeacherClassesPage() {
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [teacherName, setTeacherName] = useState("");
  const [academicYearName, setAcademicYearName] = useState("");

  const [assignments, setAssignments] = useState<AssignmentDisplay[]>([]);
  const [search, setSearch] = useState("");

  // --------------------------------------------------
  // LOAD TEACHER ASSIGNMENTS
  // --------------------------------------------------

  const loadAssignments = useCallback(async () => {
    let active = true;

    try {
      setLoading(true);
      setError("");

      // Verify logged-in user.
      const {
        data: { user },
        error: authError,
      } = await supabase.auth.getUser();

      if (authError || !user) {
        router.replace("/login");
        return;
      }

      // Check profile and password status.
      const { data: profile, error: profileError } = await supabase
        .from("profiles")
        .select("full_name,must_change_password")
        .eq("id", user.id)
        .maybeSingle();

      if (profileError) throw profileError;

      if (profile?.must_change_password) {
        router.replace("/change-password");
        return;
      }

      // Find teacher institution membership.
      const { data: membership, error: membershipError } = await supabase
        .from("institution_memberships")
        .select("institution_id")
        .eq("user_id", user.id)
        .eq("role", "teacher")
        .maybeSingle();

      if (membershipError) throw membershipError;

      if (!membership?.institution_id) {
        throw new Error("Teacher account membership was not found.");
      }

      const institutionId = membership.institution_id;

      // Find the active staff profile belonging to this user.
      const { data: staff, error: staffError } = await supabase
        .from("staff")
        .select("id,full_name,is_active")
        .eq("institution_id", institutionId)
        .eq("user_id", user.id)
        .eq("is_active", true)
        .maybeSingle();

      if (staffError) throw staffError;

      if (!staff) {
        throw new Error(
          "Your active teacher profile could not be found. Please contact your institution administrator."
        );
      }

      if (!active) return;

      setTeacherName(
        staff.full_name || profile?.full_name || "Teacher"
      );

      // Load academic years for this institution.
      const { data: academicYears, error: yearsError } = await supabase
        .from("academic_years")
        .select("id,name,is_current")
        .eq("institution_id", institutionId);

      if (yearsError) throw yearsError;

      const yearRows = (academicYears || []) as AcademicYear[];

      const currentYear = yearRows.find((year) => year.is_current);

      setAcademicYearName(
        currentYear?.name || "Assigned Academic Years"
      );

      // Load only assignments belonging to this teacher.
      let assignmentQuery = supabase
        .from("teacher_assignments")
        .select(
          "assignment_id,institution_id,academic_year_id,class_id,section_id,subject_id,staff_id,weekly_periods,is_class_teacher"
        )
        .eq("institution_id", institutionId)
        .eq("staff_id", staff.id);

      // If a current academic year exists, show its assignments.
      // If no current year exists, show all assigned years.
      if (currentYear) {
        assignmentQuery = assignmentQuery.eq(
          "academic_year_id",
          currentYear.id
        );
      }

      const { data: assignmentData, error: assignmentError } =
        await assignmentQuery;

      if (assignmentError) throw assignmentError;

      const assignmentRows = (assignmentData ||
        []) as TeacherAssignment[];

      if (!active) return;

      if (assignmentRows.length === 0) {
        setAssignments([]);
        return;
      }

      // Collect unique IDs for related records.
      const classIds = [
        ...new Set(assignmentRows.map((item) => item.class_id)),
      ];

      const sectionIds = [
        ...new Set(
          assignmentRows
            .map((item) => item.section_id)
            .filter((id): id is string => Boolean(id))
        ),
      ];

      const subjectIds = [
        ...new Set(assignmentRows.map((item) => item.subject_id)),
      ];

      const yearIds = [
        ...new Set(assignmentRows.map((item) => item.academic_year_id)),
      ];

      // Load related information.
      const [
        classesResult,
        sectionsResult,
        subjectsResult,
        yearsResult,
      ] = await Promise.all([
        supabase
          .from("classes")
          .select("id,name")
          .eq("institution_id", institutionId)
          .in("id", classIds),

        sectionIds.length > 0
          ? supabase
              .from("sections")
              .select("id,name")
              .eq("institution_id", institutionId)
              .in("id", sectionIds)
          : Promise.resolve({ data: [], error: null }),

        supabase
          .from("subjects")
          .select("id,name,code")
          .eq("institution_id", institutionId)
          .in("id", subjectIds),

        supabase
          .from("academic_years")
          .select("id,name,is_current")
          .eq("institution_id", institutionId)
          .in("id", yearIds),
      ]);

      if (classesResult.error) throw classesResult.error;
      if (sectionsResult.error) throw sectionsResult.error;
      if (subjectsResult.error) throw subjectsResult.error;
      if (yearsResult.error) throw yearsResult.error;

      const classMap = new Map(
        ((classesResult.data || []) as ClassInfo[]).map((item) => [
          item.id,
          item.name,
        ])
      );

      const sectionMap = new Map(
        ((sectionsResult.data || []) as SectionInfo[]).map((item) => [
          item.id,
          item.name,
        ])
      );

      const subjectMap = new Map(
        ((subjectsResult.data || []) as SubjectInfo[]).map((item) => [
          item.id,
          item,
        ])
      );

      const yearMap = new Map(
        ((yearsResult.data || []) as AcademicYear[]).map((item) => [
          item.id,
          item,
        ])
      );

      const displayRows: AssignmentDisplay[] = assignmentRows.map(
        (assignment) => {
          const subject = subjectMap.get(assignment.subject_id);
          const year = yearMap.get(assignment.academic_year_id);

          return {
            assignment_id: assignment.assignment_id,
            class_name:
              classMap.get(assignment.class_id) || "Class",
            section_name: assignment.section_id
              ? sectionMap.get(assignment.section_id) || "Section"
              : "All Sections",
            subject_name: subject?.name || "Subject",
            subject_code: subject?.code || "",
            academic_year_name: year?.name || "Academic Year",
            weekly_periods: assignment.weekly_periods || 0,
            is_class_teacher: assignment.is_class_teacher || false,
            is_current_year: year?.is_current || false,
          };
        }
      );

      displayRows.sort((a, b) => {
        const classCompare = a.class_name.localeCompare(b.class_name);

        if (classCompare !== 0) return classCompare;

        const sectionCompare = a.section_name.localeCompare(
          b.section_name
        );

        if (sectionCompare !== 0) return sectionCompare;

        return a.subject_name.localeCompare(b.subject_name);
      });

      if (!active) return;

      setAssignments(displayRows);
    } catch (err: unknown) {
      if (active) {
        setError(
          err instanceof Error
            ? err.message
            : "Unable to load your assigned classes and subjects."
        );
      }
    } finally {
      if (active) setLoading(false);
    }

    return () => {
      active = false;
    };
  }, [router]);

  useEffect(() => {
    let cancelled = false;

    async function initialize() {
      await loadAssignments();
      if (cancelled) return;
    }

    initialize();

    return () => {
      cancelled = true;
    };
  }, [loadAssignments]);

  // --------------------------------------------------
  // SEARCH
  // --------------------------------------------------

  const filteredAssignments = useMemo(() => {
    const query = search.trim().toLowerCase();

    if (!query) return assignments;

    return assignments.filter((item) => {
      return (
        item.class_name.toLowerCase().includes(query) ||
        item.section_name.toLowerCase().includes(query) ||
        item.subject_name.toLowerCase().includes(query) ||
        item.subject_code.toLowerCase().includes(query) ||
        item.academic_year_name.toLowerCase().includes(query)
      );
    });
  }, [assignments, search]);

  // --------------------------------------------------
  // SUMMARY
  // --------------------------------------------------

  const totalClasses = new Set(
    assignments.map(
      (item) => `${item.class_name}-${item.section_name}`
    )
  ).size;

  const totalSubjects = new Set(
    assignments.map((item) => item.subject_name)
  ).size;

  const totalWeeklyPeriods = assignments.reduce(
    (total, item) => total + item.weekly_periods,
    0
  );

  const classTeacherCount = assignments.filter(
    (item) => item.is_class_teacher
  ).length;

  // --------------------------------------------------
  // SIGN OUT
  // --------------------------------------------------

  async function handleSignOut() {
    await supabase.auth.signOut();
    router.replace("/login");
  }

  // --------------------------------------------------
  // LOADING SCREEN
  // --------------------------------------------------

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50">
        <div className="text-center">
          <div className="mx-auto h-10 w-10 animate-spin rounded-full border-4 border-blue-600 border-t-transparent" />
          <p className="mt-4 text-sm font-medium text-slate-600">
            Loading Your Classes...
          </p>
        </div>
      </div>
    );
  }

  // --------------------------------------------------
  // PAGE UI
  // --------------------------------------------------

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white">
        <div className="mx-auto flex h-20 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <Link href="/teacher" className="flex items-center">
            <Image
              src="/edify-logo.png"
              alt="Edify"
              width={150}
              height={55}
              priority
              className="h-auto w-[125px] object-contain sm:w-[145px]"
            />
          </Link>

          <button
            type="button"
            onClick={handleSignOut}
            className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-100"
          >
            Sign Out
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        {/* PAGE HEADER */}

        <div className="mb-7">
          <Link
            href="/teacher"
            className="mb-3 inline-flex items-center gap-2 text-sm font-medium text-blue-600 hover:text-blue-800"
          >
            <span aria-hidden="true">←</span>
            Back to Teacher Dashboard
          </Link>

          <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            My Classes & Subjects
          </h1>

          <p className="mt-1 text-sm text-slate-500">
            View the classes, sections and subjects assigned to you.
          </p>
        </div>

        {/* ERROR */}

        {error && (
          <div className="mb-6 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {error}
          </div>
        )}

        {/* TEACHER INFORMATION */}

        <section className="mb-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Teacher
              </p>
              <h2 className="mt-1 text-xl font-bold text-slate-900">
                {teacherName}
              </h2>
            </div>

            <div className="rounded-xl bg-blue-50 px-4 py-3 sm:min-w-56">
              <p className="text-xs font-semibold uppercase text-blue-600">
                Academic Year
              </p>
              <p className="mt-1 text-sm font-bold text-blue-900">
                {academicYearName || "Not Set"}
              </p>
            </div>
          </div>
        </section>

        {/* SUMMARY CARDS */}

        <section className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <p className="text-sm font-medium text-slate-500">
              Classes & Sections
            </p>
            <p className="mt-2 text-3xl font-bold text-slate-900">
              {totalClasses}
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <p className="text-sm font-medium text-slate-500">
              Subjects
            </p>
            <p className="mt-2 text-3xl font-bold text-blue-600">
              {totalSubjects}
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <p className="text-sm font-medium text-slate-500">
              Weekly Periods
            </p>
            <p className="mt-2 text-3xl font-bold text-indigo-600">
              {totalWeeklyPeriods}
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <p className="text-sm font-medium text-slate-500">
              Class Teacher Assignments
            </p>
            <p className="mt-2 text-3xl font-bold text-green-600">
              {classTeacherCount}
            </p>
          </div>
        </section>

        {/* ASSIGNMENTS TABLE */}

        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-lg font-bold text-slate-900">
                Assigned Classes & Subjects
              </h2>
              <p className="mt-1 text-sm text-slate-500">
                Your current academic year assignments.
              </p>
            </div>

            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search class, section or subject..."
              className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100 sm:w-80"
            />
          </div>

          {assignments.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-12 text-center">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-blue-50 text-blue-600">
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.7"
                  className="h-7 w-7"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v16H6.5A2.5 2.5 0 0 0 4 21.5v-16Z"
                  />
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M4 18.5A2.5 2.5 0 0 1 6.5 16H20M8 7h8M8 10h6"
                  />
                </svg>
              </div>

              <h3 className="mt-4 font-semibold text-slate-800">
                No class assignments found
              </h3>

              <p className="mx-auto mt-1 max-w-md text-sm text-slate-500">
                Your institution administrator has not assigned any classes
                or subjects to you for the current academic year yet.
              </p>
            </div>
          ) : filteredAssignments.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-10 text-center">
              <p className="font-semibold text-slate-700">
                No matching assignments found
              </p>
              <p className="mt-1 text-sm text-slate-500">
                Try searching with a different class, section or subject.
              </p>
            </div>
          ) : (
            <>
              <div className="mb-4 text-xs text-slate-500">
                Showing {filteredAssignments.length} of {assignments.length}{" "}
                assignments
              </div>

              <div className="overflow-x-auto rounded-xl border border-slate-200">
                <table className="w-full min-w-[760px] divide-y divide-slate-200">
                  <thead className="bg-slate-50">
                    <tr>
                      <th className="px-4 py-3 text-left text-xs font-bold uppercase tracking-wide text-slate-500">
                        Class
                      </th>
                      <th className="px-4 py-3 text-left text-xs font-bold uppercase tracking-wide text-slate-500">
                        Section
                      </th>
                      <th className="px-4 py-3 text-left text-xs font-bold uppercase tracking-wide text-slate-500">
                        Subject
                      </th>
                      <th className="px-4 py-3 text-center text-xs font-bold uppercase tracking-wide text-slate-500">
                        Weekly Periods
                      </th>
                      <th className="px-4 py-3 text-left text-xs font-bold uppercase tracking-wide text-slate-500">
                        Responsibility
                      </th>
                    </tr>
                  </thead>

                  <tbody className="divide-y divide-slate-100 bg-white">
                    {filteredAssignments.map((item) => (
                      <tr
                        key={item.assignment_id}
                        className="transition hover:bg-slate-50"
                      >
                        <td className="px-4 py-4">
                          <p className="text-sm font-semibold text-slate-900">
                            {item.class_name}
                          </p>
                        </td>

                        <td className="px-4 py-4 text-sm text-slate-700">
                          {item.section_name}
                        </td>

                        <td className="px-4 py-4">
                          <p className="text-sm font-semibold text-slate-900">
                            {item.subject_name}
                          </p>
                          {item.subject_code && (
                            <p className="mt-0.5 text-xs text-slate-500">
                              {item.subject_code}
                            </p>
                          )}
                        </td>

                        <td className="px-4 py-4 text-center">
                          <span className="inline-flex min-w-10 items-center justify-center rounded-lg bg-blue-50 px-3 py-1.5 text-sm font-bold text-blue-700">
                            {item.weekly_periods}
                          </span>
                        </td>

                        <td className="px-4 py-4">
                          {item.is_class_teacher ? (
                            <span className="inline-flex rounded-full bg-green-50 px-3 py-1.5 text-xs font-semibold text-green-700">
                              Class Teacher
                            </span>
                          ) : (
                            <span className="inline-flex rounded-full bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-600">
                              Subject Teacher
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </section>
      </main>
    </div>
  );
}
