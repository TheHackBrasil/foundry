// Varredura de focáveis para armadilha de foco de diálogos — mesmo critério
// dos drawers da casa (DrawerRevisao/DrawerAgenda): visíveis e habilitados.
export function focoElementos(container: HTMLElement): HTMLElement[] {
  const seletores =
    'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';
  return Array.from(container.querySelectorAll<HTMLElement>(seletores)).filter(
    (el) => el.offsetParent !== null,
  );
}
