# Infrastructure billets / Stripe

## Vue d'ensemble

1. L'application mobile appelle `POST /checkout-sessions` avec :
   - `clubId`, `clubName`
   - `offerId`, `offerTitle`, `price` (en centimes) et `currency`
   - l'utilisateur (`userId`, `userEmail`)
   - `successUrl` / `cancelUrl` (liens profonds `nightadvisor://…`)
2. Le backend :
   - crée un `Stripe.CheckoutSession` (`mode: payment`)
   - génère un `ticketId` (UUID) et lui associe une `qrCode` unique
   - stocke le ticket avec `status = pending`
   - renvoie `ticketId` + `session.url`
3. Stripe redirige vers `successUrl?ticketId=...`.
4. Un webhook `checkout.session.completed` confirme le paiement, marque le ticket comme `paid` et notifie le club.
5. Les clubs valident le QR via `GET /scan?ticketId=...` (page web accessible sur `EXPO_PUBLIC_QR_VALIDATION_URL`).

💡 **Nouveau** : un backend Express prêt à l’emploi est disponible dans `server/`. Voir `server/README.md` pour l’installation.

## Routes recommandées

| Méthode | Route | Description |
| ------- | ----- | ----------- |
| `POST` | `/checkout-sessions` | Crée la session Stripe, stocke le ticket brouillon (status `pending`). Retourne `{ ticketId, checkoutUrl }`. |
| `GET` | `/users/:uid/tickets` | Liste les tickets confirmés de l'utilisateur. Utilisée dans l'onglet `Mes tickets`. |
| `GET` | `/tickets/:ticketId` | Détails d'un ticket précis (QR code, statut). |
| `POST` | `/webhooks/stripe` | Met à jour le ticket (`paid/cancelled`) et déclenche vos emails. |
| `GET` | `/scan` | Interface simple pour les clubs : champ input + bouton "Valider". |

## Stripe (pseudo-code Node.js)

```ts
import Stripe from "stripe";
const stripe = new Stripe(process.env.STRIPE_SECRET!, {
  apiVersion: "2023-10-16",
});

export const createCheckout = async (payload) => {
  const ticketId = crypto.randomUUID();
  const session = await stripe.checkout.sessions.create({
    mode: "payment",
    currency: payload.currency,
    line_items: [
      {
        quantity: 1,
        price_data: {
          currency: payload.currency,
          unit_amount: payload.price,
          product_data: { name: `${payload.offerTitle} - ${payload.clubName}` },
        },
      },
    ],
    customer_email: payload.userEmail ?? undefined,
    success_url: `${payload.successUrl}?ticketId=${ticketId}`,
    cancel_url: payload.cancelUrl,
    metadata: { ticketId, clubId: payload.clubId, offerId: payload.offerId, userId: payload.userId },
  });

  await db.collection("tickets").doc(ticketId).set({
    ...payload,
    ticketId,
    status: "pending",
    createdAt: Date.now(),
  });

  return { ticketId, checkoutUrl: session.url };
};
```

## Commission

Enregistrez `price` au format centimes. La commission (ex. 15 %) se calcule côté backend :

```
commissionAmount = Math.round(price * 0.15);
clubPayout = price - commissionAmount - stripeFees;
```

Stockez ces chiffres sur le document `tickets` pour créer vos rapports.

## Sécurité QR

- `qrCode` = `sha256(ticketId + secretClubKey)`.
- Le scanner web vérifie que `ticket.status === "paid"` et affiche les infos.
- Marquez les tickets scannés avec `scannedAt` pour éviter la double entrée.

## Configuration requise dans `.env`

```
EXPO_PUBLIC_TICKETS_API=https://votre-backend.com
EXPO_PUBLIC_QR_VALIDATION_URL=https://nightadvisor.app/scan
```

Ajoutez également `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, etc. côté backend (pas dans l'app Expo).
