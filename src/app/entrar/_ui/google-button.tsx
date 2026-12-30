import { cacheLife } from "next/cache";
import { supabaseEnv } from "@/lib/supabase/env";
import { entrarGoogle } from "../actions";

/** O botão só aparece com o Google ligado no Supabase (Sign In / Providers). Confere a cada 5 minutos. */
async function googleOn(): Promise<boolean> {
  "use cache";
  cacheLife({ stale: 300, revalidate: 300, expire: 86400 });
  const env = supabaseEnv();
  if (!env) return false;
  try {
    const res = await fetch(`${env.url}/auth/v1/settings`, { headers: { apikey: env.key } });
    if (!res.ok) return false;
    const s = (await res.json()) as { external?: { google?: boolean } };
    return s.external?.google === true;
  } catch {
    return false;
  }
}

/** Logo oficial do Google (marca de terceiro exigida pelo botão). */
function GoogleG() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.6 5.4 2.7 13.2l7.9 6.2C12.5 13.6 17.8 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.1 24.6c0-1.6-.1-3.1-.4-4.6H24v9h12.4c-.5 2.9-2.1 5.3-4.6 7l7.2 5.6c4.2-3.9 7.1-9.6 7.1-17z" />
      <path fill="#FBBC05" d="M10.6 28.6c-.5-1.4-.8-3-.8-4.6s.3-3.2.8-4.6l-7.9-6.2C1 16.6 0 20.2 0 24s1 7.4 2.7 10.8l7.9-6.2z" />
      <path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.2-5.6c-2 1.4-4.8 2.4-8.7 2.4-6.2 0-11.5-4.1-13.4-9.8l-7.9 6.2C6.6 42.6 14.6 48 24 48z" />
    </svg>
  );
}

export async function GoogleButton({ convite, label = "Continuar com Google", campos, depois }: { convite?: string; label?: string; campos?: React.ReactNode; depois?: React.ReactNode }) {
  if (!(await googleOn())) return null;
  return (
    <>
      <form action={entrarGoogle}>
        {campos}
        {convite && <input type="hidden" name="convite" value={convite} />}
        <button type="submit" className="btn btn-google">
          <GoogleG />
          {label}
        </button>
      </form>
      {depois}
    </>
  );
}
