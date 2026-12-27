import { supabase } from "@/utils/supabaseClient";

export type PredictionType = "dateIdeas" | "compliments" | "hiddenQualities" | "halalFood";

/**
 * Gets user's current location
 * @returns Promise<string | null> - Location name or null if failed
 */
async function getUserLocation(): Promise<string | null> {
  return new Promise((resolve) => {
    if (!navigator.geolocation) {
      resolve(null);
      return;
    }

    navigator.geolocation.getCurrentPosition(
      async (position) => {
        const { latitude, longitude } = position.coords;
        
        try {
          // Use reverse geocoding to get location name
          const response = await fetch(
            `https://nominatim.openstreetmap.org/reverse?format=json&lat=${latitude}&lon=${longitude}&zoom=10&addressdetails=1`
          );
          
          if (!response.ok) {
            resolve(null);
            return;
          }
          
          const data = await response.json();
          // Try to get city or state name
          const location = data.address?.city || 
                         data.address?.town || 
                         data.address?.state || 
                         data.address?.county ||
                         "your location";
          
          resolve(location);
        } catch (error) {
          if (import.meta.env.DEV) {
            console.error("[AI Service] Error getting location name:", error);
          }
          resolve(null);
        }
      },
      () => {
        // Location access denied or failed
        resolve(null);
      },
      {
        timeout: 5000,
        maximumAge: 300000, // Cache for 5 minutes
      }
    );
  });
}

/**
 * Generates a prediction via the groq-proxy Edge Function.
 *
 * The Groq key lives in the function as a secret, never in the browser. The
 * server builds the prompt, checks the sign-in and enforces the daily limit.
 * Returns null on anything but a text answer (signed out, over the limit, any
 * error) so the Fortune Teller falls back to its presets.
 *
 * @param type - The type of prediction to generate
 * @param location - Optional location override (for halalFood type)
 */
export async function generatePrediction(type: PredictionType, location?: string): Promise<string | null> {
  // No Supabase client, or no signed-in session, means presets.
  if (!supabase) {
    return null;
  }
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!session?.user) {
    return null;
  }

  // Location detection stays in the browser; the server cleans and uses it
  // only for halalFood.
  let detectedLocation: string | undefined;
  if (type === "halalFood") {
    detectedLocation = location ?? (await getUserLocation()) ?? undefined;
  }

  try {
    const { data, error } = await supabase.functions.invoke("groq-proxy", {
      body: { type, location: detectedLocation },
    });

    if (error) {
      if (import.meta.env.DEV) {
        console.warn("[AI Service] groq-proxy error, using presets");
      }
      return null;
    }

    const prediction = typeof data?.text === "string" ? data.text.trim() : "";
    return prediction || null;
  } catch (error) {
    if (import.meta.env.DEV) {
      console.error("[AI Service] Error calling groq-proxy:", error);
    }
    return null;
  }
}
