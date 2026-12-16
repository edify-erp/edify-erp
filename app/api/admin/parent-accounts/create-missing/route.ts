
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { createHash, randomInt } from "crypto";

type UntypedSupabaseClient = any;

function normalizePhone(phone: string): string {
  return phone.replace(/[^\d+]/g, "");
}

function generateTemporaryPassword(): string {
  const letters = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  const digits = "0123456789";
  const characters: string[] = [];

  for (let i = 0; i < 3; i++) {
    characters.push(letters[randomInt(letters.length)]);
  }

  for (let i = 0; i < 4; i++) {
    characters.push(digits[randomInt(digits.length)]);
  }

  for (let i = characters.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [characters[i], characters[j]] = [characters[j], characters[i]];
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

  try {
    const authorization = request.headers.get("authorization");

    if (!authorization?.startsWith("Bearer ")) {
      return NextResponse.json(
        { error: "You are not authorized. Please sign in again." },
        { status: 401 }
      );
    }

    const accessToken = authorization.slice(7);

    const authClient = createClient(supabaseUrl, supabaseKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    });

    const adminClient = createClient(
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
        { error: "Your session is invalid. Please sign in again." },
        { status: 401 }
      );
    }

    const body = await request.json();
    const institutionId = String(
      body.institution_id ?? ""
    ).trim();

    if (!institutionId) {
      return NextResponse.json(
        { error: "Institution information is missing." },
        { status: 400 }
      );
    }

    // Verify institution administrator access.
    const { data: adminMembership, error: membershipError } =
      await adminClient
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

    // Find existing guardians who do not have login accounts.
    const { data: guardians, error: guardiansError } =
      await adminClient
        .from("guardians")
        .select("id, full_name, phone, user_id")
        .eq("institution_id", institutionId)
        .is("user_id", null);

    if (guardiansError) {
      throw guardiansError;
    }

    if (!guardians || guardians.length === 0) {
      return NextResponse.json({
        success: true,
        message: "All existing parents already have login accounts.",
        created: [],
        skipped: 0,
        failed: 0,
        total: 0,
      });
    }

    // Only process guardians already linked to at least one student.
    const { data: studentLinks, error: linksError } =
      await adminClient
        .from("student_guardians")
        .select("guardian_id")
        .eq("institution_id", institutionId);

    if (linksError) {
      throw linksError;
    }

    const linkedGuardianIds = new Set(
      (studentLinks ?? []).map(
        (link: { guardian_id: string }) => link.guardian_id
      )
    );

    const eligibleGuardians = guardians.filter(
      (guardian: {
        id: string;
        full_name: string;
        phone: string;
        user_id: string | null;
      }) => linkedGuardianIds.has(guardian.id)
    );

    const created: {
      guardian_id: string;
      parent_name: string;
      phone: string;
      temporary_password: string;
    }[] = [];

    const failed: {
      parent_name: string;
      phone: string;
      reason: string;
    }[] = [];

    let skipped = guardians.length - eligibleGuardians.length;

    // Avoid attempting duplicate login emails for duplicate phone numbers.
    const processedPhones = new Set<string>();

    for (const guardian of eligibleGuardians) {
      const parentName = String(guardian.full_name ?? "").trim();
      const phone = normalizePhone(
        String(guardian.phone ?? "")
      );

      if (!parentName || !/^\+?\d{7,15}$/.test(phone)) {
        failed.push({
          parent_name: parentName || "Unknown parent",
          phone: guardian.phone ?? "",
          reason: "Parent name or phone number is invalid.",
        });
        continue;
      }

      if (processedPhones.has(phone)) {
        failed.push({
          parent_name: parentName,
          phone,
          reason:
            "Another existing parent record has the same phone number. Please review duplicate guardian records.",
        });
        continue;
      }

      processedPhones.add(phone);

      const temporaryPassword = generateTemporaryPassword();
      const loginEmail = createParentLoginEmail(
        institutionId,
        phone
      );

      let createdUserId: string | null = null;

      try {
        // Create the internal Supabase login account.
        const { data: authData, error: createUserError } =
          await adminClient.auth.admin.createUser({
            email: loginEmail,
            password: temporaryPassword,
            email_confirm: true,
            user_metadata: {
              full_name: parentName,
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

        // Create profile and require password change on first login.
        const { error: profileError } = await adminClient
          .from("profiles")
          .upsert(
            {
              id: createdUserId,
              full_name: parentName,
              must_change_password: true,
            },
            { onConflict: "id" }
          );

        if (profileError) {
          throw profileError;
        }

        // Assign the parent role.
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

        // Link the new login to the existing guardian record.
        const { data: updatedGuardian, error: guardianUpdateError } =
          await adminClient
            .from("guardians")
            .update({ user_id: createdUserId })
            .eq("id", guardian.id)
            .eq("institution_id", institutionId)
            .is("user_id", null)
            .select("id")
            .maybeSingle();

        if (guardianUpdateError) {
          throw guardianUpdateError;
        }

        if (!updatedGuardian) {
          throw new Error(
            "The guardian record could not be linked to the new login."
          );
        }

        created.push({
          guardian_id: guardian.id,
          parent_name: parentName,
          phone,
          temporary_password: temporaryPassword,
        });
      } catch (error) {
        // Roll back only the login records created for this parent.
        if (createdUserId) {
          await adminClient
            .from("institution_memberships")
            .delete()
            .eq("institution_id", institutionId)
            .eq("user_id", createdUserId)
            .eq("role", "parent");

          await adminClient
            .from("profiles")
            .delete()
            .eq("id", createdUserId);

          await adminClient.auth.admin.deleteUser(createdUserId);
        }

        failed.push({
          parent_name: parentName,
          phone,
          reason:
            error instanceof Error
              ? error.message
              : "Unable to create this parent login account.",
        });
      }
    }

    return NextResponse.json({
      success: true,
      message: "Existing parent account processing completed.",
      created,
      skipped,
      failed: failed.length,
      failed_records: failed,
      total: eligibleGuardians.length,
    });
  } catch (error) {
    console.error("Existing parent account creation error:", error);

    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "An unexpected error occurred while creating existing parent accounts.",
      },
      { status: 500 }
    );
  }
}
