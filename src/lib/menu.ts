/** Cookie die onthoudt of het menu (computer) is ingeklapt; de layout leest hem, zodat het menu niet eerst openspringt. */
export const MENU_COOKIE = "ims_menu";

export type NavItem = { href: string; label: string; soon?: boolean };

/** Het menu (volgorde = ook de volgorde van de hoofdstukken in de handleiding, zie `manual.test.ts`). */
export const NAV: { title?: string; items: NavItem[] }[] = [
  {
    items: [
      { href: "/", label: "Dashboard" },
      { href: "/mijn-werk", label: "Mijn werk" },
    ],
  },
  {
    title: "Systeem",
    items: [
      { href: "/normen", label: "Normenbeheer" },
      { href: "/context", label: "Context en stakeholders" },
      { href: "/processen", label: "Processen" },
      { href: "/documenten", label: "Documentbeheer" },
      { href: "/risicos", label: "Risico's en kansen" },
      { href: "/doelstellingen", label: "Doelstellingen" },
      { href: "/audits", label: "Audits" },
      { href: "/wetgeving", label: "Wet- en regelgeving" },
      { href: "/milieuaspecten", label: "Milieuaspecten" },
      { href: "/co2", label: "CO2-prestatieladder" },
      { href: "/meldingen", label: "Meldingen" },
      { href: "/leveranciers", label: "Leveranciers" },
      { href: "/acties", label: "Actielijst" },
      { href: "/directiebeoordeling", label: "Directiebeoordeling" },
    ],
  },
  {
    title: "Instellingen",
    items: [
      { href: "/beheer", label: "Stamgegevens" },
      { href: "/handleiding", label: "Handleiding" },
    ],
  },
];
