import { createClient } from "@supabase/supabase-js";
import { apiEnv } from "../config/env.js";

export const supabase = createClient(
  apiEnv.supabaseUrl,
  apiEnv.supabasePublishableKey,
);
