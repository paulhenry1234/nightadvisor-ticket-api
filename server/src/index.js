"use strict";

const path = require("path");
const crypto = require("crypto");

const express = require("express");
const cors = require("cors");
const Stripe = require("stripe");
const admin = require("firebase-admin");
require("dotenv").config();

/* -------------------------------------------------------------------------- */
/* ENV & INITIALIZATION                                                       */
/* -------------------------------------------------------------------------- */
const {
  PORT = 4000,
  STRIPE_SECRET_KEY,
  STRIPE_WEBHOOK_SECRET,
  FIREBASE_SERVICE_ACCOUNT_PATH,
  COMMISSION_RATE = "0.15",
  QR_SECRET = "nightadvisor-qr-secret",
  ALLOWED_ORIGINS,
} = process.env;

if (!STRIPE_SECRET_KEY) {
  throw new Error("Missing STRIPE_SECRET_KEY in environment");
}
if (!STRIPE_WEBHOOK_SECRET) {
  throw new Error("Missing STRIPE_WEBHOOK_SECRET in environment");
}

let credential;
if (FIREBASE_SERVICE_ACCOUNT_PATH) {
  const absolute = path.isAbsolute(FIREBASE_SERVICE_ACCOUNT_PATH)
    ? FIREBASE_SERVICE_ACCOUNT_PATH
    : path.resolve(__dirname, "..", FIREBASE_SERVICE_ACCOUNT_PATH);
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const serviceAccount = require(absolute);
  credential = admin.credential.cert(serviceAccount);
} else if (process.env.GOOGLE_APPLICATION_CREDENTIALS) {
  credential = admin.credential.applicationDefault();
} else {
  throw new Error(
    "Define FIREBASE_SERVICE_ACCOUNT_PATH or GOOGLE_APPLICATION_CREDENTIALS"
  );
}

admin.initializeApp({ credential });
const db = admin.firestore();

const stripe = new Stripe(STRIPE_SECRET_KEY, {
  apiVersion: "2023-10-16",
});

const COMMISSION = Math.max(parseFloat(COMMISSION_RATE) || 0, 0);

/* -------------------------------------------------------------------------- */
/* EXPRESS APP                                                                */
/* -------------------------------------------------------------------------- */
const app = express();

const corsOptions = {};
if (ALLOWED_ORIGINS) {
  corsOptions.origin = ALLOWED_ORIGINS.split(",").map((entry) => entry.trim());
}
app.use(cors(corsOptions));
app.use(
  express.json({
    limit: "1mb",
    verify: (req, res, buf) => {
      if (req.originalUrl.startsWith("/webhooks/stripe")) {
        req.rawBody = buf;
      }
    },
  })
);

/* -------------------------------------------------------------------------- */
/* HELPERS                                                                    */
/* -------------------------------------------------------------------------- */
const ticketsCollection = () => db.collection("tickets");

const serializeTicket = (doc) => {
  if (!doc) return null;
  const data = doc.data ? doc.data() : doc;
  const toIso = (value) => {
    if (!value) return null;
    if (value instanceof Date) return value.toISOString();
    if (value.toDate) return value.toDate().toISOString();
    return null;
  };
  return {
    ...data,
    purchasedAt: toIso(data.purchasedAt),
    paidAt: toIso(data.paidAt),
    scannedAt: toIso(data.scannedAt),
    createdAt: toIso(data.createdAt),
  };
};

const qrSignature = (ticketId) =>
  crypto.createHmac("sha256", QR_SECRET).update(ticketId).digest("hex");

const commissionFor = (price) => Math.round(price * COMMISSION);

const ensureInt = (value, defaultValue = null) => {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return defaultValue;
  return parsed;
};

const requireFields = (fields, body) => {
  const missing = fields.filter((field) => body[field] == null);
  if (missing.length > 0) {
    const err = new Error(`Missing fields: ${missing.join(", ")}`);
    err.status = 400;
    throw err;
  }
};

/* -------------------------------------------------------------------------- */
/* ROUTES                                                                     */
/* -------------------------------------------------------------------------- */
app.get("/health", (req, res) => {
  res.json({ ok: true, timestamp: Date.now() });
});

app.post("/checkout-sessions", async (req, res, next) => {
  try {
    requireFields(
      [
        "clubId",
        "clubName",
        "offerId",
        "offerTitle",
        "price",
        "currency",
        "userId",
        "successUrl",
        "cancelUrl",
      ],
      req.body
    );

    const {
      clubId,
      clubName,
      clubCity,
      offerId,
      offerTitle,
      offerDescription,
      price,
      currency,
      userId,
      userEmail,
      successUrl,
      cancelUrl,
    } = req.body;

    const normalizedPrice = ensureInt(price, -1);
    if (normalizedPrice < 0) {
      return res.status(400).json({ error: "price must be an integer (cents)" });
    }
    const ticketId = crypto.randomUUID();
    const qrCode = qrSignature(ticketId);
    const commissionAmount = commissionFor(normalizedPrice);

    const ticketPayload = {
      ticketId,
      clubId,
      clubName,
      clubCity: clubCity || null,
      offerId,
      offerTitle,
      offerDescription: offerDescription || null,
      price: normalizedPrice,
      currency: (currency || "eur").toLowerCase(),
      commissionAmount,
      clubPayout: normalizedPrice - commissionAmount,
      userId,
      userEmail: userEmail || null,
      status: normalizedPrice === 0 ? "paid" : "pending",
      qrCode,
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
      purchasedAt: admin.firestore.FieldValue.serverTimestamp(),
    };

    await ticketsCollection().doc(ticketId).set(ticketPayload);

    if (normalizedPrice === 0) {
      return res.json({ ticketId, checkoutUrl: null, status: "paid" });
    }

    const session = await stripe.checkout.sessions.create({
      mode: "payment",
      success_url: `${successUrl}?ticketId=${ticketId}`,
      cancel_url: cancelUrl,
      metadata: { ticketId, userId, clubId, offerId },
      payment_intent_data: { metadata: { ticketId, userId, clubId } },
      customer_email: userEmail || undefined,
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: ticketPayload.currency,
            unit_amount: normalizedPrice,
            product_data: {
              name: `${offerTitle} - ${clubName}`,
              description: offerDescription || undefined,
            },
          },
        },
      ],
    });

    await ticketsCollection().doc(ticketId).set(
      {
        checkoutSessionId: session.id,
      },
      { merge: true }
    );

    res.json({
      ticketId,
      checkoutUrl: session.url,
      status: "pending",
    });
  } catch (err) {
    next(err);
  }
});

app.get("/users/:uid/tickets", async (req, res, next) => {
  try {
    const snap = await ticketsCollection()
      .where("userId", "==", req.params.uid)
      .orderBy("purchasedAt", "desc")
      .limit(100)
      .get();
    const tickets = snap.docs.map((doc) => serializeTicket(doc));
    res.json(tickets);
  } catch (err) {
    next(err);
  }
});

app.get("/tickets/:ticketId", async (req, res, next) => {
  try {
    const doc = await ticketsCollection().doc(req.params.ticketId).get();
    if (!doc.exists) {
      return res.status(404).json({ error: "Ticket not found" });
    }
    res.json(serializeTicket(doc));
  } catch (err) {
    next(err);
  }
});

app.get("/tickets/:ticketId/validate", async (req, res, next) => {
  try {
    const { code } = req.query;
    if (!code) {
      return res.status(400).json({ ok: false, reason: "code_required" });
    }
    const ref = ticketsCollection().doc(req.params.ticketId);
    const doc = await ref.get();
    if (!doc.exists) {
      return res.status(404).json({ ok: false, reason: "unknown_ticket" });
    }
    const ticket = serializeTicket(doc);
    if (ticket.qrCode !== code) {
      return res
        .status(401)
        .json({ ok: false, reason: "invalid_code", status: ticket.status });
    }
    if (ticket.status !== "paid") {
      return res.status(400).json({ ok: false, reason: ticket.status });
    }
    if (!ticket.scannedAt) {
      await ref.update({
        scannedAt: admin.firestore.FieldValue.serverTimestamp(),
      });
      ticket.scannedAt = new Date().toISOString();
    }
    res.json({ ok: true, ticket });
  } catch (err) {
    next(err);
  }
});

app.get("/scan", (req, res) => {
  res.send(`<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <title>NightAdvisor Scan</title>
    <style>
      body { font-family: sans-serif; padding: 30px; background:#090909; color:#fff; }
      input { padding: 10px; width: 280px; border-radius: 8px; border: 1px solid #444; }
      button { padding: 10px 16px; margin-left: 8px; border-radius: 8px; border: none; background:#8A2BE2; color:#fff; font-weight:700; cursor:pointer; }
      #result { margin-top: 30px; }
      .ok { color:#22c55e; }
      .error { color:#f97373; }
    </style>
  </head>
  <body>
    <h1>Scanner NightAdvisor</h1>
    <p>Colle le code du QR ou scanne-le avec ton smartphone.</p>
    <div>
      <input id="ticketId" placeholder="Ticket ID" />
      <input id="code" placeholder="QR code" />
      <button onclick="validate()">Valider</button>
    </div>
    <div id="result"></div>
    <script>
      async function validate() {
        const ticketId = document.getElementById("ticketId").value.trim();
        const code = document.getElementById("code").value.trim();
        if (!ticketId || !code) {
          alert("Ticket ID et code requis");
          return;
        }
        const resultNode = document.getElementById("result");
        resultNode.textContent = "Vérification en cours…";
        try {
          const response = await fetch(\`/tickets/\${ticketId}/validate?code=\${encodeURIComponent(code)}\`);
          const data = await response.json();
          if (data.ok) {
            resultNode.innerHTML = "<p class='ok'>✅ Ticket valide pour " + data.ticket.clubName + " (" + data.ticket.offerTitle + ")</p>";
          } else {
            resultNode.innerHTML = "<p class='error'>⛔ " + (data.reason || "Ticket invalide") + "</p>";
          }
        } catch (err) {
          resultNode.innerHTML = "<p class='error'>Erreur réseau</p>";
        }
      }
    </script>
  </body>
</html>`);
});

/* -------------------------------------------------------------------------- */
/* STRIPE WEBHOOK                                                             */
/* -------------------------------------------------------------------------- */
app.post("/webhooks/stripe", (req, res) => {
  const signature = req.headers["stripe-signature"];
  let event;

  try {
    event = stripe.webhooks.constructEvent(
      req.rawBody,
      signature,
      STRIPE_WEBHOOK_SECRET
    );
  } catch (err) {
    console.error("Stripe webhook error", err.message);
    return res.status(400).send(`Webhook Error: ${err.message}`);
  }

  const updateTicket = async (ticketId, updates) => {
    if (!ticketId) return;
    await ticketsCollection().doc(ticketId).set(updates, { merge: true });
  };

  const extractTicketId = (object) =>
    object?.metadata?.ticketId ||
    object?.metadata?.ticket_id ||
    object?.metadata?.TicketId ||
    null;

  (async () => {
    switch (event.type) {
      case "checkout.session.completed": {
        const session = event.data.object;
        await updateTicket(extractTicketId(session), {
          status: "paid",
          paidAt: admin.firestore.FieldValue.serverTimestamp(),
        });
        break;
      }
      case "checkout.session.expired":
      case "payment_intent.payment_failed": {
        const session = event.data.object;
        await updateTicket(extractTicketId(session), { status: "cancelled" });
        break;
      }
      case "charge.refunded":
      case "charge.dispute.funds_withdrawn": {
        const charge = event.data.object;
        await updateTicket(extractTicketId(charge), { status: "refunded" });
        break;
      }
      default:
        break;
    }
  })().catch((err) => {
    console.error("Error handling webhook", err);
  });

  res.json({ received: true });
});

/* -------------------------------------------------------------------------- */
/* ERROR HANDLER                                                              */
/* -------------------------------------------------------------------------- */
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  console.error(err);
  res
    .status(err.status || 500)
    .json({ error: err.message || "Internal Server Error" });
});

/* -------------------------------------------------------------------------- */
/* START                                                                      */
/* -------------------------------------------------------------------------- */
app.listen(PORT, () => {
  console.log(`NightAdvisor ticket API listening on port ${PORT}`);
});
