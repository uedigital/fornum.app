import { Suspense } from "react";
import type { Metadata } from "next";
import { FornumSymbol, Wordmark } from "@/components/brand";
import { LoginForm } from "./login-form";
import "./entrar.css";

export const metadata: Metadata = { title: "Entrar no painel" };

export default function EntrarPage() {
  return (
    <main className="login">
      <div className="login-card">
        <span className="brand" aria-label="Fornum">
          <FornumSymbol size={30} />
          <Wordmark size={22} />
        </span>
        <div>
          <h1>Entrar no painel da loja</h1>
          <p className="muted">Pedidos, cozinha, clientes e financeiro. As contas da equipe são criadas pelo dono da loja.</p>
        </div>
        <Suspense fallback={null}>
          <LoginForm />
        </Suspense>
      </div>
    </main>
  );
}
