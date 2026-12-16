
"use client";

import Image from "next/image";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

type Institution = {
  id: string;
  name: string;
  institution_type: string;
  code: string;
};

const accountTypes = [
  {
    value: "institution_admin",
    label: "Administrator",
    description: "Manage your institution",
    icon: "🏫",
  },
  {
    value: "teacher",
    label: "Teacher / Faculty",
    description: "Access teaching tools",
    icon: "👩‍🏫",
  },
  {
    value: "parent",
    label: "Parent / Guardian",
    description: "View your child's progress",
    icon: "👨‍👩‍👧",
  },
  {
    value: "college_student",
    label: "Student",
    description: "Access your learning portal",
    icon: "🎓",
  },
];

function normalizePhone(phone: string): string {
  return phone.replace(/[^\d+]/g, "");
}

/**
 * Browser-compatible SHA-256.
 *
 * This produces the standard SHA-256 hash of the UTF-8 input.
 * It does not depend on crypto.subtle, so it also works when
 * the ERP is opened over local-network HTTP on a phone.
 */
function sha256(message: string): string {
  const K = new Uint32Array([
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5,
    0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3,
    0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc,
    0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7,
    0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13,
    0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3,
    0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5,
    0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
    0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ]);

  const H = new Uint32Array([
    0x6a09e667,
    0xbb67ae85,
    0x3c6ef372,
    0xa54ff53a,
    0x510e527f,
    0x9b05688c,
    0x1f83d9ab,
    0x5be0cd19,
  ]);

  const bytes = new TextEncoder().encode(message);
  const bitLength = bytes.length * 8;
  const paddedLength = Math.ceil((bytes.length + 9) / 64) * 64;

  const padded = new Uint8Array(paddedLength);
  padded.set(bytes);
  padded[bytes.length] = 0x80;

  const view = new DataView(padded.buffer);

  view.setUint32(paddedLength - 8, Math.floor(bitLength / 0x100000000), false);
  view.setUint32(paddedLength - 4, bitLength >>> 0, false);

  const W = new Uint32Array(64);

  const rotateRight = (value: number, amount: number): number => {
    return (value >>> amount) | (value << (32 - amount));
  };

  for (let offset = 0; offset < paddedLength; offset += 64) {
    for (let i = 0; i < 16; i++) {
      W[i] = view.getUint32(offset + i * 4, false);
    }

    for (let i = 16; i < 64; i++) {
      const x = W[i - 15];
      const y = W[i - 2];

      const sigma0 =
        rotateRight(x, 7) ^
        rotateRight(x, 18) ^
        (x >>> 3);

      const sigma1 =
        rotateRight(y, 17) ^
        rotateRight(y, 19) ^
        (y >>> 10);

      W[i] = (W[i - 16] + sigma0 + W[i - 7] + sigma1) >>> 0;
    }

    let a = H[0];
    let b = H[1];
    let c = H[2];
    let d = H[3];
    let e = H[4];
    let f = H[5];
    let g = H[6];
    let h = H[7];

    for (let i = 0; i < 64; i++) {
      const sum1 =
        rotateRight(e, 6) ^
        rotateRight(e, 11) ^
        rotateRight(e, 25);

      const choice = (e & f) ^ (~e & g);

      const temp1 =
        (h + sum1 + choice + K[i] + W[i]) >>> 0;

      const sum0 =
        rotateRight(a, 2) ^
        rotateRight(a, 13) ^
        rotateRight(a, 22);

      const majority =
        (a & b) ^ (a & c) ^ (b & c);

      const temp2 = (sum0 + majority) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    H[0] = (H[0] + a) >>> 0;
    H[1] = (H[1] + b) >>> 0;
    H[2] = (H[2] + c) >>> 0;
    H[3] = (H[3] + d) >>> 0;
    H[4] = (H[4] + e) >>> 0;
    H[5] = (H[5] + f) >>> 0;
    H[6] = (H[6] + g) >>> 0;
    H[7] = (H[7] + h) >>> 0;
  }

  return Array.from(H)
    .map((value) => value.toString(16).padStart(8, "0"))
    .join("");
}

function generateParentLoginEmail(
  institutionId: string,
  phone: string
): string {
  const normalizedPhone = normalizePhone(phone);
  const input = `${institutionId}:${normalizedPhone}`;
  const hash = sha256(input);

  return `parent.${hash}@login.edify.invalid`;
}

export default function LoginPage() {
  const router = useRouter();

  const [institutions, setInstitutions] = useState<Institution[]>([]);
  const [institutionId, setInstitutionId] = useState("");
  const [role, setRole] = useState("institution_admin");

  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");

  const [showPassword, setShowPassword] = useState(false);
  const [loadingInstitutions, setLoadingInstitutions] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const selectedInstitution = institutions.find(
    (item) => item.id === institutionId
  );

  const isSchool =
    selectedInstitution?.institution_type === "school";

  const availableAccountTypes = accountTypes.filter((type) => {
    if (type.value === "parent") return isSchool;
    return true;
  });

  useEffect(() => {
    let isMounted = true;

    async function loadInstitutions() {
      try {
        const { data, error: institutionError } = await supabase.rpc(
          "get_login_institutions"
        );

        if (!isMounted) return;

        if (institutionError) {
          setError(
            "Unable to load institutions: " + institutionError.message
          );
        } else {
          setInstitutions(data || []);
        }
      } catch (err) {
        if (!isMounted) return;

        setError(
          err instanceof Error
            ? err.message
            : "Unable to load institutions."
        );
      } finally {
        if (isMounted) {
          setLoadingInstitutions(false);
        }
      }
    }

    loadInstitutions();

    return () => {
      isMounted = false;
    };
  }, []);

  async function handleLogin(
    e: React.FormEvent<HTMLFormElement>
  ) {
    e.preventDefault();
    setError("");

    if (!institutionId) {
      setError("Please select your institution.");
      return;
    }

    if (!selectedInstitution) {
      setError("Invalid institution selection.");
      return;
    }

    if (
      role === "parent" &&
      selectedInstitution.institution_type !== "school"
    ) {
      setError("Parent login is available for schools only.");
      return;
    }

    if (role === "parent") {
      const normalizedPhone = normalizePhone(phone);

      if (!/^\+?\d{7,15}$/.test(normalizedPhone)) {
        setError("Please enter a valid parent phone number.");
        return;
      }
    }

    if (role !== "parent" && !email.trim()) {
      setError("Please enter your email address.");
      return;
    }

    if (!password) {
      setError("Please enter your password.");
      return;
    }

    setLoading(true);

    try {
      let loginEmail = email.trim();

      if (role === "parent") {
        loginEmail = generateParentLoginEmail(
          institutionId,
          phone
        );
      }

      const { data, error: loginError } =
        await supabase.auth.signInWithPassword({
          email: loginEmail,
          password,
        });

      if (loginError || !data.user) {
        throw new Error(
          role === "parent"
            ? "Invalid phone number or password. Please check your details."
            : loginError?.message || "Unable to sign in."
        );
      }

      const {
        data: memberships,
        error: membershipError,
      } = await supabase
        .from("institution_memberships")
        .select("role")
        .eq("user_id", data.user.id)
        .eq("institution_id", institutionId);

      if (membershipError) {
        await supabase.auth.signOut();
        throw membershipError;
      }

      const hasSelectedRole = memberships?.some(
        (membership) => membership.role === role
      );

      if (!hasSelectedRole) {
        await supabase.auth.signOut();

        throw new Error(
          "Your account does not have this role in the selected institution."
        );
      }

      if (role === "teacher") {
        const {
          data: activeStaff,
          error: staffError,
        } = await supabase
          .from("staff")
          .select("id")
          .eq("user_id", data.user.id)
          .eq("institution_id", institutionId)
          .eq("is_active", true)
          .limit(1);

        if (staffError) {
          await supabase.auth.signOut();

          throw new Error(
            "Unable to verify your teacher account: " +
              staffError.message
          );
        }

        if (!activeStaff || activeStaff.length === 0) {
          await supabase.auth.signOut();

          throw new Error(
            "Your teacher account is inactive. Please contact your institution administrator."
          );
        }
      }

      const {
        data: profile,
        error: profileError,
      } = await supabase
        .from("profiles")
        .select("must_change_password")
        .eq("id", data.user.id)
        .single();

      if (profileError) {
        await supabase.auth.signOut();

        throw new Error(
          "Unable to verify your account profile: " +
            profileError.message
        );
      }

      if (profile.must_change_password) {
        router.replace("/change-password");
        return;
      }

      const destinations: Record<string, string> = {
        institution_admin: "/admin",
        teacher: "/teacher",
        parent: "/parent",
        college_student: "/student",
      };

      router.replace(destinations[role]);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Login failed."
      );
    } finally {
      setLoading(false);
    }
  }

  function changeRole(value: string) {
    setRole(value);
    setEmail("");
    setPhone("");
    setPassword("");
    setError("");
  }

  return (
    <main className="relative min-h-screen overflow-hidden bg-[#f3f6fc]">

      {/* Background decoration */}
      <div className="pointer-events-none absolute -left-40 -top-40 h-[550px] w-[550px] rounded-full bg-blue-200/40 blur-[110px]" />
      <div className="pointer-events-none absolute -bottom-48 -right-32 h-[600px] w-[600px] rounded-full bg-indigo-200/40 blur-[120px]" />

      <div className="relative mx-auto flex min-h-screen max-w-[1500px] items-center justify-center px-4 py-8 sm:px-8 lg:px-12">

        <div className="grid w-full max-w-[1250px] overflow-hidden rounded-[30px] border border-white/80 bg-white shadow-[0_30px_100px_rgba(30,64,120,0.13)] lg:min-h-[760px] lg:grid-cols-[0.95fr_1.05fr]">

          {/* LEFT PANEL */}
          <section className="relative flex flex-col justify-between overflow-hidden bg-gradient-to-br from-[#12366f] via-[#194c96] to-[#2867bd] px-7 py-9 text-white sm:px-12 sm:py-12 lg:px-14 lg:py-14">

            <div className="pointer-events-none absolute -right-32 top-20 h-96 w-96 rounded-full border border-white/10" />
            <div className="pointer-events-none absolute -right-16 top-36 h-64 w-64 rounded-full border border-white/10" />
            <div className="pointer-events-none absolute -bottom-40 -left-28 h-96 w-96 rounded-full bg-blue-300/10 blur-3xl" />

            {/* Logo */}
            <div className="relative z-10 inline-flex w-fit rounded-2xl bg-white px-4 py-2 shadow-lg">
              <Image
                src="/edify-logo.png"
                alt="Edify"
                width={190}
                height={75}
                priority
                className="h-auto w-40 object-contain sm:w-48"
              />
            </div>

            {/* Welcome content */}
            <div className="relative z-10 my-12 lg:my-0">

              <div className="mb-7 inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-4 py-2 backdrop-blur">
                <span className="h-2 w-2 rounded-full bg-green-400" />
                <span className="text-[10px] font-bold tracking-[0.2em] text-blue-50">
                  SMART EDUCATION MANAGEMENT
                </span>
              </div>

              <h1 className="max-w-lg text-4xl font-bold leading-[1.17] tracking-tight sm:text-5xl lg:text-[54px]">
                Everything
                <br />
                Education.
                <br />
                <span className="text-blue-200">
                  One Platform.
                </span>
              </h1>

              <p className="mt-7 max-w-md text-sm leading-7 text-blue-100 sm:text-base">
                A smarter way to manage your institution,
                connect teachers and parents, and empower
                every student through one unified platform.
              </p>

              {/* Feature cards */}
              <div className="mt-10 grid grid-cols-2 gap-3">

                <div className="rounded-2xl border border-white/15 bg-white/10 p-4 backdrop-blur-sm">
                  <div className="mb-3 text-2xl">🏫</div>
                  <p className="text-sm font-bold">Administration</p>
                  <p className="mt-1 text-xs text-blue-100">
                    Smarter management
                  </p>
                </div>

                <div className="rounded-2xl border border-white/15 bg-white/10 p-4 backdrop-blur-sm">
                  <div className="mb-3 text-2xl">📚</div>
                  <p className="text-sm font-bold">Academics</p>
                  <p className="mt-1 text-xs text-blue-100">
                    Connected learning
                  </p>
                </div>

                <div className="rounded-2xl border border-white/15 bg-white/10 p-4 backdrop-blur-sm">
                  <div className="mb-3 text-2xl">👨‍👩‍👧</div>
                  <p className="text-sm font-bold">Communication</p>
                  <p className="mt-1 text-xs text-blue-100">
                    Stay connected
                  </p>
                </div>

                <div className="rounded-2xl border border-white/15 bg-white/10 p-4 backdrop-blur-sm">
                  <div className="mb-3 text-2xl">🔐</div>
                  <p className="text-sm font-bold">Secure Access</p>
                  <p className="mt-1 text-xs text-blue-100">
                    Protected accounts
                  </p>
                </div>

              </div>
            </div>

            <div className="relative z-10 border-t border-white/20 pt-6">
              <p className="text-xs text-blue-100/80">
                © 2026 Edify ERP. All rights reserved.
              </p>
            </div>
          </section>

          {/* RIGHT PANEL */}
          <section className="flex items-center justify-center bg-white px-5 py-10 sm:px-10 lg:px-14 lg:py-12">

            <div className="w-full max-w-[460px]">

              {/* Heading */}
              <div className="mb-8">
                <div className="mb-5 inline-flex items-center gap-2 rounded-full bg-blue-50 px-3 py-2">
                  <span className="h-2 w-2 rounded-full bg-blue-600" />
                  <span className="text-[10px] font-bold tracking-[0.17em] text-blue-700">
                    EDIFY INSTITUTION PORTAL
                  </span>
                </div>

                <h2 className="text-3xl font-bold tracking-tight text-[#172b4d] sm:text-[34px]">
                  Welcome back!
                </h2>

                <p className="mt-2 text-sm leading-6 text-slate-500">
                  Sign in to continue to your Edify account.
                </p>
              </div>

              <form
                onSubmit={handleLogin}
                suppressHydrationWarning
                className="space-y-6"
              >

                {/* Institution */}
                <div>
                  <label
                    htmlFor="institution"
                    className="mb-2 block text-sm font-bold text-slate-700"
                  >
                    Select your institution
                  </label>

                  <div className="relative">
                    <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-lg">
                      🏛️
                    </span>

                    <select
                      id="institution"
                      suppressHydrationWarning
                      value={institutionId}
                      onChange={(e) => {
                        setInstitutionId(e.target.value);
                        setRole("institution_admin");
                        setError("");
                        setEmail("");
                        setPhone("");
                        setPassword("");
                      }}
                      required
                      disabled={loadingInstitutions}
                      className="w-full appearance-none rounded-xl border border-slate-200 bg-[#f8faff] py-3.5 pl-12 pr-10 text-sm font-medium text-slate-700 outline-none transition focus:border-blue-500 focus:bg-white focus:ring-4 focus:ring-blue-100 disabled:opacity-50"
                    >
                      <option value="">
                        {loadingInstitutions
                          ? "Loading institutions..."
                          : "Choose your school / college"}
                      </option>

                      {institutions.map((institution) => (
                        <option
                          key={institution.id}
                          value={institution.id}
                        >
                          {institution.name}
                        </option>
                      ))}
                    </select>

                    <span className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-slate-400">
                      ▼
                    </span>
                  </div>
                </div>

                {/* Account type */}
                <div>
                  <div className="mb-3 flex items-center justify-between">
                    <label className="block text-sm font-bold text-slate-700">
                      Select account type
                    </label>
                    <span className="text-[11px] font-medium text-slate-400">
                      Choose one
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    {availableAccountTypes.map((type) => {
                      const selected = role === type.value;

                      const label =
                        type.value === "college_student" && isSchool
                          ? "School Student"
                          : type.label;

                      return (
                        <button
                          key={type.value}
                          type="button"
                          onClick={() => changeRole(type.value)}
                          className={`group relative rounded-2xl border p-3.5 text-left transition-all duration-200 sm:p-4 ${
                            selected
                              ? "border-blue-600 bg-blue-50 shadow-[0_5px_20px_rgba(37,99,235,0.10)] ring-2 ring-blue-100"
                              : "border-slate-200 bg-white hover:border-blue-300 hover:bg-slate-50"
                          }`}
                        >
                          <div className="flex items-start justify-between">
                            <span className="text-2xl">
                              {type.icon}
                            </span>

                            <span
                              className={`flex h-5 w-5 items-center justify-center rounded-full border text-[10px] ${
                                selected
                                  ? "border-blue-600 bg-blue-600 text-white"
                                  : "border-slate-300 text-transparent"
                              }`}
                            >
                              ✓
                            </span>
                          </div>

                          <p
                            className={`mt-3 text-xs font-bold sm:text-sm ${
                              selected
                                ? "text-blue-800"
                                : "text-slate-800"
                            }`}
                          >
                            {label}
                          </p>

                          <p className="mt-1 text-[10px] leading-4 text-slate-500 sm:text-[11px]">
                            {type.description}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Login ID */}
                {role === "parent" ? (
                  <div>
                    <label
                      htmlFor="phone"
                      className="mb-2 block text-sm font-bold text-slate-700"
                    >
                      Registered phone number
                    </label>

                    <input
                      id="phone"
                      suppressHydrationWarning
                      type="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="Enter your registered phone number"
                      autoComplete="tel"
                      required
                      className="w-full rounded-xl border border-slate-200 bg-[#f8faff] px-4 py-3.5 text-sm text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:ring-4 focus:ring-blue-100"
                    />
                  </div>
                ) : (
                  <div>
                    <label
                      htmlFor="email"
                      className="mb-2 block text-sm font-bold text-slate-700"
                    >
                      Email address
                    </label>

                    <input
                      id="email"
                      suppressHydrationWarning
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="Enter your registered email"
                      autoComplete="username"
                      required
                      className="w-full rounded-xl border border-slate-200 bg-[#f8faff] px-4 py-3.5 text-sm text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:ring-4 focus:ring-blue-100"
                    />
                  </div>
                )}

                {/* Password */}
                <div>
                  <div className="mb-2 flex items-center justify-between">
                    <label
                      htmlFor="password"
                      className="block text-sm font-bold text-slate-700"
                    >
                      Password
                    </label>
                  </div>

                  <div className="relative">
                    <input
                      id="password"
                      suppressHydrationWarning
                      type={showPassword ? "text" : "password"}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter your password"
                      autoComplete="current-password"
                      required
                      className="w-full rounded-xl border border-slate-200 bg-[#f8faff] px-4 py-3.5 pr-20 text-sm text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:ring-4 focus:ring-blue-100"
                    />

                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-4 top-1/2 -translate-y-1/2 text-xs font-bold text-blue-700 hover:text-blue-900"
                    >
                      {showPassword ? "Hide" : "Show"}
                    </button>
                  </div>
                </div>

                {/* Error */}
                {error && (
                  <div
                    role="alert"
                    className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm leading-5 text-red-700"
                  >
                    {error}
                  </div>
                )}

                {/* Submit */}
                <button
                  type="submit"
                  disabled={loading || loadingInstitutions}
                  className="flex w-full items-center justify-center gap-3 rounded-xl bg-gradient-to-r from-[#2456a6] to-[#3475d1] px-5 py-4 text-sm font-bold text-white shadow-lg shadow-blue-900/15 transition-all duration-200 hover:-translate-y-0.5 hover:from-[#194788] hover:to-[#2861b5] hover:shadow-xl focus:outline-none focus:ring-4 focus:ring-blue-200 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {loading ? (
                    <>
                      <span className="h-5 w-5 animate-spin rounded-full border-2 border-white/30 border-t-white" />
                      Signing in...
                    </>
                  ) : (
                    <>
                      Sign In to Dashboard
                      <span className="text-lg">→</span>
                    </>
                  )}
                </button>

              </form>

              {/* Footer */}
              <div className="mt-8 border-t border-slate-100 pt-6">
                <div className="flex items-center justify-center gap-2">
                  <span className="text-green-600">●</span>
                  <p className="text-xs font-medium text-slate-500">
                    Secure Institution-Based Authentication
                  </p>
                </div>

                <p className="mt-3 text-center text-[11px] text-slate-400">
                  © 2026 Edify ERP · Powered by Edify
                </p>
              </div>

            </div>
          </section>

        </div>
      </div>
    </main>
  );
}
