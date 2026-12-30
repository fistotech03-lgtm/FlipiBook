// How a failed save or upload is explained and retried.

const RETRY_DELAYS_MS = [5000, 10000, 20000, 40000, 60000];

/** No answer, a busy server or a server error may pass on its own; anything else needs the user. */
export const isTemporaryError = (err) => {
  const status = err?.response?.status;
  return !status || status === 408 || status === 425 || status === 429 || status >= 500;
};

/** Wait before automatic retry number `failures` (1 = after the first failure), or null to stop. */
export const getRetryDelay = (failures) => RETRY_DELAYS_MS[failures - 1] ?? null;

export const describeSaveError = (err) => {
  const status = err?.response?.status;
  if (isTemporaryError(err)) {
    return status
      ? "The server could not save your changes. They are kept on this device."
      : "No connection to the server. Your changes are kept on this device.";
  }
  if (status === 401) return "You are signed out. Sign in again to save your changes.";
  if (status === 413) return "The content is too large to save. Remove or shrink a large image or video.";
  return err.response.data?.message || "Your changes could not be saved.";
};

/** `pageNumbers` may repeat: one entry for each file. */
export const describeFailedUploads = (pageNumbers) => {
  const pages = [...new Set(pageNumbers)].sort((a, b) => a - b);
  const files = pageNumbers.length === 1 ? "1 file" : `${pageNumbers.length} files`;
  return `${files} could not be uploaded (page ${pages.join(", ")}).`;
};
