
"use client";

import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

type Student = {
  id: string;
  full_name: string;
  student_code: string;
  current_class_id: string | null;
  current_section_id: string | null;
  academic_year_id: string | null;
};

type AcademicYear = {
  id: string;
  name: string;
  is_current: boolean;
};

type Homework = {
  id: string;
  class_id: string;
  section_id: string | null;
  subject_id: string;
  teacher_id: string;
  title: string;
  instructions: string | null;
  assigned_at: string;
  due_at: string | null;
};

type Attachment = {
  id: string;
  homework_id: string;
  file_name: string;
  storage_path: string;
  mime_type: string;
  file_size: number;
};

type Submission = {
  id: string;
  homework_id: string;
  student_id: string;
  submission_text: string | null;
  file_path: string | null;
  submitted_at: string;
  grade: string | null;
  teacher_feedback: string | null;
};

type HomeworkView = Homework & {
  subject_name: string;
  teacher_name: string;
  attachments: Attachment[];
  submission: Submission | null;
};

function formatDate(value: string | null) {
  if (!value) return "Not specified";

  return new Date(value).toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function formatDateTime(value: string) {
  return new Date(value).toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatFileSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function ParentHomeworkPage() {
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [homeworkLoading, setHomeworkLoading] = useState(false);
  const [error, setError] = useState("");

  const [institutionId, setInstitutionId] = useState("");
  const [guardianName, setGuardianName] = useState("");

  const [students, setStudents] = useState<Student[]>([]);
  const [academicYears, setAcademicYears] = useState<AcademicYear[]>([]);

  const [selectedStudentId, setSelectedStudentId] = useState("");
  const [selectedYearId, setSelectedYearId] = useState("");

  const [homeworkItems, setHomeworkItems] = useState<HomeworkView[]>([]);
  const [className, setClassName] = useState("");
  const [sectionName, setSectionName] = useState("");

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [openingAttachment, setOpeningAttachment] = useState("");

  const loadParent = useCallback(async () => {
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
          "Your parent account must have exactly one institution membership."
        );
      }

      const institution = memberships[0].institution_id;
      setInstitutionId(institution);

      const { data: guardian, error: guardianError } = await supabase
        .from("guardians")
        .select("id, full_name")
        .eq("institution_id", institution)
        .eq("user_id", user.id)
        .maybeSingle();

      if (guardianError) throw guardianError;

      if (!guardian) {
        throw new Error("Parent profile was not found.");
      }

      setGuardianName(guardian.full_name || "Parent");

      const { data: links, error: linksError } = await supabase
        .from("student_guardians")
        .select("student_id")
        .eq("institution_id", institution)
        .eq("guardian_id", guardian.id);

      if (linksError) throw linksError;

      const studentIds = [
        ...new Set((links || []).map((item) => item.student_id)),
      ];

      if (studentIds.length === 0) {
        setStudents([]);
        setAcademicYears([]);
        setSelectedStudentId("");
        setSelectedYearId("");
        setHomeworkItems([]);
        return;
      }

      const { data: studentRows, error: studentsError } = await supabase
        .from("students")
        .select(
          "id, full_name, student_code, current_class_id, current_section_id, academic_year_id"
        )
        .eq("institution_id", institution)
        .in("id", studentIds)
        .eq("is_active", true)
        .eq("is_archived", false)
        .order("full_name");

      if (studentsError) throw studentsError;

      const studentList = (studentRows || []) as Student[];
      setStudents(studentList);

      if (studentList.length === 0) {
        setAcademicYears([]);
        setSelectedStudentId("");
        setSelectedYearId("");
        setHomeworkItems([]);
        return;
      }

      const { data: years, error: yearsError } = await supabase
        .from("academic_years")
        .select("id, name, is_current")
        .eq("institution_id", institution)
        .order("start_date", { ascending: false });

      if (yearsError) throw yearsError;

      const yearList = (years || []) as AcademicYear[];
      setAcademicYears(yearList);

      const firstStudent = studentList[0];
      setSelectedStudentId(firstStudent.id);

      const preferredYear =
        yearList.find((year) => year.is_current) ||
        yearList.find((year) => year.id === firstStudent.academic_year_id) ||
        yearList[0];

      setSelectedYearId(preferredYear?.id || "");
    } catch (err) {
      console.error("Parent homework initialization error:", err);
      setError(
        err instanceof Error
          ? err.message
          : "Unable to load your parent account."
      );
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    void loadParent();
  }, [loadParent]);

  const loadHomework = useCallback(async () => {
    if (!institutionId || !selectedStudentId || !selectedYearId) {
      setHomeworkItems([]);
      return;
    }

    setHomeworkLoading(true);
    setError("");

    try {
      const { data: enrollment, error: enrollmentError } = await supabase
        .from("enrollments")
        .select("class_id, section_id, roll_number")
        .eq("institution_id", institutionId)
        .eq("student_id", selectedStudentId)
        .eq("academic_year_id", selectedYearId)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();

      if (enrollmentError) throw enrollmentError;

      const student = students.find((item) => item.id === selectedStudentId);

      const classId =
        enrollment?.class_id ||
        (student?.academic_year_id === selectedYearId
          ? student.current_class_id
          : null);

      const sectionId =
        enrollment?.section_id ??
        (student?.academic_year_id === selectedYearId
          ? student.current_section_id
          : null);

      if (!classId) {
        setClassName("");
        setSectionName("");
        setHomeworkItems([]);
        return;
      }

      const [classResult, sectionResult] = await Promise.all([
        supabase.from("classes").select("name").eq("id", classId).maybeSingle(),
        sectionId
          ? supabase
              .from("sections")
              .select("name")
              .eq("id", sectionId)
              .maybeSingle()
          : Promise.resolve({ data: null, error: null }),
      ]);

      if (classResult.error) throw classResult.error;
      if (sectionResult.error) throw sectionResult.error;

      setClassName(classResult.data?.name || "");
      setSectionName(sectionResult.data?.name || "");

      let homeworkQuery = supabase
        .from("homework")
        .select(
          "id, class_id, section_id, subject_id, teacher_id, title, instructions, assigned_at, due_at"
        )
        .eq("institution_id", institutionId)
        .eq("class_id", classId);

      if (sectionId) {
        homeworkQuery = homeworkQuery.or(
          `section_id.is.null,section_id.eq.${sectionId}`
        );
      } else {
        homeworkQuery = homeworkQuery.is("section_id", null);
      }

      const { data: homeworkRows, error: homeworkError } =
        await homeworkQuery.order("assigned_at", { ascending: false });

      if (homeworkError) throw homeworkError;

      const homework = (homeworkRows || []) as Homework[];

      if (homework.length === 0) {
        setHomeworkItems([]);
        return;
      }

      const homeworkIds = homework.map((item) => item.id);
      const subjectIds = [...new Set(homework.map((item) => item.subject_id))];
      const teacherIds = [...new Set(homework.map((item) => item.teacher_id))];

      const [subjectsResult, teachersResult, attachmentsResult, submissionsResult] =
        await Promise.all([
          supabase
            .from("subjects")
            .select("id, name")
            .eq("institution_id", institutionId)
            .in("id", subjectIds),

          supabase
            .from("staff")
            .select("id, full_name")
            .eq("institution_id", institutionId)
            .in("id", teacherIds),

          supabase
            .from("homework_attachments")
            .select(
              "id, homework_id, file_name, storage_path, mime_type, file_size"
            )
            .eq("institution_id", institutionId)
            .in("homework_id", homeworkIds),

          supabase
            .from("homework_submissions")
            .select(
              "id, homework_id, student_id, submission_text, file_path, submitted_at, grade, teacher_feedback"
            )
            .eq("institution_id", institutionId)
            .eq("student_id", selectedStudentId)
            .in("homework_id", homeworkIds),
        ]);

      if (subjectsResult.error) throw subjectsResult.error;
      if (teachersResult.error) throw teachersResult.error;
      if (attachmentsResult.error) throw attachmentsResult.error;
      if (submissionsResult.error) throw submissionsResult.error;

      const subjectMap = new Map(
        (subjectsResult.data || []).map((item) => [item.id, item.name])
      );

      const teacherMap = new Map(
        (teachersResult.data || []).map((item) => [item.id, item.full_name])
      );

      const attachmentMap = new Map<string, Attachment[]>();

      for (const attachment of (attachmentsResult.data || []) as Attachment[]) {
        const existing = attachmentMap.get(attachment.homework_id) || [];
        existing.push(attachment);
        attachmentMap.set(attachment.homework_id, existing);
      }

      const submissionMap = new Map(
        ((submissionsResult.data || []) as Submission[]).map((item) => [
          item.homework_id,
          item,
        ])
      );

      const result: HomeworkView[] = homework.map((item) => ({
        ...item,
        subject_name: subjectMap.get(item.subject_id) || "Subject",
        teacher_name: teacherMap.get(item.teacher_id) || "Teacher",
        attachments: attachmentMap.get(item.id) || [],
        submission: submissionMap.get(item.id) || null,
      }));

      setHomeworkItems(result);
    } catch (err) {
      console.error("Parent homework loading error:", err);
      setError(
        err instanceof Error
          ? err.message
          : "Unable to load homework."
      );
      setHomeworkItems([]);
    } finally {
      setHomeworkLoading(false);
    }
  }, [institutionId, selectedStudentId, selectedYearId, students]);

  useEffect(() => {
    void loadHomework();
  }, [loadHomework]);

  const openAttachment = async (attachment: Attachment) => {
    setOpeningAttachment(attachment.id);

    try {
      const { data, error: signedUrlError } = await supabase.storage
        .from("homework-attachments")
        .createSignedUrl(attachment.storage_path, 60);

      if (signedUrlError) throw signedUrlError;

      if (!data?.signedUrl) {
        throw new Error("Unable to create an attachment link.");
      }

      window.open(data.signedUrl, "_blank", "noopener,noreferrer");
    } catch (err) {
      console.error("Attachment opening error:", err);
      setError(
        err instanceof Error
          ? err.message
          : "Unable to open this attachment."
      );
    } finally {
      setOpeningAttachment("");
    }
  };

  const getHomeworkStatus = (item: HomeworkView) => {
    if (item.submission) return "SUBMITTED";

    if (item.due_at && new Date(item.due_at).getTime() < Date.now()) {
      return "OVERDUE";
    }

    return "PENDING";
  };

  const filteredHomework = useMemo(() => {
    return homeworkItems.filter((item) => {
      const status = getHomeworkStatus(item);

      const matchesStatus =
        statusFilter === "ALL" || statusFilter === status;

      const searchText =
        `${item.title} ${item.subject_name} ${item.teacher_name} ${item.instructions || ""}`.toLowerCase();

      return matchesStatus && searchText.includes(search.toLowerCase());
    });
  }, [homeworkItems, search, statusFilter]);

  const counts = useMemo(() => {
    return {
      total: homeworkItems.length,
      submitted: homeworkItems.filter(
        (item) => getHomeworkStatus(item) === "SUBMITTED"
      ).length,
      pending: homeworkItems.filter(
        (item) => getHomeworkStatus(item) === "PENDING"
      ).length,
      overdue: homeworkItems.filter(
        (item) => getHomeworkStatus(item) === "OVERDUE"
      ).length,
    };
  }, [homeworkItems]);

  const selectedStudent = students.find(
    (student) => student.id === selectedStudentId
  );

  if (loading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-emerald-50">
        <div className="text-center">
          <div className="mx-auto h-10 w-10 animate-spin rounded-full border-4 border-emerald-200 border-t-emerald-700" />
          <p className="mt-4 text-sm font-medium text-emerald-800">
            Loading parent homework...
          </p>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-[#f4f8f5] text-slate-800">
      <header className="border-b border-emerald-100 bg-white">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-4 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <Image
              src="/edify-logo.png"
              alt="Edify"
              width={150}
              height={52}
              priority
              className="h-10 w-auto object-contain"
            />
            <div className="hidden border-l border-slate-200 pl-3 sm:block">
              <p className="text-sm font-semibold text-slate-800">
                Parent Portal
              </p>
              <p className="text-xs text-slate-500">Homework</p>
            </div>
          </div>

          <div className="text-right">
            <p className="text-sm font-semibold text-slate-800">
              {guardianName}
            </p>
            <p className="text-xs text-slate-500">Parent / Guardian</p>
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
        <Link
          href="/parent"
          className="inline-flex items-center gap-2 rounded-lg border border-emerald-200 bg-white px-4 py-2 text-sm font-semibold text-emerald-800 shadow-sm transition hover:bg-emerald-50"
        >
          <span aria-hidden="true">←</span>
          Back to Dashboard
        </Link>

        <div className="mt-6">
          <p className="text-sm font-semibold uppercase tracking-wider text-emerald-700">
            Learning & Academics
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            Homework
          </h1>
          <p className="mt-2 text-sm text-slate-600">
            View your child&apos;s assigned homework, attachments and teacher
            feedback.
          </p>
        </div>

        {error && (
          <div className="mt-5 flex items-start justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            <p>{error}</p>
            <button
              onClick={() => setError("")}
              className="font-bold"
              aria-label="Dismiss error"
            >
              ×
            </button>
          </div>
        )}

        {students.length === 0 ? (
          <section className="mt-8 rounded-2xl border border-emerald-100 bg-white p-8 text-center shadow-sm">
            <div className="text-4xl">👨‍👩‍👧</div>
            <h2 className="mt-3 text-lg font-bold text-slate-900">
              No linked students found
            </h2>
            <p className="mt-2 text-sm text-slate-500">
              No active students are currently linked to your parent account.
              Please contact your school administrator.
            </p>
          </section>
        ) : (
          <>
            <section className="mt-6 grid gap-4 rounded-2xl border border-emerald-100 bg-white p-4 shadow-sm sm:grid-cols-2">
              <div>
                <label
                  htmlFor="student"
                  className="mb-2 block text-xs font-bold uppercase tracking-wide text-slate-500"
                >
                  Select Child
                </label>
                <select
                  id="student"
                  value={selectedStudentId}
                  onChange={(event) =>
                    setSelectedStudentId(event.target.value)
                  }
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-3 text-sm font-medium outline-none transition focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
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
                  htmlFor="academicYear"
                  className="mb-2 block text-xs font-bold uppercase tracking-wide text-slate-500"
                >
                  Academic Year
                </label>
                <select
                  id="academicYear"
                  value={selectedYearId}
                  onChange={(event) => setSelectedYearId(event.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-3 text-sm font-medium outline-none transition focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
                >
                  {academicYears.map((year) => (
                    <option key={year.id} value={year.id}>
                      {year.name}
                      {year.is_current ? " (Current)" : ""}
                    </option>
                  ))}
                </select>
              </div>
            </section>

            {selectedStudent && (
              <section className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-emerald-800 px-5 py-4 text-white shadow-sm">
                <div>
                  <p className="text-xs font-medium text-emerald-100">
                    Selected Student
                  </p>
                  <p className="mt-1 text-lg font-bold">
                    {selectedStudent.full_name}
                  </p>
                  <p className="mt-1 text-xs text-emerald-100">
                    {selectedStudent.student_code}
                  </p>
                </div>

                <div className="text-left sm:text-right">
                  <p className="text-xs text-emerald-100">Class / Section</p>
                  <p className="mt-1 text-sm font-semibold">
                    {className || "Not enrolled"}
                    {sectionName ? ` - ${sectionName}` : ""}
                  </p>
                </div>
              </section>
            )}

            <section className="mt-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
              {[
                {
                  label: "Total Homework",
                  value: counts.total,
                  color: "text-slate-900",
                },
                {
                  label: "Submitted",
                  value: counts.submitted,
                  color: "text-emerald-700",
                },
                {
                  label: "Pending",
                  value: counts.pending,
                  color: "text-amber-700",
                },
                {
                  label: "Overdue",
                  value: counts.overdue,
                  color: "text-red-700",
                },
              ].map((card) => (
                <div
                  key={card.label}
                  className="rounded-xl border border-slate-100 bg-white p-4 shadow-sm"
                >
                  <p className="text-xs font-medium text-slate-500">
                    {card.label}
                  </p>
                  <p className={`mt-2 text-2xl font-bold ${card.color}`}>
                    {card.value}
                  </p>
                </div>
              ))}
            </section>

            <section className="mt-7">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h2 className="text-lg font-bold text-slate-900">
                    Assigned Homework
                  </h2>
                  <p className="mt-1 text-xs text-slate-500">
                    {filteredHomework.length} homework item(s) found
                  </p>
                </div>

                <button
                  onClick={() => void loadHomework()}
                  disabled={homeworkLoading}
                  className="rounded-lg border border-emerald-200 bg-white px-4 py-2 text-sm font-semibold text-emerald-800 transition hover:bg-emerald-50 disabled:opacity-50"
                >
                  {homeworkLoading ? "Refreshing..." : "↻ Refresh"}
                </button>
              </div>

              <div className="mt-4 grid gap-3 sm:grid-cols-[1fr_190px]">
                <input
                  type="search"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Search homework or subject..."
                  className="w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
                />

                <select
                  value={statusFilter}
                  onChange={(event) => setStatusFilter(event.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-3 text-sm outline-none focus:border-emerald-500"
                >
                  <option value="ALL">All Homework</option>
                  <option value="SUBMITTED">Submitted</option>
                  <option value="PENDING">Pending</option>
                  <option value="OVERDUE">Overdue</option>
                </select>
              </div>

              {homeworkLoading ? (
                <div className="mt-6 rounded-xl border border-slate-100 bg-white p-10 text-center">
                  <div className="mx-auto h-8 w-8 animate-spin rounded-full border-4 border-emerald-100 border-t-emerald-700" />
                  <p className="mt-3 text-sm text-slate-500">
                    Loading homework...
                  </p>
                </div>
              ) : filteredHomework.length === 0 ? (
                <div className="mt-5 rounded-2xl border border-slate-100 bg-white px-5 py-12 text-center shadow-sm">
                  <div className="text-4xl">📚</div>
                  <h3 className="mt-3 font-bold text-slate-900">
                    No homework found
                  </h3>
                  <p className="mt-2 text-sm text-slate-500">
                    There is no homework matching this child, academic year
                    and filter.
                  </p>
                </div>
              ) : (
                <div className="mt-5 space-y-4">
                  {filteredHomework.map((item) => {
                    const status = getHomeworkStatus(item);

                    const statusStyles =
                      status === "SUBMITTED"
                        ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                        : status === "OVERDUE"
                          ? "bg-red-50 text-red-700 border-red-200"
                          : "bg-amber-50 text-amber-700 border-amber-200";

                    return (
                      <article
                        key={item.id}
                        className="overflow-hidden rounded-2xl border border-slate-100 bg-white shadow-sm"
                      >
                        <div className="p-5 sm:p-6">
                          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
                            <div className="min-w-0">
                              <p className="text-xs font-bold uppercase tracking-wide text-emerald-700">
                                {item.subject_name}
                              </p>
                              <h3 className="mt-1 text-lg font-bold text-slate-900">
                                {item.title}
                              </h3>
                              <p className="mt-2 text-xs text-slate-500">
                                Assigned by {item.teacher_name}
                              </p>
                            </div>

                            <span
                              className={`inline-flex w-fit shrink-0 rounded-full border px-3 py-1.5 text-xs font-bold ${statusStyles}`}
                            >
                              {status === "SUBMITTED"
                                ? "Submitted"
                                : status === "OVERDUE"
                                  ? "Overdue"
                                  : "Pending"}
                            </span>
                          </div>

                          {item.instructions && (
                            <div className="mt-5 rounded-xl bg-slate-50 p-4">
                              <p className="text-xs font-bold uppercase tracking-wide text-slate-500">
                                Instructions
                              </p>
                              <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-slate-700">
                                {item.instructions}
                              </p>
                            </div>
                          )}

                          <div className="mt-5 grid gap-3 rounded-xl border border-slate-100 p-4 sm:grid-cols-2">
                            <div>
                              <p className="text-xs text-slate-500">
                                Assigned Date
                              </p>
                              <p className="mt-1 text-sm font-semibold text-slate-800">
                                {formatDate(item.assigned_at)}
                              </p>
                            </div>
                            <div>
                              <p className="text-xs text-slate-500">
                                Due Date
                              </p>
                              <p className="mt-1 text-sm font-semibold text-slate-800">
                                {formatDate(item.due_at)}
                              </p>
                            </div>
                          </div>

                          {item.attachments.length > 0 && (
                            <div className="mt-5">
                              <p className="text-xs font-bold uppercase tracking-wide text-slate-500">
                                Teacher Attachments
                              </p>

                              <div className="mt-2 space-y-2">
                                {item.attachments.map((attachment) => (
                                  <div
                                    key={attachment.id}
                                    className="flex flex-col justify-between gap-2 rounded-xl border border-slate-200 px-3 py-3 sm:flex-row sm:items-center"
                                  >
                                    <div className="flex min-w-0 items-center gap-3">
                                      <span className="text-xl">📎</span>
                                      <div className="min-w-0">
                                        <p className="break-all text-sm font-semibold text-slate-800">
                                          {attachment.file_name}
                                        </p>
                                        <p className="text-xs text-slate-500">
                                          {formatFileSize(
                                            Number(attachment.file_size)
                                          )}
                                        </p>
                                      </div>
                                    </div>

                                    <button
                                      onClick={() =>
                                        void openAttachment(attachment)
                                      }
                                      disabled={
                                        openingAttachment === attachment.id
                                      }
                                      className="shrink-0 rounded-lg bg-emerald-700 px-3 py-2 text-xs font-semibold text-white transition hover:bg-emerald-800 disabled:opacity-50"
                                    >
                                      {openingAttachment === attachment.id
                                        ? "Opening..."
                                        : "View Attachment"}
                                    </button>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}

                          <div className="mt-5 border-t border-slate-100 pt-5">
                            <p className="text-xs font-bold uppercase tracking-wide text-slate-500">
                              Submission Details
                            </p>

                            {item.submission ? (
                              <div className="mt-3 rounded-xl border border-emerald-100 bg-emerald-50/60 p-4">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <p className="text-sm font-bold text-emerald-800">
                                    Submission received
                                  </p>
                                  <p className="text-xs text-slate-600">
                                    {formatDateTime(
                                      item.submission.submitted_at
                                    )}
                                  </p>
                                </div>

                                {item.submission.submission_text && (
                                  <div className="mt-3">
                                    <p className="text-xs font-semibold text-slate-500">
                                      Submitted Text
                                    </p>
                                    <p className="mt-1 whitespace-pre-wrap text-sm text-slate-700">
                                      {item.submission.submission_text}
                                    </p>
                                  </div>
                                )}

                                {item.submission.file_path && (
                                  <p className="mt-3 break-all text-xs text-slate-600">
                                    A submission file is recorded.
                                  </p>
                                )}

                                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                                  <div>
                                    <p className="text-xs text-slate-500">
                                      Grade
                                    </p>
                                    <p className="mt-1 text-sm font-bold text-slate-800">
                                      {item.submission.grade || "Not graded yet"}
                                    </p>
                                  </div>
                                  <div>
                                    <p className="text-xs text-slate-500">
                                      Teacher Feedback
                                    </p>
                                    <p className="mt-1 whitespace-pre-wrap text-sm text-slate-700">
                                      {item.submission.teacher_feedback ||
                                        "No feedback yet"}
                                    </p>
                                  </div>
                                </div>
                              </div>
                            ) : (
                              <div className="mt-3 rounded-xl border border-amber-100 bg-amber-50/60 p-4">
                                <p className="text-sm font-semibold text-amber-800">
                                  No submission recorded
                                </p>
                                <p className="mt-1 text-xs text-amber-700">
                                  Submission information has not been recorded
                                  for this homework.
                                </p>
                              </div>
                            )}
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>
          </>
        )}

        <footer className="mt-10 border-t border-slate-200 py-5 text-center text-xs text-slate-400">
          Edify Parent Portal
        </footer>
      </div>
    </main>
  );
}
