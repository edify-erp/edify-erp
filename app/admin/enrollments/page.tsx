
"use client";

import Image from "next/image";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

type Student = {
  id: string;
  full_name: string;
  student_code: string;
  is_active: boolean;
};

type ClassRecord = {
  id: string;
  name: string;
};

type SectionRecord = {
  id: string;
  class_id: string;
  name: string;
};

type AcademicYear = {
  id: string;
  name: string;
  is_current: boolean;
};

type Enrollment = {
  id: string;
  student_id: string;
  class_id: string;
  section_id: string;
  academic_year_id: string;
  roll_number: string;
};

export default function StudentEnrollmentPage() {
  const router = useRouter();

  const [institutionId, setInstitutionId] = useState("");
  const [institutionName, setInstitutionName] = useState("");

  const [students, setStudents] = useState<Student[]>([]);
  const [classes, setClasses] = useState<ClassRecord[]>([]);
  const [sections, setSections] = useState<SectionRecord[]>([]);
  const [years, setYears] = useState<AcademicYear[]>([]);
  const [enrollments, setEnrollments] = useState<Enrollment[]>([]);

  const [studentId, setStudentId] = useState("");
  const [classId, setClassId] = useState("");
  const [sectionId, setSectionId] = useState("");
  const [academicYearId, setAcademicYearId] = useState("");
  const [rollNumber, setRollNumber] = useState("");

  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const loadData = useCallback(async (id: string) => {
    const [
      studentResult,
      classResult,
      sectionResult,
      yearResult,
      enrollmentResult,
    ] = await Promise.all([
      supabase
        .from("students")
        .select("id, full_name, student_code, is_active")
        .eq("institution_id", id)
        .eq("is_active", true)
        .order("full_name"),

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
        .from("academic_years")
        .select("id, name, is_current")
        .eq("institution_id", id)
        .order("start_date", { ascending: false }),

      supabase
        .from("enrollments")
        .select(
          "id, student_id, class_id, section_id, academic_year_id, roll_number"
        )
        .eq("institution_id", id)
        .order("roll_number"),
    ]);

    if (studentResult.error) throw studentResult.error;
    if (classResult.error) throw classResult.error;
    if (sectionResult.error) throw sectionResult.error;
    if (yearResult.error) throw yearResult.error;
    if (enrollmentResult.error) throw enrollmentResult.error;

    setStudents(studentResult.data ?? []);
    setClasses(classResult.data ?? []);
    setSections(sectionResult.data ?? []);
    setYears(yearResult.data ?? []);
    setEnrollments(enrollmentResult.data ?? []);

    const currentYear = (yearResult.data ?? []).find(
      (year) => year.is_current
    );

    if (currentYear) {
      setAcademicYearId(currentYear.id);
    } else if (yearResult.data?.length) {
      setAcademicYearId(yearResult.data[0].id);
    }
  }, []);

  useEffect(() => {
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

        const { data: memberships, error: membershipError } =
          await supabase
            .from("institution_memberships")
            .select("institution_id")
            .eq("user_id", user.id)
            .eq("role", "institution_admin");

        if (membershipError) throw membershipError;

        if (!memberships || memberships.length !== 1) {
          throw new Error(
            "Administrator access for exactly one institution is required."
          );
        }

        const id = memberships[0].institution_id;

        const { data: institution, error: institutionError } =
          await supabase
            .from("institutions")
            .select("name")
            .eq("id", id)
            .single();

        if (institutionError) throw institutionError;

        setInstitutionId(id);
        setInstitutionName(institution.name);

        await loadData(id);
      } catch (err) {
        setError(
          err instanceof Error ? err.message : "Unable to load enrollment data."
        );
      } finally {
        setLoading(false);
      }
    }

    initialize();
  }, [router, loadData]);

  const availableSections = sections.filter(
    (section) => section.class_id === classId
  );

  async function handleEnrollment(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();

    setError("");
    setSuccess("");

    if (!studentId || !classId || !sectionId || !academicYearId || !rollNumber.trim()) {
      setError("Please complete all enrollment fields.");
      return;
    }

    setSaving(true);

    try {
      const { error: enrollmentError } = await supabase.rpc(
        "create_student_enrollment",
        {
          p_institution_id: institutionId,
          p_student_id: studentId,
          p_class_id: classId,
          p_section_id: sectionId,
          p_academic_year_id: academicYearId,
          p_roll_number: rollNumber.trim(),
        }
      );

      if (enrollmentError) throw enrollmentError;

      setSuccess("Student enrolled successfully!");

      setStudentId("");
      setClassId("");
      setSectionId("");
      setRollNumber("");

      await loadData(institutionId);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to enroll student."
      );
    } finally {
      setSaving(false);
    }
  }

  function studentName(id: string) {
    const student = students.find((item) => item.id === id);
    return student
      ? `${student.full_name} (${student.student_code})`
      : "Student record";
  }

  function className(id: string) {
    return classes.find((item) => item.id === id)?.name ?? "Class";
  }

  function sectionName(id: string) {
    return sections.find((item) => item.id === id)?.name ?? "Section";
  }

  function yearName(id: string) {
    return years.find((item) => item.id === id)?.name ?? "Academic Year";
  }

  const filteredEnrollments = enrollments.filter((enrollment) => {
    const text = [
      studentName(enrollment.student_id),
      className(enrollment.class_id),
      sectionName(enrollment.section_id),
      enrollment.roll_number,
      yearName(enrollment.academic_year_id),
    ]
      .join(" ")
      .toLowerCase();

    return text.includes(search.toLowerCase());
  });

  async function handleLogout() {
    await supabase.auth.signOut();
    router.replace("/login");
  }

  if (loading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-100">
        <p className="text-slate-600">Loading enrollment records...</p>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-slate-100">
      <header className="flex items-center justify-between border-b bg-white px-5 py-4">
        <Image
          src="/edify-logo.png"
          alt="Edify"
          width={160}
          height={65}
          priority
          className="h-14 w-auto object-contain"
        />

        <button
          onClick={handleLogout}
          className="rounded-lg bg-red-600 px-5 py-3 text-sm font-semibold text-white"
        >
          Sign Out
        </button>
      </header>

      <div className="mx-auto max-w-7xl space-y-6 p-5 md:p-8">
        <div>
          <a
            href="/admin"
            className="text-sm font-medium text-blue-700 hover:underline"
          >
            ← Back to Dashboard
          </a>

          <h1 className="mt-3 text-2xl font-bold text-slate-800">
            Student Enrollment
          </h1>

          <p className="mt-1 text-sm text-slate-500">
            {institutionName}
          </p>
        </div>

        {error && (
          <div className="rounded-lg bg-red-50 p-4 text-sm text-red-700">
            {error}
          </div>
        )}

        {success && (
          <div className="rounded-lg bg-green-50 p-4 text-sm text-green-700">
            {success}
          </div>
        )}

        <section className="grid gap-4 sm:grid-cols-3">
          <div className="rounded-xl bg-white p-5 shadow-sm">
            <p className="text-sm text-slate-500">Registered Students</p>
            <p className="mt-2 text-3xl font-bold">{students.length}</p>
          </div>

          <div className="rounded-xl bg-white p-5 shadow-sm">
            <p className="text-sm text-slate-500">Total Classes</p>
            <p className="mt-2 text-3xl font-bold">{classes.length}</p>
          </div>

          <div className="rounded-xl bg-white p-5 shadow-sm">
            <p className="text-sm text-slate-500">Total Enrollments</p>
            <p className="mt-2 text-3xl font-bold">{enrollments.length}</p>
          </div>
        </section>

        <section className="rounded-xl bg-white p-6 shadow-sm">
          <h2 className="mb-5 text-lg font-bold text-slate-800">
            Enroll Student
          </h2>

          {students.length === 0 ? (
            <p className="rounded-lg bg-amber-50 p-4 text-sm text-amber-800">
              No active students are available. Register a student before creating an enrollment.
            </p>
          ) : classes.length === 0 || years.length === 0 ? (
            <p className="rounded-lg bg-amber-50 p-4 text-sm text-amber-800">
              Please create at least one class and one academic year before enrolling students.
            </p>
          ) : (
            <form onSubmit={handleEnrollment} className="space-y-5">
              <div className="grid gap-5 md:grid-cols-2">
                <div>
                  <label className="mb-2 block text-sm font-medium text-slate-700">
                    Select Student *
                  </label>

                  <select
                    required
                    value={studentId}
                    onChange={(e) => setStudentId(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-4 py-3"
                  >
                    <option value="">Choose a student</option>
                    {students.map((student) => (
                      <option key={student.id} value={student.id}>
                        {student.full_name} — {student.student_code}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-2 block text-sm font-medium text-slate-700">
                    Academic Year *
                  </label>

                  <select
                    required
                    value={academicYearId}
                    onChange={(e) => setAcademicYearId(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-4 py-3"
                  >
                    <option value="">Choose academic year</option>
                    {years.map((year) => (
                      <option key={year.id} value={year.id}>
                        {year.name}{year.is_current ? " (Current)" : ""}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-2 block text-sm font-medium text-slate-700">
                    Class *
                  </label>

                  <select
                    required
                    value={classId}
                    onChange={(e) => {
                      setClassId(e.target.value);
                      setSectionId("");
                    }}
                    className="w-full rounded-lg border border-slate-300 bg-white px-4 py-3"
                  >
                    <option value="">Choose a class</option>
                    {classes.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-2 block text-sm font-medium text-slate-700">
                    Section *
                  </label>

                  <select
                    required
                    value={sectionId}
                    onChange={(e) => setSectionId(e.target.value)}
                    disabled={!classId}
                    className="w-full rounded-lg border border-slate-300 bg-white px-4 py-3 disabled:bg-slate-100"
                  >
                    <option value="">Choose a section</option>
                    {availableSections.map((section) => (
                      <option key={section.id} value={section.id}>
                        {section.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-2 block text-sm font-medium text-slate-700">
                    Roll Number *
                  </label>

                  <input
                    required
                    value={rollNumber}
                    onChange={(e) => setRollNumber(e.target.value)}
                    placeholder="Example: 001"
                    className="w-full rounded-lg border border-slate-300 px-4 py-3"
                  />
                </div>
              </div>

              <div className="flex flex-wrap gap-3 border-t pt-5">
                <button
                  type="submit"
                  disabled={saving || !sectionId}
                  className="rounded-lg bg-blue-800 px-6 py-3 font-semibold text-white hover:bg-blue-900 disabled:opacity-50"
                >
                  {saving ? "Enrolling..." : "Enroll Student"}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setStudentId("");
                    setClassId("");
                    setSectionId("");
                    setRollNumber("");
                    setError("");
                    setSuccess("");
                  }}
                  className="rounded-lg border border-slate-300 px-6 py-3 text-slate-700"
                >
                  Clear
                </button>
              </div>
            </form>
          )}
        </section>

        <section className="overflow-hidden rounded-xl bg-white shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b p-5">
            <h2 className="font-bold text-slate-800">
              Enrollment Records
            </h2>

            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search student, class or roll number..."
              className="w-full rounded-lg border border-slate-300 px-4 py-3 md:max-w-sm"
            />
          </div>

          {filteredEnrollments.length === 0 ? (
            <p className="p-10 text-center text-sm text-slate-500">
              No enrollment records found.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-slate-600">
                  <tr>
                    <th className="p-4">Roll Number</th>
                    <th className="p-4">Student</th>
                    <th className="p-4">Class</th>
                    <th className="p-4">Section</th>
                    <th className="p-4">Academic Year</th>
                  </tr>
                </thead>

                <tbody className="divide-y">
                  {filteredEnrollments.map((item) => (
                    <tr key={item.id}>
                      <td className="p-4 font-semibold">
                        {item.roll_number}
                      </td>
                      <td className="p-4">
                        {studentName(item.student_id)}
                      </td>
                      <td className="p-4">
                        {className(item.class_id)}
                      </td>
                      <td className="p-4">
                        {sectionName(item.section_id)}
                      </td>
                      <td className="p-4">
                        {yearName(item.academic_year_id)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="border-t p-4 text-sm text-slate-500">
            Showing {filteredEnrollments.length} of {enrollments.length} enrollments
          </div>
        </section>
      </div>
    </main>
  );
}
