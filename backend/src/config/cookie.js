import "./env.js";

export const cookieName = "app.sid";
export const cookieOptions = {
  httpOnly: true,
  secure: process.env.RENDER === "true",
  sameSite: "lax",
  path: "/",
};

export function clearSessionCookie(res) {
  res.clearCookie(cookieName, cookieOptions);
}
