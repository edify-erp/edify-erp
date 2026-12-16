
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!;
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;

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

export async function POST(request: NextRequest) {
  try {
    // 1. Verify the logged-in administrator
    const authorization = request.headers.get("authorization");

    if (!authorization?.startsWith("Bearer ")) {
      return NextResponse.json(
        { success: false, error: "Authorization token is missing." },
        { status: 401 }
      );
    }

    const token = authorization.slice(7);

    const {
      data: { user },
      error: authError,
    } = await authClient.auth.getUser(token);

    if (authError || !user) {
      return NextResponse.json(
        { success: false, error: "Your session is invalid or expired." },
        { status: 401 }
      );
    }

    // 2. Validate request
    const body = await request.json();
    const { institutionId, guardianId } = body;

    if (!institutionId || !guardianId) {
      return NextResponse.json(
        {
          success: false,
          error: "Institution ID and parent ID are required.",
        },
        { status: 400 }
      );
    }

    // 3. Verify institution administrator permission
    const { data: membership, error: membershipError } =
      await adminClient
        .from("institution_memberships")
        .select("id")
        .eq("institution_id", institutionId)
        .eq("user_id", user.id)
        .eq("role", "institution_admin")
        .maybeSingle();

    if (membershipError) throw membershipError;

    if (!membership) {
      return NextResponse.json(
        {
          success: false,
          error: "You are not authorized to delete this parent.",
        },
        { status: 403 }
      );
    }

    // 4. Find parent record
    const { data: guardian, error: guardianError } = await adminClient
      .from("guardians")
      .select("id, full_name, user_id")
      .eq("id", guardianId)
      .eq("institution_id", institutionId)
      .maybeSingle();

    if (guardianError) throw guardianError;

    if (!guardian) {
      return NextResponse.json(
        { success: false, error: "Parent record was not found." },
        { status: 404 }
      );
    }

    // 5. Preserve payment history but remove its parent reference
    const { error: paymentError } = await adminClient
      .from("student_fee_record_payments")
      .update({ paid_by_guardian_id: null })
      .eq("institution_id", institutionId)
      .eq("paid_by_guardian_id", guardianId);

    if (paymentError) throw paymentError;

    // 6. Delete parent-student relationships
    const { error: linksError } = await adminClient
      .from("student_guardians")
      .delete()
      .eq("institution_id", institutionId)
      .eq("guardian_id", guardianId);

    if (linksError) throw linksError;

    // 7. Permanently delete parent details
    const { data: deletedGuardian, error: deleteGuardianError } =
      await adminClient
        .from("guardians")
        .delete()
        .eq("id", guardianId)
        .eq("institution_id", institutionId)
        .select("id")
        .maybeSingle();

    if (deleteGuardianError) throw deleteGuardianError;

    if (!deletedGuardian) {
      throw new Error("Parent details could not be deleted.");
    }

    // 8. Delete associated login account if one exists
    let warning: string | null = null;

    if (guardian.user_id) {
      const { error: authDeleteError } =
        await adminClient.auth.admin.deleteUser(guardian.user_id);

      if (authDeleteError) {
        warning =
          "Parent details were deleted, but the associated login account could not be removed: " +
          authDeleteError.message;
      }
    }

    return NextResponse.json({
      success: true,
      message:
        "Parent permanently deleted. Student links removed and payment history preserved.",
      warning,
      guardianId,
    });
  } catch (error) {
    console.error("Permanent parent deletion error:", error);

    return NextResponse.json(
      {
        success: false,
        error:
          error instanceof Error
            ? error.message
            : "Unable to permanently delete parent details.",
      },
      { status: 500 }
    );
  }
}
