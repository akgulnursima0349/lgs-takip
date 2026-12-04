"use client";

import { createContext, useContext, type ReactNode } from "react";
import { loadBase, type Base } from "@/lib/data";
import { useLoad } from "@/lib/use-load";
import { ErrorNote, Loading } from "./ui";

type BaseCtx = Base & {
  reloadBase: () => Promise<void>;
  subject: (code: string) => Base["subjects"][number];
  person: (id: string | null) => string;
};
const Ctx = createContext<BaseCtx | null>(null);

export function BaseProvider({ children }: { children: ReactNode }) {
  const { data, error, reload } = useLoad(loadBase, []);
  if (error) return <div className="p-6"><ErrorNote>{error}</ErrorNote></div>;
  if (!data) return <div className="p-6"><Loading /></div>;
  const value: BaseCtx = {
    ...data,
    reloadBase: reload,
    subject: (code) => data.subjects.find((s) => s.code === code) ?? { code, label: code, lgs_questions: 0, minutes_per_question: 2, color: "#999", sort: 99 },
    person: (id) => data.profiles.find((p) => p.id === id)?.display_name ?? "—",
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useBase(): BaseCtx {
  const v = useContext(Ctx);
  if (!v) throw new Error("BaseProvider eksik");
  return v;
}
