import Link from "next/link";
import { FornumSymbol, Wordmark } from "@/components/brand";

export function MadeWith() {
  return (
    <footer className="cx-made">
      <Link href="/" aria-label="Feito com Fornum">
        <span>feito com</span>
        <FornumSymbol size={16} />
        <Wordmark size={14} />
      </Link>
    </footer>
  );
}
