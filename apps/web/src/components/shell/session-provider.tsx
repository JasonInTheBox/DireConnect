"use client";

import { createContext, Fragment, useContext, useEffect, useState, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { loginHrefWithNext } from "@/lib/navigation";
import { supabase } from "@/lib/supabase";
import { toSessionUser, type SessionUser } from "@/lib/session";

const SessionContext = createContext<SessionUser | null>(null);

export function SessionProvider({
  children,
  fallback,
}: {
  children: ReactNode;
  fallback: ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [user, setUser] = useState<SessionUser | null>(null);

  useEffect(() => {
    let active = true;
    const loginHref = loginHrefWithNext(pathname);

    supabase.auth
      .getSession()
      .then(({ data }) => {
        if (!active) {
          return;
        }
        if (!data.session) {
          router.replace(loginHref);
          return;
        }
        setUser(toSessionUser(data.session.user));
      })
      .catch(() => {
        if (active) {
          router.replace(loginHref);
        }
      });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!active) {
        return;
      }
      if (!session) {
        setUser(null);
        router.replace(loginHref);
        return;
      }
      setUser(toSessionUser(session.user));
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [router, pathname]);

  if (!user) {
    return <>{fallback}</>;
  }

  return (
    <SessionContext.Provider value={user}>
      <Fragment key={user.id}>{children}</Fragment>
    </SessionContext.Provider>
  );
}

export function useSession(): SessionUser {
  const user = useContext(SessionContext);
  if (!user) {
    throw new Error("useSession must be used inside SessionProvider");
  }
  return user;
}
