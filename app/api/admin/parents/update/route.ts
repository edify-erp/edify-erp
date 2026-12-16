
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { createHash } from "crypto";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!;
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;

const adminSupabase = createClient(supabaseUrl, serviceRoleKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

const authSupabase = createClient(supabaseUrl, publishableKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

function normalizePhone(value: string) {
  let phone = String(value ?? "").replace(/\D/g, "");

  if (phone.length === 12 && phone.startsWith("91")) {
    phone = phone.slice(2);
  }

  if (!/^[6-9]\d{9}$/.test(phone)) {
    throw new Error("Enter a valid 10-digit Indian mobile number.");
  }

  return phone;
}

function getParentLoginEmail(institutionId: string, phone: string) {
  const hash = createHash("sha256")
    .update(`${institutionId}:${phone}`)
    .digest("hex");

  return `parent.${hash}@login.edify.invalid`;
}

export async function POST(request: NextRequest) {
  try {
    const authorization = request.headers.get("authorization");

    if (!authorization?.startsWith("Bearer ")) {
      return NextResponse.json(
        { success: false, error: "Authentication required." },
        { status: 401 }
      );
    }

    const token = authorization.slice(7);

    const {
      data: { user },
      error: userError,
    } = await authSupabase.auth.getUser(token);

    if (userError || !user) {
      return NextResponse.json(
        { success: false, error: "Your session is invalid or expired." },
        { status: 401 }
      );
    }

    const body = await request.json();

    const institutionId = String(body.institutionId ?? "");
    const guardianId = String(body.guardianId ?? "");
    const fullName = String(body.fullName ?? "").trim();
    const phone = normalizePhone(String(body.phone ?? ""));
    const email = String(body.email ?? "").trim() || null;
    const relationship = String(body.relationship ?? "Parent").trim();

    const studentIds = Array.isArray(body.studentIds)
      ? [...new Set(body.studentIds.map((id: unknown) => String(id)))]
      : [];

    if (!institutionId || !guardianId || !fullName) {
      return NextResponse.json(
        { success: false, error: "Required parent information is missing." },
        { status: 400 }
      );
    }

    if (!studentIds.length) {
      return NextResponse.json(
        { success: false, error: "Select at least one student." },
        { status: 400 }
      );
    }

    const { data: adminMembership, error: membershipError } =
      await adminSupabase
        .from("institution_memberships")
        .select("id")
        .eq("institution_id", institutionId)
        .eq("user_id", user.id)
        .eq("role", "institution_admin")
        .maybeSingle();

    if (membershipError) throw membershipError;

    if (!adminMembership) {
      return NextResponse.json(
        { success: false, error: "You are not authorized to edit this parent." },
        { status: 403 }
      );
    }

    const { data: guardian, error: guardianError } = await adminSupabase
      .from("guardians")
      .select("id, institution_id, user_id, full_name, phone, email")
      .eq("id", guardianId)
      .eq("institution_id", institutionId)
      .single();

    if (guardianError || !guardian) {
      return NextResponse.json(
        { success: false, error: "Parent record was not found." },
        { status: 404 }
      );
    }

    const { data: duplicate, error: duplicateError } = await adminSupabase
      .from("guardians")
      .select("id")
      .eq("institution_id", institutionId)
      .eq("phone", phone)
      .neq("id", guardianId)
      .maybeSingle();

    if (duplicateError) throw duplicateError;

    if (duplicate) {
      return NextResponse.json(
        { success: false, error: "Another parent already uses this phone number." },
        { status: 409 }
      );
    }

    const { data: oldLinks, error: oldLinksError } = await adminSupabase
      .from("student_guardians")
      .select("*")
      .eq("institution_id", institutionId)
      .eq("guardian_id", guardianId);

    if (oldLinksError) throw oldLinksError;

    const oldLinkMap = new Map(
      (oldLinks ?? []).map((link) => [link.student_id, link])
    );

    const { data: selectedStudents, error: studentsError } =
      await adminSupabase
        .from("students")
        .select("id, is_active")
        .eq("institution_id", institutionId)
        .in("id", studentIds);

    if (studentsError) throw studentsError;

    if ((selectedStudents ?? []).length !== studentIds.length) {
      return NextResponse.json(
        { success: false, error: "One or more selected students were not found." },
        { status: 400 }
      );
    }

    const invalidStudent = (selectedStudents ?? []).find(
      (student) => !student.is_active && !oldLinkMap.has(student.id)
    );

    if (invalidStudent) {
      return NextResponse.json(
        { success: false, error: "You cannot newly link an inactive student." },
        { status: 400 }
      );
    }

    const { error: updateGuardianError } = await adminSupabase
      .from("guardians")
      .update({ full_name: fullName, phone, email })
      .eq("id", guardianId)
      .eq("institution_id", institutionId);

    if (updateGuardianError) throw updateGuardianError;

    const newLinks = studentIds.map((studentId) => {
      const oldLink = oldLinkMap.get(studentId);

      return {
        institution_id: institutionId,
        guardian_id: guardianId,
        student_id: studentId,
        relationship,
        is_primary_contact: oldLink?.is_primary_contact ?? false,
        is_emergency_contact: oldLink?.is_emergency_contact ?? false,
        can_pickup: oldLink?.can_pickup ?? false,
      };
    });

    const { error: deleteLinksError } = await adminSupabase
      .from("student_guardians")
      .delete()
      .eq("institution_id", institutionId)
      .eq("guardian_id", guardianId);

    if (deleteLinksError) {
      await adminSupabase
        .from("guardians")
        .update({
          full_name: guardian.full_name,
          phone: guardian.phone,
          email: guardian.email,
        })
        .eq("id", guardianId)
        .eq("institution_id", institutionId);

      throw deleteLinksError;
    }

    const { error: insertLinksError } = await adminSupabase
      .from("student_guardians")
      .insert(newLinks);

    if (insertLinksError) {
      await adminSupabase
        .from("student_guardians")
        .delete()
        .eq("institution_id", institutionId)
        .eq("guardian_id", guardianId);

      if (oldLinks?.length) {
        await adminSupabase.from("student_guardians").insert(oldLinks);
      }

      await adminSupabase
        .from("guardians")
        .update({
          full_name: guardian.full_name,
          phone: guardian.phone,
          email: guardian.email,
        })
        .eq("id", guardianId)
        .eq("institution_id", institutionId);

      throw insertLinksError;
    }

    if (guardian.user_id) {
      const newLoginEmail = getParentLoginEmail(institutionId, phone);

      const { error: authUpdateError } =
        await adminSupabase.auth.admin.updateUserById(guardian.user_id, {
          email: newLoginEmail,
          email_confirm: true,
          user_metadata: {
            full_name: fullName,
            phone,
            institution_id: institutionId,
            account_type: "parent",
          },
        });

      if (authUpdateError) {
        await adminSupabase
          .from("student_guardians")
          .delete()
          .eq("institution_id", institutionId)
          .eq("guardian_id", guardianId);

        if (oldLinks?.length) {
          await adminSupabase.from("student_guardians").insert(oldLinks);
        }

        await adminSupabase
          .from("guardians")
          .update({
            full_name: guardian.full_name,
            phone: guardian.phone,
            email: guardian.email,
          })
          .eq("id", guardianId)
          .eq("institution_id", institutionId);

        throw new Error(`Unable to update parent login: ${authUpdateError.message}`);
      }
    }

    return NextResponse.json({
      success: true,
      message: "Parent details updated successfully.",
    });
  } catch (error) {
    console.error("Parent update error:", error);

    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error
          ? error.message
          : "Unable to update parent details.",
      },
      { status: 500 }
    );
  }
}

