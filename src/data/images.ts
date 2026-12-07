// Illustraties uit het Figma-ontwerp.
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

// 3D-modellen voor de beloningen.
export const modelFiles = {
  vos: require('../../assets/models/foxpacked.glb'),
  spookkat: require('../../assets/models/cute_spooky_cat.glb'),
  mokka: require('../../assets/models/cute_mocha_cat_3.glb'),
} as const;

export const avatars = {
  pip: { label: 'Vos', image: images.pip },
  konijn: { label: 'Konijn', image: images.konijn },
} as const;

export type AvatarKey = keyof typeof avatars;
