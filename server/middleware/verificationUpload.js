const multer = require("multer");

const ALLOWED = new Set(["image/jpeg", "image/jpg", "image/png", "image/webp", "application/pdf"]);

/*
 * Keeps ID documents in memory only; the controller sends them straight to
 * private storage. No watermark and no public URL.
 */
const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 5 * 1024 * 1024, files: 4 },
    fileFilter(req, file, callback) {
        if (!ALLOWED.has(String(file.mimetype).toLowerCase())) {
            return callback(new multer.MulterError("LIMIT_UNEXPECTED_FILE", file.fieldname));
        }
        return callback(null, true);
    }
});

const fields = upload.fields([
    { name: "idFront", maxCount: 1 },
    { name: "idBack", maxCount: 1 },
    { name: "selfie", maxCount: 1 },
    { name: "businessDoc", maxCount: 1 }
]);

module.exports = function verificationUpload(req, res, next) {
    fields(req, res, (error) => {
        if (!error) return next();

        const message = error.code === "LIMIT_FILE_SIZE"
            ? "Each file must be 5MB or smaller."
            : "Upload JPG, PNG or WEBP photos (PDF is also allowed for business documents).";

        return res.status(400).json({ success: false, message });
    });
};
