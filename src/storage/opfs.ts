/**
 * Origin Private File System (OPFS) helper for streaming large videos
 * directly to browser-managed disk storage without holding duplicate
 * buffers in JS heap memory.
 */

const OPFS_SUBDIR = 'freeclipmaker_media';

export function isOpfsSupported(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    typeof navigator.storage?.getDirectory === 'function'
  );
}

async function getMediaDir(): Promise<FileSystemDirectoryHandle | null> {
  if (!isOpfsSupported()) return null;
  try {
    const root = await navigator.storage.getDirectory();
    return await root.getDirectoryHandle(OPFS_SUBDIR, { create: true });
  } catch {
    return null;
  }
}

export interface OpfsWriteSession {
  fileName: string;
  writeChunk: (chunk: Uint8Array) => Promise<void>;
  finalize: (mimeType: string, displayFileName: string) => Promise<File>;
  abort: () => Promise<void>;
}

/**
 * Opens an OPFS streaming write session if supported and writable; returns null
 * when OPFS or `createWritable` is unavailable (e.g., private browsing or Safari quirks).
 */
export async function createOpfsWriteSession(
  uniqueFileName: string
): Promise<OpfsWriteSession | null> {
  const dir = await getMediaDir();
  if (!dir) return null;

  try {
    const handle = await dir.getFileHandle(uniqueFileName, { create: true });
    if (typeof handle.createWritable !== 'function') {
      await dir.removeEntry(uniqueFileName).catch(() => {});
      return null;
    }
    const writable = await handle.createWritable();
    let closed = false;

    return {
      fileName: uniqueFileName,
      writeChunk: async (chunk: Uint8Array) => {
        const copy = new Uint8Array(chunk.byteLength);
        copy.set(chunk);
        await writable.write(copy);
      },
      finalize: async (mimeType: string, displayFileName: string) => {
        if (!closed) {
          await writable.close();
          closed = true;
        }
        const opfsFile = await handle.getFile();
        return new File([opfsFile], displayFileName, {
          type: mimeType || opfsFile.type || 'video/mp4',
        });
      },
      abort: async () => {
        try {
          if (!closed) {
            await writable.abort();
            closed = true;
          }
        } catch {
          // ignore
        }
        await dir.removeEntry(uniqueFileName).catch(() => {});
      },
    };
  } catch {
    return null;
  }
}

export async function readOpfsFile(
  opfsFileName: string,
  displayFileName: string,
  mimeType: string
): Promise<File | null> {
  const dir = await getMediaDir();
  if (!dir) return null;
  try {
    const handle = await dir.getFileHandle(opfsFileName);
    const file = await handle.getFile();
    return new File([file], displayFileName, {
      type: mimeType || file.type || 'video/mp4',
    });
  } catch {
    return null;
  }
}

export async function deleteOpfsFile(opfsFileName?: string): Promise<void> {
  if (!opfsFileName) return;
  const dir = await getMediaDir();
  if (!dir) return;
  await dir.removeEntry(opfsFileName).catch(() => {});
}

export async function clearAllOpfsMedia(): Promise<void> {
  if (!isOpfsSupported()) return;
  try {
    const root = await navigator.storage.getDirectory();
    await root.removeEntry(OPFS_SUBDIR, { recursive: true }).catch(() => {});
  } catch {
    // ignore
  }
}

export async function saveBlobToOpfs(
  uniqueFileName: string,
  blob: Blob,
  mimeType: string,
  displayFileName: string
): Promise<{ file: File; opfsFileName: string } | null> {
  const session = await createOpfsWriteSession(uniqueFileName);
  if (!session) return null;
  try {
    const buf = new Uint8Array(await blob.arrayBuffer());
    await session.writeChunk(buf);
    const file = await session.finalize(mimeType, displayFileName);
    return { file, opfsFileName: session.fileName };
  } catch {
    await session.abort();
    return null;
  }
}
