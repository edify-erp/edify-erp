
"use client";

import Image from "next/image";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import DashboardLayout from "../components/dashboard/DashboardLayout";

type Guardian = {
  id: string;
  full_name: string;
  phone: string | null;
  email: string | null;
};

type Student = {
  id: string;
  student_code: string;
  full_name: string;
  email: string | null;
  phone: string | null;
  date_of_birth: string | null;
  admission_date: string | null;
  is_active: boolean;
};

type Module = {
  title: string;
  description: string;
  icon: string;
};

const modules: Module[] = [
  {
    title: "Dashboard",
    description: "Overview of your parent account and children.",
    icon: "⌂",
  },
  {
    title: "My Children",
    description: "View your children's profiles and details.",
    icon: "♙",
  },
  {
    title: "Timetable",
    description: "View daily and weekly class schedules.",
    icon: "▦",
  },
  {
    title: "Attendance",
    description: "Monitor your children's attendance.",
    icon: "✓",
  },
  {
    title: "Marks & Results",
    description: "View examination marks and academic performance.",
    icon: "★",
  },
  {
    title: "Homework",
    description: "Check homework and assignment details.",
    icon: "▤",
  },
  {
    title: "Online Tests",
    description: "View quizzes and online examination details.",
    icon: "✎",
  },
  {
    title: "Fee Details",
    description: "Check fee records and payment status.",
    icon: "₹",
  },
  {
    title: "Academic Calendar",
    description: "View holidays, events and important dates.",
    icon: "▣",
  },
];

const moduleRoutes: Record<string, string> = {
  Timetable: "/parent/timetable",
  Attendance: "/parent/attendance",
  "Marks & Results": "/parent/marks-results",
  Homework: "/parent/homework",
  "Online Tests": "/parent/online-tests",
  "Fee Details": "/parent/fee-details",
  "Academic Calendar": "/parent/academic-calendar",
};

export default function ParentDashboard() {
  const router = useRouter();

  const [guardian, setGuardian] = useState<Guardian | null>(null);
  const [students, setStudents] = useState<Student[]>([]);
  const [selectedStudentId, setSelectedStudentId] = useState("");
  const [institutionName, setInstitutionName] = useState("");
  const [activeModule, setActiveModule] = useState("Dashboard");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const selectedStudent = useMemo(
    () => students.find((student) => student.id === selectedStudentId) ?? null,
    [students, selectedStudentId]
  );

  const currentModule =
    modules.find((item) => item.title === activeModule) ?? modules[0];

  const parentMenuGroups = useMemo(
    () => [
      {
        label: "Parent Workspace",
        items: [
          { label: "Dashboard", href: "/parent" },
          { label: "My Children", href: "/parent?view=children" },
        ],
      },
      {
        label: "Student Services",
        items: [
          {
            label: "Timetable",
            href: `/parent/timetable?student=${encodeURIComponent(selectedStudentId)}`,
          },
          {
            label: "Attendance",
            href: `/parent/attendance?student=${encodeURIComponent(selectedStudentId)}`,
          },
          {
            label: "Marks & Results",
            href: `/parent/marks-results?student=${encodeURIComponent(selectedStudentId)}`,
          },
          {
            label: "Homework",
            href: `/parent/homework?student=${encodeURIComponent(selectedStudentId)}`,
          },
          {
            label: "Online Tests",
            href: `/parent/online-tests?student=${encodeURIComponent(selectedStudentId)}`,
          },
          {
            label: "Fee Details",
            href: `/parent/fee-details?student=${encodeURIComponent(selectedStudentId)}`,
          },
          {
            label: "Academic Calendar",
            href: `/parent/academic-calendar?student=${encodeURIComponent(selectedStudentId)}`,
          },
        ],
      },
    ],
    [selectedStudentId]
  );

  const loadDashboard = useCallback(async () => {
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
        setError(
          "A parent membership for exactly one institution is required. Please contact your institution administrator."
        );
        return;
      }

      const institutionId = memberships[0].institution_id;

      const { data: institution, error: institutionError } = await supabase
        .from("institutions")
        .select("name")
        .eq("id", institutionId)
        .maybeSingle();

      if (institutionError) throw institutionError;

      const { data: guardianRecord, error: guardianError } = await supabase
        .from("guardians")
        .select("id, full_name, phone, email")
        .eq("institution_id", institutionId)
        .eq("user_id", user.id)
        .maybeSingle();

      if (guardianError) throw guardianError;

      if (!guardianRecord) {
        setError(
          "Your parent profile could not be found. Please contact your institution administrator."
        );
        return;
      }

      const { data: guardianLinks, error: linksError } = await supabase
        .from("student_guardians")
        .select("student_id")
        .eq("institution_id", institutionId)
        .eq("guardian_id", guardianRecord.id);

      if (linksError) throw linksError;

      if (!guardianLinks || guardianLinks.length === 0) {
        setError(
          "No students are currently linked to your parent account. Please contact your institution administrator."
        );
        return;
      }

      const studentIds = [
        ...new Set(guardianLinks.map((link) => link.student_id)),
      ];

      const { data: studentRecords, error: studentsError } = await supabase
        .from("students")
        .select(
          "id, student_code, full_name, email, phone, date_of_birth, admission_date, is_active"
        )
        .eq("institution_id", institutionId)
        .in("id", studentIds);

      if (studentsError) throw studentsError;

      const orderedStudents = studentIds
        .map((id) => studentRecords?.find((student) => student.id === id))
        .filter((student): student is Student => student !== undefined);

      if (orderedStudents.length === 0) {
        setError("No linked student profiles were found.");
        return;
      }

      setGuardian(guardianRecord);
      setStudents(orderedStudents);

      const requestedStudentId = new URLSearchParams(
        window.location.search
      ).get("student");

      setSelectedStudentId((current) => {
        if (
          requestedStudentId &&
          orderedStudents.some((student) => student.id === requestedStudentId)
        ) {
          return requestedStudentId;
        }

        return orderedStudents.some((student) => student.id === current)
          ? current
          : orderedStudents[0].id;
      });

      setInstitutionName(institution?.name || "Your Institution");
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to load your parent dashboard."
      );
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);

    if (params.get("view") === "children") {
      setActiveModule("My Children");
    }
  }, []);

  async function handleLogout() {
    await supabase.auth.signOut();
    router.replace("/login");
  }

  function selectModule(title: string, studentId = selectedStudentId) {
    if (title === "Dashboard") {
      router.push("/parent");
      setActiveModule("Dashboard");
      return;
    }

    if (title === "My Children") {
      router.push(
        `/parent?view=children&student=${encodeURIComponent(studentId)}`
      );
      setActiveModule("My Children");
      return;
    }

    const route = moduleRoutes[title];

    if (route) {
      router.push(
        `${route}?student=${encodeURIComponent(selectedStudentId)}`
      );
    }
  }

  if (loading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#F4F8F6] px-4">
        <div className="text-center">
          <Image
            src="/edify-logo.png"
            alt="Edify"
            width={160}
            height={65}
            priority
            className="mx-auto mb-6 h-12 w-auto object-contain"
          />

          <div className="mx-auto h-9 w-9 animate-spin rounded-full border-4 border-emerald-100 border-t-emerald-600" />

          <p className="mt-4 text-sm font-medium text-slate-500">
            Loading your parent dashboard...
          </p>
        </div>
      </main>
    );
  }

  if (error) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#F4F8F6] px-4 py-10">
        <div className="w-full max-w-lg rounded-3xl border border-emerald-100 bg-white p-8 text-center shadow-[0_20px_60px_-35px_rgba(15,80,55,0.3)]">
          <Image
            src="/edify-logo.png"
            alt="Edify"
            width={160}
            height={65}
            className="mx-auto mb-6 h-14 w-auto object-contain"
          />

          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-50 text-xl text-rose-600">
            !
          </div>

          <h1 className="text-xl font-bold text-slate-900">
            Unable to Open Parent Dashboard
          </h1>

          <p className="mt-3 text-sm leading-6 text-rose-600">{error}</p>

          <div className="mt-7 flex flex-wrap justify-center gap-3">
            <button
              type="button"
              onClick={loadDashboard}
              className="rounded-xl bg-emerald-700 px-5 py-3 text-sm font-semibold text-white transition hover:bg-emerald-800"
            >
              Try Again
            </button>

            <button
              type="button"
              onClick={handleLogout}
              className="rounded-xl border border-slate-200 px-5 py-3 text-sm font-semibold text-slate-600 transition hover:bg-slate-50"
            >
              Sign Out
            </button>
          </div>
        </div>
      </main>
    );
  }

  if (!guardian || !selectedStudent) return null;

  return (
    <DashboardLayout
      portalLabel="Parent & Guardian Portal"
      userName={guardian.full_name}
      schoolName={institutionName}
      groups={parentMenuGroups}
      onSignOut={handleLogout}
      theme="parent"
    >
      <div className="mx-auto max-w-[1500px] space-y-7 p-4 sm:p-6 lg:p-8">
        <section className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_320px]">
          <div className="overflow-hidden rounded-3xl bg-gradient-to-br from-emerald-800 via-emerald-700 to-teal-700 p-6 text-white shadow-[0_18px_45px_-25px_rgba(5,90,65,0.55)] sm:p-8">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.18em] text-emerald-100">
              <span className="h-2 w-2 rounded-full bg-emerald-300" />
              Parent workspace
            </div>

            <h1 className="mt-4 text-3xl font-bold tracking-tight sm:text-4xl">
              {activeModule === "Dashboard"
                ? `Welcome, ${guardian.full_name.split(" ")[0]}`
                : activeModule}
            </h1>

            <p className="mt-3 max-w-2xl text-sm leading-6 text-emerald-50/90">
              {activeModule === "Dashboard"
                ? "Stay connected with your children's learning, attendance, homework, examinations and school updates."
                : currentModule.description}
            </p>

            <div className="mt-6 flex flex-wrap gap-2">
              <span className="rounded-full border border-white/20 bg-white/10 px-3 py-1.5 text-xs font-medium text-white">
                {institutionName}
              </span>

              <span className="rounded-full border border-white/20 bg-white/10 px-3 py-1.5 text-xs font-medium text-white">
                {students.length} linked{" "}
                {students.length === 1 ? "child" : "children"}
              </span>
            </div>
          </div>

          <div className="rounded-3xl border border-emerald-100 bg-white p-6 shadow-[0_12px_35px_-28px_rgba(15,80,55,0.35)]">
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-emerald-700">
              Parent account
            </p>

            <div className="mt-5 flex items-center gap-4">
              <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-emerald-50 text-xl font-bold text-emerald-800">
                {guardian.full_name.charAt(0).toUpperCase()}
              </div>

              <div className="min-w-0">
                <h2 className="truncate font-bold text-slate-900">
                  {guardian.full_name}
                </h2>

                <p className="mt-1 text-xs text-slate-500">
                  Parent / Guardian
                </p>
              </div>
            </div>

            <div className="mt-5 space-y-3 border-t border-slate-100 pt-4">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Phone
                </p>

                <p className="mt-1 text-sm font-medium text-slate-700">
                  {guardian.phone || "Not provided"}
                </p>
              </div>

              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Email
                </p>

                <p className="mt-1 break-all text-sm font-medium text-slate-700">
                  {guardian.email || "Not provided"}
                </p>
              </div>
            </div>
          </div>
        </section>

        {activeModule === "Dashboard" && (
          <>
            <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm">
                <div className="flex items-center justify-between">
                  <p className="text-sm font-medium text-slate-500">
                    Linked Children
                  </p>

                  <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-lg text-emerald-700">
                    ♙
                  </span>
                </div>

                <p className="mt-4 text-3xl font-bold tracking-tight text-slate-900">
                  {students.length}
                </p>

                <p className="mt-1 text-xs text-slate-500">
                  Children connected to your account
                </p>
              </div>

              <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm">
                <div className="flex items-center justify-between">
                  <p className="text-sm font-medium text-slate-500">
                    Active Students
                  </p>

                  <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-50 text-lg text-teal-700">
                    ✓
                  </span>
                </div>

                <p className="mt-4 text-3xl font-bold tracking-tight text-slate-900">
                  {students.filter((student) => student.is_active).length}
                </p>

                <p className="mt-1 text-xs text-slate-500">
                  Currently active student records
                </p>
              </div>

              <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm sm:col-span-2 xl:col-span-1">
                <div className="flex items-center justify-between">
                  <p className="text-sm font-medium text-slate-500">
                    Institution
                  </p>

                  <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-lime-50 text-lg text-lime-700">
                    ▣
                  </span>
                </div>

                <p className="mt-4 truncate text-xl font-bold text-slate-900">
                  {institutionName}
                </p>

                <p className="mt-1 text-xs text-slate-500">
                  Your registered institution
                </p>
              </div>
            </section>

            <section className="rounded-3xl border border-slate-200/80 bg-white p-5 shadow-sm sm:p-7">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                  <p className="text-xs font-bold uppercase tracking-[0.16em] text-emerald-700">
                    Family
                  </p>

                  <h2 className="mt-1 text-xl font-bold tracking-tight text-slate-900">
                    My Children
                  </h2>

                  <p className="mt-1 text-sm text-slate-500">
                    Choose a child to view their profile and school information.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => selectModule("My Children")}
                  className="rounded-xl border border-emerald-200 px-4 py-2.5 text-sm font-semibold text-emerald-800 transition hover:bg-emerald-50"
                >
                  View all children
                </button>
              </div>

              <div className="mt-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {students.map((student) => (
                  <button
                    key={student.id}
                    type="button"
                    onClick={() => {
                      setSelectedStudentId(student.id);
                      selectModule("My Children", student.id);
                    }}
                    className="group rounded-2xl border border-slate-200 p-5 text-left transition hover:-translate-y-0.5 hover:border-emerald-300 hover:bg-emerald-50/40 hover:shadow-md"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-100 text-lg font-bold text-emerald-800">
                        {student.full_name.charAt(0).toUpperCase()}
                      </div>

                      <span
                        className={`rounded-full px-3 py-1 text-[11px] font-semibold ${
                          student.is_active
                            ? "bg-emerald-50 text-emerald-700"
                            : "bg-slate-100 text-slate-500"
                        }`}
                      >
                        {student.is_active ? "Active" : "Inactive"}
                      </span>
                    </div>

                    <h3 className="mt-4 font-bold text-slate-900 group-hover:text-emerald-800">
                      {student.full_name}
                    </h3>

                    <p className="mt-1 text-xs text-slate-500">
                      Student Code: {student.student_code}
                    </p>

                    <p className="mt-4 text-sm font-semibold text-emerald-700">
                      View profile <span aria-hidden="true">→</span>
                    </p>
                  </button>
                ))}
              </div>
            </section>
          </>
        )}

        {activeModule === "My Children" && (
          <section className="space-y-5">
            {students.length > 1 && (
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <label
                  htmlFor="child-selector"
                  className="mb-2 block text-sm font-semibold text-slate-700"
                >
                  Select Child
                </label>

                <select
                  id="child-selector"
                  value={selectedStudentId}
                  onChange={(event) => setSelectedStudentId(event.target.value)}
                  className="w-full max-w-md rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-900 outline-none transition focus:border-emerald-500 focus:ring-4 focus:ring-emerald-100"
                >
                  {students.map((student) => (
                    <option key={student.id} value={student.id}>
                      {student.full_name} ({student.student_code})
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-6">
                <div className="flex items-center gap-4">
                  <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-100 text-xl font-bold text-emerald-800">
                    {selectedStudent.full_name.charAt(0).toUpperCase()}
                  </div>

                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wider text-emerald-700">
                      Student profile
                    </p>

                    <h2 className="mt-1 text-xl font-bold text-slate-900">
                      {selectedStudent.full_name}
                    </h2>

                    <p className="mt-1 text-xs text-slate-500">
                      {selectedStudent.student_code}
                    </p>
                  </div>
                </div>

                <span
                  className={`rounded-full px-3 py-1.5 text-xs font-semibold ${
                    selectedStudent.is_active
                      ? "bg-emerald-50 text-emerald-700"
                      : "bg-slate-100 text-slate-500"
                  }`}
                >
                  {selectedStudent.is_active ? "Active" : "Inactive"}
                </span>
              </div>

              <div className="mt-6 grid gap-x-8 gap-y-6 sm:grid-cols-2 xl:grid-cols-3">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                    Student Name
                  </p>

                  <p className="mt-2 font-semibold text-slate-800">
                    {selectedStudent.full_name}
                  </p>
                </div>

                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                    Student Code
                  </p>

                  <p className="mt-2 font-semibold text-slate-800">
                    {selectedStudent.student_code}
                  </p>
                </div>

                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                    Email
                  </p>

                  <p className="mt-2 break-all font-semibold text-slate-800">
                    {selectedStudent.email || "Not provided"}
                  </p>
                </div>

                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                    Phone
                  </p>

                  <p className="mt-2 font-semibold text-slate-800">
                    {selectedStudent.phone || "Not provided"}
                  </p>
                </div>

                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                    Date of Birth
                  </p>

                  <p className="mt-2 font-semibold text-slate-800">
                    {selectedStudent.date_of_birth || "Not provided"}
                  </p>
                </div>

                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                    Admission Date
                  </p>

                  <p className="mt-2 font-semibold text-slate-800">
                    {selectedStudent.admission_date || "Not provided"}
                  </p>
                </div>
              </div>
            </div>
          </section>
        )}

        <footer className="border-t border-slate-200/80 pt-5 text-center">
          <p className="text-xs text-slate-400">
            Edify ERP · Parent & Guardian Portal
          </p>
        </footer>
      </div>
    </DashboardLayout>
  );
}
