import type { SupportedLang } from "../schemas.js";
import { en } from "./en.js";
import { ru, type I18nDict } from "./ru.js";

export type { I18nDict };
export { ru, en };

export function getDict(lang: SupportedLang) {
  return lang === "en" ? en : ru;
}
