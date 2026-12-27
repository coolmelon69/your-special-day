// places-proxy Edge Function.
//
// Holds GOOGLE_PLACES_API_KEY as a function secret so it never reaches the
// browser. The work is in ./handler.ts, which is tested under node.
//
// Deno runtime. Deploy with verify_jwt on: handler.ts trusts that the platform
// has already checked the token.
import { createClient } from "jsr:@supabase/supabase-js@2";
import { handlePlacesRequest } from "./handler.ts";

const admin = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
);

Deno.serve((req: Request) =>
  handlePlacesRequest(req, {
    googleKey: (Deno.env.get("GOOGLE_PLACES_API_KEY") ?? "").trim(),
    // The same setting groq-proxy uses.
    allowedOrigins: (Deno.env.get("ALLOWED_ORIGINS") ?? "")
      .split(",")
      .map((origin) => origin.trim())
      .filter(Boolean),
    countUse: async (userId, day, units) => {
      const { data, error } = await admin.rpc("increment_places_usage", {
        p_user_id: userId,
        p_day: day,
        p_units: units,
      });
      return error || typeof data !== "number" ? null : data;
    },
    fetch,
  }),
);
