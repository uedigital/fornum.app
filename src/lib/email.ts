// E-mails que o próprio Fornum manda (o convite da equipe). Só no servidor.
// Usa a API da Resend. Sem RESEND_API_KEY e EMAIL_FROM, nada é enviado e o
// Administrador continua mandando o link do convite pelo WhatsApp.
// Os e-mails de senha e confirmação são do Supabase: configure lá o SMTP da Resend.

export const emailOn = () => !!process.env.RESEND_API_KEY && !!process.env.EMAIL_FROM;

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export async function sendEmail(to: string, subject: string, text: string, html: string): Promise<boolean> {
  if (!emailOn()) return false;
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: process.env.EMAIL_FROM, to: [to], subject, text, html }),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) console.error("resend", res.status, await res.text().catch(() => ""));
    return res.ok;
  } catch (e) {
    console.error("resend", e);
    return false;
  }
}

export function inviteEmail(storeName: string, roleLabel: string, link: string) {
  const subject = `Convite para a equipe da ${storeName} no Fornum`;
  const text = `Oi! Você foi convidado para a equipe da ${storeName} no Fornum, como ${roleLabel}.\n\nCrie seu acesso por este link (vale 7 dias e funciona uma vez):\n${link}\n\nSe você não esperava este convite, ignore este e-mail.`;
  const html = `<div style="font-family:Arial,sans-serif;font-size:16px;line-height:1.5;color:#221C19">
<p>Oi! Você foi convidado para a equipe da <strong>${esc(storeName)}</strong> no Fornum, como <strong>${esc(roleLabel)}</strong>.</p>
<p><a href="${esc(link)}" style="display:inline-block;background:#9A3412;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none">Criar meu acesso</a></p>
<p style="font-size:14px;color:#6B5E57">O link vale 7 dias e funciona uma vez. Se você não esperava este convite, ignore este e-mail.</p>
</div>`;
  return { subject, text, html };
}
