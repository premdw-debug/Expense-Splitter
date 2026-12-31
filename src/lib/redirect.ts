// Only allow redirects to paths inside this app (blocks "//evil.com").
export function safeNext(next: string | null): string {
  return next && /^\/(?!\/)[^\\\x00-\x1f\x7f]*$/.test(next) ? next : '/'
}
