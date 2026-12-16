
"use client";

import { useState } from "react";
import { supabase } from "@/lib/supabase";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("newaistory38@gmail.com");
  const [status, setStatus] = useState("");
  const [loading, setLoading] = useState(false);

  async function sendRecoveryEmail(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setStatus("");

    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/reset-password`,
    });

    if (error) {
      setStatus("Error: " + error.message);
    } else {
      setStatus("Recovery email sent. Open the newest email and follow its link.");
    }

    setLoading(false);
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-100 p-6">
      <div className="w-full max-w-md rounded-xl bg-white p-8 shadow">
        <h1 className="text-2xl font-bold">Reset Your Password</h1>
        <p className="mt-2 text-slate-500">
          We'll send you a secure password recovery link.
        </p>

        <form onSubmit={sendRecoveryEmail} className="mt-6 space-y-4">
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            className="w-full rounded-lg border p-3"
          />

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-lg bg-blue-700 p-3 font-semibold text-white disabled:opacity-50"
          >
            {loading ? "Sending..." : "Send Recovery Email"}
          </button>
        </form>

        {status && (
          <p className="mt-4 rounded-lg bg-slate-100 p-3 text-sm">
            {status}
          </p>
        )}
      </div>
    </main>
  );
}
