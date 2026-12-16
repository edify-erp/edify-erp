
"use client";

import { useCallback, useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

type AcademicYear = {
  id: string;
  institution_id: string;
  name: string;
  start_date: string;
  end_date: string;
  is_current: boolean;
  status: string | null;
  created_at: string;
};

type YearForm = {
  name: string;
  start_date: string;
  end_date: string;
  is_current: boolean;
};

const emptyForm: YearForm = {
  name: "",
  start_date: "",
  end_date: "",
  is_current: false,
};

export default function AcademicYearsPage() {
  const router = useRouter();

  const [institutionId, setInstitutionId] = useState("");
  const [academicYears, setAcademicYears] = useState<AcademicYear[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const [showForm, setShowForm] = useState(false);
  const [editingYearId, setEditingYearId] = useState<string | null>(null);
  const [form, setForm] = useState<YearForm>(emptyForm);

  const loadData = useCallback(async () => {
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

      // Find the logged-in administrator's institution.
      const { data: membership, error: membershipError } = await supabase
        .from("institution_memberships")
        .select("institution_id")
        .eq("user_id", user.id)
        .eq("role", "institution_admin")
        .limit(1)
        .maybeSingle();

      if (membershipError) {
        throw membershipError;
      }

      if (!membership?.institution_id) {
        setError(
          "No institution administrator account was found for this login."
        );
        return;
      }

      setInstitutionId(membership.institution_id);

      const { data: years, error: yearsError } = await supabase
        .from("academic_years")
        .select(
          "id, institution_id, name, start_date, end_date, is_current, status, created_at"
        )
        .eq("institution_id", membership.institution_id)
        .order("start_date", { ascending: false });

      if (yearsError) {
        throw yearsError;
      }

      setAcademicYears((years || []) as AcademicYear[]);
    } catch (err: any) {
      console.error("Academic year loading error:", err);
      setError(err.message || "Unable to load academic years.");
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  function openCreateForm() {
    setEditingYearId(null);
    setForm(emptyForm);
    setError("");
    setSuccess("");
    setShowForm(true);
  }

  function openEditForm(year: AcademicYear) {
    setEditingYearId(year.id);
    setForm({
      name: year.name,
      start_date: year.start_date,
      end_date: year.end_date,
      is_current: year.is_current,
    });
    setError("");
    setSuccess("");
    setShowForm(true);
  }

  function closeForm() {
    setShowForm(false);
    setEditingYearId(null);
    setForm(emptyForm);
  }

  async function handleSaveYear(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();

    setError("");
    setSuccess("");

    if (!institutionId) {
      setError("Institution information is missing. Please reload the page.");
      return;
    }

    const cleanName = form.name.trim();

    if (!cleanName) {
      setError("Please enter an academic year name.");
      return;
    }

    if (!form.start_date || !form.end_date) {
      setError("Please select both start date and end date.");
      return;
    }

    if (form.end_date < form.start_date) {
      setError("End date cannot be earlier than start date.");
      return;
    }

    // Prevent duplicate names in the page before sending to Supabase.
    const duplicate = academicYears.some(
      (year) =>
        year.id !== editingYearId &&
        year.name.trim().toLowerCase() === cleanName.toLowerCase()
    );

    if (duplicate) {
      setError("This academic year already exists.");
      return;
    }

    setSaving(true);

    try {
      if (editingYearId) {
        // Update an existing academic year.
        const { error: updateError } = await supabase
          .from("academic_years")
          .update({
            name: cleanName,
            start_date: form.start_date,
            end_date: form.end_date,
          })
          .eq("id", editingYearId)
          .eq("institution_id", institutionId);

        if (updateError) {
          throw updateError;
        }

        // If requested, make this year current through the secure RPC.
        if (form.is_current) {
          const { error: currentError } = await supabase.rpc(
            "set_current_academic_year",
            {
              p_institution_id: institutionId,
              p_academic_year_id: editingYearId,
            }
          );

          if (currentError) {
            throw currentError;
          }
        }

        setSuccess("Academic year updated successfully.");
      } else {
        // Create a new academic year through the secure database function.
        const { error: createError } = await supabase.rpc(
          "create_academic_year",
          {
            p_institution_id: institutionId,
            p_name: cleanName,
            p_start_date: form.start_date,
            p_end_date: form.end_date,
            p_set_current: form.is_current,
          }
        );

        if (createError) {
          throw createError;
        }

        setSuccess("New academic year created successfully.");
      }

      closeForm();
      await loadData();
    } catch (err: any) {
      console.error("Academic year save error:", err);
      setError(err.message || "Unable to save academic year.");
    } finally {
      setSaving(false);
    }
  }

  async function handleSetCurrent(year: AcademicYear) {
    if (year.is_current) return;

    const confirmed = window.confirm(
      `Set ${year.name} as the current academic year? The previous current year will no longer be current.`
    );

    if (!confirmed) return;

    setError("");
    setSuccess("");
    setSaving(true);

    try {
      const { error: rpcError } = await supabase.rpc(
        "set_current_academic_year",
        {
          p_institution_id: institutionId,
          p_academic_year_id: year.id,
        }
      );

      if (rpcError) {
        throw rpcError;
      }

      setSuccess(`${year.name} is now the current academic year.`);
      await loadData();
    } catch (err: any) {
      console.error("Set current academic year error:", err);
      setError(err.message || "Unable to change the current academic year.");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(year: AcademicYear) {
    if (year.is_current) {
      setError(
        "You cannot delete the current academic year. Set another year as current first."
      );
      return;
    }

    const confirmed = window.confirm(
      `Are you sure you want to delete ${year.name}?\n\nThis may not be possible if classes, students, fees or other records are linked to this academic year.`
    );

    if (!confirmed) return;

    setError("");
    setSuccess("");
    setSaving(true);

    try {
      const { error: deleteError } = await supabase
        .from("academic_years")
        .delete()
        .eq("id", year.id)
        .eq("institution_id", institutionId);

      if (deleteError) {
        throw deleteError;
      }

      setSuccess(`${year.name} deleted successfully.`);
      await loadData();
    } catch (err: any) {
      console.error("Academic year delete error:", err);
      setError(
        err.message ||
          "Unable to delete this academic year. It may be linked to existing records."
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleSignOut() {
    await supabase.auth.signOut();
    router.replace("/login");
  }

  const currentYear = academicYears.find((year) => year.is_current);

  return (
    <div className="min-h-screen bg-slate-50">
      {/* Header */}
      <header className="flex items-center justify-between border-b border-slate-200 bg-white px-5 py-4 sm:px-8">
        <Link href="/admin" className="flex items-center">
          <Image
            src="/edify-logo.png"
            alt="Edify"
            width={150}
            height={55}
            priority
            className="h-auto w-[125px] object-contain sm:w-[150px]"
          />
        </Link>

        <button
          onClick={handleSignOut}
          className="rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-red-700"
        >
          Sign Out
        </button>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-8 sm:py-8">
        {/* Back link */}
        <Link
          href="/admin"
          className="inline-flex items-center gap-2 text-sm font-medium text-blue-600 hover:text-blue-800"
        >
          <span>←</span>
          <span>Back to Dashboard</span>
        </Link>

        {/* Page heading */}
        <div className="mt-5 flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <h1 className="text-2xl font-bold text-slate-800 sm:text-3xl">
              Academic Year Management
            </h1>
            <p className="mt-2 text-sm text-slate-500">
              Create and manage academic years for your institution.
            </p>
          </div>

          <button
            onClick={openCreateForm}
            disabled={saving || loading}
            className="rounded-lg bg-blue-600 px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            + Add Academic Year
          </button>
        </div>

        {/* Messages */}
        {error && (
          <div className="mt-5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {error}
          </div>
        )}

        {success && (
          <div className="mt-5 rounded-lg border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-700">
            {success}
          </div>
        )}

        {/* Current year summary */}
        {!loading && (
          <div className="mt-6 rounded-xl border border-blue-100 bg-blue-50 p-5">
            <p className="text-sm font-medium text-blue-700">
              Current Academic Year
            </p>
            <div className="mt-1 text-2xl font-bold text-slate-800">
              {currentYear?.name || "Not selected"}
            </div>
            <p className="mt-1 text-sm text-slate-600">
              {currentYear
                ? `${currentYear.start_date} to ${currentYear.end_date}`
                : "Please select an academic year as current."}
            </p>
          </div>
        )}

        {/* Create / Edit form */}
        {showForm && (
          <div className="mt-6 rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
            <div className="mb-5 flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-800">
                {editingYearId ? "Edit Academic Year" : "Create Academic Year"}
              </h2>

              <button
                type="button"
                onClick={closeForm}
                className="text-2xl leading-none text-slate-400 hover:text-slate-700"
                aria-label="Close form"
              >
                ×
              </button>
            </div>

            <form onSubmit={handleSaveYear}>
              <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
                <div>
                  <label className="mb-2 block text-sm font-semibold text-slate-700">
                    Academic Year Name *
                  </label>
                  <input
                    type="text"
                    value={form.name}
                    onChange={(e) =>
                      setForm({ ...form, name: e.target.value })
                    }
                    placeholder="Example: 2027-2028"
                    required
                    className="w-full rounded-lg border border-slate-300 px-4 py-3 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                  />
                </div>

                <div>
                  <label className="mb-2 block text-sm font-semibold text-slate-700">
                    Start Date *
                  </label>
                  <input
                    type="date"
                    value={form.start_date}
                    onChange={(e) =>
                      setForm({ ...form, start_date: e.target.value })
                    }
                    required
                    className="w-full rounded-lg border border-slate-300 px-4 py-3 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                  />
                </div>

                <div>
                  <label className="mb-2 block text-sm font-semibold text-slate-700">
                    End Date *
                  </label>
                  <input
                    type="date"
                    value={form.end_date}
                    min={form.start_date || undefined}
                    onChange={(e) =>
                      setForm({ ...form, end_date: e.target.value })
                    }
                    required
                    className="w-full rounded-lg border border-slate-300 px-4 py-3 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                  />
                </div>
              </div>

              <label className="mt-5 flex cursor-pointer items-start gap-3 rounded-lg border border-slate-200 p-4">
                <input
                  type="checkbox"
                  checked={form.is_current}
                  onChange={(e) =>
                    setForm({ ...form, is_current: e.target.checked })
                  }
                  className="mt-1 h-4 w-4 accent-blue-600"
                />
                <span>
                  <span className="block text-sm font-semibold text-slate-800">
                    Set as current academic year
                  </span>
                  <span className="mt-1 block text-xs text-slate-500">
                    The previous current year will be changed to non-current.
                    This will not promote students or change fee records.
                  </span>
                </span>
              </label>

              <div className="mt-6 flex flex-wrap gap-3">
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-lg bg-blue-600 px-6 py-3 text-sm font-semibold text-white transition hover:bg-blue-700 disabled:opacity-50"
                >
                  {saving
                    ? "Saving..."
                    : editingYearId
                      ? "Save Changes"
                      : "Create Academic Year"}
                </button>

                <button
                  type="button"
                  onClick={closeForm}
                  disabled={saving}
                  className="rounded-lg border border-slate-300 px-6 py-3 text-sm font-semibold text-slate-700 transition hover:bg-slate-100"
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        )}

        {/* Academic years table */}
        <div className="mt-7 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-col gap-2 border-b border-slate-200 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
            <h2 className="font-bold text-slate-800">
              All Academic Years
            </h2>
            <span className="text-sm text-slate-500">
              {academicYears.length} academic year
              {academicYears.length === 1 ? "" : "s"}
            </span>
          </div>

          {loading ? (
            <div className="p-10 text-center text-sm text-slate-500">
              Loading academic years...
            </div>
          ) : academicYears.length === 0 ? (
            <div className="p-10 text-center">
              <p className="font-semibold text-slate-700">
                No academic years found.
              </p>
              <p className="mt-2 text-sm text-slate-500">
                Click Add Academic Year to create your first academic year.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[850px] text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-5 py-4 font-semibold">
                      Academic Year
                    </th>
                    <th className="px-5 py-4 font-semibold">Start Date</th>
                    <th className="px-5 py-4 font-semibold">End Date</th>
                    <th className="px-5 py-4 font-semibold">Current Status</th>
                    <th className="px-5 py-4 text-right font-semibold">
                      Actions
                    </th>
                  </tr>
                </thead>

                <tbody className="divide-y divide-slate-100">
                  {academicYears.map((year) => (
                    <tr key={year.id} className="hover:bg-slate-50">
                      <td className="px-5 py-4 font-semibold text-slate-800">
                        {year.name}
                      </td>

                      <td className="px-5 py-4 text-slate-600">
                        {year.start_date}
                      </td>

                      <td className="px-5 py-4 text-slate-600">
                        {year.end_date}
                      </td>

                      <td className="px-5 py-4">
                        {year.is_current ? (
                          <span className="inline-flex rounded-full bg-green-100 px-3 py-1 text-xs font-semibold text-green-700">
                            Current
                          </span>
                        ) : (
                          <span className="inline-flex rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-600">
                            Previous / Upcoming
                          </span>
                        )}
                      </td>

                      <td className="px-5 py-4">
                        <div className="flex flex-wrap justify-end gap-2">
                          {!year.is_current && (
                            <button
                              onClick={() => handleSetCurrent(year)}
                              disabled={saving}
                              className="rounded-md border border-green-200 px-3 py-2 text-xs font-semibold text-green-700 hover:bg-green-50 disabled:opacity-50"
                            >
                              Set Current
                            </button>
                          )}

                          <button
                            onClick={() => openEditForm(year)}
                            disabled={saving}
                            className="rounded-md border border-blue-200 px-3 py-2 text-xs font-semibold text-blue-700 hover:bg-blue-50 disabled:opacity-50"
                          >
                            Edit
                          </button>

                          <button
                            onClick={() => handleDelete(year)}
                            disabled={saving || year.is_current}
                            title={
                              year.is_current
                                ? "Set another year as current before deleting this one."
                                : "Delete academic year"
                            }
                            className="rounded-md border border-red-200 px-3 py-2 text-xs font-semibold text-red-600 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-40"
                          >
                            Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <p className="mt-5 text-xs leading-5 text-slate-500">
          Note: Creating or changing the current academic year does not
          automatically promote students, copy fee structures, or modify
          historical fees, payments, receipts, attendance or results.
        </p>
      </main>
    </div>
  );
}
