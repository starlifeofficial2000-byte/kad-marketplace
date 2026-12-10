const path = require("path");
const crypto = require("crypto");
const { PutObjectCommand, GetObjectCommand, DeleteObjectCommand } = require("@aws-sdk/client-s3");

const { r2Client, R2_BUCKET_NAME } = require("../config/r2");

/*
 * Private files (seller ID photos) are stored under a "private/" prefix.
 * Set R2_PRIVATE_BUCKET_NAME to a bucket with NO public domain to keep them
 * fully private. Without it they go to the main bucket under random names,
 * which is only as private as that bucket's public domain allows.
 */
const PRIVATE_BUCKET = process.env.R2_PRIVATE_BUCKET_NAME?.trim() || R2_BUCKET_NAME;

const EXTENSIONS = {
    "image/jpeg": ".jpg",
    "image/jpg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
    "application/pdf": ".pdf"
};

function assertReady() {
    if (!r2Client || !PRIVATE_BUCKET) {
        throw new Error("Private file storage is not configured (Cloudflare R2).");
    }
}

async function savePrivateFile(file, folder) {
    assertReady();

    const extension = EXTENSIONS[String(file.mimetype).toLowerCase()] ||
        path.extname(file.originalname || "").toLowerCase();
    const key = `private/${folder}/${Date.now()}-${crypto.randomBytes(16).toString("hex")}${extension}`;

    await r2Client.send(new PutObjectCommand({
        Bucket: PRIVATE_BUCKET,
        Key: key,
        Body: file.buffer,
        ContentType: file.mimetype || "application/octet-stream",
        CacheControl: "private, no-store"
    }));

    return key;
}

async function getPrivateFile(key) {
    assertReady();

    const result = await r2Client.send(new GetObjectCommand({ Bucket: PRIVATE_BUCKET, Key: key }));

    return {
        body: result.Body,
        contentType: result.ContentType || "application/octet-stream",
        contentLength: result.ContentLength
    };
}

async function deletePrivateFile(key) {
    if (!key || !r2Client || !PRIVATE_BUCKET) return;

    try {
        await r2Client.send(new DeleteObjectCommand({ Bucket: PRIVATE_BUCKET, Key: key }));
    } catch (error) {
        console.error("DELETE PRIVATE FILE ERROR:", error.message);
    }
}

module.exports = { savePrivateFile, getPrivateFile, deletePrivateFile };
