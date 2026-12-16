
"use client";

import Image from "next/image";
import Link from "next/link";
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type FormEvent,
} from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

type Student = {
  id: string;
  student_code: string;
  full_name: string;
  is_active: boolean;
};

type Guardian = {
  id: string;
  full_name: string;
  phone: string;
  email: string | null;
  user_id: string | null;
  created_at: string;
};

type GuardianLink = {
  guardian_id: string;
  student_id: string;
  relationship: string;
};

type ParentRow = Guardian & {
  children: string[];
  relationships: string[];
  student_ids: string[];
};

type ParentForm = {
  full_name: string;
  phone: string;
  email: string;
  relationship: string;
  student_ids: string[];
};

type CreatedAccount = {
  parentName: string;
  phone: string;
  temporaryPassword: string;
};

type ResetAccount = {
  parentName: string;
  phone: string;
  temporaryPassword: string;
};

type BulkCreatedAccount = {
  guardian_id: string;
  parent_name: string;
  phone: string;
  temporary_password: string;
};

type BulkFailedRecord = {
  parent_name: string;
  phone: string;
  reason: string;
};

type BulkAccountResult = {
  created: BulkCreatedAccount[];
  skipped: number;
  failed: number;
  total: number;
  failed_records: BulkFailedRecord[];
};

const db = supabase as any;

const inputClass =
  "w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none transition focus:border-blue-600 focus:ring-2 focus:ring-blue-100";

const labelClass = "mb-1.5 block text-sm font-medium text-slate-700";

function emptyForm(): ParentForm {
  return {
    full_name: "",
    phone: "",
    email: "",
    relationship: "Parent",
    student_ids: [],
  };
}

export default function ParentAccountsPage() {
  const router = useRouter();

  const [institutionId, setInstitutionId] = useState("");
  const [institutionName, setInstitutionName] = useState("");

  const [students, setStudents] = useState<Student[]>([]);
  const [parents, setParents] = useState<ParentRow[]>([]);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [bulkCreating, setBulkCreating] = useState(false);

  const [resettingParentId, setResettingParentId] =
    useState<string | null>(null);

  const [deletingParentId, setDeletingParentId] =
    useState<string | null>(null);

  const [search, setSearch] = useState("");
  const [studentSearch, setStudentSearch] = useState("");
  const [showForm, setShowForm] = useState(false);

  const [editingGuardianId, setEditingGuardianId] =
    useState<string | null>(null);

  const [form, setForm] = useState<ParentForm>(emptyForm());

  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const [createdAccount, setCreatedAccount] =
    useState<CreatedAccount | null>(null);

  const [resetAccount, setResetAccount] =
    useState<ResetAccount | null>(null);

  const [bulkAccountResult, setBulkAccountResult] =
    useState<BulkAccountResult | null>(null);

  const isEditing = editingGuardianId !== null;

  const loadParentData = useCallback(async (id: string) => {
    const [
      { data: guardianData, error: guardianError },
      { data: studentData, error: studentError },
      { data: linkData, error: linkError },
    ] = await Promise.all([
      db
        .from("guardians")
        .select("id, full_name, phone, email, user_id, created_at")
        .eq("institution_id", id)
        .order("created_at", { ascending: false }),

      db
        .from("students")
        .select("id, student_code, full_name, is_active")
        .eq("institution_id", id)
        .order("full_name"),

      db
        .from("student_guardians")
        .select("guardian_id, student_id, relationship")
        .eq("institution_id", id),
    ]);

    if (guardianError) throw guardianError;
    if (studentError) throw studentError;
    if (linkError) throw linkError;

    const guardianRows = (guardianData ?? []) as Guardian[];
    const studentRows = (studentData ?? []) as Student[];
    const linkRows = (linkData ?? []) as GuardianLink[];

    setStudents(studentRows);

    const studentMap = new Map<string, Student>();

    studentRows.forEach((student) => {
      studentMap.set(student.id, student);
    });

    const linksByGuardian = new Map<string, GuardianLink[]>();

    linkRows.forEach((link) => {
      const existing = linksByGuardian.get(link.guardian_id) ?? [];
      existing.push(link);
      linksByGuardian.set(link.guardian_id, existing);
    });

    const combined: ParentRow[] = guardianRows.map((guardian) => {
      const guardianLinks = linksByGuardian.get(guardian.id) ?? [];

      const children = guardianLinks
        .map((link) => {
          const student = studentMap.get(link.student_id);

          return student
            ? `${student.full_name} (${student.student_code})`
            : "";
        })
        .filter(Boolean);

      return {
        ...guardian,
        children,
        relationships: guardianLinks.map((link) => link.relationship),
        student_ids: guardianLinks.map((link) => link.student_id),
      };
    });

    setParents(combined);
  }, []);

  useEffect(() => {
    let cancelled = false;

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
          await db
            .from("institution_memberships")
            .select("institution_id, role")
            .eq("user_id", user.id)
            .eq("role", "institution_admin");

        if (membershipError) throw membershipError;

        if (!memberships || memberships.length !== 1) {
          throw new Error(
            "An administrator membership for exactly one institution is required."
          );
        }

        const id = memberships[0].institution_id;

        const { data: institution, error: institutionError } =
          await db
            .from("institutions")
            .select("name")
            .eq("id", id)
            .single();

        if (institutionError) throw institutionError;

        if (cancelled) return;

        setInstitutionId(id);
        setInstitutionName(institution.name);

        await loadParentData(id);
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error
              ? err.message
              : "Unable to load Parent Account Management."
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void initialize();

    return () => {
      cancelled = true;
    };
  }, [router, loadParentData]);

  const filteredParents = useMemo(() => {
    const searchText = search.trim().toLowerCase();

    if (!searchText) return parents;

    return parents.filter((parent) =>
      [
        parent.full_name,
        parent.phone,
        parent.email ?? "",
        ...parent.children,
      ].some((value) => value.toLowerCase().includes(searchText))
    );
  }, [parents, search]);

  const availableStudents = useMemo(
    () =>
      students.filter(
        (student) =>
          student.is_active || form.student_ids.includes(student.id)
      ),
    [students, form.student_ids]
  );

  const filteredStudents = useMemo(() => {
    const searchText = studentSearch.trim().toLowerCase();

    if (!searchText) return availableStudents;

    return availableStudents.filter(
      (student) =>
        student.full_name.toLowerCase().includes(searchText) ||
        student.student_code.toLowerCase().includes(searchText)
    );
  }, [availableStudents, studentSearch]);

  const activeStudents = students.filter((student) => student.is_active);

  const parentsWithAccounts = parents.filter(
    (parent) => Boolean(parent.user_id)
  ).length;

  const parentsWithoutAccounts = parents.length - parentsWithAccounts;

  function openAddForm() {
    setEditingGuardianId(null);
    setForm(emptyForm());
    setStudentSearch("");
    setError("");
    setSuccess("");
    setShowForm(true);
  }

  function openEditForm(parent: ParentRow) {
    setEditingGuardianId(parent.id);

    setForm({
      full_name: parent.full_name,
      phone: parent.phone,
      email: parent.email ?? "",
      relationship: parent.relationships[0] || "Parent",
      student_ids: [...parent.student_ids],
    });

    setStudentSearch("");
    setError("");
    setSuccess("");
    setShowForm(true);
  }

  function closeForm() {
    if (saving) return;

    setShowForm(false);
    setEditingGuardianId(null);
    setForm(emptyForm());
    setStudentSearch("");
    setError("");
  }

  function toggleStudent(studentId: string) {
    setForm((current) => ({
      ...current,
      student_ids: current.student_ids.includes(studentId)
        ? current.student_ids.filter((id) => id !== studentId)
        : [...current.student_ids, studentId],
    }));
  }

  async function getAccessToken() {
    const {
      data: { session },
      error: sessionError,
    } = await supabase.auth.getSession();

    if (sessionError) throw sessionError;

    if (!session?.access_token) {
      throw new Error("Your session has expired. Please sign in again.");
    }

    return session.access_token;
  }

  // DELETE PARENT: removes the parent and their linked student records.
  async function handleDeleteParent(parent: ParentRow) {
    if (!institutionId || deletingParentId) return;

    const confirmed = window.confirm(
      `Are you sure you want to permanently delete ${parent.full_name}?\n\nTheir parent record and student links will be deleted. This action cannot be undone.`
    );

    if (!confirmed) return;

    setError("");
    setSuccess("");
    setDeletingParentId(parent.id);

    try {
      const accessToken = await getAccessToken();

      const response = await fetch("/api/admin/parents/delete", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          institutionId,
          guardianId: parent.id,
        }),
      });

      const result = await response.json().catch(() => ({}));

      if (!response.ok || !result.success) {
        throw new Error(result.error || "Unable to delete this parent.");
      }

      // Remove the deleted parent immediately from the visible table.
      setParents((currentParents) =>
        currentParents.filter((item) => item.id !== parent.id)
      );

      setSuccess(`${parent.full_name} was deleted successfully.`);

      // Reload database records so all counts and linked data are refreshed.
      try {
        await loadParentData(institutionId);
      } catch {
        setError(
          "The parent was deleted, but the table could not refresh. Please refresh the page."
        );
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to delete this parent."
      );
    } finally {
      setDeletingParentId(null);
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    setError("");
    setSuccess("");

    if (!institutionId) {
      setError("Institution information is missing.");
      return;
    }

    if (!form.full_name.trim()) {
      setError("Please enter the parent's full name.");
      return;
    }

    if (!form.phone.trim()) {
      setError("Phone number is compulsory.");
      return;
    }

    if (!form.student_ids.length) {
      setError("Please select at least one student.");
      return;
    }

    if (form.email.trim()) {
      const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

      if (!emailPattern.test(form.email.trim())) {
        setError("Please enter a valid email address.");
        return;
      }
    }

    try {
      setSaving(true);

      const accessToken = await getAccessToken();

      if (isEditing && editingGuardianId) {
        const response = await fetch("/api/admin/parents/update", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${accessToken}`,
          },
          body: JSON.stringify({
            institutionId,
            guardianId: editingGuardianId,
            fullName: form.full_name.trim(),
            phone: form.phone.trim(),
            email: form.email.trim(),
            relationship: form.relationship,
            studentIds: form.student_ids,
          }),
        });

        const result = await response.json();

        if (!response.ok || !result.success) {
          throw new Error(result.error || "Unable to update parent details.");
        }

        setSuccess("Parent details updated successfully.");
        setShowForm(false);
        setEditingGuardianId(null);
        setForm(emptyForm());
        setStudentSearch("");

        await loadParentData(institutionId);
      } else {
        const response = await fetch("/api/admin/parents/create", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${accessToken}`,
          },
          body: JSON.stringify({
            fullName: form.full_name.trim(),
            phone: form.phone.trim(),
            email: form.email.trim(),
            relationship: form.relationship,
            studentIds: form.student_ids,
          }),
        });

        const result = await response.json();

        if (!response.ok || !result.success) {
          throw new Error(result.error || "Unable to create parent account.");
        }

        const createdParent = result.parent;

        if (!createdParent?.temporaryPassword) {
          throw new Error(
            "The API did not return the temporary password in the expected format."
          );
        }

        setCreatedAccount({
          parentName: createdParent.fullName || form.full_name.trim(),
          phone: createdParent.phone || form.phone.trim(),
          temporaryPassword: createdParent.temporaryPassword,
        });

        setSuccess("Parent account created successfully.");
        setShowForm(false);
        setForm(emptyForm());
        setStudentSearch("");

        await loadParentData(institutionId);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to save parent details."
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleCopyPassword() {
    if (!createdAccount) return;

    try {
      await navigator.clipboard.writeText(createdAccount.temporaryPassword);
      setSuccess("Temporary password copied successfully.");
    } catch {
      setError("Unable to copy the password. Please copy it manually.");
    }
  }

  async function handleResetParentPassword(parent: ParentRow) {
    if (!institutionId || !parent.user_id || resettingParentId) return;

    const confirmed = window.confirm(
      `Reset the password for ${parent.full_name}? Only this parent's password will change. Their current password will stop working.`
    );

    if (!confirmed) return;

    setError("");
    setSuccess("");
    setResettingParentId(parent.id);

    try {
      const accessToken = await getAccessToken();

      const response = await fetch(
        "/api/admin/parent-accounts/reset-password",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${accessToken}`,
          },
          body: JSON.stringify({
            institutionId,
            guardianId: parent.id,
          }),
        }
      );

      const result = await response.json();

      if (!response.ok || !result.success || !result.parent) {
        throw new Error(
          result.error || "Unable to reset this parent's password."
        );
      }

      setResetAccount({
        parentName: result.parent.parent_name,
        phone: result.parent.phone,
        temporaryPassword: result.parent.temporary_password,
      });

      if (result.warning) setError(result.warning);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to reset this parent's password."
      );
    } finally {
      setResettingParentId(null);
    }
  }

  async function handleCopyResetPassword() {
    if (!resetAccount) return;

    try {
      await navigator.clipboard.writeText(resetAccount.temporaryPassword);
      setSuccess("Temporary password copied successfully.");
    } catch {
      setError("Unable to copy the password. Please copy it manually.");
    }
  }

  async function handleCreateMissingAccounts() {
    if (!institutionId || bulkCreating || parentsWithoutAccounts === 0) {
      return;
    }

    const confirmed = window.confirm(
      "Create login accounts for existing parents who do not have one? Parents with existing accounts will not be changed."
    );

    if (!confirmed) return;

    setError("");
    setSuccess("");
    setBulkCreating(true);

    try {
      const accessToken = await getAccessToken();

      const response = await fetch(
        "/api/admin/parent-accounts/create-missing",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${accessToken}`,
          },
          body: JSON.stringify({ institution_id: institutionId }),
        }
      );

      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(
          result.error || "Unable to create existing parent login accounts."
        );
      }

      const createdAccounts = Array.isArray(result.created)
        ? (result.created as BulkCreatedAccount[])
        : [];

      const failedRecords = Array.isArray(result.failed_records)
        ? (result.failed_records as BulkFailedRecord[])
        : [];

      setBulkAccountResult({
        created: createdAccounts,
        skipped: Number(result.skipped ?? 0),
        failed: Number(result.failed ?? failedRecords.length),
        total: Number(result.total ?? createdAccounts.length),
        failed_records: failedRecords,
      });

      await loadParentData(institutionId);

      if (createdAccounts.length === 0 && failedRecords.length === 0) {
        setSuccess(
          result.message || "There are no eligible parent accounts to create."
        );
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to create existing parent login accounts."
      );
    } finally {
      setBulkCreating(false);
    }
  }

  async function handleCopyAllBulkPasswords() {
    if (!bulkAccountResult?.created.length) return;

    const credentials = bulkAccountResult.created
      .map(
        (account) =>
          `Parent: ${account.parent_name}\nPhone: ${account.phone}\nTemporary Password: ${account.temporary_password}`
      )
      .join("\n\n");

    try {
      await navigator.clipboard.writeText(credentials);
      setSuccess("All generated parent credentials copied successfully.");
    } catch {
      setError("Unable to copy the credentials. Please copy them manually.");
    }
  }

  async function handleLogout() {
    await supabase.auth.signOut();
    router.replace("/login");
  }

  return (
    <div className="min-h-screen bg-[#f5f8fc]">
      <header className="flex items-center justify-between border-b border-slate-200 bg-white px-6 py-4 sm:px-10">
        <Image
          src="/edify-logo.png"
          alt="Edify"
          width={180}
          height={70}
          priority
          className="h-auto w-40 object-contain object-left"
        />

        <button
          type="button"
          onClick={handleLogout}
          className="rounded-lg bg-red-50 px-5 py-2.5 text-sm font-semibold text-red-600 transition hover:bg-red-100"
        >
          Sign Out
        </button>
      </header>

      <main className="mx-auto max-w-7xl px-6 py-8 sm:px-10">
        <div>
          <Link
            href="/admin"
            className="text-sm font-medium text-blue-700 hover:underline"
          >
            ← Back to Dashboard
          </Link>

          <h1 className="mt-3 text-2xl font-bold text-slate-800 sm:text-3xl">
            Parent Account Management
          </h1>

          <p className="mt-2 text-sm text-slate-500">
            Manage parent accounts and connect parents with their children.
          </p>

          {institutionName && (
            <p className="mt-2 text-sm font-medium text-slate-600">
              Institution: {institutionName}
            </p>
          )}
        </div>

        {error && (
          <div className="mt-6 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {error}
          </div>
        )}

        {success && !createdAccount && !bulkAccountResult && !resetAccount && (
          <div className="mt-6 rounded-xl border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-700">
            {success}
          </div>
        )}

        <section className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <p className="text-sm font-medium text-slate-500">Total Parents</p>
            <p className="mt-2 text-3xl font-bold text-slate-800">
              {loading ? "—" : parents.length}
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <p className="text-sm font-medium text-slate-500">
              Login Accounts Created
            </p>
            <p className="mt-2 text-3xl font-bold text-green-600">
              {loading ? "—" : parentsWithAccounts}
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <p className="text-sm font-medium text-slate-500">
              Without Login Accounts
            </p>
            <p className="mt-2 text-3xl font-bold text-orange-600">
              {loading ? "—" : parentsWithoutAccounts}
            </p>
          </div>
        </section>

        <section className="mt-8 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-lg font-bold text-slate-800">
                Parent and Guardian Records
              </h2>
              <p className="mt-1 text-sm text-slate-500">
                View parents, their contact details and linked students.
              </p>
            </div>

            <div className="flex flex-col gap-2 sm:flex-row">
              <button
                type="button"
                onClick={handleCreateMissingAccounts}
                disabled={loading || bulkCreating || parentsWithoutAccounts === 0}
                className="rounded-lg border border-blue-200 bg-blue-50 px-5 py-2.5 text-sm font-semibold text-blue-700 transition hover:bg-blue-100 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {bulkCreating
                  ? "Creating Login Accounts..."
                  : `Create Missing Login Accounts (${parentsWithoutAccounts})`}
              </button>

              <button
                type="button"
                onClick={openAddForm}
                disabled={loading || activeStudents.length === 0}
                className="rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                + Add Parent Account
              </button>
            </div>
          </div>

          <div className="mt-6">
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search parent name, phone, email or student..."
              className={inputClass}
            />
          </div>

          {loading ? (
            <div className="py-16 text-center text-sm text-slate-500">
              Loading parent accounts...
            </div>
          ) : parents.length === 0 ? (
            <div className="mt-6 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-5 py-12 text-center">
              <div className="text-4xl">👨‍👩‍👧‍👦</div>
              <h3 className="mt-3 font-semibold text-slate-800">
                No Parent Records Found
              </h3>
              <p className="mt-2 text-sm text-slate-500">
                Add a parent account to connect a guardian with a student.
              </p>
            </div>
          ) : filteredParents.length === 0 ? (
            <div className="py-12 text-center text-sm text-slate-500">
              No parents match your search.
            </div>
          ) : (
            <div className="mt-6 overflow-x-auto">
              <table className="w-full min-w-[1100px] border-collapse text-left">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50">
                    <th className="px-4 py-3 text-xs font-semibold uppercase tracking-wide text-slate-500">
                      Parent Details
                    </th>
                    <th className="px-4 py-3 text-xs font-semibold uppercase tracking-wide text-slate-500">
                      Phone Number
                    </th>
                    <th className="px-4 py-3 text-xs font-semibold uppercase tracking-wide text-slate-500">
                      Email
                    </th>
                    <th className="px-4 py-3 text-xs font-semibold uppercase tracking-wide text-slate-500">
                      Linked Students
                    </th>
                    <th className="px-4 py-3 text-xs font-semibold uppercase tracking-wide text-slate-500">
                      Login Status
                    </th>
                    <th className="px-4 py-3 text-xs font-semibold uppercase tracking-wide text-slate-500">
                      Actions
                    </th>
                  </tr>
                </thead>

                <tbody>
                  {filteredParents.map((parent) => (
                    <tr
                      key={parent.id}
                      className="border-b border-slate-100 transition hover:bg-slate-50"
                    >
                      <td className="px-4 py-4">
                        <p className="font-semibold text-slate-800">
                          {parent.full_name}
                        </p>
                        <p className="mt-1 text-xs text-slate-400">
                          Parent ID: {parent.id.slice(0, 8)}
                        </p>
                      </td>

                      <td className="px-4 py-4 text-sm text-slate-700">
                        {parent.phone}
                      </td>

                      <td className="px-4 py-4 text-sm text-slate-600">
                        {parent.email || "Not provided"}
                      </td>

                      <td className="px-4 py-4">
                        {parent.children.length > 0 ? (
                          <div className="space-y-1">
                            {parent.children.map((child, index) => (
                              <p
                                key={`${parent.id}-${index}`}
                                className="text-sm text-slate-700"
                              >
                                {child}
                              </p>
                            ))}
                          </div>
                        ) : (
                          <span className="text-sm text-slate-400">
                            No student linked
                          </span>
                        )}
                      </td>

                      <td className="px-4 py-4">
                        {parent.user_id ? (
                          <span className="inline-flex rounded-full bg-green-50 px-3 py-1 text-xs font-semibold text-green-700">
                            Account Created
                          </span>
                        ) : (
                          <span className="inline-flex rounded-full bg-orange-50 px-3 py-1 text-xs font-semibold text-orange-700">
                            No Login Account
                          </span>
                        )}
                      </td>

                      <td className="px-4 py-4">
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => openEditForm(parent)}
                            disabled={
                              saving ||
                              resettingParentId !== null ||
                              deletingParentId !== null
                            }
                            className="whitespace-nowrap rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-semibold text-blue-700 transition hover:bg-blue-100 disabled:opacity-50"
                          >
                            Edit
                          </button>

                          {parent.user_id && (
                            <button
                              type="button"
                              onClick={() => handleResetParentPassword(parent)}
                              disabled={
                                resettingParentId !== null ||
                                deletingParentId !== null
                              }
                              className="whitespace-nowrap rounded-lg border border-orange-200 bg-orange-50 px-3 py-2 text-xs font-semibold text-orange-700 transition hover:bg-orange-100 disabled:opacity-50"
                            >
                              {resettingParentId === parent.id
                                ? "Resetting..."
                                : "Reset Password"}
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => handleDeleteParent(parent)}
                            disabled={
                              deletingParentId !== null ||
                              saving ||
                              resettingParentId !== null
                            }
                            className="whitespace-nowrap rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700 transition hover:bg-red-100 disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            {deletingParentId === parent.id
                              ? "Deleting..."
                              : "Delete"}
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

        {showForm && (
          <div className="fixed inset-0 z-40 flex items-center justify-center overflow-y-auto bg-slate-950/50 p-4">
            <div className="my-auto w-full max-w-2xl rounded-2xl bg-white shadow-2xl">
              <div className="flex items-center justify-between border-b border-slate-200 px-6 py-5">
                <div>
                  <h2 className="text-xl font-bold text-slate-800">
                    {isEditing ? "Edit Parent Details" : "Add Parent Account"}
                  </h2>
                  <p className="mt-1 text-sm text-slate-500">
                    {isEditing
                      ? "Update parent details and their linked students."
                      : "Enter parent details and select their children."}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={closeForm}
                  disabled={saving}
                  className="rounded-lg px-3 py-2 text-xl text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-50"
                  aria-label="Close form"
                >
                  ×
                </button>
              </div>

              <form onSubmit={handleSubmit}>
                <div className="max-h-[70vh] space-y-5 overflow-y-auto px-6 py-6">
                  <div>
                    <label className={labelClass}>Parent Full Name *</label>
                    <input
                      type="text"
                      required
                      value={form.full_name}
                      onChange={(event) =>
                        setForm((current) => ({
                          ...current,
                          full_name: event.target.value,
                        }))
                      }
                      placeholder="Enter parent's full name"
                      className={inputClass}
                    />
                  </div>

                  <div>
                    <label className={labelClass}>Phone Number *</label>
                    <input
                      type="tel"
                      required
                      value={form.phone}
                      onChange={(event) =>
                        setForm((current) => ({
                          ...current,
                          phone: event.target.value,
                        }))
                      }
                      placeholder="Enter parent's phone number"
                      className={inputClass}
                    />
                    <p className="mt-1.5 text-xs text-slate-500">
                      Parents will use this phone number to log in.
                    </p>
                  </div>

                  <div>
                    <label className={labelClass}>
                      Email Address (Optional)
                    </label>
                    <input
                      type="email"
                      value={form.email}
                      onChange={(event) =>
                        setForm((current) => ({
                          ...current,
                          email: event.target.value,
                        }))
                      }
                      placeholder="Enter email address (optional)"
                      className={inputClass}
                    />
                    <p className="mt-1 text-xs text-slate-500">
                      This email address will be saved in the parent's contact
                      details.
                    </p>
                  </div>

                  <div>
                    <label className={labelClass}>Relationship</label>
                    <select
                      value={form.relationship}
                      onChange={(event) =>
                        setForm((current) => ({
                          ...current,
                          relationship: event.target.value,
                        }))
                      }
                      className={inputClass}
                    >
                      <option value="Parent">Parent</option>
                      <option value="Father">Father</option>
                      <option value="Mother">Mother</option>
                      <option value="Guardian">Guardian</option>
                      <option value="Other">Other</option>
                    </select>
                  </div>

                  <div>
                    <div className="mb-2 flex items-center justify-between gap-3">
                      <label className="text-sm font-semibold text-slate-800">
                        Link Students *
                      </label>
                      <span className="text-xs font-medium text-blue-600">
                        {form.student_ids.length} selected
                      </span>
                    </div>

                    <p className="mb-3 text-xs text-slate-500">
                      Select students belonging to this institution. Existing
                      linked students remain selectable even if inactive.
                    </p>

                    {availableStudents.length === 0 ? (
                      <div className="rounded-lg border border-orange-200 bg-orange-50 p-4 text-sm text-orange-700">
                        No students are available.
                      </div>
                    ) : (
                      <div className="space-y-3">
                        <input
                          type="search"
                          value={studentSearch}
                          onChange={(event) =>
                            setStudentSearch(event.target.value)
                          }
                          placeholder="Search student by name or student code..."
                          className={inputClass}
                        />

                        <div className="flex items-center justify-between gap-3">
                          <p className="text-xs text-slate-500">
                            {filteredStudents.length} student(s) found
                          </p>

                          {studentSearch && (
                            <button
                              type="button"
                              onClick={() => setStudentSearch("")}
                              className="text-xs font-semibold text-blue-600 hover:text-blue-800"
                            >
                              Clear Search
                            </button>
                          )}
                        </div>

                        <div className="max-h-64 space-y-2 overflow-y-auto rounded-xl border border-slate-200 p-3">
                          {filteredStudents.length === 0 ? (
                            <div className="py-8 text-center text-sm text-slate-500">
                              No students match your search.
                            </div>
                          ) : (
                            filteredStudents.map((student) => (
                              <label
                                key={student.id}
                                className="flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2.5 transition hover:bg-slate-50"
                              >
                                <input
                                  type="checkbox"
                                  checked={form.student_ids.includes(student.id)}
                                  onChange={() => toggleStudent(student.id)}
                                  className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                                />

                                <span className="min-w-0">
                                  <span className="block text-sm font-medium text-slate-800">
                                    {student.full_name}
                                  </span>
                                  <span className="mt-0.5 block text-xs text-slate-500">
                                    Student Code: {student.student_code}
                                    {!student.is_active && (
                                      <span className="ml-2 font-semibold text-orange-600">
                                        Inactive
                                      </span>
                                    )}
                                  </span>
                                </span>
                              </label>
                            ))
                          )}
                        </div>
                      </div>
                    )}
                  </div>

                  {!isEditing && (
                    <div className="rounded-xl border border-blue-100 bg-blue-50 p-4">
                      <p className="text-sm font-semibold text-blue-900">
                        Parent Login Information
                      </p>
                      <p className="mt-1 text-xs leading-5 text-blue-800">
                        Edify will generate a temporary password automatically.
                        The parent will use their phone number and temporary
                        password to sign in, then change their password.
                      </p>
                    </div>
                  )}

                  {isEditing && (
                    <div className="rounded-xl border border-amber-100 bg-amber-50 p-4">
                      <p className="text-sm font-semibold text-amber-900">
                        Login Account
                      </p>
                      <p className="mt-1 text-xs leading-5 text-amber-800">
                        If this parent already has a login account, changing
                        their phone number will also update the phone number
                        used for future sign-ins.
                      </p>
                    </div>
                  )}

                  {error && (
                    <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                      {error}
                    </div>
                  )}
                </div>

                <div className="flex flex-col-reverse gap-3 border-t border-slate-200 px-6 py-5 sm:flex-row sm:justify-end">
                  <button
                    type="button"
                    onClick={closeForm}
                    disabled={saving}
                    className="rounded-lg border border-slate-300 px-5 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
                  >
                    Cancel
                  </button>

                  <button
                    type="submit"
                    disabled={saving || availableStudents.length === 0}
                    className="rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {saving
                      ? isEditing
                        ? "Saving Changes..."
                        : "Creating Account..."
                      : isEditing
                        ? "Save Changes"
                        : "Create Parent Account"}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {bulkAccountResult && (
          <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-950/50 p-4">
            <div className="my-auto w-full max-w-3xl rounded-2xl bg-white p-6 shadow-2xl">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h2 className="text-xl font-bold text-slate-800">
                    Existing Parent Account Results
                  </h2>
                  <p className="mt-1 text-sm text-slate-500">
                    Review the generated login credentials below. Existing login
                    accounts were not changed.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setBulkAccountResult(null);
                    setSuccess("");
                    setError("");
                  }}
                  className="rounded-lg px-3 py-2 text-xl text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                  aria-label="Close results"
                >
                  ×
                </button>
              </div>

              <div className="mt-5 grid gap-3 sm:grid-cols-3">
                <div className="rounded-xl border border-green-200 bg-green-50 p-4">
                  <p className="text-xs font-medium text-green-700">
                    Accounts Created
                  </p>
                  <p className="mt-1 text-2xl font-bold text-green-800">
                    {bulkAccountResult.created.length}
                  </p>
                </div>

                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                  <p className="text-xs font-medium text-slate-600">Skipped</p>
                  <p className="mt-1 text-2xl font-bold text-slate-800">
                    {bulkAccountResult.skipped}
                  </p>
                </div>

                <div className="rounded-xl border border-red-200 bg-red-50 p-4">
                  <p className="text-xs font-medium text-red-700">Failed</p>
                  <p className="mt-1 text-2xl font-bold text-red-800">
                    {bulkAccountResult.failed}
                  </p>
                </div>
              </div>

              {bulkAccountResult.created.length > 0 && (
                <div className="mt-6">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <h3 className="font-semibold text-slate-800">
                        Generated Parent Credentials
                      </h3>
                      <p className="mt-1 text-xs text-slate-500">
                        Copy and securely share each temporary password.
                        Parents must change it after signing in.
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={handleCopyAllBulkPasswords}
                      className="rounded-lg bg-blue-50 px-4 py-2 text-sm font-semibold text-blue-700 transition hover:bg-blue-100"
                    >
                      Copy All Credentials
                    </button>
                  </div>

                  <div className="mt-3 max-h-72 space-y-3 overflow-y-auto rounded-xl border border-slate-200 p-3">
                    {bulkAccountResult.created.map((account) => (
                      <div
                        key={account.guardian_id}
                        className="rounded-lg border border-slate-200 bg-slate-50 p-4"
                      >
                        <p className="font-semibold text-slate-800">
                          {account.parent_name}
                        </p>
                        <p className="mt-1 text-sm text-slate-600">
                          Phone: {account.phone}
                        </p>
                        <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs font-medium text-slate-500">
                            Temporary Password
                          </span>
                          <span className="rounded-md border border-blue-200 bg-white px-3 py-1.5 font-mono text-base font-bold tracking-widest text-blue-700">
                            {account.temporary_password}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {bulkAccountResult.failed_records.length > 0 && (
                <div className="mt-6">
                  <h3 className="font-semibold text-red-700">
                    Records That Need Attention
                  </h3>
                  <div className="mt-3 max-h-48 space-y-2 overflow-y-auto rounded-xl border border-red-200 bg-red-50 p-3">
                    {bulkAccountResult.failed_records.map((record, index) => (
                      <div key={`${record.phone}-${index}`} className="text-sm">
                        <p className="font-semibold text-red-800">
                          {record.parent_name} ({record.phone || "No phone"})
                        </p>
                        <p className="mt-0.5 text-red-700">{record.reason}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <p className="mt-5 text-xs leading-5 text-orange-700">
                Temporary passwords are shown only in this results window.
                Copy and share them securely before closing it.
              </p>

              <button
                type="button"
                onClick={() => {
                  setBulkAccountResult(null);
                  setSuccess("");
                  setError("");
                }}
                className="mt-6 w-full rounded-lg bg-blue-600 px-5 py-3 text-sm font-semibold text-white transition hover:bg-blue-700"
              >
                Done
              </button>
            </div>
          </div>
        )}

        {resetAccount && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
            <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
              <div className="text-center">
                <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-green-100 text-2xl text-green-700">
                  ✓
                </div>

                <h2 className="mt-4 text-xl font-bold text-slate-800">
                  Password Reset Successfully
                </h2>

                <p className="mt-2 text-sm text-slate-500">
                  New login credentials for {resetAccount.parentName}
                </p>
              </div>

              <div className="mt-6 space-y-4 rounded-xl border border-slate-200 bg-slate-50 p-4">
                <div>
                  <p className="text-xs font-medium text-slate-500">
                    Parent Phone Number
                  </p>
                  <p className="mt-1 font-semibold text-slate-800">
                    {resetAccount.phone}
                  </p>
                </div>

                <div>
                  <p className="text-xs font-medium text-slate-500">
                    New Temporary Password
                  </p>
                  <div className="mt-2 flex items-center justify-between gap-3 rounded-lg border border-blue-200 bg-white px-3 py-3">
                    <span className="font-mono text-lg font-bold tracking-widest text-blue-700">
                      {resetAccount.temporaryPassword}
                    </span>
                    <button
                      type="button"
                      onClick={handleCopyResetPassword}
                      className="rounded-md bg-blue-50 px-3 py-2 text-xs font-semibold text-blue-700 transition hover:bg-blue-100"
                    >
                      Copy
                    </button>
                  </div>
                </div>
              </div>

              <p className="mt-4 text-xs leading-5 text-orange-700">
                Only this parent's password was changed. Their previous
                password no longer works. Share this temporary password
                securely. They must create a new password after signing in.
              </p>

              <button
                type="button"
                onClick={() => {
                  setResetAccount(null);
                  setSuccess("");
                  setError("");
                }}
                className="mt-6 w-full rounded-lg bg-blue-600 px-5 py-3 text-sm font-semibold text-white transition hover:bg-blue-700"
              >
                Done
              </button>
            </div>
          </div>
        )}

        {createdAccount && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
            <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
              <div className="text-center">
                <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-green-100 text-2xl text-green-700">
                  ✓
                </div>

                <h2 className="mt-4 text-xl font-bold text-slate-800">
                  Parent Account Created!
                </h2>

                <p className="mt-2 text-sm text-slate-500">
                  Login credentials for {createdAccount.parentName}
                </p>
              </div>

              <div className="mt-6 space-y-4 rounded-xl border border-slate-200 bg-slate-50 p-4">
                <div>
                  <p className="text-xs font-medium text-slate-500">
                    Parent Phone Number
                  </p>
                  <p className="mt-1 font-semibold text-slate-800">
                    {createdAccount.phone}
                  </p>
                </div>

                <div>
                  <p className="text-xs font-medium text-slate-500">
                    Temporary Password
                  </p>
                  <div className="mt-2 flex items-center justify-between gap-3 rounded-lg border border-blue-200 bg-white px-3 py-3">
                    <span className="font-mono text-lg font-bold tracking-widest text-blue-700">
                      {createdAccount.temporaryPassword}
                    </span>
                    <button
                      type="button"
                      onClick={handleCopyPassword}
                      className="rounded-md bg-blue-50 px-3 py-2 text-xs font-semibold text-blue-700 transition hover:bg-blue-100"
                    >
                      Copy
                    </button>
                  </div>
                </div>
              </div>

              <p className="mt-4 text-xs leading-5 text-orange-700">
                Please share this temporary password securely with the parent.
                It will not be shown again after closing this window.
              </p>

              <button
                type="button"
                onClick={() => {
                  setCreatedAccount(null);
                  setSuccess("");
                  setError("");
                }}
                className="mt-6 w-full rounded-lg bg-blue-600 px-5 py-3 text-sm font-semibold text-white transition hover:bg-blue-700"
              >
                Done
              </button>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
