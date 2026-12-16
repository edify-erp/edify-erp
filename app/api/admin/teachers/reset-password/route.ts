
import { NextRequest, NextResponse } from "next/server";
import { randomInt } from "crypto";
import { createClient } from "@supabase/supabase-js";

function generateTemporaryPassword(): string {
  const letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  const digits = "0123456789";

  const characters = [
    letters[randomInt(letters.length)],
    letters[randomInt(letters.length)],
    letters[randomInt(letters.length)],
    digits[randomInt(digits.length)],
    digits[randomInt(digits.length)],
    digits[randomInt(digits.length)],
    digits[randomInt(digits.length)],
  ];

  for (let i = characters.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [characters[i], characters[j]] = [
      characters[j],
      characters[i],
    ];
  }

  return characters.join("");
}

export async function POST(request: NextRequest) {
  try {
    const authHeader = request.headers.get("authorization");

    if (!authHeader?.startsWith("Bearer ")) {
      return NextResponse.json(
        { error: "Unauthorized. Please log in again." },
        { status: 401 }
      );
    }

    const accessToken = authHeader.substring(7);

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const publishableKey =
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

    if (!supabaseUrl || !publishableKey || !serviceRoleKey) {
      return NextResponse.json(
        { error: "Supabase environment variables are missing." },
        { status: 500 }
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

    const {
      data: { user },
      error: userError,
    } = await authClient.auth.getUser(accessToken);

    if (userError || !user) {
      return NextResponse.json(
        { error: "Invalid session. Please log in again." },
        { status: 401 }
      );
    }

    const body = await request.json();
    const staffId = body.staffId || body.staff_id;

    if (
      typeof staffId !== "string" ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        staffId
      )
    ) {
      return NextResponse.json(
        { error: "A valid staff ID is required." },
        { status: 400 }
      );
    }

    const { data: staff, error: staffError } = await adminClient
      .from("staff")
      .select(
        "id, institution_id, user_id, full_name, is_active"
      )
      .eq("id", staffId)
      .maybeSingle();

    if (staffError || !staff) {
      return NextResponse.json(
        { error: "Teacher record not found." },
        { status: 404 }
      );
    }

    const { data: membership, error: membershipError } =
      await adminClient
        .from("institution_memberships")
        .select("id")
        .eq("institution_id", staff.institution_id)
        .eq("user_id", user.id)
        .eq("role", "institution_admin")
        .maybeSingle();

    if (membershipError || !membership) {
      return NextResponse.json(
        {
          error:
            "You are not authorized to reset this account.",
        },
        { status: 403 }
      );
    }

    if (!staff.is_active) {
      return NextResponse.json(
        { error: "This teacher account is inactive." },
        { status: 400 }
      );
    }

    if (!staff.user_id) {
      return NextResponse.json(
        {
          error:
            "This teacher has no linked login account.",
        },
        { status: 400 }
      );
    }

    const temporaryPassword = generateTemporaryPassword();

    const { error: passwordError } =
      await adminClient.auth.admin.updateUserById(
        staff.user_id,
        { password: temporaryPassword }
      );

    if (passwordError) {
      return NextResponse.json(
        {
          error:
            "Password reset failed: " + passwordError.message,
        },
        { status: 500 }
      );
    }

    const { error: profileError } = await adminClient
      .from("profiles")
      .upsert(
        {
          id: staff.user_id,
          full_name: staff.full_name,
          must_change_password: true,
        },
        { onConflict: "id" }
      );

    if (profileError) {
      console.error("Profile update error:", profileError);

      return NextResponse.json(
        {
          error:
            "Password was reset, but the password-change requirement could not be updated. Contact your administrator.",
        },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      message: "Teacher password reset successfully.",
      teacherName: staff.full_name,
      temporaryPassword,
    });
  } catch (error) {
    console.error("Reset password error:", error);

    return NextResponse.json(
      { error: "An unexpected server error occurred." },
      { status: 500 }
    );
  }
}
