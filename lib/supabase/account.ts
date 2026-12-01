import { browserSupabase } from "@/lib/supabase/client"

export type BrowserAccount = {
  id: string
  email: string
}

export type AccountUsage = {
  chats: number
  servers: number
  lastSignIn: string | null
  lastChat: string | null
}

export async function browserAccount(): Promise<BrowserAccount | null> {
  const supabase = browserSupabase()
  if (!supabase) return null
  const { data, error } = await supabase.auth.getClaims()
  if (error || !data?.claims?.sub) return null
  const email = data.claims.email
  return {
    id: data.claims.sub,
    email: typeof email === "string" ? email : "",
  }
}

export async function accountUsage(): Promise<AccountUsage | null> {
  const supabase = browserSupabase()
  if (!supabase) return null
  const [user, chats, servers, latest] = await Promise.all([
    supabase.auth.getUser(),
    supabase.from("chat_sessions").select("id", { count: "exact", head: true }),
    supabase.from("mcp_servers").select("id", { count: "exact", head: true }),
    supabase
      .from("chat_sessions")
      .select("updated_at")
      .order("updated_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ])
  if (user.error || !user.data.user) return null
  if (chats.error || servers.error || latest.error) return null
  if (chats.count === null || servers.count === null) return null
  return {
    chats: chats.count,
    servers: servers.count,
    lastSignIn: user.data.user.last_sign_in_at ?? null,
    lastChat: latest.data?.updated_at ?? null,
  }
}

export function leave(path: "/" | "/login") {
  // A full load drops the previous account's in-memory chat and MCP caches.
  window.location.assign(path)
}

export async function signOutAndLeave() {
  const supabase = browserSupabase()
  if (!supabase) {
    leave("/login")
    return true
  }
  const { error } = await supabase.auth.signOut()
  if (error) return false
  leave("/login")
  return true
}
