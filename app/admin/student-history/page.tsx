"use client";

import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

type ArchivedStudent = {
  id: string;
  institution_id: string;
  student_code: string;
  full_name: string;
  date_of_birth: string | null;
  admission_date: string | null;
  email: string | null;
  phone: string | null;
  is_active: boolean;
  is_withdrawn: boolean;
  withdrawn_at: string | null;
  withdrawal_reason: string | null;
  withdrawal_remarks: string | null;
  archived_at: string | null;
  created_at: string;
};

type EnrollmentRecord = {
  id: string;
  student_id: string;
  academic_year_id: string;
  class_id: string;
  section_id: string | null;
  roll_number: string | null;
  withdrawn_roll_number: string | null;
  enrollment_date: string | null;
  status: string | null;
  created_at: string;
};

type LookupRecord = {
  id: string;
  name: string;
};

type StudentHistoryRow = {
  student: ArchivedStudent;
  enrollments: EnrollmentRecord[];
};

function formatDate(value: string | null | undefined) {
  if (!value) return "—";

  const date = new Date(`${value.slice(0, 10)}T00:00:00`);
  if (Number.isNaN(date.getTime())) return value;

  return new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(date);
}

function formatDateTime(value: string | null | undefined) {
  if (!value) return "—";

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;

  return new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

function titleCase(value: string | null | undefined) {
  if (!value) return "Not specified";

  return value
    .replace(/_/g, " ")
    .toLowerCase()
    .replace(/\b\w/g, (character) => character.toUpperCase());
}

export default function StudentHistoryPage() {
  const router = useRouter();

  const [institutionId, setInstitutionId] = useState("");
  const [institutionName, setInstitutionName] = useState("");
  const [historyRows, setHistoryRows] = useState<StudentHistoryRow[]>([]);
  const [classes, setClasses] = useState<LookupRecord[]>([]);
  const [sections, setSections] = useState<LookupRecord[]>([]);
  const [academicYears, setAcademicYears] = useState<LookupRecord[]>([]);

  const [search, setSearch] = useState("");
  const [selectedStudent, setSelectedStudent] =
    useState<StudentHistoryRow | null>(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const loadHistory = useCallback(async (currentInstitutionId: string) => {
    const { data: studentData, error: studentError } = await supabase
      .from("students")
      .select(
        "id, institution_id, student_code, full_name, date_of_birth, admission_date, email, phone, is_active, is_withdrawn, withdrawn_at, withdrawal_reason, withdrawal_remarks, archived_at, created_at"
      )
      .eq("institution_id", currentInstitutionId)
      .eq("is_archived", true)
      .order("archived_at", { ascending: false, nullsFirst: false })
      .order("full_name", { ascending: true });

    if (studentError) throw studentError;

    const archivedStudents = (studentData ?? []) as ArchivedStudent[];
    const studentIds = archivedStudents.map((student) => student.id);

    if (studentIds.length === 0) {
      setHistoryRows([]);
      setClasses([]);
      setSections([]);
      setAcademicYears([]);
      return;
    }

    const { data: enrollmentData, error: enrollmentError } = await supabase
      .from("enrollments")
      .select(
        "id, student_id, academic_year_id, class_id, section_id, roll_number, withdrawn_roll_number, enrollment_date, status, created_at"
      )
      .eq("institution_id", currentInstitutionId)
      .in("student_id", studentIds)
      .order("created_at", { ascending: false });

    if (enrollmentError) throw enrollmentError;

    const enrollmentRows = (enrollmentData ?? []) as EnrollmentRecord[];

    const classIds = [...new Set(enrollmentRows.map((row) => row.class_id))];
    const sectionIds = [
      ...new Set(
        enrollmentRows
          .map((row) => row.section_id)
          .filter((id): id is string => Boolean(id))
      ),
    ];
    const academicYearIds = [
      ...new Set(enrollmentRows.map((row) => row.academic_year_id)),
    ];

    const [classResult, sectionResult, yearResult] = await Promise.all([
      classIds.length
        ? supabase
            .from("classes")
            .select("id, name")
            .eq("institution_id", currentInstitutionId)
            .in("id", classIds)
        : Promise.resolve({ data: [], error: null }),
      sectionIds.length
        ? supabase
            .from("sections")
            .select("id, name")
            .eq("institution_id", currentInstitutionId)
            .in("id", sectionIds)
        : Promise.resolve({ data: [], error: null }),
      academicYearIds.length
        ? supabase
            .from("academic_years")
            .select("id, name")
            .eq("institution_id", currentInstitutionId)
            .in("id", academicYearIds)
        : Promise.resolve({ data: [], error: null }),
    ]);

    if (classResult.error) throw classResult.error;
    if (sectionResult.error) throw sectionResult.error;
    if (yearResult.error) throw yearResult.error;

    setClasses((classResult.data ?? []) as LookupRecord[]);
    setSections((sectionResult.data ?? []) as LookupRecord[]);
    setAcademicYears((yearResult.data ?? []) as LookupRecord[]);

    const rows = archivedStudents.map((student) => ({
      student,
      enrollments: enrollmentRows.filter(
        (enrollment) => enrollment.student_id === student.id
      ),
    }));

    setHistoryRows(rows);
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function initialize() {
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
          .single();

        if (profileError) throw profileError;

        if (profile.must_change_password) {
          router.replace("/admin");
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
            "An administrator membership for exactly one institution is required."
          );
        }

        const id = memberships[0].institution_id;

        const { data: institution, error: institutionError } = await supabase
          .from("institutions")
          .select("name")
          .eq("id", id)
          .single();

        if (institutionError) throw institutionError;
        if (cancelled) return;

        setInstitutionId(id);
        setInstitutionName(institution.name);

        await loadHistory(id);
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error
              ? err.message
              : "Unable to load Student History."
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void initialize();

    return () => {
      cancelled = true;
    };
  }, [router, loadHistory]);

  const classNameById = useMemo(
    () => new Map(classes.map((item) => [item.id, item.name])),
    [classes]
  );

  const sectionNameById = useMemo(
    () => new Map(sections.map((item) => [item.id, item.name])),
    [sections]
  );

  const yearNameById = useMemo(
    () => new Map(academicYears.map((item) => [item.id, item.name])),
    [academicYears]
  );

  const filteredRows = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return historyRows;

    return historyRows.filter(({ student, enrollments }) => {
      const searchableValues = [
        student.full_name,
        student.student_code,
        student.email ?? "",
        student.phone ?? "",
        student.withdrawal_reason ?? "",
        student.withdrawal_remarks ?? "",
        ...enrollments.flatMap((enrollment) => [
          enrollment.roll_number ?? "",
          enrollment.withdrawn_roll_number ?? "",
          classNameById.get(enrollment.class_id) ?? "",
          enrollment.section_id
            ? sectionNameById.get(enrollment.section_id) ?? ""
            : "",
          yearNameById.get(enrollment.academic_year_id) ?? "",
        ]),
      ];

      return searchableValues.some((value) =>
        value.toLowerCase().includes(query)
      );
    });
  }, [
    historyRows,
    search,
    classNameById,
    sectionNameById,
    yearNameById,
  ]);

  async function handleLogout() {
    const { error: signOutError } = await supabase.auth.signOut();

    if (signOutError) {
      setError(signOutError.message);
      return;
    }

    router.replace("/login");
  }

  async function handleRefresh() {
    if (!institutionId) return;

    setLoading(true);
    setError("");
    setSuccess("");

    try {
      await loadHistory(institutionId);
      setSuccess("Student History refreshed successfully.");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to refresh Student History."
      );
    } finally {
      setLoading(false);
    }
  }

  if (loading && !institutionId) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-100">
        <p className="text-sm font-medium text-slate-600">
          Loading Student History...
        </p>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-slate-100">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-5 py-4 shadow-sm sm:px-8">
        <Image
          src="/edify-logo.png"
          alt="Edify"
          width={160}
          height={65}
          priority
          className="h-14 w-auto object-contain"
        />

        <button
          type="button"
          onClick={handleLogout}
          className="rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-red-700"
        >
          Sign Out
        </button>
      </header>

      <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
        <div className="mb-6">
          <Link
            href="/admin"
            className="text-sm font-medium text-blue-700 hover:underline"
          >
            ← Back to Dashboard
          </Link>

          <div className="mt-3 flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
            <div>
              <h1 className="text-2xl font-bold text-slate-800">
                Student History
              </h1>
              <p className="mt-1 text-sm text-slate-500">
                Archived and withdrawn student records
                {institutionName ? ` · ${institutionName}` : ""}
              </p>
            </div>

            <button
              type="button"
              onClick={handleRefresh}
              disabled={loading || !institutionId}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {loading ? "Refreshing..." : "Refresh History"}
            </button>
          </div>
        </div>

        {error && (
          <div
            role="alert"
            className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
          >
            {error}
          </div>
        )}

        {success && (
          <div
            role="status"
            className="mb-4 rounded-lg border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-700"
          >
            {success}
          </div>
        )}

        <section className="mb-5 grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <p className="text-sm font-medium text-slate-500">
              Archived Students
            </p>
            <p className="mt-2 text-3xl font-bold text-slate-800">
              {historyRows.length}
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <p className="text-sm font-medium text-slate-500">
              Withdrawn Students
            </p>
            <p className="mt-2 text-3xl font-bold text-slate-800">
              {historyRows.filter((row) => row.student.is_withdrawn).length}
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <p className="text-sm font-medium text-slate-500">
              Search Results
            </p>
            <p className="mt-2 text-3xl font-bold text-slate-800">
              {filteredRows.length}
            </p>
          </div>
        </section>

        <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-col gap-3 border-b border-slate-200 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-lg font-bold text-slate-800">
                Archived Student Records
              </h2>
              <p className="mt-1 text-xs text-slate-500">
                These records are hidden from Student Management. Their linked
                records have not been deleted.
              </p>
            </div>

            <div className="w-full sm:max-w-sm">
              <label
                htmlFor="student-history-search"
                className="sr-only"
              >
                Search archived students
              </label>
              <input
                id="student-history-search"
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search name, student code, phone, class..."
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
              />
            </div>
          </div>

          {loading ? (
            <div className="px-5 py-12 text-center text-sm text-slate-500">
              Loading archived student records...
            </div>
          ) : filteredRows.length === 0 ? (
            <div className="px-5 py-14 text-center">
              <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-slate-500">
                <span className="text-xl">▤</span>
              </div>
              <h3 className="text-base font-semibold text-slate-800">
                {historyRows.length === 0
                  ? "No archived students yet"
                  : "No matching students found"}
              </h3>
              <p className="mt-1 text-sm text-slate-500">
                {historyRows.length === 0
                  ? "When you archive a withdrawn student from Student Management, the record will appear here."
                  : "Try another name, student code, phone number or class."}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200">
                <thead className="bg-slate-50">
                  <tr>
                    <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                      Student
                    </th>
                    <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                      Student Code
                    </th>
                    <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                      Withdrawal Date
                    </th>
                    <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                      Archive Date
                    </th>
                    <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                      Last Class
                    </th>
                    <th className="px-4 py-3 text-right text-xs font-semibold uppercase tracking-wide text-slate-500">
                      Action
                    </th>
                  </tr>
                </thead>

                <tbody className="divide-y divide-slate-100 bg-white">
                  {filteredRows.map(({ student, enrollments }) => {
                    const latestEnrollment = enrollments[0];
                    const lastClass = latestEnrollment
                      ? classNameById.get(latestEnrollment.class_id) ??
                        "Class unavailable"
                      : "—";

                    return (
                      <tr
                        key={student.id}
                        className="transition hover:bg-slate-50"
                      >
                        <td className="whitespace-nowrap px-4 py-4">
                          <p className="font-semibold text-slate-800">
                            {student.full_name}
                          </p>
                          <p className="mt-1 text-xs text-slate-500">
                            {student.phone || student.email || "No contact details"}
                          </p>
                        </td>

                        <td className="whitespace-nowrap px-4 py-4 text-sm text-slate-700">
                          {student.student_code}
                        </td>

                        <td className="whitespace-nowrap px-4 py-4 text-sm text-slate-700">
                          {formatDate(student.withdrawn_at)}
                        </td>

                        <td className="whitespace-nowrap px-4 py-4 text-sm text-slate-700">
                          {formatDateTime(student.archived_at)}
                        </td>

                        <td className="whitespace-nowrap px-4 py-4 text-sm text-slate-700">
                          {lastClass}
                        </td>

                        <td className="whitespace-nowrap px-4 py-4 text-right">
                          <button
                            type="button"
                            onClick={() =>
                              setSelectedStudent({ student, enrollments })
                            }
                            className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-sm font-semibold text-blue-700 transition hover:bg-blue-100"
                          >
                            View History
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      {selectedStudent && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-3 sm:p-6"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              setSelectedStudent(null);
            }
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="student-history-dialog-title"
            className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-2xl bg-white shadow-2xl"
          >
            <div className="sticky top-0 flex items-start justify-between gap-4 border-b border-slate-200 bg-white px-5 py-4">
              <div>
                <h2
                  id="student-history-dialog-title"
                  className="text-xl font-bold text-slate-800"
                >
                  {selectedStudent.student.full_name}
                </h2>
                <p className="mt-1 text-sm text-slate-500">
                  Student Code: {selectedStudent.student.student_code}
                </p>
              </div>

              <button
                type="button"
                onClick={() => setSelectedStudent(null)}
                aria-label="Close student history"
                className="rounded-lg px-3 py-1 text-2xl leading-none text-slate-500 hover:bg-slate-100 hover:text-slate-800"
              >
                ×
              </button>
            </div>

            <div className="space-y-6 p-5">
              <div>
                <h3 className="mb-3 text-sm font-bold uppercase tracking-wide text-slate-500">
                  Student Information
                </h3>
                <div className="grid grid-cols-1 gap-4 rounded-xl bg-slate-50 p-4 sm:grid-cols-2">
                  <Info label="Full Name" value={selectedStudent.student.full_name} />
                  <Info label="Student Code" value={selectedStudent.student.student_code} />
                  <Info label="Date of Birth" value={formatDate(selectedStudent.student.date_of_birth)} />
                  <Info label="Admission Date" value={formatDate(selectedStudent.student.admission_date)} />
                  <Info label="Phone" value={selectedStudent.student.phone || "—"} />
                  <Info label="Email" value={selectedStudent.student.email || "—"} />
                </div>
              </div>

              <div>
                <h3 className="mb-3 text-sm font-bold uppercase tracking-wide text-slate-500">
                  Withdrawal Details
                </h3>
                <div className="grid grid-cols-1 gap-4 rounded-xl border border-amber-200 bg-amber-50 p-4 sm:grid-cols-2">
                  <Info
                    label="Withdrawal Status"
                    value={selectedStudent.student.is_withdrawn ? "Withdrawn" : "Not marked as withdrawn"}
                  />
                  <Info
                    label="Withdrawal Date"
                    value={formatDate(selectedStudent.student.withdrawn_at)}
                  />
                  <Info
                    label="Reason"
                    value={titleCase(selectedStudent.student.withdrawal_reason)}
                  />
                  <Info
                    label="Archived On"
                    value={formatDateTime(selectedStudent.student.archived_at)}
                  />
                  <div className="sm:col-span-2">
                    <Info
                      label="Remarks"
                      value={selectedStudent.student.withdrawal_remarks || "No remarks recorded"}
                    />
                  </div>
                </div>
              </div>

              <div>
                <h3 className="mb-3 text-sm font-bold uppercase tracking-wide text-slate-500">
                  Academic Enrollment History
                </h3>

                {selectedStudent.enrollments.length === 0 ? (
                  <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-500">
                    No enrollment history was found for this student.
                  </p>
                ) : (
                  <div className="overflow-x-auto rounded-xl border border-slate-200">
                    <table className="min-w-full divide-y divide-slate-200">
                      <thead className="bg-slate-50">
                        <tr>
                          <th className="px-3 py-3 text-left text-xs font-semibold text-slate-500">
                            Academic Year
                          </th>
                          <th className="px-3 py-3 text-left text-xs font-semibold text-slate-500">
                            Class / Section
                          </th>
                          <th className="px-3 py-3 text-left text-xs font-semibold text-slate-500">
                            Roll Number
                          </th>
                          <th className="px-3 py-3 text-left text-xs font-semibold text-slate-500">
                            Status
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {selectedStudent.enrollments.map((enrollment) => (
                          <tr key={enrollment.id}>
                            <td className="whitespace-nowrap px-3 py-3 text-sm text-slate-700">
                              {yearNameById.get(enrollment.academic_year_id) ??
                                "Year unavailable"}
                            </td>
                            <td className="whitespace-nowrap px-3 py-3 text-sm text-slate-700">
                              {classNameById.get(enrollment.class_id) ??
                                "Class unavailable"}
                              {enrollment.section_id
                                ? ` / ${
                                    sectionNameById.get(enrollment.section_id) ??
                                    "Section unavailable"
                                  }`
                                : ""}
                            </td>
                            <td className="whitespace-nowrap px-3 py-3 text-sm text-slate-700">
                              {enrollment.withdrawn_roll_number ||
                                enrollment.roll_number ||
                                "—"}
                            </td>
                            <td className="whitespace-nowrap px-3 py-3 text-sm text-slate-700">
                              {titleCase(enrollment.status)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              <p className="rounded-lg border border-blue-100 bg-blue-50 px-4 py-3 text-xs leading-5 text-blue-800">
                This is an archived record. Viewing it does not delete, restore,
                or reactivate the student. Linked fee, attendance, examination,
                homework and guardian records remain in their original tables.
              </p>
            </div>

            <div className="flex justify-end border-t border-slate-200 px-5 py-4">
              <button
                type="button"
                onClick={() => setSelectedStudent(null)}
                className="rounded-lg bg-slate-800 px-5 py-2 text-sm font-semibold text-white transition hover:bg-slate-900"
              >
                Close
              </button>
            </div>
          </section>
        </div>
      )}
    </main>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
        {label}
      </p>
      <p className="mt-1 break-words text-sm font-semibold text-slate-800">
        {value}
      </p>
    </div>
  );
}
