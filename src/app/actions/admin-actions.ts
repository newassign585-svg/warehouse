"use server"

import { createClient } from "@supabase/supabase-js"

// Initialize Supabase Admin client with Service Role Key
// This bypasses RLS and allows user creation
const supabaseAdmin = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    {
        auth: {
            autoRefreshToken: false,
            persistSession: false
        }
    }
)

interface CreateUserData {
    username: string   // e.g. "marutimirgal" — used as login identifier
    password: string
    name: string
    role: string
    phoneNumber?: string
}

export async function createNewUser(data: CreateUserData) {
    try {
        // Generate a fake internal email from the username so Supabase Auth is satisfied
        const fakeEmail = `${data.username.toLowerCase().trim()}@warehouseincharge.app`

        // 1. Create auth user
        const { data: authData, error: authError } = await supabaseAdmin.auth.admin.createUser({
            email: fakeEmail,
            password: data.password,
            email_confirm: true,
            user_metadata: {
                name: data.name
            }
        })

        if (authError) {
            return { success: false, error: authError.message }
        }

        if (!authData.user) {
            return { success: false, error: "Failed to create auth user" }
        }

        // 2. Insert into public.users
        const { error: dbError } = await supabaseAdmin
            .from("users")
            .insert({
                name: data.name,
                emp_id: data.username,        // store username in emp_id column
                phone_number: data.phoneNumber || null,
                role: data.role,
                auth_id: authData.user.id,
                is_active: true
            })

        if (dbError) {
            // Cleanup auth user if DB insert fails
            await supabaseAdmin.auth.admin.deleteUser(authData.user.id)
            return { success: false, error: dbError.message }
        }

        return { success: true }
    } catch (error: any) {
        return { success: false, error: error.message || "An unexpected error occurred" }
    }
}
