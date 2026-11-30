import { config } from "dotenv";
import { vi } from "vitest";

config({ path: ".env.local", quiet: true });
// `server-only` throws outside a React Server environment.
vi.mock("server-only", () => ({}));
