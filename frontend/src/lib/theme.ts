/** Keep the document on the Night theme. Paper is disabled. */
export function applyNightTheme(): void {
  if (typeof document === 'undefined') {
    return;
  }
  document.documentElement.setAttribute('data-theme', 'dark');
}
