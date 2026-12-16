"use client";

import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import DashboardLayout from "../components/dashboard/DashboardLayout";

type ClassItem = {
  id: string;
  name: string;
};

type SectionItem = {
  id: string;
  class_id: string;
  name: string;
};

type Student = {
  id: string;
  student_code: string;
  full_name: string;
  date_of_birth: string | null;
  admission_date: string | null;
  email: string | null;
  phone: string | null;
  is_active: boolean;
  is_archived: boolean;
  created_at: string | null;
};

type Staff = {
  id: string;
  employee_code: string;
  full_name: string;
  designation: string;
  email: string | null;
  phone: string | null;
  is_active: boolean;
  is_archived: boolean;
};

type Enrollment = {
  student_id: string;
  class_id: string;
  section_id: string;
  roll_number: string | null;
};

type TeacherAssignment = {
  staff_id: string;
  class_id: string;
  section_id: string;
};

type AcademicYear = {
  id: string;
  name: string;
};

type StudentEditForm = {
  student_code: string;
  full_name: string;
  date_of_birth: string;
  admission_date: string;
  email: string;
  phone: string;
  is_active: boolean;
};

type StaffEditForm = {
  employee_code: string;
  full_name: string;
  designation: string;
  email: string;
  phone: string;
  is_active: boolean;
};

const initialStudentForm: StudentEditForm = {
  student_code: "",
  full_name: "",
  date_of_birth: "",
  admission_date: "",
  email: "",
  phone: "",
  is_active: true,
};

const initialStaffForm: StaffEditForm = {
  employee_code: "",
  full_name: "",
  designation: "Teacher",
  email: "",
  phone: "",
  is_active: true,
};

export default function AdminDashboard() {
  const router = useRouter();

  const [institutionId, setInstitutionId] = useState("");
  const [institutionName, setInstitutionName] = useState("");
  const [adminName, setAdminName] = useState("");
  const [academicYear, setAcademicYear] = useState("");

  const [classes, setClasses] = useState<ClassItem[]>([]);
  const [sections, setSections] = useState<SectionItem[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [staff, setStaff] = useState<Staff[]>([]);
  const [enrollments, setEnrollments] = useState<Enrollment[]>([]);
  const [assignments, setAssignments] = useState<TeacherAssignment[]>([]);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const [studentSearch, setStudentSearch] = useState("");
  const [teacherSearch, setTeacherSearch] = useState("");
  const [selectedClass, setSelectedClass] = useState("all");
  const [selectedSection, setSelectedSection] = useState("all");
  const [teacherClassFilter, setTeacherClassFilter] = useState("all");

  const [studentSort, setStudentSort] = useState("name");
  const [teacherSort, setTeacherSort] = useState("name");

  const [editingStudent, setEditingStudent] = useState<Student | null>(null);
  const [editingStaff, setEditingStaff] = useState<Staff | null>(null);

  const [studentForm, setStudentForm] =
    useState<StudentEditForm>(initialStudentForm);

  const [staffForm, setStaffForm] =
    useState<StaffEditForm>(initialStaffForm);

  const [studentsAddedThisMonth, setStudentsAddedThisMonth] = useState(0);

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
        .select("full_name, must_change_password")
        .eq("id", user.id)
        .maybeSingle();

      if (profileError) throw profileError;

      if (!profile) {
        throw new Error("Administrator profile was not found.");
      }

      if (profile.must_change_password) {
        router.replace("/change-password");
        return;
      }

      const { data: memberships, error: membershipError } = await supabase
        .from("institution_memberships")
        .select("institution_id")
        .eq("user_id", user.id)
        .eq("role", "institution_admin");

      if (membershipError) throw membershipError;

      if (!memberships || memberships.length !== 1) {
        throw new Error(
          "Exactly one Institution Administrator membership is required."
        );
      }

      const id = memberships[0].institution_id;

      const { data: institution, error: institutionError } = await supabase
        .from("institutions")
        .select("id, name")
        .eq("id", id)
        .single();

      if (institutionError) throw institutionError;

      setInstitutionId(id);
      setInstitutionName(institution.name);
      setAdminName(profile.full_name || "Administrator");

      const [
        classResult,
        sectionResult,
        studentResult,
        staffResult,
        yearResult,
      ] = await Promise.all([
        supabase
          .from("classes")
          .select("id, name")
          .eq("institution_id", id)
          .order("name"),

        supabase
          .from("sections")
          .select("id, class_id, name")
          .eq("institution_id", id)
          .order("name"),

        supabase
          .from("students")
          .select(
            "id, student_code, full_name, date_of_birth, admission_date, email, phone, is_active, is_archived, created_at"
          )
          .eq("institution_id", id)
          .order("full_name"),

        supabase
          .from("staff")
          .select(
            "id, employee_code, full_name, designation, email, phone, is_active, is_archived"
          )
          .eq("institution_id", id)
          .eq("is_archived", false)
          .order("full_name"),

        supabase
          .from("academic_years")
          .select("id, name")
          .eq("institution_id", id)
          .eq("is_current", true)
          .maybeSingle(),
      ]);

      if (classResult.error) throw classResult.error;
      if (sectionResult.error) throw sectionResult.error;
      if (studentResult.error) throw studentResult.error;
      if (staffResult.error) throw staffResult.error;
      if (yearResult.error) throw yearResult.error;

      setClasses((classResult.data ?? []) as ClassItem[]);
      setSections((sectionResult.data ?? []) as SectionItem[]);
      setStudents((studentResult.data ?? []) as Student[]);
      setStaff((staffResult.data ?? []) as Staff[]);

      const currentYear = yearResult.data as AcademicYear | null;

      setAcademicYear(currentYear?.name ?? "No current academic year");

      if (currentYear) {
        const [enrollmentResult, assignmentResult] = await Promise.all([
          supabase
            .from("enrollments")
            .select("student_id, class_id, section_id, roll_number")
            .eq("institution_id", id)
            .eq("academic_year_id", currentYear.id),

          supabase
            .from("teacher_assignments")
            .select("staff_id, class_id, section_id")
            .eq("institution_id", id)
            .eq("academic_year_id", currentYear.id),
        ]);

        if (enrollmentResult.error) throw enrollmentResult.error;
        if (assignmentResult.error) throw assignmentResult.error;

        setEnrollments((enrollmentResult.data ?? []) as Enrollment[]);
        setAssignments((assignmentResult.data ?? []) as TeacherAssignment[]);
      } else {
        setEnrollments([]);
        setAssignments([]);
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to load the administrator dashboard."
      );
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  async function handleLogout() {
    await supabase.auth.signOut();
    router.replace("/login");
  }

  const currentStudents = useMemo(
    () => students.filter((student) => !student.is_archived),
    [students]
  );

  const totalStudents = currentStudents.length;

  const activeStudents = currentStudents.filter(
    (student) => student.is_active
  ).length;

  const inactiveStudents = totalStudents - activeStudents;

  const archivedStudents = students.filter(
    (student) => student.is_archived
  ).length;

  useEffect(() => {
    const now = new Date();

    const startOfMonth = new Date(
      now.getFullYear(),
      now.getMonth(),
      1
    );

    const startOfNextMonth = new Date(
      now.getFullYear(),
      now.getMonth() + 1,
      1
    );

    const count = currentStudents.filter((student) => {
      if (!student.created_at) return false;

      const createdAt = new Date(student.created_at);

      return (
        !Number.isNaN(createdAt.getTime()) &&
        createdAt >= startOfMonth &&
        createdAt < startOfNextMonth
      );
    }).length;

    setStudentsAddedThisMonth(count);
  }, [currentStudents]);

  const activeStaff = staff.filter(
    (member) => member.is_active && !member.is_archived
  ).length;

  const visibleSections = useMemo(
    () =>
      selectedClass === "all"
        ? sections
        : sections.filter((section) => section.class_id === selectedClass),
    [sections, selectedClass]
  );

  const studentRows = useMemo(() => {
    const term = studentSearch.trim().toLowerCase();

    const rows = enrollments
      .filter((enrollment) => {
        if (
          selectedClass !== "all" &&
          enrollment.class_id !== selectedClass
        ) {
          return false;
        }

        if (
          selectedSection !== "all" &&
          enrollment.section_id !== selectedSection
        ) {
          return false;
        }

        return true;
      })
      .map((enrollment) => {
        const student = currentStudents.find(
          (item) => item.id === enrollment.student_id
        );

        const classItem = classes.find(
          (item) => item.id === enrollment.class_id
        );

        const section = sections.find(
          (item) => item.id === enrollment.section_id
        );

        if (!student) return null;

        return {
          student,
          className: classItem?.name ?? "Unknown class",
          sectionName: section?.name ?? "Unknown section",
          rollNumber: enrollment.roll_number ?? "",
        };
      })
      .filter(
        (
          row
        ): row is {
          student: Student;
          className: string;
          sectionName: string;
          rollNumber: string;
        } => row !== null
      )
      .filter((row) => {
        if (!term) return true;

        return [
          row.student.full_name,
          row.student.student_code,
          row.rollNumber,
          row.className,
          row.sectionName,
        ].some((value) => value.toLowerCase().includes(term));
      });

    return rows.sort((a, b) => {
      if (studentSort === "roll") {
        return a.rollNumber.localeCompare(b.rollNumber, undefined, {
          numeric: true,
        });
      }

      if (studentSort === "code") {
        return a.student.student_code.localeCompare(
          b.student.student_code,
          undefined,
          { numeric: true }
        );
      }

      return a.student.full_name.localeCompare(b.student.full_name);
    });
  }, [
    enrollments,
    currentStudents,
    classes,
    sections,
    selectedClass,
    selectedSection,
    studentSearch,
    studentSort,
  ]);

  const teachingStaffIds = useMemo(
    () => new Set(assignments.map((assignment) => assignment.staff_id)),
    [assignments]
  );

  const teachers = useMemo(
    () =>
      staff.filter(
        (member) =>
          member.is_active &&
          !member.is_archived &&
          (teachingStaffIds.has(member.id) ||
            /teacher|lecturer|professor/i.test(member.designation))
      ),
    [staff, teachingStaffIds]
  );

  const teacherRows = useMemo(() => {
    const term = teacherSearch.trim().toLowerCase();

    const rows = teachers
      .filter((teacher) => {
        if (!term) return true;

        return [
          teacher.full_name,
          teacher.employee_code,
          teacher.designation,
          teacher.email ?? "",
          teacher.phone ?? "",
        ].some((value) => value.toLowerCase().includes(term));
      })
      .filter((teacher) => {
        if (teacherClassFilter === "all") return true;

        return assignments.some(
          (assignment) =>
            assignment.staff_id === teacher.id &&
            assignment.class_id === teacherClassFilter
        );
      });

    return rows.sort((a, b) => {
      if (teacherSort === "employee") {
        return a.employee_code.localeCompare(b.employee_code);
      }

      return a.full_name.localeCompare(b.full_name);
    });
  }, [
    teachers,
    teacherSearch,
    teacherClassFilter,
    assignments,
    teacherSort,
  ]);

  function openStudentEdit(student: Student) {
    setEditingStudent(student);

    setStudentForm({
      student_code: student.student_code,
      full_name: student.full_name,
      date_of_birth: student.date_of_birth ?? "",
      admission_date: student.admission_date ?? "",
      email: student.email ?? "",
      phone: student.phone ?? "",
      is_active: student.is_active,
    });

    setError("");
    setSuccess("");
  }

  function openStaffEdit(member: Staff) {
    setEditingStaff(member);

    setStaffForm({
      employee_code: member.employee_code,
      full_name: member.full_name,
      designation: member.designation,
      email: member.email ?? "",
      phone: member.phone ?? "",
      is_active: member.is_active,
    });

    setError("");
    setSuccess("");
  }

  async function saveStudent(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!editingStudent || !institutionId) return;

    setSaving(true);
    setError("");
    setSuccess("");

    try {
      const { error: updateError } = await supabase.rpc(
        "update_institution_student",
        {
          p_institution_id: institutionId,
          p_student_id: editingStudent.id,
          p_student_code: studentForm.student_code.trim(),
          p_full_name: studentForm.full_name.trim(),
          p_date_of_birth: studentForm.date_of_birth || null,
          p_admission_date: studentForm.admission_date || null,
          p_email: studentForm.email.trim() || null,
          p_phone: studentForm.phone.trim() || null,
          p_is_active: studentForm.is_active,
        }
      );

      if (updateError) throw updateError;

      setEditingStudent(null);
      setSuccess("Student details updated successfully.");

      await loadDashboard();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to update student."
      );
    } finally {
      setSaving(false);
    }
  }

  async function saveStaff(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!editingStaff || !institutionId) return;

    setSaving(true);
    setError("");
    setSuccess("");

    try {
      const { error: updateError } = await supabase.rpc(
        "update_institution_staff",
        {
          p_institution_id: institutionId,
          p_staff_id: editingStaff.id,
          p_employee_code: staffForm.employee_code.trim(),
          p_full_name: staffForm.full_name.trim(),
          p_designation: staffForm.designation.trim(),
          p_email: staffForm.email.trim() || null,
          p_phone: staffForm.phone.trim() || null,
          p_is_active: staffForm.is_active,
        }
      );

      if (updateError) throw updateError;

      setEditingStaff(null);
      setSuccess("Teacher details updated successfully.");

      await loadDashboard();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to update teacher."
      );
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-50">
        <div className="text-center">
          <Image
            src="/edify-logo.png"
            alt="Edify"
            width={150}
            height={60}
            priority
            className="mx-auto mb-5 h-12 w-auto object-contain"
          />

          <div className="mx-auto h-8 w-8 animate-spin rounded-full border-4 border-blue-100 border-t-blue-700" />

          <p className="mt-4 text-sm font-medium text-slate-500">
            Loading your dashboard...
          </p>
        </div>
      </main>
    );
  }

  if (error && !institutionId) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4">
        <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-lg">
          <Image
            src="/edify-logo.png"
            alt="Edify"
            width={160}
            height={65}
            priority
            className="mx-auto mb-5 h-14 w-auto object-contain"
          />

          <h1 className="mb-3 text-xl font-bold text-slate-800">
            Unable to Open Admin Dashboard
          </h1>

          <p className="mb-6 break-words text-sm text-red-600">{error}</p>

          <div className="flex justify-center gap-3">
            <button
              onClick={loadDashboard}
              className="rounded-xl bg-[#0B4778] px-5 py-3 text-sm font-semibold text-white hover:bg-[#073B70]"
            >
              Try Again
            </button>

            <button
              onClick={handleLogout}
              className="rounded-xl border border-slate-300 px-5 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Sign Out
            </button>
          </div>
        </div>
      </main>
    );
  }

  const stats = [
    {
      label: "Total Students",
      value: totalStudents,
      detail: "Current student records",
      icon: "👨‍🎓",
    },
    {
      label: "Active Students",
      value: activeStudents,
      detail: `${inactiveStudents} inactive students`,
      icon: "✓",
    },
    {
      label: "Students Added",
      value: studentsAddedThisMonth,
      detail: "Registered this month",
      icon: "➕",
    },
    {
      label: "Archived Students",
      value: archivedStudents,
      detail: "Removed from active records",
      icon: "🗄️",
    },
    {
      label: "Teachers",
      value: teachers.length,
      detail: `${activeStaff} active staff members`,
      icon: "👩‍🏫",
    },
    {
      label: "Classes & Sections",
      value: `${classes.length} / ${sections.length}`,
      detail: "Classes and sections",
      icon: "🏫",
    },
  ];

  const adminMenuGroups = [
    {
      label: "Main Menu",
      items: [{ label: "Dashboard", href: "/admin" }],
    },
    {
      label: "Institution Management",
      items: [
        { label: "Student Management", href: "/admin/students" },
        { label: "Student Enrollment", href: "/admin/enrollments" },
        { label: "Classes & Sections", href: "/admin/classes" },
        { label: "Staff Management", href: "/admin/staff" },
        { label: "Teacher Accounts", href: "/admin/teachers" },
        { label: "Parent Accounts", href: "/admin/parent-accounts" },
      ],
    },
    {
      label: "Finance Management",
      items: [
        { label: "Fee Structure", href: "/admin/fee-structure" },
        { label: "Student Fee Management", href: "/admin/fees" },
        { label: "Fee Reports", href: "/admin/fee-reports" },
      ],
    },
    {
      label: "Communication",
      items: [{ label: "Send Notifications", href: "/admin/notifications" }],
    },
    {
      label: "Academic Administration",
      items: [
        { label: "Timetable Management", href: "/admin/timetable" },
        { label: "Academic Year Management", href: "/admin/academic-years" },
        { label: "Subject Management", href: "/admin/subjects" },
        { label: "Examination Management", href: "/admin/examinations" },
        { label: "Results & Report Cards", href: "/admin/results" },
        { label: "Academic Calendar", href: "/admin/calendar" },
      ],
    },
    {
      label: "Reports & Analytics",
      items: [
        { label: "Student Reports", href: "/admin/student-reports" },
        { label: "Staff Reports", href: "/admin/staff-reports" },
        { label: "Financial Reports", href: "/admin/financial-reports" },
        { label: "Attendance Reports", href: "/admin/attendance" },
        { label: "Academic Performance", href: "/admin/academic-performance" },
      ],
    },
    {
      label: "System Settings",
      items: [
        { label: "Institution Profile", href: "/admin/institution-profile" },
        { label: "User & Role Management", href: "/admin/user-roles" },
        { label: "Account Settings", href: "/admin/account-settings" },
      ],
    },
  ];

  return (
    <DashboardLayout
      portalLabel="Institution Administrator"
      userName={adminName}
      schoolName={institutionName}
      groups={adminMenuGroups}
      onSignOut={handleLogout}
      theme="admin"
    >
      <div className="mx-auto max-w-[1640px] space-y-7 p-4 sm:p-6 lg:p-8 xl:p-9">
            {/* PAGE INTRODUCTION */}
            <section className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
              <div className="flex flex-col justify-center">
                <div className="mb-3 flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-[#0B8790]">
                  <span className="h-1.5 w-1.5 rounded-full bg-[#12A994]" />
                  Institution overview
                </div>

                <h1 className="text-[28px] font-semibold tracking-[-0.035em] text-[#173B57] sm:text-[34px]">
                  Good morning, {adminName}
                </h1>

                <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-500">
                  Here&apos;s what&apos;s happening across your institution.
                  Review key activity, manage your people and keep your
                  academic operations on track.
                </p>

                <div className="mt-5 flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-2 rounded-lg border border-[#E2EAF0] bg-white px-3 py-2 text-xs font-semibold text-[#35536A]">
                    <span className="h-2 w-2 rounded-full bg-[#12A994]" />
                    {institutionName}
                  </span>

                  <span className="rounded-lg border border-[#E2EAF0] bg-white px-3 py-2 text-xs font-medium text-slate-500">
                    Academic year: {academicYear}
                  </span>
                </div>
              </div>

              <aside className="rounded-2xl border border-[#E5EBF0] bg-white p-5 shadow-[0_4px_18px_-15px_rgba(25,55,80,0.25)]">
                <div className="flex items-center justify-between">
                  <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-slate-400">
                    Administrator account
                  </p>

                  <span className="rounded-full bg-[#EAF7F3] px-2.5 py-1 text-[10px] font-semibold text-[#16836F]">
                    Active
                  </span>
                </div>

                <div className="mt-5 flex items-center gap-3">
                  <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#EAF2F8] text-lg font-semibold text-[#0B4778]">
                    {adminName.charAt(0).toUpperCase()}
                  </div>

                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-[#173B57]">
                      {adminName}
                    </p>

                    <p className="mt-1 text-xs text-slate-500">
                      Institution administrator
                    </p>
                  </div>
                </div>

                <div className="mt-5 border-t border-slate-100 pt-4">
                  <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-400">
                    Workspace
                  </p>

                  <p className="mt-1 truncate text-sm font-medium text-slate-700">
                    {institutionName}
                  </p>
                </div>
              </aside>
            </section>

            {error && (
              <div className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
                <p>{error}</p>

                <button
                  onClick={() => setError("")}
                  className="font-semibold underline"
                >
                  Dismiss
                </button>
              </div>
            )}

            {success && (
              <div className="flex items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-700">
                <p>{success}</p>

                <button
                  onClick={() => setSuccess("")}
                  className="font-semibold underline"
                >
                  Dismiss
                </button>
              </div>
            )}

            {/* INSTITUTION OVERVIEW */}
            <section>
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-[#0B8790]">
                    Performance snapshot
                  </p>

                  <h2 className="mt-1 text-xl font-semibold tracking-tight text-[#102A43]">
                    Institution overview
                  </h2>

                  <p className="mt-1 text-sm text-slate-500">
                    Key numbers for your institution, all in one place.
                  </p>
                </div>

                <button
                  onClick={loadDashboard}
                  disabled={loading}
                  className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-slate-600 shadow-sm transition hover:border-[#12B7A5] hover:text-[#0B6595] disabled:opacity-50"
                >
                  <span className="text-base">↻</span>
                  Refresh overview
                </button>
              </div>

              <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-6">
                {stats.map((item, index) => (
                  <div
                    key={item.label}
                    className="rounded-2xl border border-[#E5EBF0] bg-white p-5 shadow-[0_3px_14px_-12px_rgba(25,55,80,0.25)] transition duration-200 hover:-translate-y-0.5 hover:border-[#C9DFE3] hover:shadow-md"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="max-w-[130px] text-xs font-semibold leading-5 text-slate-500">
                        {item.label}
                      </p>

                      <div
                        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-base ${
                          index === 0
                            ? "bg-[#EAF4FB] text-[#0B6595]"
                            : index === 1
                              ? "bg-[#E8F7F3] text-[#087F70]"
                              : index === 2
                                ? "bg-[#EAF7F8] text-[#087F83]"
                                : index === 3
                                  ? "bg-[#F1F3F8] text-[#52647A]"
                                  : index === 4
                                    ? "bg-[#EEF0FA] text-[#555F9C]"
                                    : "bg-[#F2F5F8] text-[#496579]"
                        }`}
                      >
                        {item.icon}
                      </div>
                    </div>

                    <p className="mt-5 text-[30px] font-semibold leading-none tracking-tight text-[#102A43]">
                      {item.value}
                    </p>

                    <p className="mt-3 text-[11px] leading-4 text-slate-400">
                      {item.detail}
                    </p>
                  </div>
                ))}
              </div>

              <p className="mt-3 text-[11px] leading-5 text-slate-400">
                Student additions show registrations during this calendar
                month. Archived students are excluded from current student
                totals and remain available in Student History.
              </p>
            </section>

            {/* QUICK ACCESS */}
            <section>
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-[#0B8790]">
                    Shortcuts
                  </p>

                  <h2 className="mt-1 text-xl font-semibold tracking-tight text-[#102A43]">
                    Quick access
                  </h2>

                  <p className="mt-1 text-sm text-slate-500">
                    Jump straight into the areas you manage most.
                  </p>
                </div>

                <span className="text-[11px] font-medium uppercase tracking-[0.12em] text-slate-400">
                  Frequently used modules
                </span>
              </div>

              <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {[
                  {
                    href: "/admin/students",
                    icon: "👨‍🎓",
                    title: "Student management",
                    description: "Student profiles, records and status",
                    color: "bg-[#EAF4FB] text-[#0B6595]",
                    tag: "PEOPLE",
                  },
                  {
                    href: "/admin/teachers",
                    icon: "👩‍🏫",
                    title: "Teacher accounts",
                    description: "Staff access and teacher details",
                    color: "bg-[#EEF0FA] text-[#555F9C]",
                    tag: "PEOPLE",
                  },
                  {
                    href: "/admin/fees",
                    icon: "₹",
                    title: "Fee management",
                    description: "Student fee records and payments",
                    color: "bg-[#E8F7F3] text-[#087F70]",
                    tag: "FINANCE",
                  },
                  {
                    href: "/admin/timetable",
                    icon: "▦",
                    title: "Timetable",
                    description: "Class schedules and planning",
                    color: "bg-[#EAF7F8] text-[#087F83]",
                    tag: "ACADEMICS",
                  },
                  {
                    href: "/admin/attendance",
                    icon: "✓",
                    title: "Attendance reports",
                    description: "Review attendance activity",
                    color: "bg-[#F1F3F8] text-[#52647A]",
                    tag: "REPORTS",
                  },
                  {
                    href: "/admin/classes",
                    icon: "▤",
                    title: "Classes & sections",
                    description: "Organise classes and sections",
                    color: "bg-[#F2F5F8] text-[#496579]",
                    tag: "ACADEMICS",
                  },
                ].map((item) => (
                  <Link
                    key={item.title}
                    href={item.href}
                    className="group flex min-h-[112px] items-center gap-4 rounded-2xl border border-[#E5EBF0] bg-white p-4 transition duration-200 hover:-translate-y-0.5 hover:border-[#BFD9DE] hover:shadow-[0_10px_24px_-18px_rgba(25,55,80,0.3)]"
                  >
                    <div
                      className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl text-xl ${item.color}`}
                    >
                      {item.icon}
                    </div>

                    <div className="min-w-0 flex-1">
                      <span className="text-[9px] font-bold tracking-[0.16em] text-slate-400">
                        {item.tag}
                      </span>

                      <p className="mt-1 font-semibold text-[#173B57] transition group-hover:text-[#087F83]">
                        {item.title}
                      </p>

                      <p className="mt-1 text-xs leading-5 text-slate-500">
                        {item.description}
                      </p>
                    </div>

                    <span className="text-lg text-slate-300 transition group-hover:translate-x-1 group-hover:text-[#087F83]">
                      →
                    </span>
                  </Link>
                ))}
              </div>
            </section>

            {/* STUDENT DIRECTORY */}
            <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
              <div className="border-b border-slate-100 p-5 md:p-6">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-bold text-slate-900">
                      Class-wise Student Directory
                    </h2>

                    <p className="mt-1 text-sm text-slate-500">
                      Find, sort and edit students by class and section.
                    </p>
                  </div>

                  <Link
                    href="/admin/students"
                    className="rounded-xl bg-[#0B4778] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#073B70]"
                  >
                    Manage Students →
                  </Link>
                </div>

                <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                  <select
                    value={selectedClass}
                    onChange={(event) => {
                      setSelectedClass(event.target.value);
                      setSelectedSection("all");
                    }}
                    className="w-full rounded-xl border border-[#E1E8EE] bg-white px-3 py-3 text-sm outline-none transition focus:border-[#0B8790] focus:ring-2 focus:ring-[#12B7A5]/15"
                  >
                    <option value="all">All Classes</option>

                    {classes.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.name}
                      </option>
                    ))}
                  </select>

                  <select
                    value={selectedSection}
                    onChange={(event) =>
                      setSelectedSection(event.target.value)
                    }
                    className="w-full rounded-xl border border-[#E1E8EE] bg-white px-3 py-3 text-sm outline-none transition focus:border-[#0B8790] focus:ring-2 focus:ring-[#12B7A5]/15"
                  >
                    <option value="all">All Sections</option>

                    {visibleSections.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.name}
                      </option>
                    ))}
                  </select>

                  <input
                    type="search"
                    value={studentSearch}
                    onChange={(event) => setStudentSearch(event.target.value)}
                    placeholder="Search student..."
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-3 text-sm outline-none transition placeholder:text-slate-400 focus:border-[#0B8790] focus:bg-white focus:ring-2 focus:ring-[#12B7A5]/15"
                  />

                  <select
                    value={studentSort}
                    onChange={(event) => setStudentSort(event.target.value)}
                    className="w-full rounded-xl border border-[#E1E8EE] bg-white px-3 py-3 text-sm outline-none transition focus:border-[#0B8790] focus:ring-2 focus:ring-[#12B7A5]/15"
                  >
                    <option value="name">Sort: Student Name</option>
                    <option value="roll">Sort: Roll Number</option>
                    <option value="code">Sort: Admission Number</option>
                  </select>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-4 md:px-6">
                <p className="text-sm font-semibold text-slate-600">
                  {studentRows.length} enrolled student(s) found
                </p>

                <button
                  onClick={() => {
                    setSelectedClass("all");
                    setSelectedSection("all");
                    setStudentSearch("");
                    setStudentSort("name");
                  }}
                  className="text-sm font-semibold text-[#0B6595] hover:underline"
                >
                  Clear filters
                </button>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full min-w-[850px] text-left text-sm">
                  <thead className="bg-[#F7F9FB] text-[10px] uppercase tracking-[0.12em] text-slate-500">
                    <tr>
                      <th className="px-5 py-4 font-semibold">Roll Number</th>
                      <th className="px-5 py-4 font-semibold">
                        Admission Number
                      </th>
                      <th className="px-5 py-4 font-semibold">Student Name</th>
                      <th className="px-5 py-4 font-semibold">Class</th>
                      <th className="px-5 py-4 font-semibold">Section</th>
                      <th className="px-5 py-4 font-semibold">Status</th>
                      <th className="px-5 py-4 font-semibold">Action</th>
                    </tr>
                  </thead>

                  <tbody className="divide-y divide-[#EEF1F4]">
                    {studentRows.map((row) => (
                      <tr
                        key={row.student.id}
                        className="transition-colors hover:bg-[#F5FAFB]"
                      >
                        <td className="px-5 py-4 text-slate-600">
                          {row.rollNumber || "—"}
                        </td>

                        <td className="px-5 py-4 font-medium text-slate-700">
                          {row.student.student_code}
                        </td>

                        <td className="px-5 py-4 font-semibold text-slate-900">
                          {row.student.full_name}
                        </td>

                        <td className="px-5 py-4 text-slate-600">
                          {row.className}
                        </td>

                        <td className="px-5 py-4 text-slate-600">
                          {row.sectionName}
                        </td>

                        <td className="px-5 py-4">
                          <span
                            className={`inline-flex rounded-full px-3 py-1 text-xs font-semibold ${
                              row.student.is_active
                                ? "bg-[#E8F7F3] text-[#087F70]"
                                : "bg-red-50 text-red-700"
                            }`}
                          >
                            {row.student.is_active ? "Active" : "Inactive"}
                          </span>
                        </td>

                        <td className="px-5 py-4">
                          <button
                            onClick={() => openStudentEdit(row.student)}
                            className="font-semibold text-[#0B6595] hover:text-[#073B70] hover:underline"
                          >
                            Edit
                          </button>
                        </td>
                      </tr>
                    ))}

                    {studentRows.length === 0 && (
                      <tr>
                        <td
                          colSpan={7}
                          className="px-5 py-14 text-center text-slate-500"
                        >
                          <div className="text-3xl">👨‍🎓</div>

                          <p className="mt-3 font-semibold text-slate-700">
                            No enrolled students found
                          </p>

                          <p className="mt-1 text-xs">
                            Try changing your filters or search term.
                          </p>
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </section>

            {/* TEACHER DIRECTORY */}
            <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
              <div className="border-b border-slate-100 p-5 md:p-6">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-bold text-slate-900">
                      Teacher Directory
                    </h2>

                    <p className="mt-1 text-sm text-slate-500">
                      Find teachers by name, employee code or assigned class.
                    </p>
                  </div>

                  <Link
                    href="/admin/staff"
                    className="rounded-xl bg-[#0B4778] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#073B70]"
                  >
                    Manage Staff →
                  </Link>
                </div>

                <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                  <input
                    type="search"
                    value={teacherSearch}
                    onChange={(event) => setTeacherSearch(event.target.value)}
                    placeholder="Search teacher or employee ID..."
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-3 text-sm outline-none transition placeholder:text-slate-400 focus:border-[#0B8790] focus:bg-white focus:ring-2 focus:ring-[#12B7A5]/15"
                  />

                  <select
                    value={teacherClassFilter}
                    onChange={(event) =>
                      setTeacherClassFilter(event.target.value)
                    }
                    className="w-full rounded-xl border border-[#E1E8EE] bg-white px-3 py-3 text-sm outline-none transition focus:border-[#0B8790] focus:ring-2 focus:ring-[#12B7A5]/15"
                  >
                    <option value="all">All Assigned Classes</option>

                    {classes.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.name}
                      </option>
                    ))}
                  </select>

                  <select
                    value={teacherSort}
                    onChange={(event) => setTeacherSort(event.target.value)}
                    className="w-full rounded-xl border border-[#E1E8EE] bg-white px-3 py-3 text-sm outline-none transition focus:border-[#0B8790] focus:ring-2 focus:ring-[#12B7A5]/15"
                  >
                    <option value="name">Sort: Teacher Name</option>
                    <option value="employee">Sort: Employee ID</option>
                  </select>
                </div>
              </div>

              <div className="flex items-center justify-between gap-3 px-5 py-4 md:px-6">
                <p className="text-sm font-semibold text-slate-600">
                  {teacherRows.length} teacher(s) found
                </p>

                <button
                  onClick={() => {
                    setTeacherSearch("");
                    setTeacherClassFilter("all");
                    setTeacherSort("name");
                  }}
                  className="text-sm font-semibold text-[#0B6595] hover:underline"
                >
                  Clear filters
                </button>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full min-w-[750px] text-left text-sm">
                  <thead className="bg-[#F7F9FB] text-[10px] uppercase tracking-[0.12em] text-slate-500">
                    <tr>
                      <th className="px-5 py-4 font-semibold">Employee ID</th>
                      <th className="px-5 py-4 font-semibold">Teacher Name</th>
                      <th className="px-5 py-4 font-semibold">Designation</th>
                      <th className="px-5 py-4 font-semibold">
                        Assigned Classes
                      </th>
                      <th className="px-5 py-4 font-semibold">Status</th>
                      <th className="px-5 py-4 font-semibold">Action</th>
                    </tr>
                  </thead>

                  <tbody className="divide-y divide-[#EEF1F4]">
                    {teacherRows.map((teacher) => {
                      const teacherAssignments = assignments.filter(
                        (assignment) => assignment.staff_id === teacher.id
                      );

                      const assignedClassNames = Array.from(
                        new Set(
                          teacherAssignments.map(
                            (assignment) =>
                              classes.find(
                                (item) => item.id === assignment.class_id
                              )?.name ?? "Unknown"
                          )
                        )
                      );

                      return (
                        <tr
                          key={teacher.id}
                          className="transition-colors hover:bg-[#F5FAFB]"
                        >
                          <td className="px-5 py-4 font-medium text-slate-600">
                            {teacher.employee_code}
                          </td>

                          <td className="px-5 py-4 font-semibold text-slate-900">
                            {teacher.full_name}
                          </td>

                          <td className="px-5 py-4 text-slate-600">
                            {teacher.designation}
                          </td>

                          <td className="px-5 py-4 text-slate-600">
                            {assignedClassNames.length
                              ? assignedClassNames.join(", ")
                              : "Not assigned"}
                          </td>

                          <td className="px-5 py-4">
                            <span className="inline-flex rounded-full bg-[#E8F7F3] px-3 py-1 text-xs font-semibold text-[#087F70]">
                              Active
                            </span>
                          </td>

                          <td className="px-5 py-4">
                            <button
                              onClick={() => openStaffEdit(teacher)}
                              className="font-semibold text-[#0B6595] hover:text-[#073B70] hover:underline"
                            >
                              Edit
                            </button>
                          </td>
                        </tr>
                      );
                    })}

                    {teacherRows.length === 0 && (
                      <tr>
                        <td
                          colSpan={6}
                          className="px-5 py-14 text-center text-slate-500"
                        >
                          <div className="text-3xl">👩‍🏫</div>

                          <p className="mt-3 font-semibold text-slate-700">
                            No matching active teachers found
                          </p>

                          <p className="mt-1 text-xs">
                            Withdrawn and archived teachers are not displayed
                            here.
                          </p>
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </section>

            <footer className="border-t border-slate-200 py-5 text-center">
              <p className="text-xs text-slate-400">
                Edify Institution Management System
              </p>
            </footer>
      </div>

      {/* EDIT STUDENT MODAL */}
      {editingStudent && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-[#102A43]/45 p-4 backdrop-blur-[3px]">
          <div className="my-8 w-full max-w-2xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-[0_24px_80px_-28px_rgba(15,42,67,0.45)]">
            <div className="flex items-center justify-between border-b border-slate-100 px-6 py-5">
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  Edit Student
                </h2>

                <p className="mt-1 text-xs text-slate-500">
                  Update the student&apos;s personal and admission details.
                </p>
              </div>

              <button
                onClick={() => setEditingStudent(null)}
                aria-label="Close"
                className="flex h-9 w-9 items-center justify-center rounded-full bg-slate-100 text-xl text-slate-500 transition hover:bg-red-50 hover:text-red-600"
              >
                ×
              </button>
            </div>

            <form onSubmit={saveStudent} className="space-y-5 p-6">
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="text-sm font-semibold text-slate-700">
                  Admission Number

                  <input
                    required
                    value={studentForm.student_code}
                    onChange={(event) =>
                      setStudentForm({
                        ...studentForm,
                        student_code: event.target.value,
                      })
                    }
                    className="mt-2 w-full rounded-xl border border-[#E1E8EE] bg-white px-3 py-3 text-sm font-normal outline-none focus:border-[#0B8790] focus:ring-2 focus:ring-[#12B7A5]/15"
                  />
                </label>

                <label className="text-sm font-semibold text-slate-700">
                  Full Name

                  <input
                    required
                    value={studentForm.full_name}
                    onChange={(event) =>
                      setStudentForm({
                        ...studentForm,
                        full_name: event.target.value,
                      })
                    }
                    className="mt-2 w-full rounded-xl border border-[#E1E8EE] bg-white px-3 py-3 text-sm font-normal outline-none focus:border-[#0B8790] focus:ring-2 focus:ring-[#12B7A5]/15"
                  />
                </label>

                <label className="text-sm font-semibold text-slate-700">
                  Date of Birth

                  <input
                    type="date"
                    value={studentForm.date_of_birth}
                    onChange={(event) =>
                      setStudentForm({
                        ...studentForm,
                        date_of_birth: event.target.value,
                      })
                    }
                    className="mt-2 w-full rounded-xl border border-[#E1E8EE] bg-white px-3 py-3 text-sm font-normal outline-none focus:border-[#0B8790] focus:ring-2 focus:ring-[#12B7A5]/15"
                  />
                </label>

                <label className="text-sm font-semibold text-slate-700">
                  Admission Date

                  <input
                    type="date"
                    value={studentForm.admission_date}
                    onChange={(event) =>
                      setStudentForm({
                        ...studentForm,
                        admission_date: event.target.value,
                      })
                    }
                    className="mt-2 w-full rounded-xl border border-[#E1E8EE] bg-white px-3 py-3 text-sm font-normal outline-none focus:border-[#0B8790] focus:ring-2 focus:ring-[#12B7A5]/15"
                  />
                </label>

                <label className="text-sm font-semibold text-slate-700">
                  Email

                  <input
                    type="email"
                    value={studentForm.email}
                    onChange={(event) =>
                      setStudentForm({
                        ...studentForm,
                        email: event.target.value,
                      })
                    }
                    className="mt-2 w-full rounded-xl border border-[#E1E8EE] bg-white px-3 py-3 text-sm font-normal outline-none focus:border-[#0B8790] focus:ring-2 focus:ring-[#12B7A5]/15"
                  />
                </label>

                <label className="text-sm font-semibold text-slate-700">
                  Phone

                  <input
                    value={studentForm.phone}
                    onChange={(event) =>
                      setStudentForm({
                        ...studentForm,
                        phone: event.target.value,
                      })
                    }
                    className="mt-2 w-full rounded-xl border border-[#E1E8EE] bg-white px-3 py-3 text-sm font-normal outline-none focus:border-[#0B8790] focus:ring-2 focus:ring-[#12B7A5]/15"
                  />
                </label>
              </div>

              <label className="flex items-center gap-3 rounded-xl bg-slate-50 p-4 text-sm font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={studentForm.is_active}
                  onChange={(event) =>
                    setStudentForm({
                      ...studentForm,
                      is_active: event.target.checked,
                    })
                  }
                  className="h-4 w-4 rounded border-slate-300 text-[#0B6595] focus:ring-blue-500"
                />

                Student is active
              </label>

              <div className="flex flex-wrap justify-end gap-3 border-t border-slate-100 pt-5">
                <button
                  type="button"
                  onClick={() => setEditingStudent(null)}
                  className="rounded-xl border border-slate-200 px-5 py-3 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-xl bg-[#0B4778] px-5 py-3 text-sm font-semibold text-white transition hover:bg-[#073B70] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {saving ? "Saving..." : "Update Student"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* EDIT TEACHER MODAL */}
      {editingStaff && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-[#102A43]/45 p-4 backdrop-blur-[3px]">
          <div className="my-8 w-full max-w-xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-[0_24px_80px_-28px_rgba(15,42,67,0.45)]">
            <div className="flex items-center justify-between border-b border-slate-100 px-6 py-5">
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  Edit Teacher
                </h2>

                <p className="mt-1 text-xs text-slate-500">
                  Update the teacher&apos;s staff details.
                </p>
              </div>

              <button
                onClick={() => setEditingStaff(null)}
                aria-label="Close"
                className="flex h-9 w-9 items-center justify-center rounded-full bg-slate-100 text-xl text-slate-500 transition hover:bg-red-50 hover:text-red-600"
              >
                ×
              </button>
            </div>

            <form onSubmit={saveStaff} className="space-y-4 p-6">
              <label className="block text-sm font-semibold text-slate-700">
                Employee Code

                <input
                  required
                  value={staffForm.employee_code}
                  onChange={(event) =>
                    setStaffForm({
                      ...staffForm,
                      employee_code: event.target.value,
                    })
                  }
                  className="mt-2 w-full rounded-xl border border-[#E1E8EE] bg-white px-3 py-3 text-sm font-normal outline-none focus:border-[#0B8790] focus:ring-2 focus:ring-[#12B7A5]/15"
                />
              </label>

              <label className="block text-sm font-semibold text-slate-700">
                Full Name

                <input
                  required
                  value={staffForm.full_name}
                  onChange={(event) =>
                    setStaffForm({
                      ...staffForm,
                      full_name: event.target.value,
                    })
                  }
                  className="mt-2 w-full rounded-xl border border-[#E1E8EE] bg-white px-3 py-3 text-sm font-normal outline-none focus:border-[#0B8790] focus:ring-2 focus:ring-[#12B7A5]/15"
                />
              </label>

              <label className="block text-sm font-semibold text-slate-700">
                Designation

                <input
                  required
                  value={staffForm.designation}
                  onChange={(event) =>
                    setStaffForm({
                      ...staffForm,
                      designation: event.target.value,
                    })
                  }
                  className="mt-2 w-full rounded-xl border border-[#E1E8EE] bg-white px-3 py-3 text-sm font-normal outline-none focus:border-[#0B8790] focus:ring-2 focus:ring-[#12B7A5]/15"
                />
              </label>

              <label className="block text-sm font-semibold text-slate-700">
                Email

                <input
                  type="email"
                  value={staffForm.email}
                  onChange={(event) =>
                    setStaffForm({
                      ...staffForm,
                      email: event.target.value,
                    })
                  }
                  className="mt-2 w-full rounded-xl border border-[#E1E8EE] bg-white px-3 py-3 text-sm font-normal outline-none focus:border-[#0B8790] focus:ring-2 focus:ring-[#12B7A5]/15"
                />
              </label>

              <label className="block text-sm font-semibold text-slate-700">
                Phone

                <input
                  value={staffForm.phone}
                  onChange={(event) =>
                    setStaffForm({
                      ...staffForm,
                      phone: event.target.value,
                    })
                  }
                  className="mt-2 w-full rounded-xl border border-[#E1E8EE] bg-white px-3 py-3 text-sm font-normal outline-none focus:border-[#0B8790] focus:ring-2 focus:ring-[#12B7A5]/15"
                />
              </label>

              <label className="flex items-center gap-3 rounded-xl bg-slate-50 p-4 text-sm font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={staffForm.is_active}
                  onChange={(event) =>
                    setStaffForm({
                      ...staffForm,
                      is_active: event.target.checked,
                    })
                  }
                  className="h-4 w-4 rounded border-slate-300 text-[#0B6595] focus:ring-blue-500"
                />

                Teacher is active
              </label>

              <div className="flex flex-wrap justify-end gap-3 border-t border-slate-100 pt-5">
                <button
                  type="button"
                  onClick={() => setEditingStaff(null)}
                  className="rounded-xl border border-slate-200 px-5 py-3 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-xl bg-[#0B4778] px-5 py-3 text-sm font-semibold text-white transition hover:bg-[#073B70] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {saving ? "Saving..." : "Update Teacher"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </DashboardLayout>
  );
}
