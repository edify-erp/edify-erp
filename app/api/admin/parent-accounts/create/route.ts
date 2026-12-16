
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { createHash, randomInt } from "crypto";

// Do not add an explicit runtime export here.
// This project uses Next.js cacheComponents.

type UntypedSupabaseClient = any;

function normalizePhone(phone: string): string {
  return phone.replace(/[^\d+]/g, "");
}

function generateTemporaryPassword(): string {
  const letters = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  const digits = "0123456789";
  const characters: string[] = [];

  // Generate 3 letters.
  for (let i = 0; i < 3; i++) {
    characters.push(letters[randomInt(letters.length)]);
  }

  // Generate 4 digits.
  for (let i = 0; i < 4; i++) {
    characters.push(digits[randomInt(digits.length)]);
  }

  // Shuffle the characters.
  for (let i = characters.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);

    [characters[i], characters[j]] = [
      characters[j],
      characters[i],
    ];
  }

  return characters.join("");
}

function createParentLoginEmail(
  institutionId: string,
  phone: string
): string {
  const hash = createHash("sha256")
    .update(`${institutionId}:${phone}`)
    .digest("hex");

  return `parent.${hash}@login.edify.invalid`;
}

export async function POST(request: NextRequest) {
  let createdUserId: string | null = null;
  let createdGuardianId: string | null = null;

  let adminClient: UntypedSupabaseClient = null;

  try {
    // --------------------------------------------------
    // 1. CHECK SUPABASE ENVIRONMENT VARIABLES
    // --------------------------------------------------

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;

    const supabaseKey =
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

    if (!supabaseUrl || !supabaseKey || !serviceRoleKey) {
      return NextResponse.json(
        {
          error: "Supabase environment variables are missing.",
        },
        { status: 500 }
      );
    }

    // --------------------------------------------------
    // 2. VERIFY AUTHORIZATION
    // --------------------------------------------------

    const authorization = request.headers.get("authorization");

    if (!authorization?.startsWith("Bearer ")) {
      return NextResponse.json(
        {
          error: "You are not authorized. Please sign in again.",
        },
        { status: 401 }
      );
    }

    const accessToken = authorization.slice(7);

    const authClient = createClient(
      supabaseUrl,
      supabaseKey,
      {
        auth: {
          autoRefreshToken: false,
          persistSession: false,
        },
      }
    );

    adminClient = createClient(
      supabaseUrl,
      serviceRoleKey,
      {
        auth: {
          autoRefreshToken: false,
          persistSession: false,
        },
      }
    ) as UntypedSupabaseClient;

    const {
      data: { user },
      error: authError,
    } = await authClient.auth.getUser(accessToken);

    if (authError || !user) {
      return NextResponse.json(
        {
          error: "Your session is invalid. Please sign in again.",
        },
        { status: 401 }
      );
    }

    // --------------------------------------------------
    // 3. READ AND VALIDATE REQUEST BODY
    // --------------------------------------------------

    const requestBody: unknown = await request.json();

    if (
      !requestBody ||
      typeof requestBody !== "object" ||
      Array.isArray(requestBody)
    ) {
      return NextResponse.json(
        { error: "Invalid request data." },
        { status: 400 }
      );
    }

    const body = requestBody as Record<string, unknown>;

    const institutionId = String(
      body.institution_id ?? ""
    ).trim();

    const fullName = String(
      body.full_name ?? ""
    ).trim();

    const phone = normalizePhone(
      String(body.phone ?? "")
    );

    const email = String(
      body.email ?? ""
    ).trim().toLowerCase();

    const relationship = String(
      body.relationship ?? "Parent"
    ).trim();

    // --------------------------------------------------
    // 4. CLEAN AND TYPE STUDENT IDS
    // --------------------------------------------------

    const rawStudentIds: unknown[] = Array.isArray(
      body.student_ids
    )
      ? body.student_ids
      : [];

    const studentIds: string[] = [
      ...new Set(
        rawStudentIds
          .filter(
            (id: unknown): id is string =>
              typeof id === "string"
          )
          .map((id: string) => id.trim())
          .filter((id: string) => id.length > 0)
      ),
    ];

    // --------------------------------------------------
    // 5. REQUIRED FIELD VALIDATION
    // --------------------------------------------------

    if (!institutionId || !fullName || !phone) {
      return NextResponse.json(
        {
          error:
            "Institution, parent name and phone number are required.",
        },
        { status: 400 }
      );
    }

    // Validate phone number.
    if (!/^\+?\d{7,15}$/.test(phone)) {
      return NextResponse.json(
        {
          error: "Please enter a valid phone number.",
        },
        { status: 400 }
      );
    }

    // Validate optional email address.
    if (
      email &&
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
    ) {
      return NextResponse.json(
        {
          error: "Please enter a valid email address.",
        },
        { status: 400 }
      );
    }

    // At least one student must be selected.
    if (!studentIds.length) {
      return NextResponse.json(
        {
          error:
            "Please select at least one student for this parent.",
        },
        { status: 400 }
      );
    }

    if (relationship.length > 50) {
      return NextResponse.json(
        {
          error: "Relationship must be 50 characters or fewer.",
        },
        { status: 400 }
      );
    }

    // --------------------------------------------------
    // 6. VERIFY INSTITUTION ADMIN ACCESS
    // --------------------------------------------------

    const {
      data: adminMembership,
      error: membershipError,
    } = await adminClient
      .from("institution_memberships")
      .select("id")
      .eq("institution_id", institutionId)
      .eq("user_id", user.id)
      .eq("role", "institution_admin")
      .maybeSingle();

    if (membershipError || !adminMembership) {
      return NextResponse.json(
        {
          error:
            "You do not have administrator access to this institution.",
        },
        { status: 403 }
      );
    }

    // --------------------------------------------------
    // 7. VERIFY SELECTED STUDENTS
    // --------------------------------------------------

    const {
      data: students,
      error: studentsError,
    } = await adminClient
      .from("students")
      .select("id, is_active")
      .eq("institution_id", institutionId)
      .in("id", studentIds);

    if (studentsError) {
      throw studentsError;
    }

    if (!students || students.length !== studentIds.length) {
      return NextResponse.json(
        {
          error:
            "One or more selected students were not found in this institution.",
        },
        { status: 400 }
      );
    }

    const inactiveStudent = students.some(
      (student: { is_active: boolean }) => !student.is_active
    );

    if (inactiveStudent) {
      return NextResponse.json(
        {
          error:
            "A selected student is inactive. Please select active students only.",
        },
        { status: 400 }
      );
    }

    // --------------------------------------------------
    // 8. CHECK FOR DUPLICATE GUARDIAN PHONE
    // --------------------------------------------------

    const {
      data: existingGuardians,
      error: guardianCheckError,
    } = await adminClient
      .from("guardians")
      .select("id, phone, user_id")
      .eq("institution_id", institutionId);

    if (guardianCheckError) {
      throw guardianCheckError;
    }

    const duplicateGuardian = (
      existingGuardians ?? []
    ).find(
      (guardian: {
        id: string;
        phone: string;
        user_id: string | null;
      }) => normalizePhone(guardian.phone) === phone
    );

    if (duplicateGuardian) {
      return NextResponse.json(
        {
          error: duplicateGuardian.user_id
            ? "A parent account with this phone number already exists."
            : "A guardian with this phone number already exists. Please use the existing guardian record rather than creating a duplicate.",
        },
        { status: 409 }
      );
    }

    // --------------------------------------------------
    // 9. GENERATE TEMPORARY PASSWORD AND LOGIN EMAIL
    // --------------------------------------------------

    const temporaryPassword = generateTemporaryPassword();

    const loginEmail = createParentLoginEmail(
      institutionId,
      phone
    );

    // --------------------------------------------------
    // 10. CREATE GUARDIAN RECORD
    // --------------------------------------------------

    const {
      data: guardian,
      error: guardianInsertError,
    } = await adminClient
      .from("guardians")
      .insert({
        institution_id: institutionId,
        full_name: fullName,
        phone,
        email: email || null,
      })
      .select("id")
      .single();

    if (guardianInsertError || !guardian) {
      throw (
        guardianInsertError ??
        new Error("Could not create guardian record.")
      );
    }

    createdGuardianId = guardian.id;

    // --------------------------------------------------
    // 11. CREATE SUPABASE LOGIN ACCOUNT
    // --------------------------------------------------

    const {
      data: authData,
      error: createUserError,
    } = await adminClient.auth.admin.createUser({
      email: loginEmail,
      password: temporaryPassword,
      email_confirm: true,
      user_metadata: {
        full_name: fullName,
        login_type: "parent",
        institution_id: institutionId,
        guardian_id: guardian.id,
      },
    });

    if (createUserError || !authData.user) {
      throw (
        createUserError ??
        new Error("Could not create parent login account.")
      );
    }

    createdUserId = authData.user.id;

    // --------------------------------------------------
    // 12. CREATE PROFILE
    // FORCE PASSWORD CHANGE ON FIRST LOGIN
    // --------------------------------------------------

    const { error: profileError } = await adminClient
      .from("profiles")
      .upsert(
        {
          id: createdUserId,
          full_name: fullName,
          must_change_password: true,
        },
        { onConflict: "id" }
      );

    if (profileError) {
      throw profileError;
    }

    // --------------------------------------------------
    // 13. ASSIGN PARENT ROLE
    // --------------------------------------------------

    const { error: parentMembershipError } =
      await adminClient
        .from("institution_memberships")
        .insert({
          institution_id: institutionId,
          user_id: createdUserId,
          role: "parent",
        });

    if (parentMembershipError) {
      throw parentMembershipError;
    }

    // --------------------------------------------------
    // 14. LINK GUARDIAN TO LOGIN ACCOUNT
    // --------------------------------------------------

    const { error: guardianUpdateError } =
      await adminClient
        .from("guardians")
        .update({
          user_id: createdUserId,
        })
        .eq("id", guardian.id)
        .eq("institution_id", institutionId);

    if (guardianUpdateError) {
      throw guardianUpdateError;
    }

    // --------------------------------------------------
    // 15. LINK PARENT TO SELECTED STUDENTS
    // --------------------------------------------------

    const links = studentIds.map((studentId: string) => ({
      institution_id: institutionId,
      student_id: studentId,
      guardian_id: guardian.id,
      relationship: relationship || "Parent",
      is_primary_contact: false,
      is_emergency_contact: false,
      can_pickup: false,
    }));

    const { error: linkError } = await adminClient
      .from("student_guardians")
      .insert(links);

    if (linkError) {
      throw linkError;
    }

    // --------------------------------------------------
    // 16. SUCCESS RESPONSE
    // --------------------------------------------------

    return NextResponse.json(
      {
        success: true,
        message: "Parent account created successfully.",
        guardian_id: guardian.id,
        user_id: createdUserId,
        temporary_password: temporaryPassword,
      },
      { status: 201 }
    );

  } catch (error) {
    // --------------------------------------------------
    // 17. CLEAN UP RECORDS IF CREATION FAILS
    // --------------------------------------------------

    if (adminClient) {
      if (createdGuardianId) {
        await adminClient
          .from("student_guardians")
          .delete()
          .eq("guardian_id", createdGuardianId);

        await adminClient
          .from("guardians")
          .delete()
          .eq("id", createdGuardianId);
      }

      if (createdUserId) {
        await adminClient
          .from("institution_memberships")
          .delete()
          .eq("user_id", createdUserId)
          .eq("role", "parent");

        await adminClient
          .from("profiles")
          .delete()
          .eq("id", createdUserId);

        await adminClient.auth.admin.deleteUser(
          createdUserId
        );
      }
    }

    console.error(
      "Parent account creation error:",
      error
    );

    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "An unexpected error occurred while creating the parent account.",
      },
      { status: 500 }
    );
  }
}
