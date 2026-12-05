// Runs the web app in development with Clerk switched off, so the local email-only sign-in
// (lib/auth.ts, "dev" mode) is used even when .env.local holds Clerk keys. For testing account
// flows (save to account, CLI login, Your sites) without a real Clerk user.
// Usage: node scripts/dev-local-auth.mjs
import { spawn } from "node:child_process";

// Empty values win over .env.local: Next only fills variables that aren't already set.
const env = { ...process.env, CLERK_SECRET_KEY: "", NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: "" };
const child = spawn("npm", ["run", "dev", "-w", "@gotmar/web"], { stdio: "inherit", shell: true, env });
child.on("exit", (code) => process.exit(code ?? 0));
