# Secure photo uploads (medium issue #2)

Branch `claude/secure-photo-uploads`, cut from `main` at 83c87d1.

## What changed in the app

Every upload path now goes through one guard:

| Path | Picked file check | Before storage |
| --- | --- | --- |
| Stamp photo (camera or upload, then editor) | `PhotoCaptureModal`: type allowlist + 25MB cap | `uploadPhotoToStorage` |
| Camera page "promote" | (camera frame) | `uploadPhotoToStorage` |
| Café photo (`PlaceSheet`) | `prepareImageFile` | `uploadPhotoToStorage` |
| Trainer card portrait (`TrainerCard`) | `prepareImageFile` (was: no check at all) | `uploadTrainerPhoto` |
| Mystery gift print images (`PrintGiftsPage`) | `checkImageFile` + `prepareImageFile` | `uploadGiftPrintImage` |

- Picked files: JPEG, PNG, WebP, HEIC/HEIF only, at most 25MB. SVG, GIF, PDF and
  anything else are refused with a message saying why.
- Picked files are scaled to at most 1920px on the long edge (1400px for gift
  prints) and re-encoded as JPEG on a white background. That also strips EXIF,
  including GPS location, from new uploads.
- Right before storage: at most 5MB, and the bytes must really be JPEG, PNG or
  WebP (magic bytes), matching the declared type. Too-large data URLs are
  shrunk first; if that fails, nothing is uploaded.
- File inputs use an explicit `accept` list instead of `image/*`.

Pure rules: `src/utils/uploadGuard.ts` (checked by `uploadGuard.check.ts`, 26 cases).
Browser side: `src/utils/imageUploadPrep.ts` (`imageUploadPrep.check.ts`, 6 cases).

## Storage change (not run)

`sql/2026-12-19-secure-photo-uploads.sql`: 5MB limit and jpeg/png/webp only on
the `stamp-photos` bucket, and replaces the four open policies (granted to
signed-out visitors, any file) with own-folder upload/overwrite and
own-or-partner list/delete. Bucket stays public. Undo block included.

## Public vs private bucket

Not in this change. Going private would break every saved photo link until a
resolver is added:

- Full public URLs are stored in `checkpoint_photos.storage_url`,
  `stamps_progress.image_url`, `profiles.photo_url`, `cafe_places.photo_url`
  and the gift print columns, and cached in IndexedDB.
- About 10 components render `photo.storageUrl` directly (gallery, stamps,
  memory book and its PDF export, develop film, love notes, Wrapped, trainer
  card, cafés, print sheet). `deletePhotoFromStorage` parses the public URL.
- Signed URLs expire, so offline copies and exported memory books need care.

Suggested follow-up: store the storage path, add one `useSignedPhotoUrl`
resolver with a cache (path or legacy public URL in, signed URL out), switch
the renderers to it, then flip the bucket to private. After this SQL, file
paths can no longer be listed, so a photo link is only reachable by someone it
was shared with.

## Manual checks (browser)

1. Trainer card: pick an SVG or GIF, expect a toast and no upload.
2. Trainer card: pick a 12MB phone photo, expect it saved; stored file under 1MB, `.jpg`.
3. Stamp photo upload: pick a PDF renamed `.jpg` with type `application/pdf`, expect the error in the modal.
4. Café photo: pick a transparent PNG logo, expect a white (not black) background.
5. Gift print: pick a 30MB file, expect "too big" toast, nothing saved.
6. After the SQL: upload as user A works; deleting a partner's stamp photo works;
   a signed-out `list()` on the bucket returns nothing.
