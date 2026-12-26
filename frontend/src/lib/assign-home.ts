/**
 * Full document load of ``/``.
 *
 * Login and logout must not use the client router cache. Anonymous ``/`` and
 * the signed-in rewrite are different documents at the same URL.
 *
 * ``location.assign('/')`` is a no-op in some browsers when the current URL
 * is already ``/``, which leaves the signed-out landing on screen until a
 * manual refresh. Reload in that case so middleware can rewrite home.
 */
export function assignHomeDocument(): void {
  if (window.location.pathname === '/') {
    window.location.reload();
    return;
  }
  window.location.replace('/');
}
