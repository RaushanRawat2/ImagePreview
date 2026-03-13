// // server.js
// import dotenv from "dotenv";
// dotenv.config();

// import express from "express";
// import http from "http";
// import { WebSocketServer } from "ws";
// import cors from "cors";
// import helmet from "helmet";
// import rateLimit from "express-rate-limit";
// import path from "path";
// import fs from "fs";
// import { fileURLToPath } from "url";
// import { connectDB } from "./config/db.js";
// import imagesRouter from "./routes/images.js";
// import authRoutes from "./routes/auth.js";

// const __filename = fileURLToPath(import.meta.url);
// const __dirname = path.dirname(__filename);

// const PORT = process.env.PORT || 5000;

// const CLIENT_ORIGINS = (process.env.CLIENT_ORIGINS || "http://localhost:3000")
//   .split(",")
//   .map((s) => s.trim());

// const app = express();
// const server = http.createServer(app);

// // ---------- WebSocket server (ws) ----------
// const wss = new WebSocketServer({ server });

// // roles map: roleName -> Set of WebSocket instances
// const roles = new Map();

// // helper: safe JSON send
// function sendJson(ws, obj) {
//   if (!ws || ws.readyState !== ws.OPEN) return false;
//   try {
//     ws.send(JSON.stringify(obj));
//     return true;
//   } catch (err) {
//     console.warn("ws send error:", err);
//     return false;
//   }
// }

// // add ws to role
// function addToRole(ws, role) {
//   if (!role) return;
//   let s = roles.get(role);
//   if (!s) {
//     s = new Set();
//     roles.set(role, s);
//   }
//   s.add(ws);
//   // attach role pointer on ws so we can cleanup easily
//   ws._role = role;
// }

// // remove ws from role
// function removeFromRole(ws) {
//   const role = ws._role;
//   if (!role) return;
//   const s = roles.get(role);
//   if (!s) return;
//   s.delete(ws);
//   if (s.size === 0) roles.delete(role);
//   delete ws._role;
// }

// // send object (assumed JSON-friendly) to all clients in role
// function sendToRole(role, obj, excludeWs = null) {
//   const s = roles.get(role);
//   if (!s) return 0;
//   let sent = 0;
//   for (const client of s) {
//     if (client === excludeWs) continue;
//     if (client.readyState === client.OPEN) {
//       sendJson(client, obj);
//       sent++;
//     }
//   }
//   return sent;
// }

// // broadcast to all connected clients (optionally exclude one)
// function broadcastAll(obj, excludeWs = null) {
//   let sent = 0;
//   for (const client of wss.clients) {
//     if (client === excludeWs) continue;
//     if (client.readyState === client.OPEN) {
//       sendJson(client, obj);
//       sent++;
//     }
//   }
//   return sent;
// }

// // Expose helpers on app so controllers can call them directly
// app.set("wss", wss);
// app.set("wsRoles", roles);
// app.set("wsSendJson", sendJson);
// app.set("wsSendToRole", sendToRole);
// app.set("wsBroadcastAll", broadcastAll);

// // ---------- Express middlewares ----------
// app.use(helmet());
// app.use(express.json({ limit: "25mb" }));
// app.use(cors({ origin: CLIENT_ORIGINS }));
// app.use(rateLimit({ windowMs: 15 * 60 * 1000, max: 200 }));

// const publicDir = path.join(process.cwd(), "public");
// const uploadsDir = path.join(publicDir, "uploads");
// if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir, { recursive: true });

// app.use("/uploads", (req, res, next) => {
//   res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
//   const origin = req.headers.origin;
//   if (origin && CLIENT_ORIGINS.includes(origin)) {
//     res.setHeader("Access-Control-Allow-Origin", origin);
//   } else {
//     res.setHeader("Access-Control-Allow-Origin", "*");
//   }
//   next();
// });

// app.use(express.static(publicDir));
// app.use("/api/images", imagesRouter);
// app.use("/api/auth", authRoutes);

// // ---------------- WebSocket connection handling ----------------
// wss.on("connection", (ws, req) => {
//   console.log("WS client connected");

//   // Optional: let client know it's connected
//   sendJson(ws, { type: "welcome", data: { message: "connected" } });

//   ws.on("message", (raw) => {
//     let msg;
//     try {
//       msg = JSON.parse(raw.toString());
//     } catch (err) {
//       console.warn("Invalid WS message (not JSON)");
//       return;
//     }

//     const { type, data } = msg;

//     switch (type) {
//       case "register": {
//         // data: { role: "controller" | "display" }
//         const role = data?.role;
//         if (!role) {
//           sendJson(ws, { type: "error", data: { message: "Role required" } });
//           return;
//         }
//         // remove from any previous role
//         removeFromRole(ws);
//         addToRole(ws, role);
//         console.log("WS registered role =", role);
//         sendJson(ws, { type: "registered", data: { role } });
//         break;
//       }

//       case "emoji_reaction": {
//         // forward to all displays
//         const payload = {
//           type: "emoji_reaction",
//           data: {
//             ...data,
//             time: Date.now(),
//           },
//         };
//         const count = sendToRole("display", payload, ws);
//         if (count === 0) {
//           // if no displays, optionally broadcast to everyone
//           console.log("No display clients connected - emoji not delivered");
//         } else {
//           console.log("Emoji forwarded to display(s)");
//         }
//         break;
//       }

//       case "image_closed": {
//         // display notifies server -> server notifies controllers
//         sendToRole("controller", { type: "redirect_to_login", data: {} });
//         console.log("image_closed -> redirect_to_login sent to controller(s)");
//         break;
//       }

//       case "ping": {
//         sendJson(ws, { type: "pong", data: {} });
//         break;
//       }

//       default:
//         console.warn("Unhandled WS message type:", type);
//     }
//   });

//   ws.on("close", () => {
//     // cleanup role membership
//     removeFromRole(ws);
//     console.log("WS client disconnected");
//   });

//   ws.on("error", (err) => {
//     console.warn("WS error:", err);
//   });
// });

// // ---------------- start server ----------------
// (async function start() {
//   try {
//     const MONGO_URI = process.env.MONGO_URI || "";
//     if (MONGO_URI) {
//       await connectDB(MONGO_URI);
//       console.log("Connected to MongoDB");
//     } else {
//       console.log("No MONGO_URI — skipping DB (images still saved to disk).");
//     }
//     server.listen(PORT, () => console.log(`Server running on port ${PORT}`));
//   } catch (err) {
//     console.error("Failed to start server:", err);
//     process.exit(1);
//   }
// })();

import dotenv from "dotenv";
dotenv.config();

import express from "express";
import http from "http";
import { WebSocketServer, WebSocket } from "ws";
import cors from "cors";
import path from "path";
import fs from "fs";
import { connectDB } from "./config/db.js";
import imagesRouter from "./routes/images.js";
import authRoutes from "./routes/auth.js";

const PORT = process.env.PORT || 5000;

const CLIENT_ORIGINS = (process.env.CLIENT_ORIGINS || "http://localhost:3000")
  .split(",")
  .map((s) => s.trim());

const app = express();
const server = http.createServer(app);



// ── Pure WebSocket server ─────────────────────────────────────
const wss = new WebSocketServer({ server });


// Track devices
const rooms = {
  controller: null, // Device 1
  display: null,    // Device 2
};


// Send JSON safely
function sendTo(client, payload) {
  if (client && client.readyState === WebSocket.OPEN) {
    client.send(JSON.stringify(payload));
  }
}


wss.on("connection", (ws) => {
  console.log("WebSocket client connected");

  ws.on("message", (raw) => {
    let parsed;

    try {
      parsed = JSON.parse(raw);
    } catch {
      console.error("Invalid JSON:", raw);
      return;
    }

    const { type, data } = parsed;

    switch (type) {

      case "register": {

        const role = typeof data === "string" ? data : data?.role;

        if (!role) return;

        rooms[role] = ws;
        ws.role = role;

        console.log(`Client registered as: ${role}`);

        sendTo(ws, {
          type: "registered",
          data: { role },
        });

        break;
      }

      // Device 1 → send emoji → Device 2
      case "emoji_reaction":
        console.log("Emoji from controller:", data);
        sendTo(rooms.display, {
          type: "emoji_reaction",
          data,
        });
        break;


      // Device 2 → image closed → redirect Device 1
      case "image_closed":
        console.log("image_closed → redirecting controller");

        sendTo(rooms.controller, {
          type: "redirect_to_login",
        });

        break;


      case "ping":
        sendTo(ws, { type: "pong" });
        break;


      default:
        console.log("Unknown message type:", type);
    }
  });


  ws.on("close", () => {

    console.log(`Client disconnected (was: ${ws.role || "unregistered"})`);

    if (ws.role && rooms[ws.role] === ws) {
      rooms[ws.role] = null;
    }
  });


  ws.on("error", (err) => {
    console.error("WebSocket error:", err.message);
  });
});


// Attach websocket utilities for controllers
app.set("rooms", rooms);
app.set("sendTo", sendTo);



// ── Express middleware ─────────────────────────────────────
app.use(express.json({ limit: "25mb" }));
app.use(cors({ origin: CLIENT_ORIGINS }));


const uploadsDir = path.join(process.cwd(), "public", "uploads");

if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}


// Fix CORS for image loading
app.use("/uploads", (req, res, next) => {

  res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");

  const origin = req.headers.origin;

  res.setHeader(
    "Access-Control-Allow-Origin",
    origin && CLIENT_ORIGINS.includes(origin) ? origin : "*"
  );

  next();
});


app.use(express.static(path.join(process.cwd(), "public")));

app.use("/api/images", imagesRouter);
app.use("/api/auth", authRoutes);



// ── Start Server ─────────────────────────────────────
(async function start() {

  try {

    const MONGO_URI = process.env.MONGO_URI || "";

    if (MONGO_URI) {
      await connectDB(MONGO_URI);
      console.log("Connected to MongoDB");
    }

    server.listen(PORT, "0.0.0.0", () => {
      console.log(`Server running on port ${PORT}`);
    });

  } catch (err) {

    console.error("Failed to start:", err);
    process.exit(1);
  }

})();