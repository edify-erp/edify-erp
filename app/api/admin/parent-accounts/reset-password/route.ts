
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { createHash, randomInt } from "crypto";

function generateTemporaryPassword() {
  const letters = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  const digits = "23456789";

  const characters: string[] = [];

  for (let i = 0; i < 3; i++) {
    characters.push(letters[randomInt(letters.length)]);
  }

  for (let i = 0; i < 4; i++) {
    characters.push(digits[randomInt(digits.length)]);
  }

  for (let i = characters.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [characters[i], characters[j]] = [
      characters[j],
      characters[i],
    ];
  }

  return characters.join("");
}

function getParentLoginEmail(
  institutionId: string,
  phone: string
) {
  const normalizedPhone = phone.replace(/[^\d+]/g, "");

  const hash = createHash("sha256")
    .update(`${institutionId}:${normalizedPhone}`)
    .digest("hex");

  return `parent.${hash}@login.edify.invalid`;
}

export async function POST(request: NextRequest) {
  try {
    const supabaseUrl =
      process.env.NEXT_PUBLIC_SUPABASE_URL;

    // Use the same publishable key as lib/supabase.ts.
    const supabasePublishableKey =
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

    const serviceRoleKey =
      process.env.SUPABASE_SERVICE_ROLE_KEY;

    if (
      !supabaseUrl ||
      !supabasePublishableKey ||
      !serviceRoleKey
    ) {
      console.error(
        "Parent reset API: Missing Supabase environment variables.",
        {
          urlPresent: Boolean(supabaseUrl),
          publishableKeyPresent: Boolean(
            supabasePublishableKey
          ),
          serviceRoleKeyPresent: Boolean(serviceRoleKey),
        }
      );

      return NextResponse.json(
        {
          error: "Supabase environment variables are missing.",
        },
        { status: 500 }
      );
    }

    const authorization =
      request.headers.get("authorization");

    if (!authorization?.startsWith("Bearer ")) {
      return NextResponse.json(
        { error: "Authentication required." },
        { status: 401 }
      );
    }

    const token = authorization
      .replace("Bearer ", "")
      .trim();

    const body = await request.json();

    const { institutionId, guardianId } = body;

    if (!institutionId || !guardianId) {
      return NextResponse.json(
        {
          error:
            "Institution ID and parent ID are required.",
        },
        { status: 400 }
      );
    }

    const supabaseAuth = createClient(
      supabaseUrl,
      supabasePublishableKey,
      {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
        },
      }
    );

    const supabaseAdmin = createClient(
      supabaseUrl,
      serviceRoleKey,
      {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
        },
      }
    );

    // Verify the logged-in administrator.
    const {
      data: { user: adminUser },
      error: authError,
    } = await supabaseAuth.auth.getUser(token);

    if (authError || !adminUser) {
      return NextResponse.json(
        {
          error:
            "Your session is invalid. Please log in again.",
        },
        { status: 401 }
      );
    }

    // Verify administrator access to this institution.
    const {
      data: adminMembership,
      error: adminMembershipError,
    } = await supabaseAdmin
      .from("institution_memberships")
      .select("id")
      .eq("institution_id", institutionId)
      .eq("user_id", adminUser.id)
      .eq("role", "institution_admin")
      .maybeSingle();

    if (adminMembershipError) {
      console.error(
        "Admin membership verification failed:",
        adminMembershipError
      );

      return NextResponse.json(
        { error: "Could not verify administrator access." },
        { status: 500 }
      );
    }

    if (!adminMembership) {
      return NextResponse.json(
        {
          error:
            "You are not authorized to reset parent passwords.",
        },
        { status: 403 }
      );
    }

    // Fetch only the selected parent.
    const {
      data: guardian,
      error: guardianError,
    } = await supabaseAdmin
      .from("guardians")
      .select(
        "id, institution_id, user_id, full_name, phone"
      )
      .eq("id", guardianId)
      .eq("institution_id", institutionId)
      .maybeSingle();

    if (guardianError) {
      console.error(
        "Parent record lookup failed:",
        guardianError
      );

      return NextResponse.json(
        { error: "Could not retrieve the parent record." },
        { status: 500 }
      );
    }

    if (!guardian) {
      return NextResponse.json(
        {
          error:
            "Parent record not found in this institution.",
        },
        { status: 404 }
      );
    }

    if (!guardian.user_id) {
      return NextResponse.json(
        {
          error:
            "This parent does not have a login account yet.",
        },
        { status: 400 }
      );
    }

    if (!guardian.phone) {
      return NextResponse.json(
        {
          error:
            "This parent's registered phone number is missing.",
        },
        { status: 400 }
      );
    }

    // Verify the selected parent has a parent membership.
    const {
      data: parentMembership,
      error: parentMembershipError,
    } = await supabaseAdmin
      .from("institution_memberships")
      .select("id")
      .eq("institution_id", institutionId)
      .eq("user_id", guardian.user_id)
      .eq("role", "parent")
      .maybeSingle();

    if (parentMembershipError) {
      console.error(
        "Parent membership lookup failed:",
        parentMembershipError
      );

      return NextResponse.json(
        {
          error:
            "Could not verify the parent's login membership.",
        },
        { status: 500 }
      );
    }

    if (!parentMembership) {
      return NextResponse.json(
        {
          error:
            "The parent's login account could not be verified.",
        },
        { status: 400 }
      );
    }

    // Verify the linked Auth account matches the registered phone.
    const expectedEmail = getParentLoginEmail(
      institutionId,
      guardian.phone
    );

    const {
      data: { user: parentAuthUser },
      error: parentAuthError,
    } = await supabaseAdmin.auth.admin.getUserById(
      guardian.user_id
    );

    if (
      parentAuthError ||
      !parentAuthUser ||
      parentAuthUser.email?.toLowerCase() !==
        expectedEmail.toLowerCase()
    ) {
      console.error(
        "Parent Auth account verification failed:",
        parentAuthError
      );

      return NextResponse.json(
        {
          error:
            "The parent's login account does not match the registered phone number.",
        },
        { status: 400 }
      );
    }

    // Generate a temporary password for this parent only.
    const temporaryPassword =
      generateTemporaryPassword();

    // Update only this parent's Auth password.
    const {
      error: passwordError,
    } = await supabaseAdmin.auth.admin.updateUserById(
      guardian.user_id,
      {
        password: temporaryPassword,
      }
    );

    if (passwordError) {
      console.error(
        "Parent password update failed:",
        passwordError
      );

      return NextResponse.json(
        {
          error: passwordError.message,
        },
        { status: 500 }
      );
    }

    // Force a password change on the next login.
    const {
      error: profileError,
    } = await supabaseAdmin
      .from("profiles")
      .upsert(
        {
          id: guardian.user_id,
          full_name: guardian.full_name,
          must_change_password: true,
        },
        { onConflict: "id" }
      );

    if (profileError) {
      console.error(
        "Parent profile update failed:",
        profileError
      );
    }

    return NextResponse.json({
      success: true,
      message: "Parent password reset successfully.",
      parent: {
        guardian_id: guardian.id,
        parent_name: guardian.full_name,
        phone: guardian.phone,
        temporary_password: temporaryPassword,
      },
      warning: profileError
        ? "Password was reset, but the forced password-change setting could not be updated. Please check the profiles table."
        : null,
    });
  } catch (error) {
    console.error(
      "Individual parent password reset error:",
      error
    );

    return NextResponse.json(
      {
        error:
          "An unexpected error occurred while resetting the password.",
      },
      { status: 500 }
    );
  }
}
