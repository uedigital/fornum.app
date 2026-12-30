// Etiquetas de cliente. Usado na tela e no servidor.

/** Colocadas pela importação do Brendi; a equipe não cria nomes com este começo. */
export const TAG_ORDERED = "Brendi: já pediu";
export const TAG_CHATTED = "Brendi: só conversou";

export const cleanTag = (v: unknown) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, 40) : "");
export const reservedTag = (tag: string) => tag.toLowerCase().startsWith("brendi:");
