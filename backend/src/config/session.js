import session from "express-session";
import { refreshSession, trackSessionResponseEnd } from "../middleware/refreshSession.js";
import { cookieOptions, cookieName } from "./cookie.js";

export function installSession(app) {
  // Render završava TLS ispred Expressa.
  if (cookieOptions.secure) app.set("trust proxy", 1);
  app.use(trackSessionResponseEnd);
  app.use(session({
    name: cookieName,
    secret: process.env.SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    cookie: cookieOptions,
  }));
  app.use((req, res, next) => {
    if (req.session.user?.id) res.set("Cache-Control", "private, no-store");
    next();
  });
  app.use(refreshSession);
}
