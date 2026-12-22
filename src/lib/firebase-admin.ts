import fs from 'node:fs';
import path from 'node:path';
import { initializeApp, getApps, getApp } from 'firebase-admin/app';
import { getAuth, type Auth } from 'firebase-admin/auth';

function resolveFirebaseProjectId(): string | undefined {
  const fromEnv =
    process.env['FIREBASE_PROJECT_ID']?.trim() ||
    process.env['VITE_FIREBASE_PROJECT_ID']?.trim();
  if (fromEnv) return fromEnv;

  const localConfigPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
  if (fs.existsSync(localConfigPath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(localConfigPath, 'utf-8')) as {
        projectId?: string;
      };
      if (parsed.projectId?.trim()) return parsed.projectId.trim();
    } catch {
      // Ignore malformed local file
    }
  }
  return undefined;
}

const projectId = resolveFirebaseProjectId();
const adminApp = getApps().length
  ? getApp()
  : projectId
    ? initializeApp({ projectId })
    : initializeApp();

export const adminAuth: Auth = getAuth(adminApp);
