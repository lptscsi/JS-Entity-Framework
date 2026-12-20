import type { Items_profile } from "./proxy.fixture";

// Compile-only contract for generated clients.
export function checkProfile(profile: Items_profile): void {
  profile.title = null;
  profile.home.geo.city = profile.title ?? profile.work.city;
  // @ts-expect-error Read-only field.
  profile.code = "new";
  // @ts-expect-error Calculated field.
  profile.home.label = "new";
  // @ts-expect-error Groups retain their identity.
  profile.home = profile.home;
  // @ts-expect-error Non-nullable field.
  profile.work.city = null;
  // @ts-expect-error Unknown field.
  profile.missing = true;
}
