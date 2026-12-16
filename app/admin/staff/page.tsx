
"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

type Staff = {
  id: string;
  institution_id: string;
  user_id: string | null;
  employee_code: string;
  full_name: string;
  designation: string;
  email: string | null;
  phone: string | null;
  department: string | null;
  staff_type: string | null;
  joining_date: string | null;
  monthly_salary: number | null;
  is_active: boolean;
  created_at: string;
};

type StaffForm = {
  employee_code: string;
  full_name: string;
  designation: string;
  department: string;
  staff_type: string;
  email: string;
  phone: string;
  joining_date: string;
  monthly_salary: string;
};

const emptyForm: StaffForm = {
  employee_code: "",
  full_name: "",
  designation: "Teacher",
  department: "",
  staff_type: "Permanent",
  email: "",
  phone: "",
  joining_date: "",
  monthly_salary: "",
};

const formatCurrency = (amount: number) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(amount);

const formatDate = (date: string | null) => {
  if (!date) return "—";

  const parsed = new Date(`${date}T00:00:00`);

  if (Number.isNaN(parsed.getTime())) return "—";

  return parsed.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
};

export default function StaffManagementPage() {
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [staff, setStaff] = useState<Staff[]>([]);
  const [institutionId, setInstitutionId] = useState("");
  const [institutionName, setInstitutionName] = useState("");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [showForm, setShowForm] = useState(false);
  const [editingStaff, setEditingStaff] = useState<Staff | null>(null);
  const [form, setForm] = useState<StaffForm>(emptyForm);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const loadStaff = useCallback(async (currentInstitutionId: string) => {
    const { data, error } = await supabase
      .from("staff")
      .select(
        "id,institution_id,user_id,employee_code,full_name,designation,email,phone,department,staff_type,joining_date,monthly_salary,is_active,created_at"
      )
      .eq("institution_id", currentInstitutionId)
      .order("created_at", { ascending: false });

    if (error) throw error;

    setStaff((data ?? []) as Staff[]);
  }, []);

  const initialize = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const { data: authData, error: authError } =
        await supabase.auth.getUser();

      if (authError || !authData.user) {
        router.replace("/login");
        return;
      }

      const { data: profile, error: profileError } = await supabase
        .from("profiles")
        .select("must_change_password")
        .eq("id", authData.user.id)
        .single();

      if (profileError) throw profileError;

      if (profile?.must_change_password) {
        router.replace("/change-password");
        return;
      }

      const { data: memberships, error: membershipError } = await supabase
        .from("institution_memberships")
        .select("institution_id, role")
        .eq("user_id", authData.user.id)
        .eq("role", "institution_admin");

      if (membershipError) throw membershipError;

      if (!memberships || memberships.length !== 1) {
        throw new Error(
          "Your account must have exactly one Institution Admin membership."
        );
      }

      const currentInstitutionId = memberships[0].institution_id;

      const { data: institution, error: institutionError } = await supabase
        .from("institutions")
        .select("name")
        .eq("id", currentInstitutionId)
        .single();

      if (institutionError) throw institutionError;

      setInstitutionId(currentInstitutionId);
      setInstitutionName(institution.name);

      await loadStaff(currentInstitutionId);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to load staff records."
      );
    } finally {
      setLoading(false);
    }
  }, [loadStaff, router]);

  useEffect(() => {
    initialize();
  }, [initialize]);

  const filteredStaff = useMemo(() => {
    const term = search.trim().toLowerCase();

    return staff.filter((member) => {
      const matchesSearch =
        !term ||
        [
          member.employee_code,
          member.full_name,
          member.designation,
          member.department ?? "",
          member.staff_type ?? "",
          member.email ?? "",
          member.phone ?? "",
        ].some((value) => value.toLowerCase().includes(term));

      const matchesStatus =
        statusFilter === "all" ||
        (statusFilter === "active" && member.is_active) ||
        (statusFilter === "inactive" && !member.is_active);

      return matchesSearch && matchesStatus;
    });
  }, [staff, search, statusFilter]);

  const activeCount = staff.filter((member) => member.is_active).length;
  const inactiveCount = staff.length - activeCount;

  const monthlySalaryTotal = staff
    .filter((member) => member.is_active)
    .reduce(
      (total, member) => total + Number(member.monthly_salary ?? 0),
      0
    );

  function openAddForm() {
    setEditingStaff(null);
    setForm(emptyForm);
    setError("");
    setSuccess("");
    setShowForm(true);
  }

  function openEditForm(member: Staff) {
    setEditingStaff(member);

    setForm({
      employee_code: member.employee_code,
      full_name: member.full_name,
      designation: member.designation,
      department: member.department ?? "",
      staff_type: member.staff_type ?? "Permanent",
      email: member.email ?? "",
      phone: member.phone ?? "",
      joining_date: member.joining_date ?? "",
      monthly_salary:
        member.monthly_salary !== null
          ? String(member.monthly_salary)
          : "",
    });

    setError("");
    setSuccess("");
    setShowForm(true);
  }

  function closeForm() {
    if (saving) return;

    setShowForm(false);
    setEditingStaff(null);
    setForm(emptyForm);
    setError("");
  }

  async function handleLogout() {
    await supabase.auth.signOut();
    router.replace("/login");
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    setSaving(true);
    setError("");
    setSuccess("");

    try {
      if (!institutionId) {
        throw new Error("Institution information is missing.");
      }

      const salary =
        form.monthly_salary.trim() === ""
          ? null
          : Number(form.monthly_salary);

      if (
        salary !== null &&
        (!Number.isFinite(salary) || salary < 0)
      ) {
        throw new Error("Please enter a valid non-negative monthly salary.");
      }

      const payload = {
        p_institution_id: institutionId,
        p_employee_code: form.employee_code.trim(),
        p_full_name: form.full_name.trim(),
        p_designation: form.designation.trim(),
        p_email: form.email.trim() || null,
        p_phone: form.phone.trim() || null,
        p_joining_date: form.joining_date || null,
        p_monthly_salary: salary,
      };

      if (editingStaff) {
        const { error: updateError } = await supabase.rpc(
          "update_institution_staff",
          {
            ...payload,
            p_staff_id: editingStaff.id,
            p_is_active: editingStaff.is_active,
          }
        );

        if (updateError) throw updateError;

        setSuccess("Staff member updated successfully.");
      } else {
        const { error: createError } = await supabase.rpc(
          "create_institution_staff",
          payload
        );

        if (createError) throw createError;

        setSuccess("Staff member added successfully.");
      }

      await loadStaff(institutionId);

      setShowForm(false);
      setEditingStaff(null);
      setForm(emptyForm);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to save staff member."
      );
    } finally {
      setSaving(false);
    }
  }

  async function toggleStatus(member: Staff) {
    const confirmed = window.confirm(
      `Are you sure you want to ${
        member.is_active ? "deactivate" : "activate"
      } ${member.full_name}?`
    );

    if (!confirmed) return;

    setError("");
    setSuccess("");

    const { error: updateError } = await supabase.rpc(
      "update_institution_staff",
      {
        p_institution_id: institutionId,
        p_staff_id: member.id,
        p_employee_code: member.employee_code,
        p_full_name: member.full_name,
        p_designation: member.designation,
        p_email: member.email,
        p_phone: member.phone,
        p_is_active: !member.is_active,
        p_joining_date: member.joining_date,
        p_monthly_salary: member.monthly_salary,
      }
    );

    if (updateError) {
      setError(updateError.message);
      return;
    }

    setSuccess(
      `${member.full_name} ${
        member.is_active ? "deactivated" : "activated"
      } successfully.`
    );

    try {
      await loadStaff(institutionId);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to refresh staff records."
      );
    }
  }

  if (loading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-gray-50">
        <p className="text-gray-600">Loading Staff Management...</p>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-gray-50">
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

      <div className="mx-auto max-w-7xl px-5 py-8">
        <div className="mb-6">
          <Link
            href="/admin"
            className="mb-5 inline-flex items-center gap-2 text-sm font-medium text-blue-600 hover:text-blue-800"
          >
            <span aria-hidden="true">←</span> Back to Dashboard
          </Link>

          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="text-2xl font-bold text-gray-900">
                Staff Management
              </h1>
              <p className="mt-1 text-sm text-gray-500">
                {institutionName} · Manage teachers and staff members
              </p>
            </div>

            <button
              onClick={openAddForm}
              className="rounded-lg bg-blue-600 px-5 py-3 text-sm font-semibold text-white hover:bg-blue-700"
            >
              + Add Staff
            </button>
          </div>
        </div>

        {error && (
          <div className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
            {error}
          </div>
        )}

        {success && (
          <div className="mb-4 rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-700">
            {success}
          </div>
        )}

        <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <div className="rounded-xl border bg-white p-5 shadow-sm">
            <p className="text-sm text-gray-500">Total Staff</p>
            <p className="mt-2 text-3xl font-bold text-gray-900">
              {staff.length}
            </p>
          </div>

          <div className="rounded-xl border bg-white p-5 shadow-sm">
            <p className="text-sm text-gray-500">Active Staff</p>
            <p className="mt-2 text-3xl font-bold text-green-600">
              {activeCount}
            </p>
          </div>

          <div className="rounded-xl border bg-white p-5 shadow-sm">
            <p className="text-sm text-gray-500">Inactive Staff</p>
            <p className="mt-2 text-3xl font-bold text-red-600">
              {inactiveCount}
            </p>
          </div>

          <div className="rounded-xl border bg-white p-5 shadow-sm">
            <p className="text-sm text-gray-500">
              Active Monthly Salary Total
            </p>
            <p className="mt-2 text-2xl font-bold text-blue-700">
              {formatCurrency(monthlySalaryTotal)}
            </p>
          </div>
        </div>

        <div className="rounded-xl border bg-white p-5 shadow-sm">
          <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <h2 className="text-lg font-semibold text-gray-900">
              Staff Records
            </h2>

            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search staff..."
                className="w-full rounded-lg border px-4 py-2 text-sm outline-none focus:border-blue-500 sm:w-64"
              />

              <select
                value={statusFilter}
                onChange={(event) => setStatusFilter(event.target.value)}
                className="rounded-lg border px-3 py-2 text-sm outline-none focus:border-blue-500"
                aria-label="Filter staff by status"
              >
                <option value="all">All Staff</option>
                <option value="active">Active Only</option>
                <option value="inactive">Inactive Only</option>
              </select>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[1150px] text-left text-sm">
              <thead className="bg-gray-50 text-gray-600">
                <tr>
                  <th className="px-4 py-3">Employee Code</th>
                  <th className="px-4 py-3">Name</th>
                  <th className="px-4 py-3">Designation</th>
                  <th className="px-4 py-3">Department</th>
                  <th className="px-4 py-3">Joining Date</th>
                  <th className="px-4 py-3">Monthly Salary</th>
                  <th className="px-4 py-3">Phone</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Actions</th>
                </tr>
              </thead>

              <tbody className="divide-y">
                {filteredStaff.map((member) => (
                  <tr key={member.id} className="hover:bg-gray-50">
                    <td className="px-4 py-3 font-medium text-gray-900">
                      {member.employee_code}
                    </td>

                    <td className="px-4 py-3">
                      <div className="font-medium text-gray-900">
                        {member.full_name}
                      </div>
                      <div className="text-xs text-gray-500">
                        {member.email || "No email"}
                      </div>
                    </td>

                    <td className="px-4 py-3">{member.designation}</td>

                    <td className="px-4 py-3">
                      {member.department || "—"}
                    </td>

                    <td className="px-4 py-3">
                      {formatDate(member.joining_date)}
                    </td>

                    <td className="px-4 py-3 font-medium text-gray-900">
                      {member.monthly_salary !== null
                        ? formatCurrency(Number(member.monthly_salary))
                        : "—"}
                    </td>

                    <td className="px-4 py-3">{member.phone || "—"}</td>

                    <td className="px-4 py-3">
                      <span
                        className={`rounded-full px-3 py-1 text-xs font-semibold ${
                          member.is_active
                            ? "bg-green-100 text-green-700"
                            : "bg-red-100 text-red-700"
                        }`}
                      >
                        {member.is_active ? "Active" : "Inactive"}
                      </span>
                    </td>

                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <button
                          onClick={() => openEditForm(member)}
                          className="font-medium text-blue-600 hover:underline"
                        >
                          Edit
                        </button>

                        <button
                          onClick={() => toggleStatus(member)}
                          className="font-medium text-gray-600 hover:underline"
                        >
                          {member.is_active ? "Deactivate" : "Activate"}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}

                {filteredStaff.length === 0 && (
                  <tr>
                    <td
                      colSpan={9}
                      className="px-4 py-10 text-center text-gray-500"
                    >
                      {search || statusFilter !== "all"
                        ? "No matching staff members found."
                        : "No staff members added yet."}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <p className="mt-4 text-xs text-gray-500">
            Showing {filteredStaff.length} of {staff.length} staff members.
          </p>
        </div>
      </div>

      {showForm && (
        <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/40 p-4 sm:items-center">
          <div className="my-4 w-full max-w-2xl rounded-xl bg-white p-6 shadow-xl">
            <div className="mb-5 flex items-center justify-between">
              <div>
                <h2 className="text-xl font-bold text-gray-900">
                  {editingStaff ? "Edit Staff Member" : "Add Staff Member"}
                </h2>
                <p className="mt-1 text-sm text-gray-500">
                  Enter the staff member's employment details.
                </p>
              </div>

              <button
                type="button"
                onClick={closeForm}
                disabled={saving}
                className="text-2xl text-gray-500 hover:text-gray-800 disabled:opacity-50"
                aria-label="Close"
              >
                ×
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-sm font-medium text-gray-700">
                    Employee Code *
                  </label>
                  <input
                    required
                    value={form.employee_code}
                    onChange={(event) =>
                      setForm({ ...form, employee_code: event.target.value })
                    }
                    placeholder="Example: EMP001"
                    className="w-full rounded-lg border px-3 py-2 outline-none focus:border-blue-500"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-sm font-medium text-gray-700">
                    Full Name *
                  </label>
                  <input
                    required
                    value={form.full_name}
                    onChange={(event) =>
                      setForm({ ...form, full_name: event.target.value })
                    }
                    placeholder="Enter full name"
                    className="w-full rounded-lg border px-3 py-2 outline-none focus:border-blue-500"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-sm font-medium text-gray-700">
                    Designation *
                  </label>
                  <select
                    required
                    value={form.designation}
                    onChange={(event) =>
                      setForm({ ...form, designation: event.target.value })
                    }
                    className="w-full rounded-lg border px-3 py-2 outline-none focus:border-blue-500"
                  >
                    <option value="Teacher">Teacher</option>
                    <option value="Principal">Principal</option>
                    <option value="Vice Principal">Vice Principal</option>
                    <option value="Lecturer">Lecturer</option>
                    <option value="Professor">Professor</option>
                    <option value="Accountant">Accountant</option>
                    <option value="Librarian">Librarian</option>
                    <option value="Office Staff">Office Staff</option>
                    <option value="Administrator">Administrator</option>
                    <option value="Other">Other</option>
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-sm font-medium text-gray-700">
                    Department
                  </label>
                  <input
                    value={form.department}
                    onChange={(event) =>
                      setForm({ ...form, department: event.target.value })
                    }
                    placeholder="Example: Mathematics"
                    className="w-full rounded-lg border px-3 py-2 outline-none focus:border-blue-500"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-sm font-medium text-gray-700">
                    Employment Type
                  </label>
                  <select
                    value={form.staff_type}
                    onChange={(event) =>
                      setForm({ ...form, staff_type: event.target.value })
                    }
                    className="w-full rounded-lg border px-3 py-2 outline-none focus:border-blue-500"
                  >
                    <option value="Permanent">Permanent</option>
                    <option value="Contract">Contract</option>
                    <option value="Part-time">Part-time</option>
                    <option value="Temporary">Temporary</option>
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-sm font-medium text-gray-700">
                    Date of Joining
                  </label>
                  <input
                    type="date"
                    value={form.joining_date}
                    onChange={(event) =>
                      setForm({ ...form, joining_date: event.target.value })
                    }
                    className="w-full rounded-lg border px-3 py-2 outline-none focus:border-blue-500"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-sm font-medium text-gray-700">
                    Monthly Salary (₹)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={form.monthly_salary}
                    onChange={(event) =>
                      setForm({ ...form, monthly_salary: event.target.value })
                    }
                    placeholder="Example: 25000"
                    className="w-full rounded-lg border px-3 py-2 outline-none focus:border-blue-500"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-sm font-medium text-gray-700">
                    Phone
                  </label>
                  <input
                    type="tel"
                    value={form.phone}
                    onChange={(event) =>
                      setForm({ ...form, phone: event.target.value })
                    }
                    placeholder="Enter phone number"
                    className="w-full rounded-lg border px-3 py-2 outline-none focus:border-blue-500"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="mb-1 block text-sm font-medium text-gray-700">
                    Email
                  </label>
                  <input
                    type="email"
                    value={form.email}
                    onChange={(event) =>
                      setForm({ ...form, email: event.target.value })
                    }
                    placeholder="Enter email address"
                    className="w-full rounded-lg border px-3 py-2 outline-none focus:border-blue-500"
                  />
                </div>
              </div>

              {error && (
                <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">
                  {error}
                </p>
              )}

              <div className="flex justify-end gap-3 border-t pt-4">
                <button
                  type="button"
                  onClick={closeForm}
                  disabled={saving}
                  className="rounded-lg border px-5 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50"
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-lg bg-blue-600 px-5 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                >
                  {saving
                    ? "Saving..."
                    : editingStaff
                      ? "Update Staff"
                      : "Save Staff"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </main>
  );
}
