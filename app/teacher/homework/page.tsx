"use client";

import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

const BUCKET = "homework-attachments";
const MAX_FILE_SIZE = 15 * 1024 * 1024;

const ALLOWED_TYPES = [
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "text/plain",
];

type Assignment = {
  assignment_id: string;
  institution_id: string;
  academic_year_id: string;
  class_id: string;
  section_id: string | null;
  subject_id: string;
  staff_id: string;
  class_name: string;
  section_name: string;
  subject_name: string;
};

type Section = {
  id: string;
  name: string;
  class_id: string;
};

type HomeworkAttachment = {
  id: string;
  institution_id: string;
  homework_id: string;
  file_name: string;
  storage_path: string;
  mime_type: string;
  file_size: number;
  created_at: string;
};

type Homework = {
  id: string;
  institution_id: string;
  class_id: string;
  section_id: string | null;
  subject_id: string;
  teacher_id: string;
  title: string;
  instructions: string | null;
  assigned_at: string;
  due_at: string | null;
  created_at: string;
  attachments: HomeworkAttachment[];
  class_name: string;
  section_name: string;
  subject_name: string;
};

type HomeworkForm = {
  assignment_id: string;
  section_id: string;
  title: string;
  instructions: string;
  assigned_at: string;
  due_at: string;
};

function localDateTime(value?: string | null) {
  if (!value) return "";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "";

  const offset = date.getTimezoneOffset() * 60000;

  return new Date(date.getTime() - offset)
    .toISOString()
    .slice(0, 16);
}

function formatDate(value?: string | null) {
  if (!value) return "Not set";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "Not set";

  return date.toLocaleString("en-IN", {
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

function safeFileName(name: string) {
  return name
    .replace(/[^a-zA-Z0-9._-]/g, "_")
    .slice(-120);
}

export default function TeacherHomeworkPage() {
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const [teacherName, setTeacherName] = useState("");
  const [institutionId, setInstitutionId] = useState("");
  const [teacherId, setTeacherId] = useState("");

  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [sections, setSections] = useState<Section[]>([]);
  const [homeworks, setHomeworks] = useState<Homework[]>([]);

  const [search, setSearch] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [uploadingText, setUploadingText] = useState("");

  const [form, setForm] = useState<HomeworkForm>({
    assignment_id: "",
    section_id: "",
    title: "",
    instructions: "",
    assigned_at: "",
    due_at: "",
  });

  const selectedAssignment = useMemo(
    () => assignments.find((item) => item.assignment_id === form.assignment_id),
    [assignments, form.assignment_id]
  );

  const availableSections = useMemo(() => {
    if (!selectedAssignment) return [];

    return sections.filter(
      (section) => section.class_id === selectedAssignment.class_id
    );
  }, [sections, selectedAssignment]);

  const filteredHomeworks = useMemo(() => {
    const query = search.trim().toLowerCase();

    if (!query) return homeworks;

    return homeworks.filter((item) =>
      [
        item.title,
        item.instructions || "",
        item.class_name,
        item.section_name,
        item.subject_name,
      ]
        .join(" ")
        .toLowerCase()
        .includes(query)
    );
  }, [homeworks, search]);

  const loadData = useCallback(async () => {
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
        .select("full_name,must_change_password")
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
        .eq("role", "teacher")
        .maybeSingle();

      if (membershipError) throw membershipError;

      if (!membership?.institution_id) {
        throw new Error("Teacher institution membership was not found.");
      }

      const institution = membership.institution_id;

      const { data: staff, error: staffError } = await supabase
        .from("staff")
        .select("id,full_name,is_active")
        .eq("institution_id", institution)
        .eq("user_id", user.id)
        .eq("is_active", true)
        .maybeSingle();

      if (staffError) throw staffError;

      if (!staff) {
        throw new Error(
          "Your active teacher profile could not be found. Please contact your administrator."
        );
      }

      setInstitutionId(institution);
      setTeacherId(staff.id);
      setTeacherName(staff.full_name || profile?.full_name || "Teacher");

      const { data: years, error: yearsError } = await supabase
        .from("academic_years")
        .select("id,is_current")
        .eq("institution_id", institution);

      if (yearsError) throw yearsError;

      const currentYear = (years || []).find((year) => year.is_current);

      let assignmentQuery = supabase
        .from("teacher_assignments")
        .select(
          "assignment_id,institution_id,academic_year_id,class_id,section_id,subject_id,staff_id"
        )
        .eq("institution_id", institution)
        .eq("staff_id", staff.id);

      if (currentYear) {
        assignmentQuery = assignmentQuery.eq(
          "academic_year_id",
          currentYear.id
        );
      }

      const { data: assignmentRows, error: assignmentError } =
        await assignmentQuery;

      if (assignmentError) throw assignmentError;

      const rawAssignments = assignmentRows || [];

      const classIds = [
        ...new Set(rawAssignments.map((item) => item.class_id)),
      ];

      const sectionIds = [
        ...new Set(
          rawAssignments
            .map((item) => item.section_id)
            .filter((id): id is string => Boolean(id))
        ),
      ];

      const subjectIds = [
        ...new Set(rawAssignments.map((item) => item.subject_id)),
      ];

      const [classesResult, sectionsResult, subjectsResult] =
        await Promise.all([
          classIds.length
            ? supabase
                .from("classes")
                .select("id,name")
                .eq("institution_id", institution)
                .in("id", classIds)
            : Promise.resolve({ data: [], error: null }),

          supabase
            .from("sections")
            .select("id,name,class_id")
            .eq("institution_id", institution),

          subjectIds.length
            ? supabase
                .from("subjects")
                .select("id,name")
                .eq("institution_id", institution)
                .in("id", subjectIds)
            : Promise.resolve({ data: [], error: null }),
        ]);

      if (classesResult.error) throw classesResult.error;
      if (sectionsResult.error) throw sectionsResult.error;
      if (subjectsResult.error) throw subjectsResult.error;

      const classMap = new Map(
        (classesResult.data || []).map((item) => [item.id, item.name])
      );

      const subjectMap = new Map(
        (subjectsResult.data || []).map((item) => [item.id, item.name])
      );

      const sectionRows = (sectionsResult.data || []) as Section[];

      setSections(sectionRows);

      const mappedAssignments: Assignment[] = rawAssignments.map((item) => ({
        assignment_id: item.assignment_id,
        institution_id: item.institution_id,
        academic_year_id: item.academic_year_id,
        class_id: item.class_id,
        section_id: item.section_id,
        subject_id: item.subject_id,
        staff_id: item.staff_id,
        class_name: classMap.get(item.class_id) || "Class",
        section_name: item.section_id
          ? sectionRows.find((s) => s.id === item.section_id)?.name || "Section"
          : "All Sections",
        subject_name: subjectMap.get(item.subject_id) || "Subject",
      }));

      setAssignments(mappedAssignments);

      const { data: homeworkRows, error: homeworkError } = await supabase
        .from("homework")
        .select(
          "id,institution_id,class_id,section_id,subject_id,teacher_id,title,instructions,assigned_at,due_at,created_at"
        )
        .eq("institution_id", institution)
        .eq("teacher_id", staff.id)
        .order("created_at", { ascending: false });

      if (homeworkError) throw homeworkError;

      const homeworkIds = (homeworkRows || []).map((item) => item.id);

      let attachmentRows: HomeworkAttachment[] = [];

      if (homeworkIds.length > 0) {
        const { data: attachments, error: attachmentError } = await supabase
          .from("homework_attachments")
          .select(
            "id,institution_id,homework_id,file_name,storage_path,mime_type,file_size,created_at"
          )
          .eq("institution_id", institution)
          .in("homework_id", homeworkIds)
          .order("created_at", { ascending: true });

        if (attachmentError) throw attachmentError;

        attachmentRows = (attachments || []) as HomeworkAttachment[];
      }

      const mappedHomeworks: Homework[] = (homeworkRows || []).map((item) => {
        const assignment = mappedAssignments.find(
          (a) =>
            a.class_id === item.class_id &&
            a.subject_id === item.subject_id &&
            (a.section_id === item.section_id || a.section_id === null)
        );

        return {
          ...item,
          attachments: attachmentRows.filter(
            (attachment) => attachment.homework_id === item.id
          ),
          class_name: assignment?.class_name || "Class",
          section_name:
            sectionRows.find((s) => s.id === item.section_id)?.name ||
            (item.section_id ? "Section" : "All Sections"),
          subject_name:
            subjectMap.get(item.subject_id) || "Subject",
        };
      });

      setHomeworks(mappedHomeworks);
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to load Homework Management."
      );
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  function resetForm() {
    setForm({
      assignment_id: "",
      section_id: "",
      title: "",
      instructions: "",
      assigned_at: localDateTime(new Date().toISOString()),
      due_at: "",
    });

    setSelectedFiles([]);
    setEditingId(null);
    setShowForm(false);
  }

  function openCreateForm() {
    setError("");
    setSuccess("");
    setEditingId(null);
    setSelectedFiles([]);

    setForm({
      assignment_id: "",
      section_id: "",
      title: "",
      instructions: "",
      assigned_at: localDateTime(new Date().toISOString()),
      due_at: "",
    });

    setShowForm(true);
  }

  function openEditForm(item: Homework) {
    const assignment = assignments.find(
      (a) =>
        a.class_id === item.class_id &&
        a.subject_id === item.subject_id &&
        (a.section_id === item.section_id || a.section_id === null)
    );

    if (!assignment) {
      setError("The original class assignment could not be found.");
      return;
    }

    setError("");
    setSuccess("");
    setEditingId(item.id);
    setSelectedFiles([]);

    setForm({
      assignment_id: assignment.assignment_id,
      section_id: item.section_id || "",
      title: item.title,
      instructions: item.instructions || "",
      assigned_at: localDateTime(item.assigned_at),
      due_at: localDateTime(item.due_at),
    });

    setShowForm(true);

    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function handleFileSelection(files: FileList | null) {
    if (!files) return;

    const incoming = Array.from(files);

    for (const file of incoming) {
      if (!ALLOWED_TYPES.includes(file.type)) {
        setError(`Unsupported file type: ${file.name}`);
        return;
      }

      if (file.size > MAX_FILE_SIZE) {
        setError(`${file.name} exceeds the 15 MB file limit.`);
        return;
      }
    }

    setError("");
    setSelectedFiles((previous) => [...previous, ...incoming]);
  }

  async function uploadAttachments(homeworkId: string) {
    for (const file of selectedFiles) {
      const uniqueName = `${crypto.randomUUID()}_${safeFileName(file.name)}`;

      const storagePath = `${institutionId}/${homeworkId}/${uniqueName}`;

      setUploadingText(`Uploading ${file.name}...`);

      const { error: uploadError } = await supabase.storage
        .from(BUCKET)
        .upload(storagePath, file, {
          contentType: file.type,
          upsert: false,
        });

      if (uploadError) throw uploadError;

      const { error: metadataError } = await supabase
        .from("homework_attachments")
        .insert({
          institution_id: institutionId,
          homework_id: homeworkId,
          file_name: file.name,
          storage_path: storagePath,
          mime_type: file.type,
          file_size: file.size,
          uploaded_by: (await supabase.auth.getUser()).data.user?.id,
        });

      if (metadataError) {
        await supabase.storage.from(BUCKET).remove([storagePath]);
        throw metadataError;
      }
    }
  }

  async function handleSave(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    setError("");
    setSuccess("");

    if (!selectedAssignment) {
      setError("Please select a class and subject.");
      return;
    }

    if (!form.title.trim()) {
      setError("Please enter a homework title.");
      return;
    }

    if (!form.assigned_at) {
      setError("Please select the assigned date.");
      return;
    }

    const sectionId = selectedAssignment.section_id || form.section_id;

    if (!sectionId) {
      setError("Please select a section for this assignment.");
      return;
    }

    if (
      selectedAssignment.section_id &&
      selectedAssignment.section_id !== sectionId
    ) {
      setError("The selected section does not match your assignment.");
      return;
    }

    const assignedDate = new Date(form.assigned_at);
    const dueDate = form.due_at ? new Date(form.due_at) : null;

    if (dueDate && dueDate < assignedDate) {
      setError("The submission deadline cannot be before the assigned date.");
      return;
    }

    if (!institutionId || !teacherId) {
      setError("Teacher account information is missing. Please sign in again.");
      return;
    }

    try {
      setSaving(true);

      const payload = {
        institution_id: institutionId,
        class_id: selectedAssignment.class_id,
        section_id: sectionId,
        subject_id: selectedAssignment.subject_id,
        teacher_id: teacherId,
        title: form.title.trim(),
        instructions: form.instructions.trim() || null,
        assigned_at: assignedDate.toISOString(),
        due_at: dueDate ? dueDate.toISOString() : null,
      };

      let homeworkId = editingId;

      if (editingId) {
        const { error: updateError } = await supabase
          .from("homework")
          .update(payload)
          .eq("id", editingId)
          .eq("institution_id", institutionId)
          .eq("teacher_id", teacherId);

        if (updateError) throw updateError;
      } else {
        const { data: created, error: insertError } = await supabase
          .from("homework")
          .insert(payload)
          .select("id")
          .single();

        if (insertError) throw insertError;

        homeworkId = created.id;
      }

      if (!homeworkId) {
        throw new Error("Homework record could not be identified.");
      }

      if (selectedFiles.length > 0) {
        await uploadAttachments(homeworkId);
      }

      setSuccess(
        editingId
          ? "Homework updated successfully."
          : "Homework created successfully."
      );

      resetForm();
      await loadData();
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to save homework."
      );
    } finally {
      setSaving(false);
      setUploadingText("");
    }
  }

  async function openAttachment(attachment: HomeworkAttachment) {
    try {
      setError("");

      const { data, error: signedUrlError } = await supabase.storage
        .from(BUCKET)
        .createSignedUrl(attachment.storage_path, 60);

      if (signedUrlError) throw signedUrlError;

      window.open(data.signedUrl, "_blank", "noopener,noreferrer");
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to open attachment."
      );
    }
  }

  async function deleteHomework(item: Homework) {
    const confirmed = window.confirm(
      `Delete "${item.title}" and all its attachments? This action cannot be undone.`
    );

    if (!confirmed) return;

    try {
      setError("");
      setSuccess("");
      setSaving(true);

      if (item.attachments.length > 0) {
        const paths = item.attachments.map((attachment) => attachment.storage_path);

        const { error: storageError } = await supabase.storage
          .from(BUCKET)
          .remove(paths);

        if (storageError) throw storageError;

        const { error: metadataError } = await supabase
          .from("homework_attachments")
          .delete()
          .eq("homework_id", item.id)
          .eq("institution_id", institutionId);

        if (metadataError) throw metadataError;
      }

      const { error: deleteError } = await supabase
        .from("homework")
        .delete()
        .eq("id", item.id)
        .eq("institution_id", institutionId)
        .eq("teacher_id", teacherId);

      if (deleteError) throw deleteError;

      setSuccess("Homework deleted successfully.");
      await loadData();
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to delete homework."
      );
    } finally {
      setSaving(false);
    }
  }

  async function deleteAttachment(
    homeworkId: string,
    attachment: HomeworkAttachment
  ) {
    const confirmed = window.confirm(
      `Remove attachment "${attachment.file_name}"?`
    );

    if (!confirmed) return;

    try {
      setError("");
      setSuccess("");

      const { error: storageError } = await supabase.storage
        .from(BUCKET)
        .remove([attachment.storage_path]);

      if (storageError) throw storageError;

      const { error: metadataError } = await supabase
        .from("homework_attachments")
        .delete()
        .eq("id", attachment.id)
        .eq("homework_id", homeworkId);

      if (metadataError) throw metadataError;

      setSuccess("Attachment removed successfully.");
      await loadData();
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to remove attachment."
      );
    }
  }

  async function handleSignOut() {
    await supabase.auth.signOut();
    router.replace("/login");
  }

  const totalAttachments = homeworks.reduce(
    (total, item) => total + item.attachments.length,
    0
  );

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50">
        <div className="text-center">
          <div className="mx-auto h-10 w-10 animate-spin rounded-full border-4 border-blue-600 border-t-transparent" />
          <p className="mt-4 text-sm font-medium text-slate-600">
            Loading Homework Management...
          </p>
        </div>
      </div>
    );
  }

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
        <div className="mb-7">
          <Link
            href="/teacher"
            className="mb-3 inline-flex items-center gap-2 text-sm font-medium text-blue-600 hover:text-blue-800"
          >
            <span aria-hidden="true">←</span>
            Back to Teacher Dashboard
          </Link>

          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
                Homework Management
              </h1>
              <p className="mt-1 text-sm text-slate-500">
                Create, manage and share homework with your students.
              </p>
            </div>

            <button
              type="button"
              onClick={openCreateForm}
              className="rounded-xl bg-blue-600 px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700"
            >
              + Create Homework
            </button>
          </div>
        </div>

        {error && (
          <div className="mb-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {error}
          </div>
        )}

        {success && (
          <div className="mb-5 rounded-xl border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-700">
            {success}
          </div>
        )}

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

            <div className="grid grid-cols-2 gap-3 sm:min-w-80">
              <div className="rounded-xl bg-blue-50 px-4 py-3">
                <p className="text-xs font-semibold text-blue-600">
                  Homework
                </p>
                <p className="mt-1 text-2xl font-bold text-blue-900">
                  {homeworks.length}
                </p>
              </div>

              <div className="rounded-xl bg-indigo-50 px-4 py-3">
                <p className="text-xs font-semibold text-indigo-600">
                  Attachments
                </p>
                <p className="mt-1 text-2xl font-bold text-indigo-900">
                  {totalAttachments}
                </p>
              </div>
            </div>
          </div>
        </section>

        {showForm && (
          <section className="mb-7 rounded-2xl border border-blue-200 bg-white p-5 shadow-sm sm:p-7">
            <div className="mb-6 flex items-center justify-between gap-3">
              <div>
                <h2 className="text-xl font-bold text-slate-900">
                  {editingId ? "Edit Homework" : "Create New Homework"}
                </h2>
                <p className="mt-1 text-sm text-slate-500">
                  Fill in the details and assign homework to your class.
                </p>
              </div>

              <button
                type="button"
                onClick={resetForm}
                className="rounded-lg px-3 py-2 text-sm font-semibold text-slate-500 hover:bg-slate-100"
              >
                Close
              </button>
            </div>

            {assignments.length === 0 ? (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
                No class or subject assignments were found for your current academic year. Please contact your administrator.
              </div>
            ) : (
              <form onSubmit={handleSave} className="space-y-5">
                <div className="grid gap-5 sm:grid-cols-2">
                  <div>
                    <label className="mb-2 block text-sm font-semibold text-slate-700">
                      Class & Subject *
                    </label>

                    <select
                      required
                      value={form.assignment_id}
                      onChange={(event) => {
                        const assignment = assignments.find(
                          (item) => item.assignment_id === event.target.value
                        );

                        setForm((previous) => ({
                          ...previous,
                          assignment_id: event.target.value,
                          section_id: assignment?.section_id || "",
                        }));
                      }}
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-3 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                    >
                      <option value="">Select class and subject</option>
                      {assignments.map((item) => (
                        <option
                          key={item.assignment_id}
                          value={item.assignment_id}
                        >
                          {item.class_name} — {item.section_name} — {item.subject_name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="mb-2 block text-sm font-semibold text-slate-700">
                      Section *
                    </label>

                    <select
                      required
                      value={form.section_id}
                      disabled={!selectedAssignment || Boolean(selectedAssignment.section_id)}
                      onChange={(event) =>
                        setForm((previous) => ({
                          ...previous,
                          section_id: event.target.value,
                        }))
                      }
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-3 text-sm outline-none disabled:bg-slate-100 focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                    >
                      <option value="">Select section</option>

                      {availableSections.map((section) => (
                        <option key={section.id} value={section.id}>
                          {section.name}
                        </option>
                      ))}
                    </select>

                    {selectedAssignment?.section_id && (
                      <p className="mt-1 text-xs text-slate-500">
                        This assignment is for {selectedAssignment.section_name}.
                      </p>
                    )}
                  </div>
                </div>

                <div>
                  <label className="mb-2 block text-sm font-semibold text-slate-700">
                    Homework Title *
                  </label>
                  <input
                    required
                    maxLength={200}
                    value={form.title}
                    onChange={(event) =>
                      setForm((previous) => ({
                        ...previous,
                        title: event.target.value,
                      }))
                    }
                    placeholder="Example: Chapter 3 Exercise"
                    className="w-full rounded-xl border border-slate-300 px-3 py-3 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                  />
                </div>

                <div>
                  <label className="mb-2 block text-sm font-semibold text-slate-700">
                    Instructions
                  </label>
                  <textarea
                    rows={5}
                    maxLength={10000}
                    value={form.instructions}
                    onChange={(event) =>
                      setForm((previous) => ({
                        ...previous,
                        instructions: event.target.value,
                      }))
                    }
                    placeholder="Write homework instructions for students..."
                    className="w-full resize-y rounded-xl border border-slate-300 px-3 py-3 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                  />
                </div>

                <div className="grid gap-5 sm:grid-cols-2">
                  <div>
                    <label className="mb-2 block text-sm font-semibold text-slate-700">
                      Assigned Date & Time *
                    </label>
                    <input
                      type="datetime-local"
                      required
                      value={form.assigned_at}
                      onChange={(event) =>
                        setForm((previous) => ({
                          ...previous,
                          assigned_at: event.target.value,
                        }))
                      }
                      className="w-full rounded-xl border border-slate-300 px-3 py-3 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                    />
                  </div>

                  <div>
                    <label className="mb-2 block text-sm font-semibold text-slate-700">
                      Submission Deadline
                    </label>
                    <input
                      type="datetime-local"
                      value={form.due_at}
                      onChange={(event) =>
                        setForm((previous) => ({
                          ...previous,
                          due_at: event.target.value,
                        }))
                      }
                      className="w-full rounded-xl border border-slate-300 px-3 py-3 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-2 block text-sm font-semibold text-slate-700">
                    Attachments
                  </label>

                  <div className="rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 p-5">
                    <input
                      type="file"
                      multiple
                      accept=".pdf,.jpg,.jpeg,.png,.webp,.doc,.docx,.xls,.xlsx,.txt"
                      onChange={(event) => {
                        handleFileSelection(event.target.files);
                        event.target.value = "";
                      }}
                      className="block w-full text-sm text-slate-600 file:mr-4 file:rounded-lg file:border-0 file:bg-blue-600 file:px-4 file:py-2 file:font-semibold file:text-white hover:file:bg-blue-700"
                    />

                    <p className="mt-2 text-xs text-slate-500">
                      PDF, images, Word, Excel and text files. Maximum 15 MB per file.
                    </p>
                  </div>

                  {selectedFiles.length > 0 && (
                    <div className="mt-3 space-y-2">
                      {selectedFiles.map((file, index) => (
                        <div
                          key={`${file.name}-${index}`}
                          className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white px-3 py-2"
                        >
                          <div className="min-w-0">
                            <p className="truncate text-sm font-medium text-slate-700">
                              {file.name}
                            </p>
                            <p className="text-xs text-slate-500">
                              {formatFileSize(file.size)}
                            </p>
                          </div>

                          <button
                            type="button"
                            onClick={() =>
                              setSelectedFiles((previous) =>
                                previous.filter((_, i) => i !== index)
                              )
                            }
                            className="text-sm font-semibold text-red-600 hover:text-red-800"
                          >
                            Remove
                          </button>
                        </div>
                      ))}
                    </div>
                  )}

                  {editingId && (
                    <p className="mt-2 text-xs text-slate-500">
                      Existing attachments can be removed from the homework list below. New files will be added when you save.
                    </p>
                  )}
                </div>

                {uploadingText && (
                  <div className="rounded-lg bg-blue-50 px-4 py-3 text-sm font-medium text-blue-700">
                    {uploadingText}
                  </div>
                )}

                <div className="flex flex-col-reverse gap-3 border-t border-slate-100 pt-5 sm:flex-row sm:justify-end">
                  <button
                    type="button"
                    onClick={resetForm}
                    disabled={saving}
                    className="rounded-xl border border-slate-300 px-5 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                  >
                    Cancel
                  </button>

                  <button
                    type="submit"
                    disabled={saving}
                    className="rounded-xl bg-blue-600 px-6 py-3 text-sm font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {saving
                      ? "Saving..."
                      : editingId
                        ? "Save Changes"
                        : "Create Homework"}
                  </button>
                </div>
              </form>
            )}
          </section>
        )}

        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-lg font-bold text-slate-900">
                My Homework
              </h2>
              <p className="mt-1 text-sm text-slate-500">
                Homework created by you.
              </p>
            </div>

            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search homework..."
              className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 sm:w-72"
            />
          </div>

          {homeworks.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-14 text-center">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-blue-50 text-2xl">
                📚
              </div>
              <h3 className="mt-4 font-semibold text-slate-800">
                No homework created yet
              </h3>
              <p className="mt-1 text-sm text-slate-500">
                Click Create Homework to assign your first homework.
              </p>
            </div>
          ) : filteredHomeworks.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-10 text-center">
              <p className="font-semibold text-slate-700">
                No matching homework found
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {filteredHomeworks.map((item) => (
                <article
                  key={item.id}
                  className="rounded-xl border border-slate-200 p-4 transition hover:border-blue-200 sm:p-5"
                >
                  <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-lg font-bold text-slate-900">
                          {item.title}
                        </h3>

                        <span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700">
                          {item.subject_name}
                        </span>
                      </div>

                      <p className="mt-2 text-sm font-medium text-slate-700">
                        {item.class_name} · {item.section_name}
                      </p>

                      {item.instructions && (
                        <p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-slate-600">
                          {item.instructions}
                        </p>
                      )}

                      <div className="mt-4 grid gap-3 text-xs sm:grid-cols-2">
                        <div>
                          <p className="font-semibold text-slate-500">
                            Assigned
                          </p>
                          <p className="mt-1 text-slate-800">
                            {formatDate(item.assigned_at)}
                          </p>
                        </div>

                        <div>
                          <p className="font-semibold text-slate-500">
                            Submission Deadline
                          </p>
                          <p className="mt-1 text-slate-800">
                            {formatDate(item.due_at)}
                          </p>
                        </div>
                      </div>

                      {item.attachments.length > 0 && (
                        <div className="mt-5">
                          <p className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-500">
                            Attachments ({item.attachments.length})
                          </p>

                          <div className="space-y-2">
                            {item.attachments.map((attachment) => (
                              <div
                                key={attachment.id}
                                className="flex flex-col gap-2 rounded-lg bg-slate-50 px-3 py-3 sm:flex-row sm:items-center sm:justify-between"
                              >
                                <div className="min-w-0">
                                  <p className="truncate text-sm font-medium text-slate-700">
                                    📎 {attachment.file_name}
                                  </p>
                                  <p className="text-xs text-slate-500">
                                    {formatFileSize(Number(attachment.file_size))}
                                  </p>
                                </div>

                                <div className="flex shrink-0 items-center gap-3">
                                  <button
                                    type="button"
                                    onClick={() => openAttachment(attachment)}
                                    className="text-sm font-semibold text-blue-600 hover:text-blue-800"
                                  >
                                    View
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() =>
                                      deleteAttachment(item.id, attachment)
                                    }
                                    className="text-sm font-semibold text-red-600 hover:text-red-800"
                                  >
                                    Remove
                                  </button>
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>

                    <div className="flex shrink-0 gap-2 lg:flex-col">
                      <button
                        type="button"
                        onClick={() => openEditForm(item)}
                        className="flex-1 rounded-lg border border-blue-200 px-4 py-2 text-sm font-semibold text-blue-700 hover:bg-blue-50 lg:flex-none"
                      >
                        Edit
                      </button>

                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => deleteHomework(item)}
                        className="flex-1 rounded-lg border border-red-200 px-4 py-2 text-sm font-semibold text-red-600 hover:bg-red-50 disabled:opacity-50 lg:flex-none"
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
