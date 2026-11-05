// Illustraties. Vervang deze bestanden in assets/images door de originele
// (scherpere) illustraties uit Figma; de bestandsnamen kunnen hetzelfde blijven.
export const images = {
  bos: require('../../assets/images/bos.jpg'),
  bospad: require('../../assets/images/bospad.jpg'),
  maanbos: require('../../assets/images/maanbos.jpg'),
  rivier: require('../../assets/images/rivier.jpg'),
  pip: require('../../assets/images/pip.jpg'),
  konijn: require('../../assets/images/konijn.jpg'),
  stickerMaanbos: require('../../assets/images/sticker-maanbos.jpg'),
} as const;

export type ImageKey = keyof typeof images;

export const avatars = {
  pip: { label: 'Vos', image: images.pip },
  konijn: { label: 'Konijn', image: images.konijn },
} as const;

export type AvatarKey = keyof typeof avatars;
