const { PDFParse } = require("pdf-parse");
const { MAX_EXTRACTED_TEXT_CHARS } = require("../models/Resume");
const { inspectDocxBuffer } = require("./resumeSecurity");

const MAX_PDF_PAGES = 30;

/**
 * Isolated child-process worker for untrusted PDF/DOCX plain-text extraction.
 * Receives { fileType, dataBase64 } via IPC, returns structured result, NEVER logs document text.
 */
process.on("message", async (msg) => {
  try {
    const { fileType, dataBase64 } = msg || {};
    if (!dataBase64 || (fileType !== "pdf" && fileType !== "docx")) {
      return process.send({ ok: false, errorCode: "INVALID_JOB" });
    }

    const buffer = Buffer.from(dataBase64, "base64");

    if (fileType === "docx") {
      const { text } = await inspectDocxBuffer(buffer, { extractText: true });
      const cleaned = String(text || "").trim().slice(0, MAX_EXTRACTED_TEXT_CHARS);
      return process.send({
        ok: true,
        status: cleaned.length > 0 ? "Ready" : "No Extractable Text",
        text: cleaned,
        pageCount: null,
      });
    }

    // PDF extraction via pdf-parse v2 with bounded page count
    let parser = null;
    try {
      parser = new PDFParse({ data: buffer });
      const result = await parser.getText({ first: MAX_PDF_PAGES });
      const rawText = String(result?.text || "")
        .replace(/\r\n/g, "\n")
        .replace(/\n{3,}/g, "\n\n")
        .trim()
        .slice(0, MAX_EXTRACTED_TEXT_CHARS);
      const pageCount =
        typeof result?.total === "number"
          ? result.total
          : Array.isArray(result?.pages)
            ? result.pages.length
            : null;

      return process.send({
        ok: true,
        status: rawText.length > 0 ? "Ready" : "No Extractable Text",
        text: rawText,
        pageCount,
      });
    } finally {
      if (parser && typeof parser.destroy === "function") {
        await parser.destroy().catch(() => {});
      }
    }
  } catch (err) {
    const code =
      err?.code && typeof err.code === "string"
        ? err.code.slice(0, 64)
        : err?.name === "PasswordException"
          ? "PASSWORD_PROTECTED"
          : "EXTRACTION_FAILED";
    return process.send({ ok: false, errorCode: code });
  }
});
