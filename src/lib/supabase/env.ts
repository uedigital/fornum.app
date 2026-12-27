// Nomes que a integração Supabase da Vercel cria (aceita as variações).
export function supabaseEnv(): { url: string; key: string } | null {
  const url = process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key =
    process.env.SUPABASE_ANON_KEY ??
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??
    process.env.SUPABASE_PUBLISHABLE_KEY ??
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  return url && key ? { url, key } : null;
}

/** Sem Supabase configurado, só libera fora da produção (rodando local). */
export const authRequired = () => process.env.VERCEL_ENV === "production" || process.env.VERCEL_ENV === "preview";
