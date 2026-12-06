import type { NavItem } from "@/components/nav";

export const WARRANTY_NAV: NavItem[] = [
  { href: "/warranties", label: "Начало", icon: "dashboard" },
  { href: "/warranties/items", label: "Моите покупки", icon: "warranty" },
  { href: "/warranties/new", label: "Добави документ", icon: "file" },
  { href: "/warranties/upcoming", label: "Предстоящи гаранции", icon: "calendar" },
  { href: "/warranties/settings", label: "Настройки", icon: "settings" },
];
