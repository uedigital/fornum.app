import Link from "next/link";
import { BlogShell } from "../shell";

export default function NotFound() {
  return (
    <BlogShell>
      <div className="b-wrap">
        <div className="b-topo">
          <h1>Este artigo não existe</h1>
          <p className="b-lead">O endereço pode ter mudado. Veja <Link href="/blog">todos os artigos do blog</Link>.</p>
        </div>
      </div>
    </BlogShell>
  );
}
