import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
// The import attribute is required: the Vercel function runs as native ESM on Node, where a
// JSON import without `with { type: 'json' }` throws ERR_IMPORT_ATTRIBUTE_MISSING at load and
// every /api route 500s. Vite bundles the client copy in src/lib/firebase.ts, so this is the
// only place that needs it.
import firebaseConfig from '../../firebase-applet-config.json' with { type: 'json' };

const adminApp = getApps().length
  ? getApp()
  : initializeApp({
      projectId: firebaseConfig.projectId,
    });

export const adminAuth = getAuth(adminApp);
