// firebase-client.js
// Lightweight scaffold for optional Firebase integration for Celebration Journal.
// IMPORTANT: This file is a scaffold. You must install Firebase SDK and provide your
// project configuration before calling init().

/* Usage
  1. Install Firebase in your frontend build or include the CDN scripts.
     npm install firebase
  2. Replace the `FIREBASE_CONFIG` placeholder below with your project's config.
  3. Call init() from the journal app (the app already dynamically imports this file).
  4. Implement any additional validation / security rules server-side.
*/

let firebaseApp = null;
let firestore = null;
let storage = null;
let auth = null;
let listeners = [];

// Placeholder config: replace with your project's config object.
// Example:
// const FIREBASE_CONFIG = {
//   apiKey: "...",
//   authDomain: "your-app.firebaseapp.com",
//   projectId: "your-app",
//   storageBucket: "your-app.appspot.com",
//   messagingSenderId: "...",
//   appId: "..."
// };
const FIREBASE_CONFIG = null;

export async function init(config = FIREBASE_CONFIG) {
  if (!config) {
    console.warn(
      "firebase-client:init called but no config provided. Skipping real init."
    );
    // provide a no-op fallback API so the journal can call push/pull safely
    return;
  }

  try {
    // Dynamic import to avoid forcing firebase as a dependency unless used
    const firebase = await import(
      "https://www.gstatic.com/firebasejs/9.23.0/firebase-app.js"
    );
    const firestoreModule = await import(
      "https://www.gstatic.com/firebasejs/9.23.0/firebase-firestore.js"
    );
    const storageModule = await import(
      "https://www.gstatic.com/firebasejs/9.23.0/firebase-storage.js"
    );
    const authModule = await import(
      "https://www.gstatic.com/firebasejs/9.23.0/firebase-auth.js"
    );

    firebaseApp = firebase.initializeApp(config);
    firestore = firestoreModule.getFirestore(firebaseApp);
    storage = storageModule.getStorage(firebaseApp);
    auth = authModule.getAuth(firebaseApp);

    console.log("Firebase initialized");
  } catch (e) {
    console.error(
      "Failed to dynamically load Firebase SDK via CDN. If you prefer bundling, replace dynamic imports with your bundled firebase imports and ensure firebase is installed."
    );
    console.error(e);
  }
}

export async function shutdown() {
  // remove any listeners and reset state
  listeners.forEach((u) => u());
  listeners = [];
  firebaseApp = null;
  firestore = null;
  storage = null;
  auth = null;
}

// Push a single entry (document) to Firestore under collection 'journal-entries'.
// Entry should be a plain JS object. We return the written document id or null.
export async function pushEntry(entry) {
  if (!firestore) {
    console.warn(
      "pushEntry called but Firestore not initialized - skipping (no-op)"
    );
    return null;
  }
  try {
    const { addDoc, collection, doc, setDoc } = await import(
      "https://www.gstatic.com/firebasejs/9.23.0/firebase-firestore.js"
    );
    // Use provided id if available, otherwise add new
    if (entry.id) {
      await setDoc(doc(firestore, "journal-entries", entry.id), entry, {
        merge: true,
      });
      return entry.id;
    } else {
      const ref = await addDoc(collection(firestore, "journal-entries"), entry);
      return ref.id;
    }
  } catch (e) {
    console.error("pushEntry error", e);
    throw e;
  }
}

// Pull entries from Firestore. Returns an array of entry objects.
export async function pullEntries() {
  if (!firestore) {
    console.warn(
      "pullEntries called but Firestore not initialized - returning []"
    );
    return [];
  }
  try {
    const { getDocs, collection } = await import(
      "https://www.gstatic.com/firebasejs/9.23.0/firebase-firestore.js"
    );
    const snap = await getDocs(collection(firestore, "journal-entries"));
    const out = [];
    snap.forEach((d) => out.push(d.data()));
    return out;
  } catch (e) {
    console.error("pullEntries error", e);
    throw e;
  }
}

// Upload an image (DataURL or File) to Firebase Storage under 'journal-images/<id>.jpg'
// Accepts either a File object or a data URL string. Returns a public download URL.
export async function uploadImage(id, fileOrDataUrl) {
  if (!storage) {
    console.warn(
      "uploadImage called but Storage not initialized - returning null"
    );
    return null;
  }
  try {
    const { ref, uploadString, uploadBytes, getDownloadURL } = await import(
      "https://www.gstatic.com/firebasejs/9.23.0/firebase-storage.js"
    );
    const r = ref(storage, `journal-images/${id}.jpg`);
    if (
      typeof fileOrDataUrl === "string" &&
      fileOrDataUrl.startsWith("data:")
    ) {
      // upload as base64
      await uploadString(r, fileOrDataUrl.split(",")[1], "base64");
    } else {
      await uploadBytes(r, fileOrDataUrl);
    }
    return await getDownloadURL(r);
  } catch (e) {
    console.error("uploadImage error", e);
    throw e;
  }
}

// Lightweight helper to subscribe to remote changes (simple polling fallback)
export function subscribeToRemoteChanges(
  onChange,
  opts = { intervalMs: 15000 }
) {
  if (!firestore) {
    console.warn(
      "subscribeToRemoteChanges called but Firestore not initialized - no-op"
    );
    return () => {};
  }
  let stopped = false;
  async function poll() {
    if (stopped) return;
    try {
      const remote = await pullEntries();
      onChange(remote);
    } catch (e) {
      console.error("poll error", e);
    }
    if (!stopped) setTimeout(poll, opts.intervalMs || 15000);
  }
  poll();
  const unsubscribe = () => {
    stopped = true;
  };
  listeners.push(unsubscribe);
  return unsubscribe;
}

export default {
  init,
  shutdown,
  pushEntry,
  pullEntries,
  uploadImage,
  subscribeToRemoteChanges,
};
