// app/localImages.ts

/**
 * LOCAL_IMAGES = mapping 100% statique des images locales.
 *
 * ✔️ Fonctionne dans Expo Go
 * ✔️ Fonctionne en dev + build
 * ✔️ Pas de require() dynamique (interdit par Metro)
 * ✔️ Compatible avec les JSON des villes
 */

export const LOCAL_IMAGES: Record<string, any> = {
  rex_club_paris: require("../assets/images/clubs/paris/rexclub.png"),
  faust_paris: require("../assets/images/clubs/paris/faust.png"),
  wanderlust_paris: require("../assets/images/clubs/paris/wanderlust.png"),
  concrete_paris: require("../assets/images/clubs/paris/concrete.png"),
  lesplanches_paris: require("../assets/images/clubs/paris/lesplanches.png"),
  yoyo_paris: require("../assets/images/clubs/paris/yoyo.png"),
  badaboum_paris: require("../assets/images/clubs/paris/badaboum.png"),
  opus_paris: require("../assets/images/clubs/paris/opus.png"),
  showcase_paris: require("../assets/images/clubs/paris/showcase.png"),
  moulinrouge_paris: require("../assets/images/clubs/paris/moulinrouge.png"),
  djoon_paris: require("../assets/images/clubs/paris/djoon.png"),
  corcorans_paris: require("../assets/images/clubs/paris/corcorans.png"),
  matignon_paris: require("../assets/images/clubs/paris/matignon.png"),
  boum_boum_paris: require("../assets/images/clubs/paris/boumboum.png"),
  le_titty_twister: require("../assets/images/clubs/paris/titytwister.png"),
  palais_maillot: require("../assets/images/clubs/paris/palaismaillot.png"),
  club79_paris: require("../assets/images/clubs/paris/club79.png"),
  le_bario_paris: require("../assets/images/clubs/paris/lebriolalino.png"),
  le_duplex_paris: require("../assets/images/clubs/paris/leduplex.png"),
  l_arc_paris: require("../assets/images/clubs/paris/arc.png"),
  chez_moune: require("../assets/images/clubs/paris/chezmoune.png"),
  cova_paris: require("../assets/images/clubs/paris/cova.png"),
};

export const IMAGE_PLACEHOLDER =
  "https://images.unsplash.com/photo-1514512364185-4c2b3b45a4d5?q=80&w=1200&auto=format&fit=crop";

  export default {};