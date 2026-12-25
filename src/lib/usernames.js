// The database applies the same rule in public.public_handle(): a username that only repeats
// the real name is not shown to other learners.
const plain = (value) => String(value || "").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

export const repeatsRealName = (username, fullName) => plain(username) === plain(fullName);

export const needsUsername = (profile) => !profile?.username?.trim() || repeatsRealName(profile.username, profile.full_name);
