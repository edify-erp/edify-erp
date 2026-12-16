
"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  CalendarDays,
  GraduationCap,
  Mail,
  Phone,
  UserRound,
  Hash,
  ShieldCheck,
  RefreshCw,
} from "lucide-react";
import { supabase } from "@/lib/supabase";
import DashboardLayout from "@/app/components/dashboard/DashboardLayout";
import type { DashboardMenuGroup } from "@/app/components/dashboard/DashboardSidebar";

type StudentProfile = {
  id: string;
  institution_id: string;
  user_id: string | null;
  student_code: string | null;
  full_name: string;
  email: string | null;
  phone: string | null;
  date_of_birth: string | null;
  admission_date: string | null;
  is_active: boolean;
};

type EnrollmentInfo = {
  roll_number: string | null;
  class_id: string;
  section_id: string;
};

type InstitutionInfo = {
  name: string;
};

type ClassInfo = {
  name: string;
};

type SectionInfo = {
  name: string;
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

function formatDate(value: string | null) {
  if (!value) return "Not provided";

  const date = new Date(`${value.slice(0, 10)}T00:00:00`);

  if (Number.isNaN(date.getTime())) return "Not provided";

  return date.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "long",
    year: "numeric",
  });
}

function getInitials(name: string) {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

export default function StudentProfilePage() {
  const router = useRouter();

  const [student, setStudent] = useState<StudentProfile | null>(null);
  const [institutionName, setInstitutionName] = useState("");
  const [className, setClassName] = useState("Not assigned");
  const [sectionName, setSectionName] = useState("Not assigned");
  const [rollNumber, setRollNumber] = useState("Not assigned");
  const [userName, setUserName] = useState("Student");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadProfile = useCallback(async () => {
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
        .select("id, full_name, must_change_password")
        .eq("id", user.id)
        .single();

      if (profileError) throw profileError;

      if (profile?.must_change_password) {
        router.replace("/change-password");
        return;
      }

      setUserName(profile?.full_name || "Student");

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

      const { data: institution, error: institutionError } = await supabase
        .from("institutions")
        .select("name")
        .eq("id", institutionId)
        .single();

      if (institutionError) throw institutionError;

      const institutionData = institution as InstitutionInfo;
      setInstitutionName(institutionData.name);

      const { data: studentData, error: studentError } = await supabase
        .from("students")
        .select(
          "id, institution_id, user_id, student_code, full_name, email, phone, date_of_birth, admission_date, is_active"
        )
        .eq("institution_id", institutionId)
        .eq("user_id", user.id)
        .single();

      if (studentError) throw studentError;

      const studentRecord = studentData as StudentProfile;

      if (!studentRecord.is_active) {
        throw new Error("Your student account is currently inactive.");
      }

      setStudent(studentRecord);

      const { data: academicYear, error: yearError } = await supabase
        .from("academic_years")
        .select("id")
        .eq("institution_id", institutionId)
        .eq("is_current", true)
        .maybeSingle();

      if (yearError) throw yearError;

      if (!academicYear) {
        setClassName("Not assigned");
        setSectionName("Not assigned");
        setRollNumber("Not assigned");
        return;
      }

      const { data: enrollment, error: enrollmentError } = await supabase
        .from("enrollments")
        .select("roll_number, class_id, section_id")
        .eq("institution_id", institutionId)
        .eq("student_id", studentRecord.id)
        .eq("academic_year_id", academicYear.id)
        .eq("status", "ACTIVE")
        .maybeSingle();

      if (enrollmentError) throw enrollmentError;

      if (!enrollment) {
        setClassName("Not assigned");
        setSectionName("Not assigned");
        setRollNumber("Not assigned");
        return;
      }

      const enrollmentData = enrollment as EnrollmentInfo;

      setRollNumber(enrollmentData.roll_number || "Not assigned");

      const [classResult, sectionResult] = await Promise.all([
        supabase
          .from("classes")
          .select("name")
          .eq("id", enrollmentData.class_id)
          .single(),

        supabase
          .from("sections")
          .select("name")
          .eq("id", enrollmentData.section_id)
          .single(),
      ]);

      if (classResult.error) throw classResult.error;
      if (sectionResult.error) throw sectionResult.error;

      setClassName((classResult.data as ClassInfo).name);
      setSectionName((sectionResult.data as SectionInfo).name);
    } catch (err) {
      console.error("Student profile error:", err);
      setError(
        err instanceof Error
          ? err.message
          : "Unable to load your profile."
      );
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    void loadProfile();
  }, [loadProfile]);

  const displayName = student?.full_name || userName;

  const profileDetails = [
    {
      label: "Student Name",
      value: student?.full_name || "Not provided",
      icon: UserRound,
    },
    {
      label: "Student ID",
      value: student?.student_code || "Not provided",
      icon: Hash,
    },
    {
      label: "Email Address",
      value: student?.email || "Not provided",
      icon: Mail,
    },
    {
      label: "Phone Number",
      value: student?.phone || "Not provided",
      icon: Phone,
    },
    {
      label: "Date of Birth",
      value: formatDate(student?.date_of_birth || null),
      icon: CalendarDays,
    },
    {
      label: "Admission Date",
      value: formatDate(student?.admission_date || null),
      icon: CalendarDays,
    },
  ];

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
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <p className="text-sm font-semibold uppercase tracking-[0.18em] text-orange-600">
              Student account
            </p>
            <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
              My Profile
            </h1>
            <p className="mt-2 text-sm text-slate-500">
              View your personal and academic information.
            </p>
          </div>

          <button
            type="button"
            onClick={() => void loadProfile()}
            disabled={loading}
            className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 shadow-sm transition hover:border-orange-200 hover:bg-orange-50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <RefreshCw
              size={16}
              className={loading ? "animate-spin" : ""}
            />
            Refresh
          </button>
        </div>

        {error && (
          <div className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
            {error}
          </div>
        )}

        {loading ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center shadow-sm">
            <div className="mx-auto h-9 w-9 animate-spin rounded-full border-4 border-orange-100 border-t-orange-500" />
            <p className="mt-4 text-sm font-medium text-slate-500">
              Loading your profile...
            </p>
          </div>
        ) : student ? (
          <>
            <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
              <div className="h-2 bg-gradient-to-r from-orange-400 via-orange-500 to-amber-400" />

              <div className="flex flex-col gap-5 p-6 sm:flex-row sm:items-center sm:p-8">
                <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-2xl bg-orange-100 text-2xl font-bold text-orange-700">
                  {getInitials(displayName) || "S"}
                </div>

                <div className="min-w-0 flex-1">
                  <h2 className="text-xl font-bold text-slate-900 sm:text-2xl">
                    {displayName}
                  </h2>
                  <p className="mt-1 text-sm text-slate-500">
                    {student.student_code || "Student"}
                  </p>
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-green-50 px-3 py-1 text-xs font-semibold text-green-700">
                      <ShieldCheck size={14} />
                      Active Student
                    </span>
                    <span className="rounded-full bg-orange-50 px-3 py-1 text-xs font-semibold text-orange-700">
                      Student Account
                    </span>
                  </div>
                </div>
              </div>
            </section>

            <section className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <div className="flex items-center gap-3">
                  <div className="rounded-xl bg-orange-100 p-3 text-orange-600">
                    <GraduationCap size={21} />
                  </div>
                  <div>
                    <p className="text-xs font-medium text-slate-500">
                      Class
                    </p>
                    <p className="mt-1 font-bold text-slate-900">
                      {className}
                    </p>
                  </div>
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <div className="flex items-center gap-3">
                  <div className="rounded-xl bg-orange-100 p-3 text-orange-600">
                    <UserRound size={21} />
                  </div>
                  <div>
                    <p className="text-xs font-medium text-slate-500">
                      Section
                    </p>
                    <p className="mt-1 font-bold text-slate-900">
                      {sectionName}
                    </p>
                  </div>
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <div className="flex items-center gap-3">
                  <div className="rounded-xl bg-orange-100 p-3 text-orange-600">
                    <Hash size={21} />
                  </div>
                  <div>
                    <p className="text-xs font-medium text-slate-500">
                      Roll Number
                    </p>
                    <p className="mt-1 font-bold text-slate-900">
                      {rollNumber}
                    </p>
                  </div>
                </div>
              </div>
            </section>

            <section className="rounded-2xl border border-slate-200 bg-white shadow-sm">
              <div className="border-b border-slate-100 px-6 py-5">
                <h2 className="text-lg font-bold text-slate-900">
                  Personal Information
                </h2>
                <p className="mt-1 text-sm text-slate-500">
                  Your registered student details.
                </p>
              </div>

              <div className="grid grid-cols-1 gap-x-8 sm:grid-cols-2">
                {profileDetails.map((item) => {
                  const Icon = item.icon;

                  return (
                    <div
                      key={item.label}
                      className="flex items-start gap-3 border-b border-slate-100 px-6 py-5 last:border-b-0 sm:even:border-l sm:even:pl-8"
                    >
                      <div className="rounded-xl bg-orange-50 p-2.5 text-orange-600">
                        <Icon size={18} />
                      </div>

                      <div className="min-w-0">
                        <p className="text-xs font-medium text-slate-500">
                          {item.label}
                        </p>
                        <p className="mt-1 break-words text-sm font-semibold text-slate-800">
                          {item.value}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              <h2 className="text-lg font-bold text-slate-900">
                Academic Information
              </h2>

              <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="rounded-xl bg-slate-50 p-4">
                  <p className="text-xs font-medium text-slate-500">
                    Institution
                  </p>
                  <p className="mt-1 text-sm font-semibold text-slate-800">
                    {institutionName || "Not available"}
                  </p>
                </div>

                <div className="rounded-xl bg-slate-50 p-4">
                  <p className="text-xs font-medium text-slate-500">
                    Account Status
                  </p>
                  <p className="mt-1 text-sm font-semibold text-green-700">
                    Active
                  </p>
                </div>
              </div>
            </section>
          </>
        ) : (
          !error && (
            <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center shadow-sm">
              <UserRound
                size={36}
                className="mx-auto text-slate-300"
              />
              <h2 className="mt-4 font-bold text-slate-800">
                Profile not available
              </h2>
              <p className="mt-2 text-sm text-slate-500">
                Your student profile could not be found.
              </p>
            </div>
          )
        )}
      </div>
    </DashboardLayout>
  );
}
