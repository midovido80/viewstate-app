import { Linking, Platform } from 'react-native';
import { openWhatsAppComposeWithOpener } from './whatsappCompose';

async function openWhatsAppCompose(
  query: string,
): Promise<void> {
  if (Platform.OS !== 'android' && Platform.OS !== 'ios') {
    throw new Error('ANDROID_SHARE_DESTINATION_UNSUPPORTED');
  }
  await openWhatsAppComposeWithOpener(query, Linking);
}

/**
 * Opens WhatsApp's compose UI on Android or iOS with the reviewed text.
 * Legacy exported names are retained for existing callers.
 * This never invokes a send action. Selected files must use the system share
 * path because React Native cannot safely target either package with files.
 */
export async function openAndroidPropertyShareCompose(
  exactPreviewText: string,
): Promise<void> {
  await openWhatsAppCompose(`text=${encodeURIComponent(exactPreviewText)}`);
}

/**
 * Opens WhatsApp on Android or iOS to the named contact without sending.
 * The user must still review and press Send inside the destination app.
 */
export async function openAndroidWhatsAppContactCompose(
  normalizedPhone: string,
): Promise<void> {
  const phone = normalizedPhone.replace(/\D/g, '');
  if (!phone) throw new Error('SHARE_DESTINATION_UNAVAILABLE');
  await openWhatsAppCompose(`phone=${encodeURIComponent(phone)}`);
}