import { redirect } from "next/navigation";

/** /loja sozinho: o quadro de pedidos (com login, o proxy já manda cada nível para a sua primeira tela). */
export default function LojaIndex() {
  redirect("/loja/pedidos");
}
