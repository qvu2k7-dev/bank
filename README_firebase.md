Firebase Sync Plan for Celebration Journal

Overview
This document outlines how to add optional Firebase sync (Auth + Firestore + Storage) to the Celebration Journal app. The sync is opt-in and should preserve local-first behavior.

Architecture

- Auth: Firebase Authentication (Google, Email)
- Firestore: store entry metadata under `users/{uid}/entries/{entryId}`
- Storage: store images at `users/{uid}/images/{imageId}` and keep URLs in entry doc

Data model (Firestore)
Document `users/{uid}/entries/{entryId}`:
{
id: string,
date: string,
title: string,
text: string,
tags: [string],
images: [{id, url, thumbUrl}],
createdAt: timestamp,
updatedAt: timestamp
}

Sync flow (client)

1. User toggles "Enable Sync" and authenticates.
2. Client uploads pending local entries to Firestore and Storage (images first).
3. Client watches Firestore collection and merges remote changes locally.
4. On merge conflicts, default to `updatedAt` last-write-wins; optionally provide conflict UI.

Security rules (sketch)

- Firestore: allow read/write only to `users/{uid}/entries` where `request.auth.uid == uid`.
- Storage: only allow upload to `users/{uid}/images/*` by the same uid.

Implementation tips

- Use Firebase JS SDK v9 (modular). Initialize with environment config stored in the app or a .env for dev.
- Upload images as files to Storage and save download URLs into Firestore doc.
- Use batched writes where possible.

Migration

- When enabling sync, do a one-time merge: fetch remote entries, compare by id/updatedAt, and either replace or merge locally depending on user choice.

Costs & limits

- Firestore/Storage usage incurs costs. For light use (personal journal) minimal cost expected, but watch image storage.

Offline

- Firestore supports offline persistence, but we still maintain localStorage as the source-of-truth for export/import and user backup.

"Best-effort" sync and conflict handling is acceptable for personal journals; for rigorous multi-user collaboration a dedicated server design is recommended.
