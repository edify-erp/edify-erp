
"use client";

import Image from "next/image";
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type FormEvent,
} from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

type Subject = {
  id: string;
  name: string;
  code: string | null;
  category: string | null;
  is_active: boolean;
};

type AcademicYear = {
  id: string;
  name: string;
  start_date: string;
  end_date: string;
  is_current: boolean;
};

type ClassRecord = {
  id: string;
  name: string;
  level_type: string;
  academic_year_id: string | null;
};

type ClassSubject = {
  class_subject_id: string;
  institution_id: string;
  academic_year_id: string;
  class_id: string;
  subject_id: string;
  class_subject_code: string | null;
  weekly_periods: number | null;
  is_compulsory: boolean | null;
};

type SubjectPanel = "subject" | "allocation" | null;

const CATEGORIES = [
  "Core",
  "Language",
  "Elective",
  "Practical",
  "Laboratory",
  "Sports",
  "Other",
];

export default function SubjectsManagementPage() {
  const router = useRouter();

  const [institutionId, setInstitutionId] = useState("");
  const [institutionName, setInstitutionName] = useState("");

  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [years, setYears] = useState<AcademicYear[]>([]);
  const [classes, setClasses] = useState<ClassRecord[]>([]);
  const [allocations, setAllocations] = useState<ClassSubject[]>([]);

  const [selectedYearId, setSelectedYearId] = useState("");
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const [panel, setPanel] = useState<SubjectPanel>(null);

  const [subjectId, setSubjectId] = useState("");
  const [subjectName, setSubjectName] = useState("");
  const [subjectCode, setSubjectCode] = useState("");
  const [subjectCategory, setSubjectCategory] = useState("Core");

  const [allocationId, setAllocationId] = useState("");
  const [allocationClassId, setAllocationClassId] = useState("");
  const [allocationSubjectId, setAllocationSubjectId] = useState("");
  const [allocationCode, setAllocationCode] = useState("");
  const [weeklyPeriods, setWeeklyPeriods] = useState("5");
  const [isCompulsory, setIsCompulsory] = useState(true);

  const [deleteTarget, setDeleteTarget] = useState<Subject | null>(null);

  const loadSubjects = useCallback(async (id: string) => {
    const { data, error } = await supabase
      .from("subjects")
      .select("id, name, code, category, is_active")
      .eq("institution_id", id)
      .order("name");

    if (error) throw error;

    setSubjects(data ?? []);
  }, []);

  const loadAcademicData = useCallback(async (id: string) => {
    const [yearResult, classResult] = await Promise.all([
      supabase
        .from("academic_years")
        .select("id, name, start_date, end_date, is_current")
        .eq("institution_id", id)
        .order("start_date", { ascending: false }),

      supabase
        .from("classes")
        .select("id, name, level_type, academic_year_id")
        .eq("institution_id", id)
        .order("name"),
    ]);

    if (yearResult.error) throw yearResult.error;
    if (classResult.error) throw classResult.error;

    const yearData = yearResult.data ?? [];
    const classData = classResult.data ?? [];

    setYears(yearData);
    setClasses(classData);

    const currentYear =
      yearData.find((item) => item.is_current) ?? yearData[0];

    setSelectedYearId(currentYear?.id ?? "");

    return {
      years: yearData,
      classes: classData,
      selectedYearId: currentYear?.id ?? "",
    };
  }, []);

  const loadAllocations = useCallback(
    async (id: string, yearId: string) => {
      if (!yearId) {
        setAllocations([]);
        return;
      }

      const { data, error } = await supabase
        .from("class_subjects")
        .select(
          "class_subject_id, institution_id, academic_year_id, class_id, subject_id, class_subject_code, weekly_periods, is_compulsory"
        )
        .eq("institution_id", id)
        .eq("academic_year_id", yearId);

      if (error) throw error;

      setAllocations(data ?? []);
    },
    []
  );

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

        const { data: memberships, error: membershipError } =
          await supabase
            .from("institution_memberships")
            .select("institution_id, role")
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

        const academicData = await loadAcademicData(id);

        await Promise.all([
          loadSubjects(id),
          academicData.selectedYearId
            ? loadAllocations(id, academicData.selectedYearId)
            : Promise.resolve(),
        ]);
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : "Unable to load Subjects Management."
        );
      } finally {
        setLoading(false);
      }
    }

    initialize();
  }, [router, loadAcademicData, loadSubjects, loadAllocations]);

  useEffect(() => {
    if (!institutionId || !selectedYearId) {
      setAllocations([]);
      return;
    }

    loadAllocations(institutionId, selectedYearId).catch((err) => {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to load subject allocations."
      );
    });
  }, [institutionId, selectedYearId, loadAllocations]);

  const availableClasses = useMemo(() => {
    if (!selectedYearId) return [];

    return classes.filter(
      (item) =>
        item.academic_year_id === selectedYearId ||
        item.academic_year_id === null
    );
  }, [classes, selectedYearId]);

  const filteredSubjects = useMemo(() => {
    const term = search.trim().toLowerCase();

    return subjects.filter((subject) => {
      const matchesSearch =
        !term ||
        subject.name.toLowerCase().includes(term) ||
        (subject.code ?? "").toLowerCase().includes(term);

      const matchesCategory =
        categoryFilter === "all" ||
        (subject.category ?? "Other") === categoryFilter;

      const matchesStatus =
        statusFilter === "all" ||
        (statusFilter === "active" && subject.is_active) ||
        (statusFilter === "inactive" && !subject.is_active);

      return matchesSearch && matchesCategory && matchesStatus;
    });
  }, [subjects, search, categoryFilter, statusFilter]);

  const activeSubjects = subjects.filter((item) => item.is_active);

  const allocatedSubjectIds = new Set(
    allocations.map((item) => item.subject_id)
  );

  const allocatedCount = activeSubjects.filter((item) =>
    allocatedSubjectIds.has(item.id)
  ).length;

  const unallocatedCount = activeSubjects.length - allocatedCount;

  function classNameFor(id: string) {
    return classes.find((item) => item.id === id)?.name ?? "Unknown class";
  }

  function subjectNameFor(id: string) {
    return subjects.find((item) => item.id === id)?.name ?? "Unknown subject";
  }

  function closePanel() {
    setPanel(null);
    setSubjectId("");
    setSubjectName("");
    setSubjectCode("");
    setSubjectCategory("Core");

    setAllocationId("");
    setAllocationClassId("");
    setAllocationSubjectId("");
    setAllocationCode("");
    setWeeklyPeriods("5");
    setIsCompulsory(true);

    setError("");
  }

  function openSubjectForm(item?: Subject) {
    setError("");
    setSuccess("");

    setSubjectId(item?.id ?? "");
    setSubjectName(item?.name ?? "");
    setSubjectCode(item?.code ?? "");
    setSubjectCategory(item?.category ?? "Core");

    setPanel("subject");
  }

  function openAllocationForm(item?: ClassSubject) {
    setError("");
    setSuccess("");

    setAllocationId(item?.class_subject_id ?? "");
    setAllocationClassId(item?.class_id ?? availableClasses[0]?.id ?? "");
    setAllocationSubjectId(item?.subject_id ?? activeSubjects[0]?.id ?? "");
    setAllocationCode(item?.class_subject_code ?? "");
    setWeeklyPeriods(String(item?.weekly_periods ?? 5));
    setIsCompulsory(item?.is_compulsory ?? true);

    setPanel("allocation");
  }

  async function handleSubjectSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();

    if (!institutionId) return;

    setSaving(true);
    setError("");
    setSuccess("");

    try {
      const name = subjectName.trim();
      const code = subjectCode.trim() || null;

      if (!name) {
        throw new Error("Please enter a subject name.");
      }

      const duplicateName = subjects.some(
        (item) =>
          item.name.toLowerCase() === name.toLowerCase() &&
          item.id !== subjectId
      );

      if (duplicateName) {
        throw new Error("A subject with this name already exists.");
      }

      if (code) {
        const duplicateCode = subjects.some(
          (item) =>
            (item.code ?? "").toLowerCase() === code.toLowerCase() &&
            item.id !== subjectId
        );

        if (duplicateCode) {
          throw new Error("This subject code is already in use.");
        }
      }

      const result = subjectId
        ? await supabase
            .from("subjects")
            .update({
              name,
              code,
              category: subjectCategory,
            })
            .eq("id", subjectId)
            .eq("institution_id", institutionId)
        : await supabase.from("subjects").insert({
            institution_id: institutionId,
            name,
            code,
            category: subjectCategory,
            is_active: true,
          });

      if (result.error) throw result.error;

      await loadSubjects(institutionId);

      setSuccess(
        subjectId
          ? "Subject updated successfully."
          : "Subject created successfully."
      );

      closePanel();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to save subject."
      );
    } finally {
      setSaving(false);
    }
  }

  async function toggleSubjectStatus(item: Subject) {
    setError("");
    setSuccess("");

    try {
      const { error } = await supabase
        .from("subjects")
        .update({ is_active: !item.is_active })
        .eq("id", item.id)
        .eq("institution_id", institutionId);

      if (error) throw error;

      await loadSubjects(institutionId);

      setSuccess(
        item.is_active
          ? `${item.name} has been deactivated.`
          : `${item.name} has been activated.`
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to update subject status."
      );
    }
  }

  async function handleAllocationSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();

    if (!institutionId || !selectedYearId) {
      setError("Please select an academic year.");
      return;
    }

    setSaving(true);
    setError("");
    setSuccess("");

    try {
      const selectedSubject = subjects.find(
        (item) => item.id === allocationSubjectId
      );

      if (!selectedSubject || !selectedSubject.is_active) {
        throw new Error("Please select an active subject.");
      }

      if (
        !availableClasses.some((item) => item.id === allocationClassId)
      ) {
        throw new Error(
          "Please select a class belonging to the selected academic year."
        );
      }

      const periods = Number(weeklyPeriods);

      if (
        !Number.isInteger(periods) ||
        periods < 1 ||
        periods > 50
      ) {
        throw new Error("Weekly periods must be between 1 and 50.");
      }

      const duplicate = allocations.some(
        (item) =>
          item.class_id === allocationClassId &&
          item.subject_id === allocationSubjectId &&
          item.class_subject_id !== allocationId
      );

      if (duplicate) {
        throw new Error(
          "This subject is already allocated to this class in the selected academic year."
        );
      }

      const values = {
        institution_id: institutionId,
        academic_year_id: selectedYearId,
        class_id: allocationClassId,
        subject_id: allocationSubjectId,
        class_subject_code: allocationCode.trim() || null,
        weekly_periods: periods,
        is_compulsory: isCompulsory,
      };

      const result = allocationId
        ? await supabase
            .from("class_subjects")
            .update(values)
            .eq("class_subject_id", allocationId)
            .eq("institution_id", institutionId)
            .eq("academic_year_id", selectedYearId)
        : await supabase
            .from("class_subjects")
            .insert(values);

      if (result.error) throw result.error;

      await loadAllocations(institutionId, selectedYearId);

      setSuccess(
        allocationId
          ? "Subject allocation updated successfully."
          : "Subject allocated to class successfully."
      );

      closePanel();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to save subject allocation."
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteSubject() {
    if (!deleteTarget) return;

    setSaving(true);
    setError("");
    setSuccess("");

    try {
      const checks = await Promise.all([
        supabase
          .from("class_subjects")
          .select("class_subject_id", { count: "exact", head: true })
          .eq("institution_id", institutionId)
          .eq("subject_id", deleteTarget.id),

        supabase
          .from("examination_subjects")
          .select("id", { count: "exact", head: true })
          .eq("institution_id", institutionId)
          .eq("subject_id", deleteTarget.id),

        supabase
          .from("timetable_entries")
          .select("id", { count: "exact", head: true })
          .eq("institution_id", institutionId)
          .eq("subject_id", deleteTarget.id),
      ]);

      for (const check of checks) {
        if (check.error) throw check.error;
      }

      const usageCount = checks.reduce(
        (total, item) => total + (item.count ?? 0),
        0
      );

      if (usageCount > 0) {
        throw new Error(
          "This subject is already used in class allocations, examinations or timetables. Deactivate it instead of deleting it."
        );
      }

      const { error } = await supabase
        .from("subjects")
        .delete()
        .eq("id", deleteTarget.id)
        .eq("institution_id", institutionId);

      if (error) throw error;

      await loadSubjects(institutionId);

      setSuccess(`${deleteTarget.name} was deleted successfully.`);
      setDeleteTarget(null);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to delete subject."
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteAllocation(item: ClassSubject) {
    const confirmed = window.confirm(
      `Remove ${subjectNameFor(item.subject_id)} from ${classNameFor(item.class_id)} for ${years.find((year) => year.id === selectedYearId)?.name ?? "this academic year"}?`
    );

    if (!confirmed) return;

    setError("");
    setSuccess("");

    try {
      const { error } = await supabase
        .from("class_subjects")
        .delete()
        .eq("class_subject_id", item.class_subject_id)
        .eq("institution_id", institutionId)
        .eq("academic_year_id", selectedYearId);

      if (error) throw error;

      await loadAllocations(institutionId, selectedYearId);

      setSuccess("Subject allocation removed successfully.");
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to remove subject allocation."
      );
    }
  }

  async function handleLogout() {
    await supabase.auth.signOut();
    router.replace("/login");
  }

  if (loading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-100">
        <p className="text-slate-600">Loading Subjects Management...</p>
      </main>
    );
  }

  const selectedYear = years.find(
    (item) => item.id === selectedYearId
  );

  return (
    <main className="min-h-screen bg-slate-100">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b bg-white px-5 py-4">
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
          className="rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700"
        >
          Sign Out
        </button>
      </header>

      <div className="mx-auto max-w-7xl space-y-7 p-5 md:p-8">
        <div>
          <a
            href="/admin"
            className="text-sm font-medium text-blue-700 hover:underline"
          >
            ← Back to Dashboard
          </a>

          <h2 className="mt-3 text-2xl font-bold text-slate-800">
            Subjects Management
          </h2>

          <p className="mt-1 text-sm text-slate-500">
            {institutionName}
          </p>
        </div>

        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
            {error}
            <button
              onClick={() => setError("")}
              className="ml-3 font-bold underline"
            >
              Dismiss
            </button>
          </div>
        )}

        {success && (
          <div className="rounded-lg border border-green-200 bg-green-50 p-4 text-sm text-green-700">
            {success}
            <button
              onClick={() => setSuccess("")}
              className="ml-3 font-bold underline"
            >
              Dismiss
            </button>
          </div>
        )}

        <section className="rounded-xl bg-white p-5 shadow-sm">
          <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <div>
              <h3 className="font-bold text-slate-800">
                Academic Year
              </h3>
              <p className="mt-1 text-sm text-slate-500">
                Select the year for class-wise subject allocation.
              </p>
            </div>

            <select
              value={selectedYearId}
              onChange={(e) => {
                setSelectedYearId(e.target.value);
                setError("");
                setSuccess("");
              }}
              className="w-full rounded-lg border border-slate-300 px-4 py-3 md:max-w-sm"
            >
              <option value="">Select academic year</option>
              {years.map((year) => (
                <option key={year.id} value={year.id}>
                  {year.name}
                  {year.is_current ? " (Current)" : ""}
                </option>
              ))}
            </select>
          </div>

          {selectedYear && (
            <p className="mt-3 text-xs text-slate-500">
              {selectedYear.start_date} to {selectedYear.end_date}
            </p>
          )}

          {years.length === 0 && (
            <p className="mt-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
              No academic year has been created yet. You can manage the
              subject master list, but class allocation requires an
              academic year.
            </p>
          )}
        </section>

        <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl bg-white p-5 shadow-sm">
            <p className="text-sm text-slate-500">Total Subjects</p>
            <p className="mt-2 text-3xl font-bold text-slate-800">
              {subjects.length}
            </p>
          </div>

          <div className="rounded-xl bg-white p-5 shadow-sm">
            <p className="text-sm text-slate-500">Active Subjects</p>
            <p className="mt-2 text-3xl font-bold text-green-700">
              {activeSubjects.length}
            </p>
          </div>

          <div className="rounded-xl bg-white p-5 shadow-sm">
            <p className="text-sm text-slate-500">
              Allocated Subjects
            </p>
            <p className="mt-2 text-3xl font-bold text-blue-800">
              {allocatedCount}
            </p>
          </div>

          <div className="rounded-xl bg-white p-5 shadow-sm">
            <p className="text-sm text-slate-500">
              Unallocated Subjects
            </p>
            <p className="mt-2 text-3xl font-bold text-orange-600">
              {unallocatedCount}
            </p>
          </div>
        </section>

        <section className="grid gap-4 md:grid-cols-2">
          <button
            onClick={() => openSubjectForm()}
            className="rounded-xl bg-blue-800 p-5 text-left font-semibold text-white shadow-sm hover:bg-blue-900"
          >
            <span className="text-2xl">📚</span>
            <p className="mt-3">+ Add New Subject</p>
            <p className="mt-1 text-sm font-normal text-blue-100">
              Create a subject for your institution.
            </p>
          </button>

          <button
            onClick={() => openAllocationForm()}
            disabled={
              !selectedYearId ||
              availableClasses.length === 0 ||
              activeSubjects.length === 0
            }
            className="rounded-xl bg-indigo-700 p-5 text-left font-semibold text-white shadow-sm hover:bg-indigo-800 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <span className="text-2xl">🏫</span>
            <p className="mt-3">+ Allocate Subject to Class</p>
            <p className="mt-1 text-sm font-normal text-indigo-100">
              Assign subjects and weekly periods.
            </p>
          </button>
        </section>

        {panel === "subject" && (
          <section className="rounded-xl bg-white p-6 shadow-sm">
            <h3 className="mb-5 text-lg font-bold text-slate-800">
              {subjectId ? "Edit Subject" : "Create New Subject"}
            </h3>

            <form onSubmit={handleSubjectSubmit} className="space-y-4">
              <div>
                <label className="mb-2 block text-sm font-medium text-slate-700">
                  Subject Name *
                </label>
                <input
                  required
                  maxLength={100}
                  value={subjectName}
                  onChange={(e) => setSubjectName(e.target.value)}
                  placeholder="Example: Mathematics"
                  className="w-full rounded-lg border border-slate-300 px-4 py-3"
                />
              </div>

              <div className="grid gap-4 md:grid-cols-2">
                <div>
                  <label className="mb-2 block text-sm font-medium text-slate-700">
                    Subject Code
                  </label>
                  <input
                    maxLength={30}
                    value={subjectCode}
                    onChange={(e) => setSubjectCode(e.target.value)}
                    placeholder="Example: MAT101"
                    className="w-full rounded-lg border border-slate-300 px-4 py-3"
                  />
                </div>

                <div>
                  <label className="mb-2 block text-sm font-medium text-slate-700">
                    Category *
                  </label>
                  <select
                    required
                    value={subjectCategory}
                    onChange={(e) => setSubjectCategory(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-4 py-3"
                  >
                    {CATEGORIES.map((category) => (
                      <option key={category} value={category}>
                        {category}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <p className="text-xs text-slate-500">
                Subjects are shared across academic years. Class-wise
                allocations are maintained separately for each year.
              </p>

              <div className="flex flex-wrap gap-3">
                <button
                  disabled={saving}
                  className="rounded-lg bg-blue-800 px-5 py-3 font-semibold text-white disabled:opacity-50"
                >
                  {saving
                    ? "Saving..."
                    : subjectId
                      ? "Update Subject"
                      : "Create Subject"}
                </button>

                <button
                  type="button"
                  onClick={closePanel}
                  className="rounded-lg border border-slate-300 px-5 py-3"
                >
                  Cancel
                </button>
              </div>
            </form>
          </section>
        )}

        {panel === "allocation" && (
          <section className="rounded-xl bg-white p-6 shadow-sm">
            <h3 className="mb-5 text-lg font-bold text-slate-800">
              {allocationId
                ? "Edit Subject Allocation"
                : "Allocate Subject to Class"}
            </h3>

            <p className="mb-5 text-sm text-slate-500">
              Academic year: {selectedYear?.name ?? "Not selected"}
            </p>

            <form
              onSubmit={handleAllocationSubmit}
              className="space-y-4"
            >
              <div>
                <label className="mb-2 block text-sm font-medium text-slate-700">
                  Class *
                </label>
                <select
                  required
                  value={allocationClassId}
                  onChange={(e) =>
                    setAllocationClassId(e.target.value)
                  }
                  className="w-full rounded-lg border border-slate-300 px-4 py-3"
                >
                  <option value="">Select class</option>
                  {availableClasses.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-2 block text-sm font-medium text-slate-700">
                  Subject *
                </label>
                <select
                  required
                  value={allocationSubjectId}
                  onChange={(e) =>
                    setAllocationSubjectId(e.target.value)
                  }
                  className="w-full rounded-lg border border-slate-300 px-4 py-3"
                >
                  <option value="">Select subject</option>
                  {activeSubjects.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                      {item.code ? ` (${item.code})` : ""}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid gap-4 md:grid-cols-2">
                <div>
                  <label className="mb-2 block text-sm font-medium text-slate-700">
                    Weekly Periods *
                  </label>
                  <input
                    type="number"
                    required
                    min="1"
                    max="50"
                    value={weeklyPeriods}
                    onChange={(e) =>
                      setWeeklyPeriods(e.target.value)
                    }
                    className="w-full rounded-lg border border-slate-300 px-4 py-3"
                  />
                </div>

                <div>
                  <label className="mb-2 block text-sm font-medium text-slate-700">
                    Class Subject Code
                  </label>
                  <input
                    value={allocationCode}
                    onChange={(e) =>
                      setAllocationCode(e.target.value)
                    }
                    maxLength={30}
                    placeholder="Optional"
                    className="w-full rounded-lg border border-slate-300 px-4 py-3"
                  />
                </div>
              </div>

              <label className="flex items-center gap-3 text-sm font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={isCompulsory}
                  onChange={(e) =>
                    setIsCompulsory(e.target.checked)
                  }
                  className="h-4 w-4"
                />
                This is a compulsory subject
              </label>

              <div className="flex flex-wrap gap-3">
                <button
                  disabled={saving}
                  className="rounded-lg bg-blue-800 px-5 py-3 font-semibold text-white disabled:opacity-50"
                >
                  {saving
                    ? "Saving..."
                    : allocationId
                      ? "Update Allocation"
                      : "Save Allocation"}
                </button>

                <button
                  type="button"
                  onClick={closePanel}
                  className="rounded-lg border border-slate-300 px-5 py-3"
                >
                  Cancel
                </button>
              </div>
            </form>
          </section>
        )}

        <section className="overflow-hidden rounded-xl bg-white shadow-sm">
          <div className="space-y-4 border-b p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-bold text-slate-800">
                  Subject List
                </h3>
                <p className="mt-1 text-sm text-slate-500">
                  Manage your institution's subjects.
                </p>
              </div>

              <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-600">
                {filteredSubjects.length} records
              </span>
            </div>

            <div className="grid gap-3 md:grid-cols-3">
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search subject or code..."
                className="rounded-lg border border-slate-300 px-4 py-3 text-sm"
              />

              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="rounded-lg border border-slate-300 px-4 py-3 text-sm"
              >
                <option value="all">All Categories</option>
                {CATEGORIES.map((category) => (
                  <option key={category} value={category}>
                    {category}
                  </option>
                ))}
              </select>

              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="rounded-lg border border-slate-300 px-4 py-3 text-sm"
              >
                <option value="all">All Statuses</option>
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>
            </div>
          </div>

          {filteredSubjects.length === 0 ? (
            <p className="p-10 text-center text-sm text-slate-500">
              {subjects.length === 0
                ? "No subjects have been created yet. Use Add New Subject to get started."
                : "No subjects match your search or filters."}
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[750px] text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                  <tr>
                    <th className="px-5 py-4">Subject</th>
                    <th className="px-5 py-4">Code</th>
                    <th className="px-5 py-4">Category</th>
                    <th className="px-5 py-4">Status</th>
                    <th className="px-5 py-4">Year Allocation</th>
                    <th className="px-5 py-4 text-right">Actions</th>
                  </tr>
                </thead>

                <tbody className="divide-y divide-slate-100">
                  {filteredSubjects.map((item) => {
                    const itemAllocations = allocations.filter(
                      (allocation) =>
                        allocation.subject_id === item.id
                    );

                    return (
                      <tr key={item.id} className="hover:bg-slate-50">
                        <td className="px-5 py-4 font-semibold text-slate-800">
                          {item.name}
                        </td>

                        <td className="px-5 py-4 text-slate-600">
                          {item.code || "—"}
                        </td>

                        <td className="px-5 py-4">
                          <span className="rounded-full bg-indigo-50 px-3 py-1 text-xs font-medium text-indigo-700">
                            {item.category || "Other"}
                          </span>
                        </td>

                        <td className="px-5 py-4">
                          <span
                            className={`rounded-full px-3 py-1 text-xs font-semibold ${
                              item.is_active
                                ? "bg-green-100 text-green-700"
                                : "bg-slate-100 text-slate-600"
                            }`}
                          >
                            {item.is_active ? "Active" : "Inactive"}
                          </span>
                        </td>

                        <td className="px-5 py-4 text-slate-600">
                          {selectedYearId
                            ? `${itemAllocations.length} classes`
                            : "Select year"}
                        </td>

                        <td className="px-5 py-4">
                          <div className="flex justify-end gap-3">
                            <button
                              onClick={() => openSubjectForm(item)}
                              className="font-semibold text-blue-700 hover:underline"
                            >
                              Edit
                            </button>

                            <button
                              onClick={() =>
                                toggleSubjectStatus(item)
                              }
                              className={`font-semibold hover:underline ${
                                item.is_active
                                  ? "text-orange-700"
                                  : "text-green-700"
                              }`}
                            >
                              {item.is_active
                                ? "Deactivate"
                                : "Activate"}
                            </button>

                            <button
                              onClick={() => setDeleteTarget(item)}
                              className="font-semibold text-red-700 hover:underline"
                            >
                              Delete
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="overflow-hidden rounded-xl bg-white shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b p-5">
            <div>
              <h3 className="font-bold text-slate-800">
                Class-wise Subject Allocation
              </h3>
              <p className="mt-1 text-sm text-slate-500">
                {selectedYear?.name ?? "Select an academic year"}
              </p>
            </div>

            <button
              onClick={() => openAllocationForm()}
              disabled={
                !selectedYearId ||
                availableClasses.length === 0 ||
                activeSubjects.length === 0
              }
              className="rounded-lg bg-blue-800 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-900 disabled:opacity-50"
            >
              + Allocate Subject
            </button>
          </div>

          {!selectedYearId ? (
            <p className="p-8 text-center text-sm text-slate-500">
              Select an academic year to view allocations.
            </p>
          ) : availableClasses.length === 0 ? (
            <p className="p-8 text-center text-sm text-slate-500">
              No classes are available for this academic year.
              Check Class Management.
            </p>
          ) : allocations.length === 0 ? (
            <p className="p-8 text-center text-sm text-slate-500">
              No subjects allocated yet for this academic year.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[750px] text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                  <tr>
                    <th className="px-5 py-4">Class</th>
                    <th className="px-5 py-4">Subject</th>
                    <th className="px-5 py-4">Weekly Periods</th>
                    <th className="px-5 py-4">Type</th>
                    <th className="px-5 py-4 text-right">Actions</th>
                  </tr>
                </thead>

                <tbody className="divide-y divide-slate-100">
                  {allocations.map((item) => (
                    <tr
                      key={item.class_subject_id}
                      className="hover:bg-slate-50"
                    >
                      <td className="px-5 py-4 font-medium text-slate-800">
                        {classNameFor(item.class_id)}
                      </td>

                      <td className="px-5 py-4 text-slate-700">
                        {subjectNameFor(item.subject_id)}
                        {item.class_subject_code && (
                          <span className="ml-2 text-xs text-slate-400">
                            {item.class_subject_code}
                          </span>
                        )}
                      </td>

                      <td className="px-5 py-4 text-slate-600">
                        {item.weekly_periods ?? "Not set"}
                      </td>

                      <td className="px-5 py-4">
                        <span
                          className={`rounded-full px-3 py-1 text-xs font-medium ${
                            item.is_compulsory
                              ? "bg-blue-50 text-blue-700"
                              : "bg-purple-50 text-purple-700"
                          }`}
                        >
                          {item.is_compulsory
                            ? "Compulsory"
                            : "Elective"}
                        </span>
                      </td>

                      <td className="px-5 py-4">
                        <div className="flex justify-end gap-3">
                          <button
                            onClick={() => openAllocationForm(item)}
                            className="font-semibold text-blue-700 hover:underline"
                          >
                            Edit
                          </button>

                          <button
                            onClick={() => handleDeleteAllocation(item)}
                            className="font-semibold text-red-700 hover:underline"
                          >
                            Remove
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {deleteTarget && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
            <div className="w-full max-w-md rounded-xl bg-white p-6 shadow-xl">
              <h3 className="text-lg font-bold text-slate-800">
                Delete Subject?
              </h3>

              <p className="mt-3 text-sm leading-6 text-slate-600">
                Are you sure you want to delete{" "}
                <strong>{deleteTarget.name}</strong>?
                Before deleting, Edify will check whether this subject
                is used in class allocations, examinations or timetables.
              </p>

              <div className="mt-6 flex flex-wrap justify-end gap-3">
                <button
                  onClick={() => setDeleteTarget(null)}
                  disabled={saving}
                  className="rounded-lg border border-slate-300 px-5 py-2.5 text-sm font-semibold text-slate-700"
                >
                  Cancel
                </button>

                <button
                  onClick={handleDeleteSubject}
                  disabled={saving}
                  className="rounded-lg bg-red-600 px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
                >
                  {saving ? "Checking..." : "Confirm Delete"}
                </button>
              </div>
            </div>
          </div>
        )}

        <footer className="border-t py-5 text-center text-xs text-slate-500">
          © {new Date().getFullYear()} Edify ERP
        </footer>
      </div>
    </main>
  );
}
