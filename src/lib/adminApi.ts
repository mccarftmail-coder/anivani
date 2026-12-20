import { auth } from './firebase';

export async function adminFetch(url: string, init: RequestInit = {}): Promise<Response> {
  const user = auth.currentUser;
  const headers = new Headers(init.headers);
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (user) {
    const token = await user.getIdToken();
    headers.set('Authorization', `Bearer ${token}`);
  }
  return fetch(url, { ...init, headers });
}

export async function uploadAdminMedia(
  file: File
): Promise<{ url: string; fileName: string; bytes: number }> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Admin sign-in required before uploading files.');
  }
  const token = await user.getIdToken();
  const resp = await fetch('/api/admin/upload', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': file.type || 'application/octet-stream',
      'x-file-name': encodeURIComponent(file.name),
    },
    body: file,
  });
  const data = await resp.json();
  if (!resp.ok) {
    throw new Error(data.error || 'Upload failed.');
  }
  return data as { url: string; fileName: string; bytes: number };
}
