
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export async function POST(request: NextRequest) {
  try {
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const publishableKey =
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

    if (!supabaseUrl || !publishableKey || !serviceRoleKey) {
      return NextResponse.json(
        { error: "Server environment variables are missing." },
        { status: 500 }
      );
    }

    const body = await request.json();

    const phone =
      typeof body.phone === "string" ? body.phone.trim() : "";

    const password =
      typeof body.password === "string" ? body.password : "";

    const institutionId =
      typeof body.institution_id === "string"
        ? body.institution_id
        : "";

    if (!phone || !password || !institutionId) {
      return NextResponse.json(
        {
          error: "Phone number, password and institution are required.",
        },
        { status: 400 }
      );
    }

    if (phone.length > 30 || password.length > 128) {
      return NextResponse.json(
        { error: "Invalid login credentials." },
        { status: 400 }
      );
    }

    const authClient = createClient(
      supabaseUrl,
      publishableKey,
      {
        auth: {
          autoRefreshToken: false,
          persistSession: false,
        },
      }
    );

    const adminClient = createClient(
      supabaseUrl,
      serviceRoleKey,
      {
        auth: {
          autoRefreshToken: false,
          persistSession: false,
        },
      }
    );

    // Find the guardian using the selected institution and phone.
    const { data: guardians, error: guardianError } =
      await adminClient
        .from("guardians")
        .select("id, user_id")
        .eq("institution_id", institutionId)
        .eq("phone", phone)
        .limit(2);

    if (guardianError) {
      console.error("Parent lookup error:", guardianError);

      return NextResponse.json(
        { error: "Unable to verify parent login." },
        { status: 500 }
      );
    }

    // A phone number must identify exactly one guardian.
    if (!guardians || guardians.length !== 1 || !guardians[0].user_id) {
      return NextResponse.json(
        { error: "Invalid phone number or password." },
        { status: 401 }
      );
    }

    const guardian = guardians[0];

    // Verify that this user has the parent role in this institution.
    const { data: membership, error: membershipError } =
      await adminClient
        .from("institution_memberships")
        .select("id")
        .eq("institution_id", institutionId)
        .eq("user_id", guardian.user_id)
        .eq("role", "parent")
        .maybeSingle();

    if (membershipError) {
      console.error("Parent membership error:", membershipError);

      return NextResponse.json(
        { error: "Unable to verify parent login." },
        { status: 500 }
      );
    }

    if (!membership) {
      return NextResponse.json(
        { error: "Invalid phone number or password." },
        { status: 401 }
      );
    }

    // Retrieve the linked Supabase Auth account.
    const { data: userData, error: userError } =
      await adminClient.auth.admin.getUserById(guardian.user_id);

    if (userError || !userData.user?.email) {
      return NextResponse.json(
        { error: "Invalid phone number or password." },
        { status: 401 }
      );
    }

    // Authenticate with the existing email/password system.
    const { data: loginData, error: loginError } =
      await authClient.auth.signInWithPassword({
        email: userData.user.email,
        password,
      });

    if (loginError || !loginData.session || !loginData.user) {
      return NextResponse.json(
        { error: "Invalid phone number or password." },
        { status: 401 }
      );
    }

    return NextResponse.json({
      success: true,
      session: loginData.session,
    });
  } catch (error) {
    console.error("Parent login error:", error);

    return NextResponse.json(
      { error: "An unexpected error occurred during parent login." },
      { status: 500 }
    );
  }
}