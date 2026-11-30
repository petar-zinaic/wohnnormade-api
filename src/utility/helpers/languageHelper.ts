import { Request } from "express";
import { Language } from "@enums/language";

export const getRequestLanguage = (req: Request): Language => {
  const accepted = req.acceptsLanguages(Language.DE, Language.EN);
  return accepted === Language.EN ? Language.EN : Language.DE;
};
