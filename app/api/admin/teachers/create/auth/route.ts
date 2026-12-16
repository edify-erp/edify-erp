
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { randomBytes } from "node:crypto";

export async function POST(request: NextRequest) {
  try {
    const authorization = request.headers.get("authorization");

    if (!authorization?.startsWith("Bearer ")) {
      return NextResponse.json(
        { error: "Unauthorized." },
        { status: 401 }
      );
    }

    const accessToken = authorization.slice(7);

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
    const publishableKey =
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!;
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

    if (!supabaseUrl || !publishableKey || !serviceRoleKey) {
      throw new Error("Server environment variables are missing.");
    }

    const authClient = createClient(
      supabaseUrl,
      publishableKey,
      {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
        },
      }
    );

    const adminClient = createClient(
      supabaseUrl,
      serviceRoleKey,
      {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
        },
      }
    );

    // Verify the person requesting the reset
    const { data: authData, error: authError } =
      await authClient.auth.getUser(accessToken);

    if (authError || !authData.user) {
      return NextResponse.json(
        { error: "Your login session is invalid." },
        { status: 401 }
      );
    }

    const adminUserId = authData.user.id;

    const body = await request.json();
    const staffId = body.staffId;

    if (typeof staffId !== "string" || !staffId.trim()) {
      return NextResponse.json(
        { error: "Invalid staff ID." },
        { status: 400 }
      );
    }

    // Find the selected staff record
    const { data: staff, error: staffError } = await adminClient
      .from("staff")
      .select("id, institution_id, user_id, full_name, is_active")
      .eq("id", staffId)
      .single();

    if (staffError || !staff) {
      return NextResponse.json(
        { error: "Staff record not found." },
        { status: 404 }
      );
    }

    // Verify institution administrator access
    const { data: membership, error: membershipError } =
      await adminClient
        .from("institution_memberships")
        .select("id")
        .eq("user_id", adminUserId)
        .eq("institution_id", staff.institution_id)
        .eq("role", "institution_admin")
        .maybeSingle();

    if (membershipError || !membership) {
      return NextResponse.json(
        { error: "You are not authorized to reset this account." },
        { status: 403 }
      );
    }

    if (!staff.user_id) {
      return NextResponse.json(
        { error: "This staff member does not have a linked login account." },
        { status: 400 }
      );
    }

    if (!staff.is_active) {
      return NextResponse.json(
        { error: "Activate this staff member before resetting the password." },
        { status: 400 }
      );
    }

    // Generate a secure temporary password
    const temporaryPassword =
      randomBytes(18).toString("base64url") + "Aa1!";

    // Reset the existing Auth user's password
    const { error: updateError } =
      await adminClient.auth.admin.updateUserById(
        staff.user_id,
        { password: temporaryPassword }
      );

    if (updateError) {
      throw updateError;
    }

    // Require password change at next login
    const { error: profileError } = await adminClient
      .from("profiles")
      .upsert(
        {
          id: staff.user_id,
          must_change_password: true,
        },
        { onConflict: "id" }
      );

    if (profileError) {
      throw profileError;
    }

    return NextResponse.json({
      message: `Password reset successfully for ${staff.full_name}.`,
      temporaryPassword,
    });
  } catch (error) {
    console.error("Teacher password reset error:", error);

    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Unable to reset teacher password.",
      },
      { status: 500 }
    );
  }
}
