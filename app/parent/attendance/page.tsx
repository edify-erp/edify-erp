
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
  start_date: string;
  end_date: string;
  is_current: boolean;
  status: string | null;
};

type AttendanceRecord = {
  attendance_id: string;
  attendance_date: string;
  status: string;
};

function normalizeStatus(status: string) {
  return status.trim().toUpperCase().replace(/[\s-]+/g, "_");
}

function formatDate(date: string) {
  if (!date) return "—";

  return new Date(`${date}T00:00:00`).toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function getStatusStyle(status: string) {
  return normalizeStatus(status) === "PRESENT"
    ? "bg-green-100 text-green-700"
    : "bg-red-100 text-red-700";
}

export default function ParentAttendancePage() {
  const router = useRouter();

  const [guardian, setGuardian] = useState<Guardian | null>(null);
  const [students, setStudents] = useState<Student[]>([]);
  const [selectedStudentId, setSelectedStudentId] = useState("");
  const [institutionId, setInstitutionId] = useState("");
  const [institutionName, setInstitutionName] = useState("");

  const [academicYears, setAcademicYears] = useState<AcademicYear[]>([]);
  const [selectedAcademicYearId, setSelectedAcademicYearId] = useState("");

  const [attendanceRecords, setAttendanceRecords] = useState<
    AttendanceRecord[]
  >([]);

  const [loading, setLoading] = useState(true);
  const [attendanceLoading, setAttendanceLoading] = useState(false);
  const [error, setError] = useState("");
  const [attendanceError, setAttendanceError] = useState("");

  const selectedStudent =
    students.find((student) => student.id === selectedStudentId) || null;

  const selectedAcademicYear =
    academicYears.find((year) => year.id === selectedAcademicYearId) || null;

  // Only Present and Absent are included in the parent attendance report.
  // Legacy statuses are deliberately excluded, not converted into either status.
  const validAttendanceRecords = useMemo(() => {
    return attendanceRecords.filter((record) => {
      const status = normalizeStatus(record.status);
      return status === "PRESENT" || status === "ABSENT";
    });
  }, [attendanceRecords]);

  const attendanceSummary = useMemo(() => {
    const present = validAttendanceRecords.filter(
      (record) => normalizeStatus(record.status) === "PRESENT"
    ).length;

    const absent = validAttendanceRecords.filter(
      (record) => normalizeStatus(record.status) === "ABSENT"
    ).length;

    const totalDays = present + absent;

    return {
      present,
      absent,
      totalDays,
      percentage: totalDays > 0 ? (present / totalDays) * 100 : 0,
    };
  }, [validAttendanceRecords]);

  const monthlyAttendance = useMemo(() => {
    const grouped: Record<
      string,
      { present: number; absent: number }
    > = {};

    validAttendanceRecords.forEach((record) => {
      const month = record.attendance_date.slice(0, 7);

      if (!grouped[month]) {
        grouped[month] = { present: 0, absent: 0 };
      }

      if (normalizeStatus(record.status) === "PRESENT") {
        grouped[month].present++;
      } else if (normalizeStatus(record.status) === "ABSENT") {
        grouped[month].absent++;
      }
    });

    return Object.entries(grouped)
      .sort(([a], [b]) => b.localeCompare(a))
      .map(([month, values]) => {
        const totalDays = values.present + values.absent;

        return {
          month,
          ...values,
          totalDays,
          percentage:
            totalDays > 0 ? (values.present / totalDays) * 100 : 0,
        };
      });
  }, [validAttendanceRecords]);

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
        .select("institution_id, role")
        .eq("user_id", user.id)
        .eq("role", "parent");

      if (membershipError) throw membershipError;

      if (!memberships || memberships.length !== 1) {
        throw new Error(
          "A parent membership for exactly one institution is required. Please contact your institution administrator."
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

      const { data: guardianRecord, error: guardianError } = await supabase
        .from("guardians")
        .select("id, full_name")
        .eq("institution_id", currentInstitutionId)
        .eq("user_id", user.id)
        .maybeSingle();

      if (guardianError) throw guardianError;

      if (!guardianRecord) {
        throw new Error(
          "Your parent profile could not be found. Please contact your institution administrator."
        );
      }

      const { data: guardianLinks, error: linksError } = await supabase
        .from("student_guardians")
        .select("student_id")
        .eq("institution_id", currentInstitutionId)
        .eq("guardian_id", guardianRecord.id);

      if (linksError) throw linksError;

      if (!guardianLinks || guardianLinks.length === 0) {
        throw new Error(
          "No students are currently linked to your parent account."
        );
      }

      const studentIds = [
        ...new Set(guardianLinks.map((link) => link.student_id)),
      ];

      const { data: studentRecords, error: studentsError } = await supabase
        .from("students")
        .select("id, student_code, full_name, is_active")
        .eq("institution_id", currentInstitutionId)
        .in("id", studentIds);

      if (studentsError) throw studentsError;

      const orderedStudents = studentIds
        .map((id) => studentRecords?.find((student) => student.id === id))
        .filter((student): student is Student => student !== undefined);

      if (orderedStudents.length === 0) {
        throw new Error("No linked student profiles were found.");
      }

      const { data: yearRecords, error: yearsError } = await supabase
        .from("academic_years")
        .select("id, name, start_date, end_date, is_current, status")
        .eq("institution_id", currentInstitutionId)
        .order("start_date", { ascending: false });

      if (yearsError) throw yearsError;

      const years = (yearRecords || []) as AcademicYear[];

      const requestedStudentId = new URLSearchParams(
        window.location.search
      ).get("student");

      const initialStudent =
        orderedStudents.find(
          (student) => student.id === requestedStudentId
        ) || orderedStudents[0];

      const currentYear = years.find((year) => year.is_current);

      setGuardian(guardianRecord);
      setStudents(orderedStudents);
      setSelectedStudentId(initialStudent.id);
      setInstitutionName(institution?.name || "Your Institution");
      setAcademicYears(years);
      setSelectedAcademicYearId(currentYear?.id || years[0]?.id || "");
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to load the attendance page."
      );
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    loadParentData();
  }, [loadParentData]);

  useEffect(() => {
    if (!institutionId || !selectedStudentId || !selectedAcademicYearId) {
      setAttendanceRecords([]);
      return;
    }

    let cancelled = false;

    async function loadAttendance() {
      setAttendanceLoading(true);
      setAttendanceError("");
      setAttendanceRecords([]);

      try {
        const { data, error: queryError } = await supabase
          .from("student_daily_attendance")
          .select("attendance_id, attendance_date, status")
          .eq("institution_id", institutionId)
          .eq("student_id", selectedStudentId)
          .eq("academic_year_id", selectedAcademicYearId)
          .order("attendance_date", { ascending: false });

        if (queryError) throw queryError;

        if (!cancelled) {
          setAttendanceRecords((data || []) as AttendanceRecord[]);
        }
      } catch (err) {
        if (!cancelled) {
          setAttendanceError(
            err instanceof Error
              ? err.message
              : "Unable to load attendance records."
          );
        }
      } finally {
        if (!cancelled) {
          setAttendanceLoading(false);
        }
      }
    }

    loadAttendance();

    return () => {
      cancelled = true;
    };
  }, [institutionId, selectedStudentId, selectedAcademicYearId]);

  async function handleLogout() {
    await supabase.auth.signOut();
    router.replace("/login");
  }

  if (loading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-100">
        <p className="text-gray-600">Loading attendance...</p>
      </main>
    );
  }

  if (error) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-100 px-4">
        <div className="w-full max-w-lg rounded-xl bg-white p-8 text-center shadow">
          <Image
            src="/edify-logo.png"
            alt="Edify"
            width={160}
            height={65}
            className="mx-auto mb-6 h-14 w-auto object-contain"
          />
          <h1 className="mb-3 text-xl font-bold text-gray-900">
            Unable to Open Attendance
          </h1>
          <p className="mb-6 text-sm text-red-600">{error}</p>
          <button
            onClick={handleLogout}
            className="rounded-lg bg-red-600 px-5 py-3 font-semibold text-white hover:bg-red-700"
          >
            Sign Out
          </button>
        </div>
      </main>
    );
  }

  if (!guardian || !selectedStudent) return null;

  return (
    <main className="min-h-screen bg-[#F4F8F6]">
      <header className="sticky top-0 z-40 flex h-[76px] items-center justify-between border-b border-slate-200 bg-white px-4 shadow-sm sm:px-6 lg:px-8">
        <Image
          src="/edify-logo.png"
          alt="Edify"
          width={160}
          height={65}
          priority
          className="h-12 w-auto object-contain"
        />

        <div className="flex items-center gap-3 sm:gap-5">
          <div className="hidden text-right sm:block">
            <p className="text-sm font-semibold text-slate-800">
              {guardian.full_name}
            </p>
            <p className="text-xs text-slate-500">Parent / Guardian</p>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="rounded-xl bg-rose-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-rose-700"
          >
            Sign Out
          </button>
        </div>
      </header>

      <section className="min-w-0 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
        <div className="mx-auto max-w-7xl">
          <div className="mb-7">
            <button
              type="button"
              onClick={() => router.push("/parent")}
              className="mb-5 inline-flex items-center gap-2 rounded-xl border border-emerald-200 bg-white px-4 py-2.5 text-sm font-semibold text-emerald-800 shadow-sm transition hover:border-emerald-300 hover:bg-emerald-50"
            >
              <span aria-hidden="true">←</span>
              Back to Dashboard
            </button>

            <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
              Attendance
            </h1>
            <p className="mt-2 text-sm text-slate-500">
              Monitor your children's attendance records and monthly attendance
              performance.
            </p>
          </div>

          <div className="mb-6 grid gap-4 rounded-xl border border-gray-200 bg-white p-5 shadow-sm md:grid-cols-2">
            <div>
              <label
                htmlFor="attendance-child"
                className="mb-2 block text-sm font-semibold text-gray-700"
              >
                Select Child
              </label>
              <select
                id="attendance-child"
                value={selectedStudentId}
                onChange={(event) => setSelectedStudentId(event.target.value)}
                className="w-full rounded-lg border border-gray-300 bg-white px-4 py-3 text-gray-900 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
              >
                {students.map((student) => (
                  <option key={student.id} value={student.id}>
                    {student.full_name} ({student.student_code})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="attendance-year"
                className="mb-2 block text-sm font-semibold text-gray-700"
              >
                Academic Year
              </label>
              <select
                id="attendance-year"
                value={selectedAcademicYearId}
                onChange={(event) =>
                  setSelectedAcademicYearId(event.target.value)
                }
                disabled={academicYears.length === 0}
                className="w-full rounded-lg border border-gray-300 bg-white px-4 py-3 text-gray-900 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 disabled:bg-gray-100"
              >
                {academicYears.length === 0 && (
                  <option value="">No academic year available</option>
                )}
                {academicYears.map((year) => (
                  <option key={year.id} value={year.id}>
                    {year.name}
                    {year.is_current ? " (Current)" : ""}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="mb-6 rounded-xl border border-emerald-100 bg-emerald-50 p-4">
            <p className="text-sm font-semibold text-emerald-900">
              Attendance Report: {selectedStudent.full_name}
            </p>
            <p className="mt-1 text-xs text-emerald-700">
              Student Code: {selectedStudent.student_code}
              {selectedAcademicYear ? ` · ${selectedAcademicYear.name}` : ""}
            </p>
          </div>

          {academicYears.length === 0 && (
            <div className="mb-6 rounded-xl border border-amber-200 bg-amber-50 p-6 text-center">
              <p className="font-semibold text-amber-800">
                No Academic Year Found
              </p>
              <p className="mt-2 text-sm text-amber-700">
                Please contact your institution administrator.
              </p>
            </div>
          )}

          {attendanceLoading && (
            <div className="rounded-xl border border-gray-200 bg-white p-12 text-center shadow-sm">
              <p className="font-medium text-gray-600">
                Loading attendance report...
              </p>
            </div>
          )}

          {!attendanceLoading && attendanceError && (
            <div className="rounded-xl border border-red-200 bg-red-50 p-5">
              <p className="font-semibold text-red-700">
                Unable to load attendance
              </p>
              <p className="mt-2 text-sm text-red-600">{attendanceError}</p>
            </div>
          )}

          {!attendanceLoading &&
            !attendanceError &&
            academicYears.length > 0 &&
            selectedAcademicYearId &&
            validAttendanceRecords.length === 0 && (
              <div className="rounded-xl border border-gray-200 bg-white p-10 text-center shadow-sm">
                <div className="text-4xl">📅</div>
                <h2 className="mt-4 text-lg font-bold text-gray-900">
                  No Present or Absent Records
                </h2>
                <p className="mt-2 text-sm text-gray-500">
                  No Present or Absent attendance has been recorded for this
                  child in the selected academic year.
                </p>
                {attendanceRecords.length > 0 && (
                  <p className="mt-3 text-xs text-gray-400">
                    Older attendance statuses are not included in this report.
                  </p>
                )}
              </div>
            )}

          {!attendanceLoading &&
            !attendanceError &&
            validAttendanceRecords.length > 0 && (
              <>
                <div className="mb-6 rounded-xl border border-gray-200 bg-white p-6 shadow-sm">
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <p className="text-sm font-medium text-gray-500">
                        Overall Attendance
                      </p>
                      <p className="mt-2 text-4xl font-bold text-emerald-700">
                        {attendanceSummary.percentage.toFixed(2)}%
                      </p>
                      <p className="mt-2 text-xs text-gray-500">
                        {attendanceSummary.present} Present out of{" "}
                        {attendanceSummary.totalDays} recorded days
                      </p>
                    </div>

                    <div className="flex h-24 w-24 items-center justify-center rounded-full border-8 border-emerald-100 bg-emerald-50">
                      <span className="text-lg font-bold text-emerald-700">
                        {attendanceSummary.percentage.toFixed(1)}%
                      </span>
                    </div>
                  </div>

                  <div className="mt-5 h-3 overflow-hidden rounded-full bg-gray-100">
                    <div
                      className="h-full rounded-full bg-emerald-600 transition-all"
                      style={{
                        width: `${Math.min(
                          100,
                          attendanceSummary.percentage
                        )}%`,
                      }}
                    />
                  </div>

                  <p className="mt-3 text-xs text-gray-500">
                    Attendance percentage = Present days ÷ (Present days +
                    Absent days) × 100. Other legacy statuses are excluded.
                  </p>
                </div>

                <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
                  <div className="rounded-xl border border-green-100 bg-green-50 p-5 shadow-sm">
                    <p className="text-xs font-medium text-green-700">
                      Present
                    </p>
                    <p className="mt-2 text-3xl font-bold text-green-700">
                      {attendanceSummary.present}
                    </p>
                  </div>

                  <div className="rounded-xl border border-red-100 bg-red-50 p-5 shadow-sm">
                    <p className="text-xs font-medium text-red-700">Absent</p>
                    <p className="mt-2 text-3xl font-bold text-red-700">
                      {attendanceSummary.absent}
                    </p>
                  </div>

                  <div className="rounded-xl border border-emerald-100 bg-emerald-50 p-5 shadow-sm">
                    <p className="text-xs font-medium text-emerald-700">
                      Total Recorded Days
                    </p>
                    <p className="mt-2 text-3xl font-bold text-emerald-700">
                      {attendanceSummary.totalDays}
                    </p>
                  </div>
                </div>

                <div className="mb-6 rounded-xl border border-gray-200 bg-white p-5 shadow-sm sm:p-6">
                  <h2 className="text-lg font-bold text-gray-900">
                    Monthly Attendance Report
                  </h2>
                  <p className="mt-1 text-sm text-gray-500">
                    Monthly attendance calculated using Present and Absent
                    records only.
                  </p>

                  <div className="mt-5 overflow-x-auto">
                    <table className="w-full min-w-[600px] text-left text-sm">
                      <thead>
                        <tr className="border-b border-gray-200 bg-gray-50 text-xs uppercase text-gray-500">
                          <th className="px-4 py-3">Month</th>
                          <th className="px-4 py-3">Present</th>
                          <th className="px-4 py-3">Absent</th>
                          <th className="px-4 py-3">Total Days</th>
                          <th className="px-4 py-3">Attendance</th>
                        </tr>
                      </thead>
                      <tbody>
                        {monthlyAttendance.map((month) => {
                          const monthName = new Date(
                            `${month.month}-01T00:00:00`
                          ).toLocaleDateString("en-IN", {
                            month: "long",
                            year: "numeric",
                          });

                          return (
                            <tr
                              key={month.month}
                              className="border-b border-gray-100 hover:bg-gray-50"
                            >
                              <td className="px-4 py-4 font-semibold text-gray-900">
                                {monthName}
                              </td>
                              <td className="px-4 py-4 text-green-700">
                                {month.present}
                              </td>
                              <td className="px-4 py-4 text-red-700">
                                {month.absent}
                              </td>
                              <td className="px-4 py-4 text-gray-700">
                                {month.totalDays}
                              </td>
                              <td className="px-4 py-4 font-bold text-emerald-700">
                                {month.percentage.toFixed(2)}%
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm sm:p-6">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="text-lg font-bold text-gray-900">
                        Daily Attendance History
                      </h2>
                      <p className="mt-1 text-sm text-gray-500">
                        Individual Present and Absent records for this child.
                      </p>
                    </div>

                    <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
                      {validAttendanceRecords.length} Records
                    </span>
                  </div>

                  <div className="mt-5 overflow-x-auto">
                    <table className="w-full min-w-[400px] text-left text-sm">
                      <thead>
                        <tr className="border-b border-gray-200 bg-gray-50 text-xs uppercase text-gray-500">
                          <th className="px-4 py-3">Date</th>
                          <th className="px-4 py-3">Day</th>
                          <th className="px-4 py-3">Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {validAttendanceRecords.map((record) => {
                          const dayName = new Date(
                            `${record.attendance_date}T00:00:00`
                          ).toLocaleDateString("en-IN", {
                            weekday: "long",
                          });

                          const status = normalizeStatus(record.status);

                          return (
                            <tr
                              key={record.attendance_id}
                              className="border-b border-gray-100 hover:bg-gray-50"
                            >
                              <td className="px-4 py-4 font-medium text-gray-900">
                                {formatDate(record.attendance_date)}
                              </td>
                              <td className="px-4 py-4 text-gray-600">
                                {dayName}
                              </td>
                              <td className="px-4 py-4">
                                <span
                                  className={`inline-block rounded-full px-3 py-1 text-xs font-semibold ${getStatusStyle(
                                    status
                                  )}`}
                                >
                                  {status === "PRESENT" ? "Present" : "Absent"}
                                </span>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              </>
            )}

          <p className="mt-8 text-center text-xs text-gray-400">
            Edify ERP · Parent & Guardian Portal
          </p>
        </div>
      </section>
    </main>
  );
}
