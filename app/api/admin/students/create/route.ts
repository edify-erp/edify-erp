
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { randomInt } from "crypto";

export async function POST(request: NextRequest) {
  let createdUserId: string | null = null;
  let linkedStudentId: string | null = null;
  let institutionId: string | null = null;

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

    // Verify the administrator's access token.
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

    institutionId =
      typeof body.institution_id === "string"
        ? body.institution_id
        : null;

    if (!studentId || !institutionId) {
      return NextResponse.json(
        { error: "Institution ID and Student ID are required." },
        { status: 400 }
      );
    }

    // Verify institution administrator membership.
    const { data: adminMembership, error: membershipError } =
      await adminClient
        .from("institution_memberships")
        .select("id")
        .eq("institution_id", institutionId)
        .eq("user_id", adminUser.id)
        .eq("role", "institution_admin")
        .maybeSingle();

    if (membershipError || !adminMembership) {
      return NextResponse.json(
        {
          error:
            "You are not authorized to manage students in this institution.",
        },
        { status: 403 }
      );
    }

    // Fetch the student.
    const { data: student, error: studentError } = await adminClient
      .from("students")
      .select(
        "id, institution_id, full_name, student_code, email, is_active, user_id"
      )
      .eq("id", studentId)
      .eq("institution_id", institutionId)
      .maybeSingle();

    if (studentError || !student) {
      return NextResponse.json(
        { error: "Student record not found." },
        { status: 404 }
      );
    }

    // Validate student status.
    if (!student.is_active) {
      return NextResponse.json(
        {
          error: "Cannot create an account for an inactive student.",
        },
        { status: 400 }
      );
    }

    if (student.user_id) {
      return NextResponse.json(
        {
          error: "This student already has a linked login account.",
        },
        { status: 409 }
      );
    }

    if (!student.email?.trim()) {
      return NextResponse.json(
        {
          error: "Add an email address to this student record first.",
        },
        { status: 400 }
      );
    }

    const email = student.email.trim().toLowerCase();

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

    // Securely shuffle the characters.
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

    // Create Supabase Auth account.
    const { data: authData, error: createError } =
      await adminClient.auth.admin.createUser({
        email,
        password: temporaryPassword,
        email_confirm: true,
        user_metadata: {
          full_name: student.full_name,
          student_code: student.student_code,
        },
      });

    if (createError || !authData.user) {
      return NextResponse.json(
        {
          error:
            createError?.message ||
            "Unable to create student login account.",
        },
        { status: 400 }
      );
    }

    createdUserId = authData.user.id;

    // Create student profile.
    const { error: profileError } = await adminClient
      .from("profiles")
      .upsert(
        {
          id: createdUserId,
          full_name: student.full_name,
          must_change_password: true,
        },
        { onConflict: "id" }
      );

    if (profileError) {
      throw new Error(
        "Student profile creation failed: " + profileError.message
      );
    }

    // Assign College Student role.
    const { error: roleError } = await adminClient
      .from("institution_memberships")
      .insert({
        institution_id: institutionId,
        user_id: createdUserId,
        role: "college_student",
      });

    if (roleError) {
      throw new Error(
        "Student role assignment failed: " + roleError.message
      );
    }

    // Link the Auth account to the existing student record.
    const { data: updatedStudent, error: linkError } =
      await adminClient
        .from("students")
        .update({ user_id: createdUserId })
        .eq("id", studentId)
        .eq("institution_id", institutionId)
        .is("user_id", null)
        .select("id")
        .maybeSingle();

    if (linkError || !updatedStudent) {
      throw new Error(
        linkError?.message ||
          "Unable to link the student login account."
      );
    }

    linkedStudentId = updatedStudent.id;

    // Return login details to the administrator.
    return NextResponse.json({
      success: true,
      message: "Student login account created successfully.",
      student_name: student.full_name,
      student_code: student.student_code,
      email,
      temporary_password: temporaryPassword,
    });
  } catch (error) {
    console.error("Student account creation error:", error);

    // Roll back partially completed operations.
    if (createdUserId && institutionId) {
      const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
      const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

      if (supabaseUrl && serviceRoleKey) {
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

        if (linkedStudentId) {
          await adminClient
            .from("students")
            .update({ user_id: null })
            .eq("id", linkedStudentId)
            .eq("user_id", createdUserId);
        }

        await adminClient
          .from("institution_memberships")
          .delete()
          .eq("institution_id", institutionId)
          .eq("user_id", createdUserId);

        await adminClient
          .from("profiles")
          .delete()
          .eq("id", createdUserId);

        await adminClient.auth.admin.deleteUser(createdUserId);
      }
    }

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
