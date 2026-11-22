export const MIN_PASSWORD_LENGTH = 8;
export const MAX_PASSWORD_LENGTH = 256;

export function newPasswordValue(value:unknown,label='Password'):string {
  if(typeof value!=='string'||!value.trim()||value.length<MIN_PASSWORD_LENGTH||value.length>MAX_PASSWORD_LENGTH) {
    throw new Error(`VALIDATION:${label} must contain ${MIN_PASSWORD_LENGTH}–${MAX_PASSWORD_LENGTH} characters and cannot be blank.`);
  }
  // Preserve exact characters: trimming would change the user's password.
  return value;
}
