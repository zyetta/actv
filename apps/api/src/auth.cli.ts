import type { Database } from "@actv/db";
import { createAuth } from "./auth.ts";

// The schema generator reads the config only; it never touches the database.
export const auth = createAuth({} as Database);
