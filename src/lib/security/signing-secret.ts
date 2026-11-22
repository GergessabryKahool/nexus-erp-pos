export function signingSecret() {
  const value = process.env.SESSION_SECRET || process.env.AUTH_SECRET;
  if (!value || value === 'change-me-in-production' || value.length < 32) {
    throw new Error('Set SESSION_SECRET or AUTH_SECRET to a random value of at least 32 characters.');
  }
  return value;
}
