// An error that already knows which HTTP status to send back.
// Throw it from any route; errorHandler turns it into a JSON response.
export class HttpError extends Error {
  constructor(status, message, details) {
    super(message);
    this.status = status;
    this.details = details;
  }
}
