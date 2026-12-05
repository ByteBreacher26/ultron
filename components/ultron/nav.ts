import { BookOpen, Brain, CandlestickChart, Cpu, FileText, ListTodo, Mail, Phone, Settings, Video, SquarePlay } from "lucide-react";

export const NAV = [
  { href: "/core", label: "Core", icon: Cpu },
  { href: "/youtube", label: "YouTube", icon: SquarePlay },
  { href: "/meetings", label: "Meetings", icon: Video },
  { href: "/calls", label: "Calls", icon: Phone },
  { href: "/stocks", label: "Stocks", icon: CandlestickChart },
  { href: "/memory", label: "Memory", icon: Brain },
  { href: "/tasks", label: "Tasks", icon: ListTodo },
  { href: "/notes", label: "Notes", icon: FileText },
  { href: "/docs", label: "Docs", icon: BookOpen },
  { href: "/mail", label: "Mail", icon: Mail },
  { href: "/settings", label: "Settings", icon: Settings },
] as const;
