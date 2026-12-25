// The database applies the same rule in public.public_handle(): a username that only repeats
// the real name is not shown to other learners.
const plain = (value) => String(value || "").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

export const repeatsRealName = (username, fullName) => plain(username) === plain(fullName);

export const needsUsername = (profile) => !profile?.username?.trim() || repeatsRealName(profile.username, profile.full_name);

export const cleanUsername = (value) => String(value || "").trim().toLowerCase();

/** Why this username can't be used, or null when it can. */
export function usernameProblem(value, fullName) {
  const username = cleanUsername(value);
  if (!username) return "Please enter a username.";
  if (!/^[a-z0-9_]{3,20}$/.test(username)) return "Use 3 to 20 letters, numbers or underscores for your username.";
  if (username.startsWith("learner_")) return "Usernames can't start with “learner_”. Please pick another one.";
  if (repeatsRealName(username, fullName)) return "That looks like your real name. Please pick something else.";
  return null;
}

export const isUsernameTaken = (error) => error?.code === "23505";
