import { Platform } from 'react-native';

export interface PickedPhoto {
  /** Android: arquivo salvo no armazenamento do app. Web: null. */
  fileUri: string | null;
  /** Web: JPEG recomprimido em base64 (sem EXIF/GPS). */
  dataUri: string | null;
  /** Miniatura pequena (data URI) usada em listagens/comparação. */
  thumbnail: string;
}

function pickWebFile(): Promise<File> {
  return new Promise((resolve, reject) => {
    if (typeof document === 'undefined') {
      reject(new Error('Seletor de arquivo indisponível neste ambiente.'));
      return;
    }
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.style.display = 'none';
    input.onchange = () => {
      const file = input.files?.[0];
      document.body.removeChild(input);
      if (!file) reject(new Error('Nenhuma imagem selecionada.'));
      else resolve(file);
    };
    document.body.appendChild(input);
    input.click();
  });
}

function compressWeb(file: File, maxSize: number, quality: number): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Não foi possível ler a imagem.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Formato de imagem não suportado pelo navegador.'));
      img.onload = () => {
        const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas indisponível para comprimir a imagem.'));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        // Reencodar em JPEG pelo canvas remove metadados EXIF/GPS do arquivo original.
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

/**
 * Seleciona e recomprime uma foto de progresso (~1280 px JPEG, sem EXIF/GPS).
 * - Web: seletor de arquivo + canvas; guarda imagem em base64 em coluna separada.
 * - Android: expo-image-picker + expo-image-manipulator; arquivo no armazenamento do app.
 */
export async function pickProgressPhoto(id: string): Promise<PickedPhoto> {
  if (Platform.OS === 'web') {
    const file = await pickWebFile();
    if (!file.type.startsWith('image/')) throw new Error('Selecione um arquivo de imagem.');
    const [dataUri, thumbnail] = await Promise.all([
      compressWeb(file, 1280, 0.75),
      compressWeb(file, 240, 0.6),
    ]);
    return { fileUri: null, dataUri, thumbnail };
  }

  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const ImagePicker = require('expo-image-picker');
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const ImageManipulator = require('expo-image-manipulator');
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const FileSystem = require('expo-file-system');

  const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!permission?.granted) {
    throw new Error('Permissão negada para acessar as fotos. Autorize o acesso nas configurações do aparelho.');
  }
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ImagePicker.MediaTypeOptions.Images,
    allowsEditing: false,
    quality: 1,
    exif: false,
  });
  if (result.canceled || !result.assets?.[0]?.uri) throw new Error('Nenhuma imagem selecionada.');

  const full = await ImageManipulator.manipulateAsync(
    result.assets[0].uri,
    [{ resize: { width: 1280 } }],
    { compress: 0.75, format: ImageManipulator.SaveFormat.JPEG }
  );
  const thumb = await ImageManipulator.manipulateAsync(
    result.assets[0].uri,
    [{ resize: { width: 240 } }],
    { compress: 0.6, format: ImageManipulator.SaveFormat.JPEG, base64: true }
  );
  const dir = `${FileSystem.documentDirectory}progress-photos/`;
  await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
  const fileUri = `${dir}${id}.jpg`;
  await FileSystem.copyAsync({ from: full.uri, to: fileUri });
  return {
    fileUri,
    dataUri: null,
    thumbnail: `data:image/jpeg;base64,${thumb.base64}`,
  };
}
