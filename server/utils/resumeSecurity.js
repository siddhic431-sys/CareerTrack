const crypto = require("node:crypto");
const path = require("node:path");
const yauzl = require("yauzl");
const { MAX_EXTRACTED_TEXT_CHARS, MAX_RESUME_FILE_BYTES } = require("../models/Resume");

const MAX_ZIP_ENTRIES = 200;
const MAX_TOTAL_UNCOMPRESSED_BYTES = 10 * 1024 * 1024; // 10 MB anti-zip-bomb ceiling
const MAX_SINGLE_ENTRY_BYTES = 6 * 1024 * 1024; // 6 MB single XML entry ceiling
const MAX_COMPRESSION_RATIO = 100;

const PDF_MAGIC = Buffer.from("%PDF-", "ascii");
const ZIP_MAGIC = Buffer.from([0x50, 0x4b, 0x03, 0x04]);

/**
 * Strips traversal sequences, control characters, quotes, and unsafe chars from filenames.
 */
const sanitizeFilename = (rawName, fallbackExt = "") => {
  const base = path.basename(String(rawName || "resume").replace(/\\/g, "/"));
  const cleaned = base
    .replace(/[\u0000-\u001f\u007f"<>:|?*;/\\]/g, "_")
    .replace(/\s+/g, " ")
    .trim();
  const safe = cleaned || `resume${fallbackExt}`;
  if (safe.length <= 180) return safe;
  const ext = path.extname(safe).slice(0, 10);
  return `${safe.slice(0, 180 - ext.length)}${ext}`;
};

const computeFileHash = (buffer) =>
  crypto.createHash("sha256").update(buffer).digest("hex");

const decodeXmlEntities = (str) =>
  str
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_m, code) => {
      const n = Number.parseInt(code, 10);
      return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : " ";
    })
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex) => {
      const n = Number.parseInt(hex, 16);
      return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : " ";
    });

/**
 * Validates DOCX structure strictly via streaming decompression (anti-zip-bomb & anti-macro).
 * Optionally extracts plain text from word/document.xml.
 */
const inspectDocxBuffer = (buffer, { extractText = false } = {}) =>
  new Promise((resolve, reject) => {
    yauzl.fromBuffer(buffer, { lazyEntries: true, validateEntrySizes: true }, (openErr, zipfile) => {
      if (openErr || !zipfile) {
        return reject(new Error("MALFORMED_DOCX"));
      }

      let entryCount = 0;
      let totalUncompressed = 0;
      let hasContentTypes = false;
      let hasDocumentXml = false;
      let aborted = false;
      const docChunks = [];

      const fail = (code) => {
        if (aborted) return;
        aborted = true;
        try {
          zipfile.close();
        } catch {
          // ignore
        }
        const err = new Error(code);
        err.code = code;
        reject(err);
      };

      zipfile.on("error", () => fail("MALFORMED_DOCX"));

      zipfile.on("entry", (entry) => {
        if (aborted) return;
        entryCount += 1;
        if (entryCount > MAX_ZIP_ENTRIES) {
          return fail("ZIP_TOO_MANY_ENTRIES");
        }

        const name = String(entry.fileName || "").replace(/\\/g, "/");
        if (name.includes("..") || name.startsWith("/")) {
          return fail("UNSAFE_ARCHIVE_PATH");
        }

        const lower = name.toLowerCase();
        // Reject macro-enabled Office parts or embedded executables
        if (
          lower.includes("vbaproject") ||
          lower.includes("activex") ||
          lower.endsWith(".exe") ||
          lower.endsWith(".dll") ||
          lower.endsWith(".js") ||
          lower.endsWith(".bat") ||
          lower.endsWith(".bin")
        ) {
          return fail("MACRO_OR_UNSAFE_CONTENT");
        }

        if (name === "[Content_Types].xml") hasContentTypes = true;
        if (name === "word/document.xml") hasDocumentXml = true;

        // Check declared compression ratio before decompressing large entries
        const compSize = Math.max(1, entry.compressedSize || 1);
        if (entry.uncompressedSize > 100 * 1024 && entry.uncompressedSize / compSize > MAX_COMPRESSION_RATIO) {
          return fail("ZIP_BOMB_DETECTED");
        }

        if (entry.uncompressedSize > MAX_SINGLE_ENTRY_BYTES) {
          return fail("ZIP_ENTRY_TOO_LARGE");
        }

        // Stream entry bytes to verify REAL uncompressed size against forged ZIP headers
        zipfile.openReadStream(entry, (streamErr, readStream) => {
          if (aborted) return;
          if (streamErr || !readStream) return fail("MALFORMED_DOCX");

          let entryBytes = 0;
          readStream.on("data", (chunk) => {
            if (aborted) return;
            entryBytes += chunk.length;
            totalUncompressed += chunk.length;

            if (entryBytes > MAX_SINGLE_ENTRY_BYTES || totalUncompressed > MAX_TOTAL_UNCOMPRESSED_BYTES) {
              readStream.destroy();
              return fail("ZIP_BOMB_DETECTED");
            }
            if (entryBytes > 100 * 1024 && entryBytes / compSize > MAX_COMPRESSION_RATIO) {
              readStream.destroy();
              return fail("ZIP_BOMB_DETECTED");
            }
            if (extractText && name === "word/document.xml") {
              docChunks.push(chunk);
            }
          });

          readStream.on("error", () => fail("MALFORMED_DOCX"));
          readStream.on("end", () => {
            if (!aborted) zipfile.readEntry();
          });
        });
      });

      zipfile.on("end", () => {
        if (aborted) return;
        if (!hasContentTypes || !hasDocumentXml) {
          return fail("INVALID_DOCX_STRUCTURE");
        }

        if (!extractText) {
          return resolve({ valid: true });
        }

        const xml = Buffer.concat(docChunks).toString("utf8");
        // Convert Word paragraph/line-break tags to newlines and strip all XML tags cleanly
        const plain = decodeXmlEntities(
          xml
            .replace(/<\/w:p>/gi, "\n")
            .replace(/<w:br\b[^>]*\/?>/gi, "\n")
            .replace(/<w:tab\b[^>]*\/?>/gi, "\t")
            .replace(/<[^>]+>/g, "")
        )
          .replace(/\r\n/g, "\n")
          .replace(/[ \t]+\n/g, "\n")
          .replace(/\n{3,}/g, "\n\n")
          .trim()
          .slice(0, MAX_EXTRACTED_TEXT_CHARS);

        return resolve({ valid: true, text: plain });
      });

      zipfile.readEntry();
    });
  });

/**
 * Strictly validates extension, file size, actual magic signature, and DOCX OOXML structure.
 * Never trusts browser-provided MIME types.
 */
const validateUploadedResume = async ({ buffer, originalname }) => {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    const err = new Error("Uploaded file is empty.");
    err.statusCode = 400;
    throw err;
  }

  if (buffer.length > MAX_RESUME_FILE_BYTES) {
    const err = new Error("File exceeds the 2 MB maximum limit.");
    err.statusCode = 413;
    throw err;
  }

  const ext = path.extname(String(originalname || "")).toLowerCase();
  if (ext !== ".pdf" && ext !== ".docx") {
    const err = new Error("Only .pdf and .docx files are supported.");
    err.statusCode = 400;
    throw err;
  }

  if (ext === ".pdf") {
    if (buffer.length < 16 || !buffer.subarray(0, 5).equals(PDF_MAGIC)) {
      const err = new Error("Invalid PDF signature. File contents do not match a valid PDF.");
      err.statusCode = 400;
      throw err;
    }
    return {
      fileType: "pdf",
      mimeType: "application/pdf",
      safeFilename: sanitizeFilename(originalname, ".pdf"),
      fileHash: computeFileHash(buffer),
      fileSize: buffer.length,
    };
  }

  // DOCX verification
  if (buffer.length < 30 || !buffer.subarray(0, 4).equals(ZIP_MAGIC)) {
    const err = new Error("Invalid DOCX signature. File contents do not match a valid DOCX archive.");
    err.statusCode = 400;
    throw err;
  }

  try {
    await inspectDocxBuffer(buffer, { extractText: false });
  } catch (structErr) {
    const msgMap = {
      MACRO_OR_UNSAFE_CONTENT: "Macro-enabled or unsafe embedded content is not permitted.",
      ZIP_BOMB_DETECTED: "Compressed archive exceeded safety decompression limits.",
      ZIP_TOO_MANY_ENTRIES: "DOCX archive contains too many entries.",
      ZIP_ENTRY_TOO_LARGE: "DOCX archive entry exceeds safety limit.",
      UNSAFE_ARCHIVE_PATH: "DOCX archive contains unsafe entry paths.",
    };
    const err = new Error(msgMap[structErr.code] || "Malformed or invalid DOCX document structure.");
    err.statusCode = 400;
    throw err;
  }

  return {
    fileType: "docx",
    mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    safeFilename: sanitizeFilename(originalname, ".docx"),
    fileHash: computeFileHash(buffer),
    fileSize: buffer.length,
  };
};

module.exports = {
  MAX_ZIP_ENTRIES,
  MAX_TOTAL_UNCOMPRESSED_BYTES,
  sanitizeFilename,
  computeFileHash,
  inspectDocxBuffer,
  validateUploadedResume,
};
