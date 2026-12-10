"use client";

import { useRouter } from "next/navigation";
import { useCallback } from "react";
import { supabase } from "@/lib/supabase";

/** Signs out everywhere if possible, and always on this device, then returns to the login page. */
export function useLogout(): () => Promise<void> {
  const router = useRouter();

  return useCallback(async () => {
    let needsLocalFallback = false;
    try {
      const { error } = await supabase.auth.signOut();
      needsLocalFallback = Boolean(error);
    } catch {
      needsLocalFallback = true;
    }
    if (needsLocalFallback) {
      await supabase.auth.signOut({ scope: "local" }).catch(() => undefined);
    }
    router.replace("/login");
  }, [router]);
}
