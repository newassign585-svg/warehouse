import { createClient } from "@supabase/supabase-js"

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY

if (!supabaseUrl || !supabaseAnonKey) {
  // Log clearly in development; in production this surfaces as a build warning,
  // not an unhandled module-level throw that crashes every page.
  console.error(
    "[supabaseClient] Missing environment variables: NEXT_PUBLIC_SUPABASE_URL and/or NEXT_PUBLIC_SUPABASE_ANON_KEY. " +
    "API calls will fail. Please configure these in your Vercel project settings."
  )
}

// Provide safe fallback strings so the client can be constructed without throwing.
// All subsequent Supabase calls will return errors, which are handled per-call.
export const supabase = createClient(
  supabaseUrl ?? "https://placeholder.supabase.co",
  supabaseAnonKey ?? "placeholder-anon-key"
)
