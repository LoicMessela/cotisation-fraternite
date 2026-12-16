import { randomUUID } from 'expo-crypto';

export function createId(prefix: string): string {
  return `${prefix}_${randomUUID()}`;
}
