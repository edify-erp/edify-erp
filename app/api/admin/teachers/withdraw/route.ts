
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export async function POST(request: NextRequest) {
  try {
    // 1. Verify the logged-in user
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

    // 2. Validate the teacher ID
    const body = await request.json();
    const staffId = body.staffId || body.staff_id;

    if (
      typeof staffId !== "string" ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        staffId
      )
    ) {
      return NextResponse.json(
        { error: "A valid teacher ID is required." },
        { status: 400 }
      );
    }

    // 3. Find the teacher
    const { data: staff, error: staffError } = await adminClient
      .from("staff")
      .select("id, institution_id, full_name, is_active")
      .eq("id", staffId)
      .maybeSingle();

    if (staffError) {
      console.error("Teacher lookup error:", staffError);

      return NextResponse.json(
        { error: "Unable to find the teacher record." },
        { status: 500 }
      );
    }

    if (!staff) {
      return NextResponse.json(
        { error: "Teacher record not found." },
        { status: 404 }
      );
    }

    // 4. Verify that the logged-in user is an admin
    // of this teacher's institution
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
            "You are not authorized to withdraw this teacher.",
        },
        { status: 403 }
      );
    }

    // 5. Prevent repeated withdrawal
    if (!staff.is_active) {
      return NextResponse.json(
        { error: "This teacher is already withdrawn." },
        { status: 409 }
      );
    }

    // 6. Withdraw the teacher without deleting history
    const { data: updatedStaff, error: updateError } =
      await adminClient
        .from("staff")
        .update({ is_active: false })
        .eq("id", staff.id)
        .eq("institution_id", staff.institution_id)
        .eq("is_active", true)
        .select("id, full_name, is_active")
        .maybeSingle();

    if (updateError) {
      console.error("Teacher withdrawal error:", updateError);

      return NextResponse.json(
        { error: "Failed to withdraw the teacher." },
        { status: 500 }
      );
    }

    if (!updatedStaff) {
      return NextResponse.json(
        { error: "Teacher status could not be updated. Please refresh and try again." },
        { status: 409 }
      );
    }

    return NextResponse.json({
      success: true,
      message: "Teacher withdrawn successfully.",
      teacher: updatedStaff,
    });
  } catch (error) {
    console.error("Teacher withdraw API error:", error);

    return NextResponse.json(
      { error: "An unexpected server error occurred." },
      { status: 500 }
    );
  }
}
