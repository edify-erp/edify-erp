
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { randomInt } from "crypto";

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

    // Verify administrator session.
    const authorization = request.headers.get("authorization");
    const accessToken = authorization?.startsWith("Bearer ")
      ? authorization.slice(7)
      : null;

    if (!accessToken) {
      return NextResponse.json(
        { error: "Authentication required." },
        { status: 401 }
      );
    }

    const authClient = createClient(supabaseUrl, publishableKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    });

    const adminClient = createClient(supabaseUrl, serviceRoleKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    });

    const {
      data: { user: adminUser },
      error: authError,
    } = await authClient.auth.getUser(accessToken);

    if (authError || !adminUser) {
      return NextResponse.json(
        { error: "Invalid administrator session." },
        { status: 401 }
      );
    }

    // Read request data.
    const body = await request.json();

    const studentId =
      typeof body.student_id === "string" ? body.student_id : "";

    const institutionId =
      typeof body.institution_id === "string"
        ? body.institution_id
        : "";

    if (!studentId || !institutionId) {
      return NextResponse.json(
        { error: "Institution ID and Student ID are required." },
        { status: 400 }
      );
    }

    // Verify institution administrator membership.
    const { data: membership, error: membershipError } =
      await adminClient
        .from("institution_memberships")
        .select("id")
        .eq("institution_id", institutionId)
        .eq("user_id", adminUser.id)
        .eq("role", "institution_admin")
        .maybeSingle();

    if (membershipError || !membership) {
      return NextResponse.json(
        { error: "You are not authorized to reset student passwords." },
        { status: 403 }
      );
    }

    // Fetch the student and linked login account.
    const { data: student, error: studentError } =
      await adminClient
        .from("students")
        .select("id, institution_id, full_name, student_code, email, user_id")
        .eq("id", studentId)
        .eq("institution_id", institutionId)
        .maybeSingle();

    if (studentError || !student) {
      return NextResponse.json(
        { error: "Student record not found." },
        { status: 404 }
      );
    }

    if (!student.user_id) {
      return NextResponse.json(
        { error: "This student does not have a linked login account. Create a login first." },
        { status: 400 }
      );
    }

    // Confirm that the linked account has the correct student role.
    const { data: studentMembership, error: studentMembershipError } =
      await adminClient
        .from("institution_memberships")
        .select("id")
        .eq("institution_id", institutionId)
        .eq("user_id", student.user_id)
        .eq("role", "college_student")
        .maybeSingle();

    if (studentMembershipError || !studentMembership) {
      return NextResponse.json(
        { error: "The linked account does not have the College Student role." },
        { status: 400 }
      );
    }

    // Generate a secure 7-character temporary password:
    // Exactly 3 letters and 4 digits in mixed order.
    const letters = "ABCDEFGHJKLMNPQRSTUVWXYZ";
    const digits = "0123456789";

    const passwordCharacters = [
      ...Array.from(
        { length: 3 },
        () => letters[randomInt(letters.length)]
      ),
      ...Array.from(
        { length: 4 },
        () => digits[randomInt(digits.length)]
      ),
    ];

    for (let i = passwordCharacters.length - 1; i > 0; i--) {
      const j = randomInt(i + 1);

      [
        passwordCharacters[i],
        passwordCharacters[j],
      ] = [
        passwordCharacters[j],
        passwordCharacters[i],
      ];
    }

    const temporaryPassword = passwordCharacters.join("");

    // Require a password change at next login.
    const { data: oldProfile, error: oldProfileError } =
      await adminClient
        .from("profiles")
        .select("id, full_name, must_change_password")
        .eq("id", student.user_id)
        .maybeSingle();

    if (oldProfileError) {
      throw new Error(oldProfileError.message);
    }

    const { error: profileError } = await adminClient
      .from("profiles")
      .upsert(
        {
          id: student.user_id,
          full_name: student.full_name,
          must_change_password: true,
        },
        { onConflict: "id" }
      );

    if (profileError) {
      throw new Error(
        "Unable to prepare the student profile: " + profileError.message
      );
    }

    // Change the existing Auth user's password.
    const { error: passwordError } =
      await adminClient.auth.admin.updateUserById(
        student.user_id,
        { password: temporaryPassword }
      );

    if (passwordError) {
      // Restore the previous profile flag if password update fails.
      if (oldProfile) {
        await adminClient
          .from("profiles")
          .update({
            full_name: oldProfile.full_name,
            must_change_password: oldProfile.must_change_password,
          })
          .eq("id", student.user_id);
      } else {
        await adminClient
          .from("profiles")
          .delete()
          .eq("id", student.user_id);
      }

      throw new Error(passwordError.message);
    }

    return NextResponse.json({
      success: true,
      message: "Student password reset successfully.",
      student_name: student.full_name,
      student_code: student.student_code,
      email: student.email,
      temporary_password: temporaryPassword,
    });
  } catch (error) {
    console.error("Student password reset error:", error);

    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "An unexpected error occurred.",
      },
      { status: 500 }
    );
  }
}
