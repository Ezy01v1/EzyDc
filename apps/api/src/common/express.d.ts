declare global {
  namespace Express {
    interface Request {
      /** Lo rellena AuthGuard. */
      user?: { id: string; sessionId: string };
    }
  }
}

export {};
