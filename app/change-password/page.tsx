
"use client";

import { useState } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

export default function ChangePasswordPage() {
  const router = useRouter();

  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);

  async function handlePasswordChange(
    e: React.FormEvent<HTMLFormElement>
  ) {
    e.preventDefault();
    setMessage("");

    if (password.length < 8) {
      setMessage("Password must contain at least 8 characters.");
      return;
    }

    if (password !== confirmPassword) {
      setMessage("Passwords do not match.");
      return;
    }

    setLoading(true);

    try {
      const {
        data: { session },
        error: sessionError,
      } = await supabase.auth.getSession();

      if (sessionError || !session) {
        setMessage("Your session has expired. Please log in again.");
        return;
      }

      // Identify the logged-in user's institution role.
      const { data: memberships, error: membershipError } =
        await supabase
          .from("institution_memberships")
          .select("role")
          .eq("user_id", session.user.id);

      if (membershipError) {
        setMessage(membershipError.message);
        return;
      }

      if (!memberships || memberships.length !== 1) {
        setMessage(
          "A membership for exactly one institution is required."
        );
        return;
      }

      const role = memberships[0].role;

      const dashboardRoutes: Record<string, string> = {
        institution_admin: "/admin",
        teacher: "/teacher",
        parent: "/parent",
        college_student: "/student",
      };

      const destination = dashboardRoutes[role];

      if (!destination) {
        setMessage("Your account role is not recognized.");
        return;
      }

      // Update the password.
      const { error: passwordError } =
        await supabase.auth.updateUser({
          password,
        });

      if (passwordError) {
        setMessage(passwordError.message);
        return;
      }

      // Mark the first-time password change as completed.
      const response = await fetch(
        "/api/auth/complete-password-change",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${session.access_token}`,
          },
        }
      );

      const result = await response.json();

      if (!response.ok) {
        setMessage(
          result.error || "Could not complete password change."
        );
        return;
      }

      setMessage("Password changed successfully. Redirecting...");

      router.replace(destination);
    } catch {
      setMessage("Something went wrong. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-gray-100 px-4 py-8">
      <div className="w-full max-w-md rounded-xl bg-white p-8 shadow-lg">
        <div className="mb-6 flex justify-center">
          <Image
            src="/edify-logo.png"
            alt="Edify"
            width={180}
            height={75}
            priority
            className="h-16 w-auto object-contain"
          />
        </div>

        <h1 className="mb-2 text-center text-2xl font-bold text-gray-900">
          Change Your Password
        </h1>

        <p className="mb-6 text-center text-sm text-gray-600">
          Please create a new password to continue.
        </p>

        <form
          onSubmit={handlePasswordChange}
          className="space-y-4"
        >
          <div>
            <label className="mb-1 block text-sm font-medium text-gray-700">
              New Password
            </label>

            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              minLength={8}
              autoComplete="new-password"
              className="w-full rounded-lg border border-gray-300 px-3 py-3 outline-none focus:border-blue-600"
              placeholder="Enter new password"
            />
          </div>

          <div>
            <label className="mb-1 block text-sm font-medium text-gray-700">
              Confirm New Password
            </label>

            <input
              type="password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              required
              minLength={8}
              autoComplete="new-password"
              className="w-full rounded-lg border border-gray-300 px-3 py-3 outline-none focus:border-blue-600"
              placeholder="Confirm new password"
            />
          </div>

          {message && (
            <p className="rounded-lg bg-blue-50 p-3 text-sm text-blue-700">
              {message}
            </p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-lg bg-blue-600 px-4 py-3 font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {loading
              ? "Updating Password..."
              : "Update Password"}
          </button>
        </form>
      </div>
    </main>
  );
}
