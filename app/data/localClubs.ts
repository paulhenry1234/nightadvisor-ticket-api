// app/data/localClubs.ts

export type LocalClub = {
  id: string;
  name: string;
  address: string;
  city: string;
  lat: number;
  lng: number;
  rating: number;             // moyenne Google
  user_ratings_total: number; // nb de reviews Google
  imageSource?: any;          // image locale (facultatif pour l’instant)

  // ===== NightAdvisor Info (que si on a la donnée) =====
  price?: string;                // €, €€, €€€
  styles?: string[];             // Techno, Hip-Hop, House…
  age?: number;                  // âge minimum officiel si dispo
  dressCode?: string;            // Casual, Smart Casual…
  capacity?: number;             // si trouvé (site officiel)
  hours?: Record<string, string>; // horaires Google / site
  description?: string;          // description quand tu la rédigeras

  // ===== Tes anciens tags (pour les recos / filtres) =====
  tags?: {
    music?: string[];
    clientele?: string[];
    vibe?: string[];
  };
};
