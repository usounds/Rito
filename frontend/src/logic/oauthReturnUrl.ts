export function oauthReturnUrl(returnTo?: string): URL {
  const home = new URL("/", process.env.NEXT_PUBLIC_URL!);
  if (!returnTo || !URL.canParse(returnTo, home)) return home;

  const target = new URL(returnTo, home);
  return target.origin === home.origin && target.protocol === home.protocol &&
    !target.username && !target.password ? target : home;
}
