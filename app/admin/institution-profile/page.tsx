
"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

type Institution = {
  id: string;
  name: string;
  institution_type: string;
  code: string;
  is_active: boolean;
  created_at: string;
  education_level: string | null;
  board_affiliation: string | null;
  address_line: string | null;
  city: string | null;
  state: string | null;
  pincode: string | null;
  phone: string | null;
  email: string | null;
  principal_name: string | null;
  timezone: string | null;
};

type ProfileForm = {
  name: string;
  institution_type: string;
  education_level: string;
  board_affiliation: string;
  address_line: string;
  city: string;
  state: string;
  pincode: string;
  phone: string;
  email: string;
  principal_name: string;
  timezone: string;
};

const emptyForm: ProfileForm = {
  name: "",
  institution_type: "",
  education_level: "",
  board_affiliation: "",
  address_line: "",
  city: "",
  state: "",
  pincode: "",
  phone: "",
  email: "",
  principal_name: "",
  timezone: "Asia/Kolkata",
};

function toForm(institution: Institution): ProfileForm {
  return {
    name: institution.name || "",
    institution_type: institution.institution_type || "",
    education_level: institution.education_level || "",
    board_affiliation: institution.board_affiliation || "",
    address_line: institution.address_line || "",
    city: institution.city || "",
    state: institution.state || "",
    pincode: institution.pincode || "",
    phone: institution.phone || "",
    email: institution.email || "",
    principal_name: institution.principal_name || "",
    timezone: institution.timezone || "Asia/Kolkata",
  };
}

export default function InstitutionProfilePage() {
  const router = useRouter();

  const [institution, setInstitution] = useState<Institution | null>(null);
  const [form, setForm] = useState<ProfileForm>(emptyForm);
  const [originalForm, setOriginalForm] = useState<ProfileForm>(emptyForm);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const loadInstitution = useCallback(async () => {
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
        .select("institution_id")
        .eq("user_id", user.id)
        .eq("role", "institution_admin")
        .limit(2);

      if (membershipError) throw membershipError;

      if (!memberships || memberships.length !== 1) {
        throw new Error(
          "Your account must have exactly one institution administrator membership."
        );
      }

      const institutionId = memberships[0].institution_id;

      const { data, error: institutionError } = await supabase
        .from("institutions")
        .select(
          "id, name, institution_type, code, is_active, created_at, education_level, board_affiliation, address_line, city, state, pincode, phone, email, principal_name, timezone"
        )
        .eq("id", institutionId)
        .single();

      if (institutionError) throw institutionError;

      const loaded = data as Institution;
      const loadedForm = toForm(loaded);

      setInstitution(loaded);
      setForm(loadedForm);
      setOriginalForm(loadedForm);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to load institution details."
      );
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    void loadInstitution();
  }, [loadInstitution]);

  function updateField(field: keyof ProfileForm, value: string) {
    setForm((current) => ({ ...current, [field]: value }));
    setError("");
    setSuccess("");
  }

  function resetChanges() {
    setForm(originalForm);
    setError("");
    setSuccess("");
  }

  async function handleSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!institution) return;

    setError("");
    setSuccess("");

    if (!form.name.trim()) {
      setError("Please enter the institution name.");
      return;
    }

    if (!form.institution_type.trim()) {
      setError("Please enter the institution type.");
      return;
    }

    if (
      form.email.trim() &&
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())
    ) {
      setError("Please enter a valid email address.");
      return;
    }

    if (form.pincode.trim() && !/^[0-9]{6}$/.test(form.pincode.trim())) {
      setError("Please enter a valid 6-digit PIN code.");
      return;
    }

    setSaving(true);

    try {
      const {
        data: { user },
        error: authError,
      } = await supabase.auth.getUser();

      if (authError || !user) {
        router.replace("/login");
        return;
      }

      // Verify the administrator still belongs to this institution.
      const { data: memberships, error: membershipError } = await supabase
        .from("institution_memberships")
        .select("institution_id")
        .eq("user_id", user.id)
        .eq("role", "institution_admin")
        .limit(2);

      if (membershipError) throw membershipError;

      if (
        !memberships ||
        memberships.length !== 1 ||
        memberships[0].institution_id !== institution.id
      ) {
        throw new Error("Institution administrator access could not be verified.");
      }

      const updates = {
        name: form.name.trim(),
        institution_type: form.institution_type.trim(),
        education_level: form.education_level.trim() || null,
        board_affiliation: form.board_affiliation.trim() || null,
        address_line: form.address_line.trim() || null,
        city: form.city.trim() || null,
        state: form.state.trim() || null,
        pincode: form.pincode.trim() || null,
        phone: form.phone.trim() || null,
        email: form.email.trim() || null,
        principal_name: form.principal_name.trim() || null,
        timezone: form.timezone.trim() || "Asia/Kolkata",
      };

      const { data, error: updateError } = await supabase
        .from("institutions")
        .update(updates)
        .eq("id", institution.id)
        .select(
          "id, name, institution_type, code, is_active, created_at, education_level, board_affiliation, address_line, city, state, pincode, phone, email, principal_name, timezone"
        )
        .single();

      if (updateError) throw updateError;

      const savedInstitution = data as Institution;
      const savedForm = toForm(savedInstitution);

      setInstitution(savedInstitution);
      setForm(savedForm);
      setOriginalForm(savedForm);
      setSuccess("Institution profile updated successfully.");
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to save institution details."
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleSignOut() {
    await supabase.auth.signOut();
    router.replace("/login");
  }

  const inputClass =
    "w-full rounded-lg border border-gray-300 bg-white px-4 py-3 text-sm text-gray-800 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100";

  const labelClass = "mb-2 block text-sm font-semibold text-gray-700";

  function renderInput(
    label: string,
    field: keyof ProfileForm,
    options?: {
      placeholder?: string;
      type?: string;
      required?: boolean;
    }
  ) {
    return (
      <div>
        <label className={labelClass} htmlFor={field}>
          {label}
          {options?.required && (
            <span className="ml-1 text-red-500">*</span>
          )}
        </label>
        <input
          id={field}
          type={options?.type || "text"}
          value={form[field]}
          onChange={(event) => updateField(field, event.target.value)}
          placeholder={options?.placeholder || `Enter ${label.toLowerCase()}`}
          required={options?.required}
          className={inputClass}
        />
      </div>
    );
  }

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
          type="button"
          onClick={handleSignOut}
          className="rounded-lg bg-red-50 px-4 py-2 text-sm font-semibold text-red-600 transition hover:bg-red-100"
        >
          Sign Out
        </button>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-7 sm:px-8">
        <Link
          href="/admin"
          className="inline-flex items-center gap-2 text-sm font-medium text-blue-600 hover:text-blue-800"
        >
          <span>←</span>
          Back to Dashboard
        </Link>

        <div className="mb-7 mt-5">
          <h1 className="text-2xl font-bold text-gray-900 sm:text-3xl">
            Institution Profile
          </h1>
          <p className="mt-2 text-sm text-gray-500">
            View and manage your institution information and contact details.
          </p>
        </div>

        {loading ? (
          <div className="rounded-xl border border-gray-200 bg-white p-12 text-center shadow-sm">
            <div className="mx-auto h-9 w-9 animate-spin rounded-full border-4 border-blue-100 border-t-blue-600" />
            <p className="mt-4 text-sm text-gray-500">
              Loading institution profile...
            </p>
          </div>
        ) : error && !institution ? (
          <div className="rounded-xl border border-red-200 bg-red-50 p-5 text-sm text-red-700">
            {error}
            <button
              type="button"
              onClick={() => void loadInstitution()}
              className="ml-3 font-semibold underline"
            >
              Try again
            </button>
          </div>
        ) : institution ? (
          <>
            <div className="mb-6 rounded-xl border border-gray-200 bg-white p-5 shadow-sm sm:p-6">
              <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-gray-400">
                    Institution
                  </p>
                  <h2 className="mt-1 text-xl font-bold text-gray-900">
                    {institution.name}
                  </h2>
                  <p className="mt-1 text-sm text-gray-500">
                    Institution Code:{" "}
                    <span className="font-semibold text-gray-700">
                      {institution.code}
                    </span>
                  </p>
                </div>

                <span
                  className={`inline-flex w-fit items-center rounded-full px-3 py-1.5 text-xs font-semibold ${
                    institution.is_active
                      ? "bg-green-100 text-green-700"
                      : "bg-red-100 text-red-700"
                  }`}
                >
                  {institution.is_active ? "Active Institution" : "Inactive Institution"}
                </span>
              </div>
            </div>

            <form onSubmit={handleSave} className="space-y-6">
              <section className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm sm:p-7">
                <div className="mb-6 border-b border-gray-100 pb-4">
                  <h2 className="text-lg font-bold text-gray-900">
                    Basic Institution Details
                  </h2>
                  <p className="mt-1 text-sm text-gray-500">
                    Main identity and education information.
                  </p>
                </div>

                <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
                  {renderInput("Institution Name", "name", { required: true })}

                  {renderInput("Institution Type", "institution_type", {
                    required: true,
                    placeholder: "e.g. School or College",
                  })}

                  <div>
                    <label className={labelClass} htmlFor="institution_code">
                      Institution Code
                    </label>
                    <input
                      id="institution_code"
                      value={institution.code}
                      readOnly
                      className={`${inputClass} cursor-not-allowed bg-gray-100 text-gray-500`}
                    />
                    <p className="mt-1 text-xs text-gray-400">
                      Institution code cannot be changed here.
                    </p>
                  </div>

                  {renderInput("Education Level", "education_level", {
                    placeholder: "e.g. Primary, Secondary, Higher Secondary",
                  })}

                  {renderInput(
                    "Board / University Affiliation",
                    "board_affiliation",
                    {
                      placeholder: "e.g. CBSE, ICSE, State Board, University",
                    }
                  )}
                </div>
              </section>

              <section className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm sm:p-7">
                <div className="mb-6 border-b border-gray-100 pb-4">
                  <h2 className="text-lg font-bold text-gray-900">
                    Contact Information
                  </h2>
                  <p className="mt-1 text-sm text-gray-500">
                    Official institution contact details.
                  </p>
                </div>

                <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
                  {renderInput("Principal / Head Name", "principal_name")}
                  {renderInput("Contact Phone", "phone", {
                    type: "tel",
                    placeholder: "Enter contact number",
                  })}
                  {renderInput("Official Email", "email", {
                    type: "email",
                    placeholder: "institution@example.com",
                  })}
                </div>
              </section>

              <section className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm sm:p-7">
                <div className="mb-6 border-b border-gray-100 pb-4">
                  <h2 className="text-lg font-bold text-gray-900">
                    Institution Address
                  </h2>
                  <p className="mt-1 text-sm text-gray-500">
                    Registered or main campus address.
                  </p>
                </div>

                <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
                  <div className="md:col-span-2">
                    <label className={labelClass} htmlFor="address_line">
                      Address
                    </label>
                    <textarea
                      id="address_line"
                      rows={3}
                      value={form.address_line}
                      onChange={(event) =>
                        updateField("address_line", event.target.value)
                      }
                      placeholder="Enter complete institution address"
                      className={inputClass}
                    />
                  </div>

                  {renderInput("City", "city")}
                  {renderInput("State", "state")}
                  {renderInput("PIN Code", "pincode", {
                    placeholder: "6-digit PIN code",
                  })}
                </div>
              </section>

              <section className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm sm:p-7">
                <div className="mb-6 border-b border-gray-100 pb-4">
                  <h2 className="text-lg font-bold text-gray-900">
                    Regional Settings
                  </h2>
                  <p className="mt-1 text-sm text-gray-500">
                    Set the timezone used for your institution.
                  </p>
                </div>

                <div className="max-w-xl">
                  {renderInput("Timezone", "timezone", {
                    placeholder: "Asia/Kolkata",
                  })}
                  <p className="mt-2 text-xs text-gray-400">
                    Example: Asia/Kolkata for Indian Standard Time.
                  </p>
                </div>
              </section>

              {error && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                  {error}
                </div>
              )}

              {success && (
                <div className="rounded-lg border border-green-200 bg-green-50 px-4 py-3 text-sm font-medium text-green-700">
                  {success}
                </div>
              )}

              <div className="flex flex-col-reverse justify-end gap-3 pb-8 sm:flex-row">
                <button
                  type="button"
                  onClick={resetChanges}
                  disabled={saving}
                  className="rounded-lg border border-gray-300 bg-white px-6 py-3 text-sm font-semibold text-gray-700 transition hover:bg-gray-100 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  Reset Changes
                </button>

                <button
                  type="submit"
                  disabled={saving || !institution.is_active}
                  className="rounded-lg bg-blue-600 px-7 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {saving ? "Saving..." : "Save Institution Profile"}
                </button>
              </div>
            </form>

            <p className="pb-8 text-xs text-gray-400">
              Institution code and activation status are managed separately
              and cannot be changed from this page.
            </p>
          </>
        ) : (
          <div className="rounded-xl border border-gray-200 bg-white p-8 text-center text-gray-500">
            Institution details could not be found.
          </div>
        )}
      </main>
    </div>
  );
}
