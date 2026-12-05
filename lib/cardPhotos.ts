import * as ImagePicker from 'expo-image-picker';
import { supabase } from './supabase';

// Your own photos of cards in your collection. They're stored in the private
// "collection-images" bucket under {user id}/{collection item id}/, and the item's
// image_urls column lists their paths. Only you can read your own photos, so the
// app shows them through short-lived signed links.

const BUCKET = 'collection-images';
const LINK_SECONDS = 60 * 60;

export type PhotoSource = 'camera' | 'library';

export type PickedPhoto = { base64: string };

/**
 * Lets the user take or choose one photo, cropped to a card's shape.
 * Returns null if they cancel, or 'denied' if they refused camera access.
 */
export async function pickPhoto(source: PhotoSource): Promise<PickedPhoto | null | 'denied'> {
  const options: ImagePicker.ImagePickerOptions = {
    mediaTypes: ['images'],
    allowsEditing: true,
    aspect: [5, 7],
    quality: 0.7,
    // base64 is always JPEG, which keeps the upload simple.
    base64: true,
  };
  let result: ImagePicker.ImagePickerResult;
  if (source === 'camera') {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) return 'denied';
    result = await ImagePicker.launchCameraAsync(options);
  } else {
    result = await ImagePicker.launchImageLibraryAsync(options);
  }
  const base64 = result.canceled ? null : result.assets[0]?.base64;
  return base64 ? { base64 } : null;
}

function base64ToBytes(base64: string) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

/** Uploads a photo for a collection item and returns its storage path. */
export async function uploadPhoto(itemId: string, photo: PickedPhoto): Promise<string> {
  const { data: userData, error: userError } = await supabase.auth.getUser();
  if (userError || !userData.user) throw userError ?? new Error('Not signed in');
  const path = `${userData.user.id}/${itemId}/${Date.now()}.jpg`;
  const { error } = await supabase.storage
    .from(BUCKET)
    .upload(path, base64ToBytes(photo.base64), { contentType: 'image/jpeg' });
  if (error) throw error;
  return path;
}

/** Removes photos from storage. Failures are logged, not thrown: the item is what matters. */
export async function deletePhotos(paths: string[]) {
  if (paths.length === 0) return;
  const { error } = await supabase.storage.from(BUCKET).remove(paths);
  if (error) console.warn('photo delete error:', error);
}

/** Signed links for showing photos, keyed by path. Paths that fail are left out. */
export async function photoLinks(paths: string[]): Promise<Record<string, string>> {
  const unique = [...new Set(paths)];
  if (unique.length === 0) return {};
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrls(unique, LINK_SECONDS);
  if (error) {
    console.warn('photo link error:', error);
    return {};
  }
  const links: Record<string, string> = {};
  for (const row of data ?? []) {
    if (row.path && row.signedUrl) links[row.path] = row.signedUrl;
  }
  return links;
}
