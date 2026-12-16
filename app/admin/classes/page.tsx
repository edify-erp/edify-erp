
"use client";

import Image from "next/image";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

type ClassRecord = {
  id: string;
  name: string;
  level_type: string;
};

type SectionRecord = {
  id: string;
  class_id: string;
  name: string;
};

type AcademicYear = {
  id: string;
  name: string;
  start_date: string;
  end_date: string;
  is_current: boolean;
};

type Panel = "class" | "section" | "year" | null;

function today() {
  const date = new Date();
  const offset = date.getTimezoneOffset();
  return new Date(date.getTime() - offset * 60000)
    .toISOString()
    .slice(0, 10);
}

export default function ClassManagementPage() {
  const router = useRouter();

  const [institutionId, setInstitutionId] = useState("");
  const [institutionName, setInstitutionName] = useState("");
  const [institutionType, setInstitutionType] = useState("school");

  const [classes, setClasses] = useState<ClassRecord[]>([]);
  const [sections, setSections] = useState<SectionRecord[]>([]);
  const [years, setYears] = useState<AcademicYear[]>([]);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [panel, setPanel] = useState<Panel>(null);

  const [classId, setClassId] = useState("");
  const [className, setClassName] = useState("");

  const [sectionId, setSectionId] = useState("");
  const [sectionClassId, setSectionClassId] = useState("");
  const [sectionName, setSectionName] = useState("");

  const [yearId, setYearId] = useState("");
  const [yearName, setYearName] = useState("");
  const [yearStart, setYearStart] = useState("");
  const [yearEnd, setYearEnd] = useState("");
  const [yearCurrent, setYearCurrent] = useState(false);

  const loadData = useCallback(async (id: string) => {
    const [classResult, sectionResult, yearResult] = await Promise.all([
      supabase
        .from("classes")
        .select("id, name, level_type")
        .eq("institution_id", id)
        .order("name"),

      supabase
        .from("sections")
        .select("id, class_id, name")
        .eq("institution_id", id)
        .order("name"),

      supabase
        .from("academic_years")
        .select("id, name, start_date, end_date, is_current")
        .eq("institution_id", id)
        .order("start_date", { ascending: false }),
    ]);

    if (classResult.error) throw classResult.error;
    if (sectionResult.error) throw sectionResult.error;
    if (yearResult.error) throw yearResult.error;

    setClasses(classResult.data ?? []);
    setSections(sectionResult.data ?? []);
    setYears(yearResult.data ?? []);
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
            .select("name, institution_type")
            .eq("id", id)
            .single();

        if (institutionError) throw institutionError;

        setInstitutionId(id);
        setInstitutionName(institution.name);
        setInstitutionType(institution.institution_type);

        await loadData(id);
      } catch (err) {
        setError(
          err instanceof Error ? err.message : "Unable to load records."
        );
      } finally {
        setLoading(false);
      }
    }

    initialize();
  }, [router, loadData]);

  function closePanel() {
    setPanel(null);
    setClassId("");
    setClassName("");
    setSectionId("");
    setSectionClassId("");
    setSectionName("");
    setYearId("");
    setYearName("");
    setYearStart("");
    setYearEnd("");
    setYearCurrent(false);
    setError("");
  }

  function openClassForm(item?: ClassRecord) {
    closePanel();
    setClassId(item?.id ?? "");
    setClassName(item?.name ?? "");
    setPanel("class");
  }

  function openSectionForm(item?: SectionRecord) {
    closePanel();
    setSectionId(item?.id ?? "");
    setSectionClassId(item?.class_id ?? classes[0]?.id ?? "");
    setSectionName(item?.name ?? "");
    setPanel("section");
  }

  function openYearForm(item?: AcademicYear) {
    closePanel();
    setYearId(item?.id ?? "");
    setYearName(item?.name ?? "");
    setYearStart(item?.start_date ?? "");
    setYearEnd(item?.end_date ?? "");
    setYearCurrent(item?.is_current ?? false);
    setPanel("year");
  }

  async function handleClassSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError("");
    setSuccess("");

    try {
      const result = classId
        ? await supabase.rpc("update_institution_class", {
            p_institution_id: institutionId,
            p_class_id: classId,
            p_name: className.trim(),
            p_level_type: institutionType,
          })
        : await supabase.rpc("create_institution_class", {
            p_institution_id: institutionId,
            p_name: className.trim(),
            p_level_type: institutionType,
          });

      if (result.error) throw result.error;

      await loadData(institutionId);
      setSuccess(classId ? "Class updated successfully." : "Class created successfully.");
      closePanel();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to save class.");
    } finally {
      setSaving(false);
    }
  }

  async function handleSectionSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError("");
    setSuccess("");

    try {
      const result = sectionId
        ? await supabase.rpc("update_institution_section", {
            p_institution_id: institutionId,
            p_section_id: sectionId,
            p_class_id: sectionClassId,
            p_name: sectionName.trim(),
          })
        : await supabase.rpc("create_institution_section", {
            p_institution_id: institutionId,
            p_class_id: sectionClassId,
            p_name: sectionName.trim(),
          });

      if (result.error) throw result.error;

      await loadData(institutionId);
      setSuccess(sectionId ? "Section updated successfully." : "Section created successfully.");
      closePanel();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to save section.");
    } finally {
      setSaving(false);
    }
  }

  async function handleYearSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError("");
    setSuccess("");

    try {
      const result = yearId
        ? await supabase.rpc("update_institution_academic_year", {
            p_institution_id: institutionId,
            p_academic_year_id: yearId,
            p_name: yearName.trim(),
            p_start_date: yearStart,
            p_end_date: yearEnd,
            p_is_current: yearCurrent,
          })
        : await supabase.rpc("create_institution_academic_year", {
            p_institution_id: institutionId,
            p_name: yearName.trim(),
            p_start_date: yearStart,
            p_end_date: yearEnd,
            p_is_current: yearCurrent,
          });

      if (result.error) throw result.error;

      await loadData(institutionId);
      setSuccess(yearId ? "Academic year updated successfully." : "Academic year created successfully.");
      closePanel();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to save academic year.");
    } finally {
      setSaving(false);
    }
  }

  function classNameFor(id: string) {
    return classes.find((item) => item.id === id)?.name ?? "Unknown class";
  }

  async function handleLogout() {
    await supabase.auth.signOut();
    router.replace("/login");
  }

  if (loading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-100">
        <p className="text-slate-600">Loading class management...</p>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-slate-100">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b bg-white px-5 py-4">
        <div className="flex items-center gap-3">
  <Image
  src="/edify-logo.png"
  alt="Edify"
  width={160}
  height={65}
  priority
  className="h-14 w-auto object-contain"
/>
</div>

        <button
          onClick={handleLogout}
          className="rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white"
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
            Class & Section Management
          </h2>
          <p className="mt-1 text-sm text-slate-500">{institutionName}</p>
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

        {panel === "class" && (
          <section className="rounded-xl bg-white p-6 shadow-sm">
            <h3 className="mb-5 text-lg font-bold text-slate-800">
              {classId ? "Edit Class" : "Create New Class"}
            </h3>

            <form onSubmit={handleClassSubmit} className="space-y-4">
              <div>
                <label className="mb-2 block text-sm font-medium">
                  Class Name *
                </label>
                <input
                  required
                  value={className}
                  onChange={(e) => setClassName(e.target.value)}
                  placeholder={institutionType === "school" ? "Example: Grade 1" : "Example: BCA"}
                  className="w-full rounded-lg border border-slate-300 px-4 py-3"
                />
              </div>

              <p className="text-sm text-slate-500">
                Institution type: {institutionType}
              </p>

              <div className="flex gap-3">
                <button
                  disabled={saving}
                  className="rounded-lg bg-blue-800 px-5 py-3 font-semibold text-white disabled:opacity-50"
                >
                  {saving ? "Saving..." : classId ? "Update Class" : "Create Class"}
                </button>
                <button type="button" onClick={closePanel} className="rounded-lg border px-5 py-3">
                  Cancel
                </button>
              </div>
            </form>
          </section>
        )}

        {panel === "section" && (
          <section className="rounded-xl bg-white p-6 shadow-sm">
            <h3 className="mb-5 text-lg font-bold text-slate-800">
              {sectionId ? "Edit Section" : "Create New Section"}
            </h3>

            <form onSubmit={handleSectionSubmit} className="space-y-4">
              <div>
                <label className="mb-2 block text-sm font-medium">
                  Select Class *
                </label>
                <select
                  required
                  value={sectionClassId}
                  onChange={(e) => setSectionClassId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-4 py-3"
                >
                  <option value="">Select a class</option>
                  {classes.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-2 block text-sm font-medium">
                  Section Name *
                </label>
                <input
                  required
                  value={sectionName}
                  onChange={(e) => setSectionName(e.target.value)}
                  placeholder="Example: A"
                  className="w-full rounded-lg border border-slate-300 px-4 py-3"
                />
              </div>

              <div className="flex gap-3">
                <button
                  disabled={saving || classes.length === 0}
                  className="rounded-lg bg-blue-800 px-5 py-3 font-semibold text-white disabled:opacity-50"
                >
                  {saving ? "Saving..." : sectionId ? "Update Section" : "Create Section"}
                </button>
                <button type="button" onClick={closePanel} className="rounded-lg border px-5 py-3">
                  Cancel
                </button>
              </div>
            </form>
          </section>
        )}

        {panel === "year" && (
          <section className="rounded-xl bg-white p-6 shadow-sm">
            <h3 className="mb-5 text-lg font-bold text-slate-800">
              {yearId ? "Edit Academic Year" : "Create Academic Year"}
            </h3>

            <form onSubmit={handleYearSubmit} className="space-y-4">
              <div>
                <label className="mb-2 block text-sm font-medium">
                  Academic Year Name *
                </label>
                <input
                  required
                  value={yearName}
                  onChange={(e) => setYearName(e.target.value)}
                  placeholder="Example: 2026-2027"
                  className="w-full rounded-lg border border-slate-300 px-4 py-3"
                />
              </div>

              <div className="grid gap-4 md:grid-cols-2">
                <div>
                  <label className="mb-2 block text-sm font-medium">
                    Start Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={yearStart}
                    onChange={(e) => setYearStart(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-4 py-3"
                  />
                </div>

                <div>
                  <label className="mb-2 block text-sm font-medium">
                    End Date *
                  </label>
                  <input
                    type="date"
                    required
                    min={yearStart || undefined}
                    value={yearEnd}
                    onChange={(e) => setYearEnd(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-4 py-3"
                  />
                </div>
              </div>

              <label className="flex items-center gap-3 text-sm font-medium">
                <input
                  type="checkbox"
                  checked={yearCurrent}
                  onChange={(e) => setYearCurrent(e.target.checked)}
                  className="h-4 w-4"
                />
                Set as current academic year
              </label>

              <div className="flex gap-3">
                <button
                  disabled={saving}
                  className="rounded-lg bg-blue-800 px-5 py-3 font-semibold text-white disabled:opacity-50"
                >
                  {saving ? "Saving..." : yearId ? "Update Academic Year" : "Create Academic Year"}
                </button>
                <button type="button" onClick={closePanel} className="rounded-lg border px-5 py-3">
                  Cancel
                </button>
              </div>
            </form>
          </section>
        )}

        <section className="grid gap-4 sm:grid-cols-3">
          <div className="rounded-xl bg-white p-5 shadow-sm">
            <p className="text-sm text-slate-500">Total Classes</p>
            <p className="mt-2 text-3xl font-bold">{classes.length}</p>
          </div>
          <div className="rounded-xl bg-white p-5 shadow-sm">
            <p className="text-sm text-slate-500">Total Sections</p>
            <p className="mt-2 text-3xl font-bold">{sections.length}</p>
          </div>
          <div className="rounded-xl bg-white p-5 shadow-sm">
            <p className="text-sm text-slate-500">Academic Years</p>
            <p className="mt-2 text-3xl font-bold">{years.length}</p>
          </div>
        </section>

        <section className="grid gap-4 md:grid-cols-3">
          <button
            onClick={() => openClassForm()}
            className="rounded-xl bg-blue-800 p-5 text-left font-semibold text-white shadow-sm hover:bg-blue-900"
          >
            <span className="text-2xl">🏫</span>
            <p className="mt-3">+ Create Class</p>
          </button>

          <button
            onClick={() => openSectionForm()}
            disabled={classes.length === 0}
            className="rounded-xl bg-indigo-700 p-5 text-left font-semibold text-white shadow-sm hover:bg-indigo-800 disabled:opacity-50"
          >
            <span className="text-2xl">📚</span>
            <p className="mt-3">+ Create Section</p>
          </button>

          <button
            onClick={() => openYearForm()}
            className="rounded-xl bg-teal-700 p-5 text-left font-semibold text-white shadow-sm hover:bg-teal-800"
          >
            <span className="text-2xl">📅</span>
            <p className="mt-3">+ Create Academic Year</p>
          </button>
        </section>

        <section className="overflow-hidden rounded-xl bg-white shadow-sm">
          <div className="border-b p-5">
            <h3 className="font-bold text-slate-800">Classes & Sections</h3>
          </div>

          {classes.length === 0 ? (
            <p className="p-8 text-center text-sm text-slate-500">
              No classes created yet. Start by creating your first class.
            </p>
          ) : (
            <div className="divide-y">
              {classes.map((item) => (
                <div key={item.id} className="p-5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h4 className="font-bold text-slate-800">{item.name}</h4>
                      <p className="text-xs text-slate-500">
                        {sections.filter((s) => s.class_id === item.id).length} sections
                      </p>
                    </div>

                    <div className="flex gap-4">
                      <button
                        onClick={() => openSectionForm()}
                        className="text-sm font-semibold text-teal-700"
                      >
                        + Section
                      </button>
                      <button
                        onClick={() => openClassForm(item)}
                        className="text-sm font-semibold text-blue-700"
                      >
                        Edit
                      </button>
                    </div>
                  </div>

                  <div className="mt-3 flex flex-wrap gap-2">
                    {sections
                      .filter((s) => s.class_id === item.id)
                      .map((section) => (
                        <button
                          key={section.id}
                          onClick={() => openSectionForm(section)}
                          className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700 hover:border-blue-400"
                        >
                          {section.name} · Edit
                        </button>
                      ))}

                    {sections.filter((s) => s.class_id === item.id).length === 0 && (
                      <span className="text-xs text-slate-400">
                        No sections added
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="overflow-hidden rounded-xl bg-white shadow-sm">
          <div className="border-b p-5">
            <h3 className="font-bold text-slate-800">Academic Years</h3>
          </div>

          {years.length === 0 ? (
            <p className="p-8 text-center text-sm text-slate-500">
              No academic years created yet.
            </p>
          ) : (
            <div className="divide-y">
              {years.map((year) => (
                <div
                  key={year.id}
                  className="flex flex-wrap items-center justify-between gap-3 p-5"
                >
                  <div>
                    <h4 className="font-bold text-slate-800">
                      {year.name}
                    </h4>
                    <p className="mt-1 text-sm text-slate-500">
                      {year.start_date} to {year.end_date}
                    </p>
                    {year.is_current && (
                      <span className="mt-2 inline-block rounded-full bg-green-100 px-3 py-1 text-xs font-semibold text-green-700">
                        Current Academic Year
                      </span>
                    )}
                  </div>

                  <button
                    onClick={() => openYearForm(year)}
                    className="text-sm font-semibold text-blue-700"
                  >
                    Edit
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>

        <footer className="border-t py-5 text-center text-xs text-slate-500">
          © {new Date().getFullYear()} Edify ERP
        </footer>
      </div>
    </main>
  );
}
