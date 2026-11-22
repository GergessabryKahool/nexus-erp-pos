import type { UserPreferences } from '@/lib/domain/preferences';
import { query } from '@/lib/server/db';

export async function getUserPreferences(userId: string): Promise<UserPreferences> {
  return (await query<{ value: UserPreferences }>('SELECT value FROM user_preferences WHERE user_id=$1', [userId])).rows[0]?.value ?? {};
}

export async function saveUserPreferences(userId: string, value: UserPreferences): Promise<void> {
  await query('INSERT INTO user_preferences(user_id,value) VALUES($1,$2) ON CONFLICT(user_id) DO UPDATE SET value=user_preferences.value||EXCLUDED.value,updated_at=now()', [userId, JSON.stringify(value)]);
}
