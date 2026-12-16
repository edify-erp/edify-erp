
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { createHash, randomInt } from "crypto";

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

function normalizePhone(
  value: string
): { digits: string; international: string } | null {
  const digits = value.replace(/\D/g, "");

  if (/^[6-9]\d{9}$/.test(digits)) {
    return {
      digits,
      international: `+91${digits}`,
    };
  }

  if (/^91[6-9]\d{9}$/.test(digits)) {
    return {
      digits: digits.slice(2),
      international: `+${digits}`,
    };
  }

  return null;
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

function isValidEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

export async function POST(request: NextRequest) {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseKey =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !supabaseKey || !serviceRoleKey) {
    return NextResponse.json(
      { error: "Supabase environment variables are missing." },
      { status: 500 }
    );
  }

  const authorization = request.headers.get("authorization");

  if (!authorization?.startsWith("Bearer ")) {
    return NextResponse.json(
      { error: "You are not authorized. Please log in again." },
      { status: 401 }
    );
  }

  const token = authorization.slice(7);

  const userSupabase = createClient(supabaseUrl, supabaseKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });

  const adminSupabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });

  let authUserId: string | null = null;
  let institutionId: string | null = null;
  let guardianId: string | null = null;

  let guardianWasCreated = false;
  let existingGuardianWasUpdated = false;
  let createdMembership = false;
  let createdProfile = false;

  let insertedStudentIds: string[] = [];

  let previousGuardianName: string | null = null;
  let previousGuardianPhone: string | null = null;
  let previousGuardianEmail: string | null = null;

  try {
    // 1. Verify the logged-in user.
    const {
      data: { user },
      error: userError,
    } = await userSupabase.auth.getUser(token);

    if (userError || !user) {
      return NextResponse.json(
        { error: "Your session has expired. Please log in again." },
        { status: 401 }
      );
    }

    // 2. Validate the request body.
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

    const fullNameValue = body.full_name ?? body.fullName;
    const phoneValue = body.phone;
    const relationshipValue = body.relationship;
    const emailValue = body.email;
    const institutionValue =
      body.institution_id ?? body.institutionId;
    const rawStudentIds =
      body.student_ids ?? body.studentIds;

    const fullName =
      typeof fullNameValue === "string"
        ? fullNameValue.trim()
        : "";

    const phoneInput =
      typeof phoneValue === "string"
        ? phoneValue.trim()
        : "";

    const relationship =
      typeof relationshipValue === "string"
        ? relationshipValue.trim()
        : "";

    const email =
      typeof emailValue === "string"
        ? emailValue.trim().toLowerCase()
        : "";

    const requestedInstitutionId =
      typeof institutionValue === "string"
        ? institutionValue.trim()
        : "";

    const studentIdValues = Array.isArray(rawStudentIds)
      ? rawStudentIds
      : [];

    const studentIds: string[] = [
      ...new Set(
        studentIdValues.filter(
          (id: unknown): id is string =>
            typeof id === "string" &&
            /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
              id
            )
        )
      ),
    ];

    const normalizedPhone = normalizePhone(phoneInput);

    if (!fullName) {
      return NextResponse.json(
        { error: "Please enter the parent's full name." },
        { status: 400 }
      );
    }

    if (!normalizedPhone) {
      return NextResponse.json(
        { error: "Please enter a valid 10-digit Indian mobile number." },
        { status: 400 }
      );
    }

    if (email && !isValidEmail(email)) {
      return NextResponse.json(
        { error: "Please enter a valid parent email address." },
        { status: 400 }
      );
    }

    if (studentIds.length === 0) {
      return NextResponse.json(
        { error: "Please select at least one student." },
        { status: 400 }
      );
    }

    if (studentIds.length !== studentIdValues.length) {
      return NextResponse.json(
        {
          error:
            "The selected student list is invalid or contains duplicates.",
        },
        { status: 400 }
      );
    }

    // 3. Fetch the selected students.
    const { data: students, error: studentsError } =
      await adminSupabase
        .from("students")
        .select(
          "id, institution_id, full_name, student_code, is_active, is_withdrawn, is_archived"
        )
        .in("id", studentIds);

    if (studentsError) {
      throw studentsError;
    }

    if (!students || students.length !== studentIds.length) {
      return NextResponse.json(
        { error: "One or more selected students could not be found." },
        { status: 400 }
      );
    }

    const selectedInstitutionId = students[0].institution_id;

    if (!selectedInstitutionId) {
      throw new Error(
        "The selected students have no institution assigned."
      );
    }

    institutionId = selectedInstitutionId;

    if (
      requestedInstitutionId &&
      requestedInstitutionId !== selectedInstitutionId
    ) {
      return NextResponse.json(
        {
          error:
            "The selected institution does not match the selected students.",
        },
        { status: 400 }
      );
    }

    const studentsBelongToSameInstitution = students.every(
      (student) => student.institution_id === selectedInstitutionId
    );

    if (!studentsBelongToSameInstitution) {
      return NextResponse.json(
        {
          error:
            "All selected students must belong to the same institution.",
        },
        { status: 400 }
      );
    }

    const hasUnavailableStudent = students.some(
      (student) =>
        student.is_active === false ||
        student.is_withdrawn === true ||
        student.is_archived === true
    );

    if (hasUnavailableStudent) {
      return NextResponse.json(
        {
          error:
            "Inactive, withdrawn, or archived students cannot be linked to a parent account.",
        },
        { status: 400 }
      );
    }

    // 4. Verify institution administrator permission.
    const { data: adminMembership, error: membershipCheckError } =
      await adminSupabase
        .from("institution_memberships")
        .select("id")
        .eq("institution_id", selectedInstitutionId)
        .eq("user_id", user.id)
        .eq("role", "institution_admin")
        .maybeSingle();

    if (membershipCheckError) {
      throw membershipCheckError;
    }

    if (!adminMembership) {
      return NextResponse.json(
        {
          error:
            "You do not have administrator permission for this institution.",
        },
        { status: 403 }
      );
    }

    // 5. Check for an existing guardian with this phone number.
    const { data: matchingGuardians, error: guardianSearchError } =
      await adminSupabase
        .from("guardians")
        .select("id, user_id, phone, full_name, email")
        .eq("institution_id", selectedInstitutionId)
        .in("phone", [
          normalizedPhone.international,
          normalizedPhone.digits,
          `91${normalizedPhone.digits}`,
        ]);

    if (guardianSearchError) {
      throw guardianSearchError;
    }

    if (matchingGuardians && matchingGuardians.length > 1) {
      return NextResponse.json(
        {
          error:
            "Multiple guardian records use this phone number. Please resolve the duplicate records first.",
        },
        { status: 409 }
      );
    }

    const existingGuardian = matchingGuardians?.[0] ?? null;

    if (existingGuardian?.user_id) {
      return NextResponse.json(
        {
          error:
            "A parent account already exists for this phone number in this institution.",
        },
        { status: 409 }
      );
    }

    // 6. Generate the SAME internal login email used by
    // the existing Edify parent login, bulk creation
    // and password reset systems.
    //
    // IMPORTANT:
    // Hash the 10-digit normalized phone number,
    // not the +91 international number.
    const internalEmail = createParentLoginEmail(
      selectedInstitutionId,
      normalizedPhone.digits
    );

    const temporaryPassword = generateTemporaryPassword();

    // 7. Create the Supabase Auth account.
    const { data: authData, error: authError } =
      await adminSupabase.auth.admin.createUser({
        email: internalEmail,
        password: temporaryPassword,
        email_confirm: true,
        user_metadata: {
          full_name: fullName,
          account_type: "parent",
          phone: normalizedPhone.international,
          institution_id: selectedInstitutionId,
        },
      });

    if (authError) {
      if (
        authError.message.toLowerCase().includes("already") ||
        authError.message.toLowerCase().includes("registered")
      ) {
        return NextResponse.json(
          {
            error:
              "An account already exists for this phone number. Please check the existing parent account.",
          },
          { status: 409 }
        );
      }

      throw authError;
    }

    authUserId = authData.user.id;

    // 8. Create a guardian record or connect the existing one.
    if (existingGuardian) {
      guardianId = existingGuardian.id;
      previousGuardianName = existingGuardian.full_name;
      previousGuardianPhone = existingGuardian.phone;
      previousGuardianEmail = existingGuardian.email ?? null;

      const guardianUpdate: Record<string, unknown> = {
        user_id: authUserId,
        full_name: fullName,
        phone: normalizedPhone.international,
      };

      if (email) {
        guardianUpdate.email = email;
      }

      const { error: guardianUpdateError } = await adminSupabase
        .from("guardians")
        .update(guardianUpdate)
        .eq("id", existingGuardian.id)
        .eq("institution_id", selectedInstitutionId);

      if (guardianUpdateError) {
        throw guardianUpdateError;
      }

      existingGuardianWasUpdated = true;
    } else {
      const { data: newGuardian, error: guardianInsertError } =
        await adminSupabase
          .from("guardians")
          .insert({
            institution_id: selectedInstitutionId,
            user_id: authUserId,
            full_name: fullName,
            phone: normalizedPhone.international,
            email: email || null,
          })
          .select("id")
          .single();

      if (guardianInsertError) {
        throw guardianInsertError;
      }

      guardianId = newGuardian.id;
      guardianWasCreated = true;
    }

    if (!guardianId) {
      throw new Error("Guardian record could not be created.");
    }

    const parentGuardianId = guardianId;

    // 9. Create the profile and require a password change.
    const { error: profileError } = await adminSupabase
      .from("profiles")
      .insert({
        id: authUserId,
        full_name: fullName,
        must_change_password: true,
      });

    if (profileError) {
      throw profileError;
    }

    createdProfile = true;

    // 10. Create the parent institution membership.
    const { error: parentMembershipError } = await adminSupabase
      .from("institution_memberships")
      .insert({
        institution_id: selectedInstitutionId,
        user_id: authUserId,
        role: "parent",
      });

    if (parentMembershipError) {
      throw parentMembershipError;
    }

    createdMembership = true;

    // 11. Find which selected children are already linked.
    const { data: existingLinks, error: existingLinksError } =
      await adminSupabase
        .from("student_guardians")
        .select("student_id")
        .eq("institution_id", selectedInstitutionId)
        .eq("guardian_id", parentGuardianId)
        .in("student_id", studentIds);

    if (existingLinksError) {
      throw existingLinksError;
    }

    const alreadyLinkedIds = new Set(
      (existingLinks ?? []).map((link) => link.student_id)
    );

    const studentIdsToInsert = studentIds.filter(
      (studentId) => !alreadyLinkedIds.has(studentId)
    );

    // 12. Link the selected children to the parent.
    if (studentIdsToInsert.length > 0) {
      const guardianLinks = studentIdsToInsert.map((studentId) => ({
        institution_id: selectedInstitutionId,
        student_id: studentId,
        guardian_id: parentGuardianId,
        relationship: relationship || "Parent",
        is_primary_contact: false,
        is_emergency_contact: false,
        can_pickup: false,
      }));

      const { error: linkError } = await adminSupabase
        .from("student_guardians")
        .insert(guardianLinks);

      if (linkError) {
        throw linkError;
      }

      insertedStudentIds = studentIdsToInsert;
    }

    // 13. Return account details to the Parent Account
    // Management page.
    return NextResponse.json({
      success: true,
      message: "Parent account created successfully.",
      temporary_password: temporaryPassword,
      parent: {
        fullName,
        phone: normalizedPhone.international,
        temporaryPassword,
      },
      linkedStudents: students.map((student) => ({
        id: student.id,
        fullName: student.full_name,
        studentCode: student.student_code,
      })),
    });
  } catch (error: unknown) {
    console.error("Parent account creation error:", error);

    // 14. Roll back only records created or changed by this request.
    if (guardianId && institutionId && insertedStudentIds.length > 0) {
      await adminSupabase
        .from("student_guardians")
        .delete()
        .eq("institution_id", institutionId)
        .eq("guardian_id", guardianId)
        .in("student_id", insertedStudentIds);
    }

    if (authUserId && institutionId && createdMembership) {
      await adminSupabase
        .from("institution_memberships")
        .delete()
        .eq("institution_id", institutionId)
        .eq("user_id", authUserId);
    }

    if (authUserId && createdProfile) {
      await adminSupabase
        .from("profiles")
        .delete()
        .eq("id", authUserId);
    }

    if (guardianId && institutionId) {
      if (guardianWasCreated) {
        await adminSupabase
          .from("guardians")
          .delete()
          .eq("id", guardianId)
          .eq("institution_id", institutionId);
      } else if (
        existingGuardianWasUpdated &&
        authUserId
      ) {
        await adminSupabase
          .from("guardians")
          .update({
            user_id: null,
            full_name: previousGuardianName,
            phone: previousGuardianPhone,
            email: previousGuardianEmail,
          })
          .eq("id", guardianId)
          .eq("institution_id", institutionId)
          .eq("user_id", authUserId);
      }
    }

    if (authUserId) {
      await adminSupabase.auth.admin.deleteUser(authUserId);
    }

    return NextResponse.json(
      {
        error:
          "Parent account could not be created. Please check the server logs for details.",
      },
      { status: 500 }
    );
  }
}
