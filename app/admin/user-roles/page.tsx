
"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

type Role =
  | "institution_admin"
  | "teacher"
  | "parent"
  | "college_student";

type Membership = {
  id: string;
  institution_id: string;
  user_id: string;
  role: Role;
  created_at: string;
};

type UserProfile = {
  id: string;
  full_name: string;
  must_change_password: boolean;
};

type StaffRecord = {
  user_id: string | null;
  full_name: string;
  employee_code: string;
  is_active: boolean;
  is_archived: boolean;
};

type StudentRecord = {
  user_id: string | null;
  full_name: string;
  student_code: string;
  is_active: boolean;
};

type GuardianRecord = {
  user_id: string | null;
  full_name: string;
  phone: string;
};

type UserRow = {
  membership: Membership;
  name: string;
  email: string;
  reference: string;
  status: string;
  mustChangePassword: boolean;
};

const roleLabels: Record<Role, string> = {
  institution_admin: "Institution Administrator",
  teacher: "Teacher / Faculty",
  parent: "School Parent / Guardian",
  college_student: "College Student",
};

const roleColors: Record<Role, string> = {
  institution_admin: "bg-purple-100 text-purple-700",
  teacher: "bg-blue-100 text-blue-700",
  parent: "bg-amber-100 text-amber-700",
  college_student: "bg-green-100 text-green-700",
};

const roles: Role[] = [
  "institution_admin",
  "teacher",
  "parent",
  "college_student",
];

export default function UserRolesPage() {
  const router = useRouter();

  const [institutionId, setInstitutionId] = useState("");
  const [institutionName, setInstitutionName] = useState("");
  const [users, setUsers] = useState<UserRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState("");
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const loadUsers = useCallback(async () => {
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
        .eq("role", "institution_admin")
        .limit(2);

      if (membershipError) throw membershipError;

      if (!memberships || memberships.length !== 1) {
        throw new Error(
          "Your account must have exactly one institution administrator membership."
        );
      }

      const currentInstitutionId = memberships[0].institution_id;
      setInstitutionId(currentInstitutionId);

      const { data: institution, error: institutionError } = await supabase
        .from("institutions")
        .select("name")
        .eq("id", currentInstitutionId)
        .single();

      if (institutionError) throw institutionError;

      setInstitutionName(institution.name);

      const { data: membershipRows, error: rowsError } = await supabase
        .from("institution_memberships")
        .select("id, institution_id, user_id, role, created_at")
        .eq("institution_id", currentInstitutionId)
        .order("created_at", { ascending: false });

      if (rowsError) throw rowsError;

      const rows = (membershipRows || []) as Membership[];
      const userIds = [...new Set(rows.map((item) => item.user_id))];

      if (userIds.length === 0) {
        setUsers([]);
        return;
      }

      const [
        profileResult,
        staffResult,
        studentResult,
        guardianResult,
      ] = await Promise.all([
        supabase
          .from("profiles")
          .select("id, full_name, must_change_password")
          .in("id", userIds),

        supabase
          .from("staff")
          .select("user_id, full_name, employee_code, is_active, is_archived")
          .eq("institution_id", currentInstitutionId)
          .in("user_id", userIds),

        supabase
          .from("students")
          .select("user_id, full_name, student_code, is_active")
          .eq("institution_id", currentInstitutionId)
          .in("user_id", userIds),

        supabase
          .from("guardians")
          .select("user_id, full_name, phone")
          .eq("institution_id", currentInstitutionId)
          .in("user_id", userIds),
      ]);

      if (profileResult.error) throw profileResult.error;
      if (staffResult.error) throw staffResult.error;
      if (studentResult.error) throw studentResult.error;
      if (guardianResult.error) throw guardianResult.error;

      const profileMap = new Map<string, UserProfile>(
        ((profileResult.data || []) as UserProfile[]).map((item) => [
          item.id,
          item,
        ])
      );

      const staffMap = new Map<string, StaffRecord>();
      ((staffResult.data || []) as StaffRecord[]).forEach((item) => {
        if (item.user_id) staffMap.set(item.user_id, item);
      });

      const studentMap = new Map<string, StudentRecord>();
      ((studentResult.data || []) as StudentRecord[]).forEach((item) => {
        if (item.user_id) studentMap.set(item.user_id, item);
      });

      const guardianMap = new Map<string, GuardianRecord>();
      ((guardianResult.data || []) as GuardianRecord[]).forEach((item) => {
        if (item.user_id) guardianMap.set(item.user_id, item);
      });

      const mappedUsers: UserRow[] = rows.map((membership) => {
        const profile = profileMap.get(membership.user_id);
        const staff = staffMap.get(membership.user_id);
        const student = studentMap.get(membership.user_id);
        const guardian = guardianMap.get(membership.user_id);

        const name =
          profile?.full_name ||
          staff?.full_name ||
          student?.full_name ||
          guardian?.full_name ||
          "Name not available";

        let reference = "";
        let status = "Account linked";

        if (staff) {
          reference = staff.employee_code;
          status = staff.is_archived
            ? "Archived"
            : staff.is_active
              ? "Active"
              : "Inactive";
        } else if (student) {
          reference = student.student_code;
          status = student.is_active ? "Active" : "Inactive";
        } else if (guardian) {
          reference = guardian.phone || "";
        }

        return {
          membership,
          name,
          email: "",
          reference,
          status,
          mustChangePassword: profile?.must_change_password ?? false,
        };
      });

      setUsers(mappedUsers);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to load user roles."
      );
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    void loadUsers();
  }, [loadUsers]);

  async function changeRole(user: UserRow, newRole: Role) {
    const membership = user.membership;

    if (membership.role === newRole) return;

    setError("");
    setSuccess("");

    if (membership.role === "institution_admin" &&
        newRole !== "institution_admin") {
      const adminCount = users.filter(
        (item) => item.membership.role === "institution_admin"
      ).length;

      if (adminCount <= 1) {
        setError(
          "You cannot remove the last Institution Administrator. Assign another administrator first."
        );
        return;
      }
    }

    const confirmed = window.confirm(
      `Change ${user.name}'s role from "${roleLabels[membership.role]}" to "${roleLabels[newRole]}"?`
    );

    if (!confirmed) return;

    setSavingId(membership.id);

    try {
      const {
        data: { user: currentUser },
        error: authError,
      } = await supabase.auth.getUser();

      if (authError || !currentUser) {
        router.replace("/login");
        return;
      }

      const { data: currentMemberships, error: currentError } =
        await supabase
          .from("institution_memberships")
          .select("institution_id, role")
          .eq("user_id", currentUser.id)
          .eq("role", "institution_admin")
          .limit(2);

      if (currentError) throw currentError;

      if (
        !currentMemberships ||
        currentMemberships.length !== 1 ||
        currentMemberships[0].institution_id !== institutionId
      ) {
        throw new Error("Administrator access verification failed.");
      }

      const { error: updateError } = await supabase
        .from("institution_memberships")
        .update({ role: newRole })
        .eq("id", membership.id)
        .eq("institution_id", institutionId);

      if (updateError) throw updateError;

      setSuccess(`Role updated for ${user.name}.`);
      await loadUsers();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to update the user's role."
      );
    } finally {
      setSavingId("");
    }
  }

  async function handleSignOut() {
    await supabase.auth.signOut();
    router.replace("/login");
  }

  const filteredUsers = useMemo(() => {
    const term = search.trim().toLowerCase();

    return users.filter((user) => {
      const matchesSearch =
        !term ||
        user.name.toLowerCase().includes(term) ||
        user.membership.user_id.toLowerCase().includes(term) ||
        user.reference.toLowerCase().includes(term);

      const matchesRole =
        roleFilter === "all" || user.membership.role === roleFilter;

      const matchesStatus =
        statusFilter === "all" ||
        (statusFilter === "active" && user.status === "Active") ||
        (statusFilter === "inactive" &&
          ["Inactive", "Archived"].includes(user.status));

      return matchesSearch && matchesRole && matchesStatus;
    });
  }, [users, search, roleFilter, statusFilter]);

  const adminCount = users.filter(
    (user) => user.membership.role === "institution_admin"
  ).length;

  const activeCount = users.filter(
    (user) => user.status === "Active"
  ).length;

  const inputClass =
    "w-full rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-sm text-gray-800 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100";

  return (
    <div className="min-h-screen bg-gray-50">
      <header className="flex h-20 items-center justify-between border-b border-gray-200 bg-white px-5 shadow-sm sm:px-8">
        <Link href="/admin">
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
          onClick={handleSignOut}
          className="rounded-lg bg-red-50 px-4 py-2 text-sm font-semibold text-red-600 hover:bg-red-100"
        >
          Sign Out
        </button>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-7 sm:px-8">
        <Link
          href="/admin"
          className="inline-flex items-center gap-2 text-sm font-medium text-blue-600 hover:text-blue-800"
        >
          ← Back to Dashboard
        </Link>

        <div className="mb-7 mt-5">
          <h1 className="text-2xl font-bold text-gray-900 sm:text-3xl">
            User Roles & Permissions
          </h1>
          <p className="mt-2 text-sm text-gray-500">
            Manage roles and review accounts belonging to your institution.
          </p>
          {institutionName && (
            <p className="mt-2 text-sm font-semibold text-gray-700">
              Institution: {institutionName}
            </p>
          )}
        </div>

        {loading ? (
          <div className="rounded-xl border bg-white p-12 text-center">
            <div className="mx-auto h-9 w-9 animate-spin rounded-full border-4 border-blue-100 border-t-blue-600" />
            <p className="mt-4 text-sm text-gray-500">
              Loading users and roles...
            </p>
          </div>
        ) : (
          <>
            <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {[
                { label: "Total Accounts", value: users.length },
                { label: "Administrators", value: adminCount },
                { label: "Active Accounts", value: activeCount },
                { label: "Inactive / Archived", value: users.length - activeCount },
              ].map((item) => (
                <div
                  key={item.label}
                  className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm"
                >
                  <p className="text-sm text-gray-500">{item.label}</p>
                  <p className="mt-2 text-2xl font-bold text-gray-900">
                    {item.value}
                  </p>
                </div>
              ))}
            </div>

            <div className="mb-6 rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
              <h2 className="mb-4 text-lg font-bold text-gray-900">
                Search and Filter Users
              </h2>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                <input
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Search name, user ID or reference..."
                  className={inputClass}
                />

                <select
                  value={roleFilter}
                  onChange={(event) => setRoleFilter(event.target.value)}
                  className={inputClass}
                >
                  <option value="all">All Roles</option>
                  {roles.map((role) => (
                    <option key={role} value={role}>
                      {roleLabels[role]}
                    </option>
                  ))}
                </select>

                <select
                  value={statusFilter}
                  onChange={(event) => setStatusFilter(event.target.value)}
                  className={inputClass}
                >
                  <option value="all">All Account Statuses</option>
                  <option value="active">Active</option>
                  <option value="inactive">Inactive / Archived</option>
                </select>
              </div>
            </div>

            {error && (
              <div className="mb-5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                {error}
              </div>
            )}

            {success && (
              <div className="mb-5 rounded-lg border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-700">
                {success}
              </div>
            )}

            <div className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
              <div className="flex flex-col justify-between gap-2 border-b border-gray-100 p-5 sm:flex-row sm:items-center">
                <div>
                  <h2 className="text-lg font-bold text-gray-900">
                    Institution User Directory
                  </h2>
                  <p className="mt-1 text-sm text-gray-500">
                    {filteredUsers.length} account(s) found
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => void loadUsers()}
                  className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50"
                >
                  Refresh
                </button>
              </div>

              {filteredUsers.length === 0 ? (
                <div className="p-12 text-center text-sm text-gray-500">
                  No matching user accounts found.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[850px] text-left text-sm">
                    <thead className="bg-gray-50 text-xs uppercase tracking-wide text-gray-500">
                      <tr>
                        <th className="px-5 py-4">User</th>
                        <th className="px-5 py-4">Reference</th>
                        <th className="px-5 py-4">Current Role</th>
                        <th className="px-5 py-4">Account Status</th>
                        <th className="px-5 py-4">Password Status</th>
                        <th className="px-5 py-4">Change Role</th>
                      </tr>
                    </thead>

                    <tbody className="divide-y divide-gray-100">
                      {filteredUsers.map((user) => (
                        <tr key={user.membership.id} className="hover:bg-gray-50">
                          <td className="px-5 py-4">
                            <p className="font-semibold text-gray-900">
                              {user.name}
                            </p>
                            <p className="mt-1 text-xs text-gray-400">
                              {user.membership.user_id}
                            </p>
                          </td>

                          <td className="px-5 py-4 text-gray-600">
                            {user.reference || "—"}
                          </td>

                          <td className="px-5 py-4">
                            <span
                              className={`inline-flex rounded-full px-3 py-1 text-xs font-semibold ${roleColors[user.membership.role]}`}
                            >
                              {roleLabels[user.membership.role]}
                            </span>
                          </td>

                          <td className="px-5 py-4">
                            <span
                              className={`font-medium ${
                                user.status === "Active"
                                  ? "text-green-700"
                                  : user.status === "Inactive" ||
                                      user.status === "Archived"
                                    ? "text-red-600"
                                    : "text-gray-500"
                              }`}
                            >
                              {user.status}
                            </span>
                          </td>

                          <td className="px-5 py-4">
                            {user.mustChangePassword ? (
                              <span className="text-amber-700">
                                Change required
                              </span>
                            ) : (
                              <span className="text-green-700">Updated</span>
                            )}
                          </td>

                          <td className="px-5 py-4">
                            <select
                              value={user.membership.role}
                              disabled={savingId === user.membership.id}
                              onChange={(event) =>
                                void changeRole(
                                  user,
                                  event.target.value as Role
                                )
                              }
                              className="w-52 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm disabled:opacity-50"
                            >
                              {roles.map((role) => (
                                <option key={role} value={role}>
                                  {roleLabels[role]}
                                </option>
                              ))}
                            </select>

                            {savingId === user.membership.id && (
                              <p className="mt-1 text-xs text-blue-600">
                                Updating...
                              </p>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div className="mt-6 rounded-xl border border-blue-100 bg-blue-50 p-5">
              <h3 className="font-semibold text-blue-900">
                Important information
              </h3>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-blue-800">
                <li>Role changes apply to the selected institution membership.</li>
                <li>Login passwords and Supabase Auth accounts are not changed.</li>
                <li>The last institution administrator cannot be demoted.</li>
                <li>Inactive or archived staff and student records are displayed as such.</li>
                <li>Users without linked staff, student or guardian records may show limited account details.</li>
              </ul>
            </div>
          </>
        )}
      </main>
    </div>
  );
}
