const { fork } = require("node:child_process");
const path = require("node:path");

const WORKER_PATH = path.join(__dirname, "resumeExtractorWorker.js");
const PARSE_TIMEOUT_MS = 10000;
const MAX_CONCURRENT_JOBS = 2;

let activeJobs = 0;
const queue = [];

const runInIsolatedWorker = ({ buffer, fileType, timeoutMs = PARSE_TIMEOUT_MS }) =>
  new Promise((resolve) => {
    let settled = false;
    const child = fork(WORKER_PATH, [], {
      execArgv: ["--max-old-space-size=192"],
      stdio: ["ignore", "ignore", "ignore", "ipc"],
    });

    const finish = (outcome) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        child.kill("SIGKILL");
      } catch {
        // already exited
      }
      resolve(outcome);
    };

    const timer = setTimeout(() => {
      finish({ status: "Failed", text: "", pageCount: null, errorCode: "EXTRACTION_TIMEOUT" });
    }, timeoutMs);

    child.on("message", (msg) => {
      if (msg && msg.ok) {
        finish({
          status: msg.status,
          text: msg.text || "",
          pageCount: msg.pageCount ?? null,
          errorCode: "",
        });
      } else {
        finish({
          status: "Failed",
          text: "",
          pageCount: null,
          errorCode: msg?.errorCode || "EXTRACTION_FAILED",
        });
      }
    });

    child.on("error", () => {
      finish({ status: "Failed", text: "", pageCount: null, errorCode: "WORKER_ERROR" });
    });

    child.on("exit", (code) => {
      if (!settled) {
        finish({
          status: "Failed",
          text: "",
          pageCount: null,
          errorCode: code === 0 ? "EMPTY_RESULT" : "WORKER_CRASHED",
        });
      }
    });

    child.send({ fileType, dataBase64: buffer.toString("base64") });
  });

const drainQueue = () => {
  while (activeJobs < MAX_CONCURRENT_JOBS && queue.length > 0) {
    const job = queue.shift();
    activeJobs += 1;
    runInIsolatedWorker(job.params)
      .then(job.resolve)
      .finally(() => {
        activeJobs -= 1;
        drainQueue();
      });
  }
};

/**
 * Extracts plain text from an untrusted PDF/DOCX buffer inside an isolated child process
 * bounded by concurrency (2), heap size (192MB), page count (30), text length (100k), and timeout (10s).
 */
const extractResumeText = (buffer, fileType, options = {}) =>
  new Promise((resolve) => {
    queue.push({ params: { buffer, fileType, ...options }, resolve });
    drainQueue();
  });

module.exports = {
  extractResumeText,
  PARSE_TIMEOUT_MS,
  MAX_CONCURRENT_JOBS,
};
