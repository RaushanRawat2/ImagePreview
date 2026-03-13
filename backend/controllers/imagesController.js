

import Image from "../models/Image.js";
import User from "../models/User.js";
import fs from "fs/promises";
import path from "path";
import crypto from "crypto";

const uploadsDir = path.join(process.cwd(), "public", "uploads");

function extFromMime(mime) {
  const map = {
    "image/jpeg": "jpg",
    "image/jpg": "jpg",
    "image/png": "png",
    "image/webp": "webp",
  };

  return map[mime] || mime?.split("/").pop() || "jpg";
}

export async function uploadImage(req, res) {
  try {
    const { image, mimeType } = req.body;

    if (!image) {
      return res.status(400).json({ message: "Image required." });
    }

    const userId = req.user?.id;
    let userName = req.user?.name;

    // If name not present in token, fetch from DB
    if (!userName && userId) {
      const u = await User.findById(userId).lean();
      userName = u?.name || "Unknown";
    }

    if (!userName) userName = "Unknown";

    // Handle base64 image
    const matches =
      typeof image === "string"
        ? image.match(/^data:(.+);base64,(.+)$/)
        : null;

    const mime = matches ? matches[1] : mimeType || "image/jpeg";
    const base64Data = matches ? matches[2] : image;

    if (!base64Data) {
      return res.status(400).json({ message: "Invalid image data." });
    }

    // Ensure uploads directory exists
    await fs.mkdir(uploadsDir, { recursive: true });

    const filename = `${Date.now()}-${crypto
      .randomBytes(6)
      .toString("hex")}.${extFromMime(mime)}`;

    const filepath = path.join(uploadsDir, filename);

    await fs.writeFile(filepath, Buffer.from(base64Data, "base64"));

    const publicPath = `/uploads/${filename}`;

    // Save in MongoDB
    const imgDoc = await Image.create({
      user: userId || null,
      name: userName,
      path: publicPath,
      mimeType: mime,
    });

    const payload = {
      id: imgDoc._id,
      user: imgDoc.user,
      name: imgDoc.name,
      path: imgDoc.path,
      mimeType: imgDoc.mimeType,
      createdAt: imgDoc.createdAt,
    };

    // Send image to Device 2 via WebSocket
    const rooms = req.app.get("rooms");
    const sendTo = req.app.get("sendTo");

    if (rooms && sendTo) {
      sendTo(rooms.display, {
        type: "new_image",
        data: payload,
      });
    }

    return res.json({
      message: "Image saved.",
      image: payload,
    });
  } catch (err) {
    console.error("uploadImage error:", err);

    return res.status(500).json({
      message: "Server error.",
    });
  }
}