
import { NextRequest, NextResponse } from "next/server";
import { randomInt } from "crypto";
import { createClient } from "@supabase/supabase-js";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const publishableKey =
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!;
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;

const adminSupabase = createClient(
  supabaseUrl,
  serviceRoleKey,
  {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  }
);

// Generates 3 uppercase letters and 4 digits in random positions.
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

  // Securely shuffle the seven characters.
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
  let createdUserId: string | null = null;

  try {
    if (!supabaseUrl || !publishableKey || !serviceRoleKey) {
      return NextResponse.json(
        { error: "Server Supabase configuration is incomplete." },
        { status: 500 }
      );
    }

    const authorization = request.headers.get("authorization");

    if (!authorization?.startsWith("Bearer ")) {
      return NextResponse.json(
        { error: "Authentication required." },
        { status: 401 }
      );
    }

    const token = authorization.substring(7);

    const userClient = createClient(
      supabaseUrl,
      publishableKey,
      {
        auth: {
          autoRefreshToken: false,
          persistSession: false,
        },
      }
    );

    const { data: authData, error: authError } =
      await userClient.auth.getUser(token);

    if (authError || !authData.user) {
      return NextResponse.json(
        { error: "Your login session is invalid or expired." },
        { status: 401 }
      );
    }

    const body = await request.json();
    const staffId = body.staffId;

    if (
      typeof staffId !== "string" ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        staffId
      )
    ) {
      return NextResponse.json(
        { error: "A valid staff record is required." },
        { status: 400 }
      );
    }

    const { data: staff, error: staffError } = await adminSupabase
      .from("staff")
      .select(
        "id, institution_id, user_id, full_name, email, is_active"
      )
      .eq("id", staffId)
      .maybeSingle();

    if (staffError || !staff) {
      return NextResponse.json(
        { error: "Staff record not found." },
        { status: 404 }
      );
    }

    const { data: membership, error: membershipError } =
      await adminSupabase
        .from("institution_memberships")
        .select("user_id")
        .eq("institution_id", staff.institution_id)
        .eq("user_id", authData.user.id)
        .eq("role", "institution_admin")
        .maybeSingle();

    if (membershipError || !membership) {
      return NextResponse.json(
        {
          error:
            "You are not authorized to manage this teacher account.",
        },
        { status: 403 }
      );
    }

    if (!staff.is_active) {
      return NextResponse.json(
        {
          error:
            "Activate this staff record before creating an account.",
        },
        { status: 400 }
      );
    }

    if (staff.user_id) {
      return NextResponse.json(
        {
          error:
            "This staff member already has a linked login account.",
        },
        { status: 409 }
      );
    }

    if (!staff.email?.trim()) {
      return NextResponse.json(
        {
          error:
            "Add an email address to this staff record first.",
        },
        { status: 400 }
      );
    }

    const email = staff.email.trim().toLowerCase();
    const temporaryPassword = generateTemporaryPassword();

    const { data: newAuthData, error: createAuthError } =
      await adminSupabase.auth.admin.createUser({
        email,
        password: temporaryPassword,
        email_confirm: true,
        user_metadata: {
          full_name: staff.full_name,
        },
      });

    if (createAuthError || !newAuthData.user) {
      return NextResponse.json(
        {
          error:
            createAuthError?.message ??
            "Unable to create the teacher login account.",
        },
        { status: 400 }
      );
    }

    createdUserId = newAuthData.user.id;

    const { error: profileError } = await adminSupabase
      .from("profiles")
      .upsert(
        {
          id: createdUserId,
          full_name: staff.full_name,
          must_change_password: true,
        },
        { onConflict: "id" }
      );

    if (profileError) throw profileError;

    const { error: membershipInsertError } =
      await adminSupabase
        .from("institution_memberships")
        .insert({
          institution_id: staff.institution_id,
          user_id: createdUserId,
          role: "teacher",
        });

    if (membershipInsertError) throw membershipInsertError;

    const { data: linkedStaff, error: linkError } =
      await adminSupabase
        .from("staff")
        .update({ user_id: createdUserId })
        .eq("id", staff.id)
        .eq("institution_id", staff.institution_id)
        .is("user_id", null)
        .select("id")
        .maybeSingle();

    if (linkError) throw linkError;

    if (!linkedStaff) {
      throw new Error(
        "The staff record could not be linked. It may already be linked to another account."
      );
    }

    return NextResponse.json({
      success: true,
      message: "Teacher account created and linked successfully.",
      email,
      temporaryPassword,
    });
  } catch (error) {
    if (createdUserId) {
      await adminSupabase
        .from("institution_memberships")
        .delete()
        .eq("user_id", createdUserId);

      await adminSupabase
        .from("profiles")
        .delete()
        .eq("id", createdUserId);

      await adminSupabase.auth.admin.deleteUser(createdUserId);
    }

    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Unexpected error while creating teacher account.",
      },
      { status: 500 }
    );
  }
}
