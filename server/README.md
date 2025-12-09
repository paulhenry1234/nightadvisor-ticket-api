# NightAdvisor Ticket API

Backend Express + Stripe + Firestore used by the Expo app.

## 1. Prerequisites

1. **Stripe compte** (mode test ou live) + clé secrète.
2. **Clé webhook Stripe** (Dashboard → Developers → Webhooks → add endpoint `https://…/webhooks/stripe`).
3. **Service account Firebase Admin** (Dashboard Firebase → Paramètres projet → Comptes de service → Générer clé).
4. Node.js 18+.

## 2. Installation

```bash
cd server
cp .env.example .env              # renseigne les valeurs
npm install
npm run dev                       # ou npm start en prod
```

Environment variables :

| Variable | Description |
| --- | --- |
| `PORT` | Port HTTP de l’API (par défaut 4000). |
| `STRIPE_SECRET_KEY` | Clé secrète Stripe. |
| `STRIPE_WEBHOOK_SECRET` | Secret webhook Stripe. |
| `FIREBASE_SERVICE_ACCOUNT_PATH` | Chemin vers le JSON service account (relatif au dossier `server`). |
| `COMMISSION_RATE` | Pourcentage (ex `0.15` pour 15 %). |
| `QR_SECRET` | Clé utilisée pour signer les QR codes. |
| `ALLOWED_ORIGINS` | Liste séparée par des virgules pour CORS. |

## 3. Routes

| Méthode | Route | Description |
| --- | --- | --- |
| `POST` | `/checkout-sessions` | Crée une session Stripe + enregistre le ticket `pending`. |
| `GET` | `/users/:uid/tickets` | Liste les tickets d’un utilisateur (tri inverse). |
| `GET` | `/tickets/:ticketId` | Récupère un ticket précis (utilisé par l’écran Success). |
| `GET` | `/tickets/:ticketId/validate` | Vérifie un QR et marque `scannedAt` si OK. |
| `GET` | `/scan` | Page HTML de scan rapide (pour les clubs). |
| `POST` | `/webhooks/stripe` | Webhook Stripe (checkout complété, remboursement…). |
| `GET` | `/health` | Ping de santé. |

## 4. À faire côté Stripe

- Activer les méthodes de paiement nécessaires (CB, Apple Pay…).
- Créer un endpoint webhook pointant vers `/webhooks/stripe`.
- Configurer les emails reçus si tu veux envoyer un récap de commande.

## 5. Brancher l’app Expo

- Dans le projet Expo, renseigne `EXPO_PUBLIC_TICKETS_API=https://ton-api.com`.
- `EXPO_PUBLIC_QR_VALIDATION_URL` doit pointer vers la page `/scan`.
- Redémarre `expo start` et teste un achat → Stripe Checkout → retour `nightadvisor://tickets/success`.

## 6. Production

- Déploie ce dossier (Render, Railway, Cloud Run…).
- Stocke les secrets (Stripe, QR, service account) dans un gestionnaire sécurisé.
- Active HTTPS et, idéalement, vérifie les ID tokens Firebase sur les routes protégées.
