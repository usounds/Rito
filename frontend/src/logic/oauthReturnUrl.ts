export function oauthReturnUrl(returnTo?: string): URL {
  const home = new URL("/", process.env.NEXT_PUBLIC_URL!);
  if (
    !returnTo ||
    returnTo.includes("\\") ||
    /[\u0000-\u001F\u007F]/.test(returnTo) ||
    !URL.canParse(returnTo, home)
  ) {
    return home;
  }

  const target = new URL(returnTo, home);
  if (
    target.origin !== home.origin ||
    target.protocol !== home.protocol ||
    target.username ||
    target.password ||
    !target.pathname.startsWith("/") ||
    target.pathname.startsWith("//")
  ) {
    return home;
  }

  const safeUrl = new URL("/", home);
  safeUrl.pathname = target.pathname;
  safeUrl.search = target.search;
  safeUrl.hash = target.hash;
  return safeUrl;
}
