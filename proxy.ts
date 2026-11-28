import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { getSupabasePublicKey, getSupabaseUrl } from "@/lib/supabase/env";

export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });

  const supabase = createServerClient(getSupabaseUrl(), getSupabasePublicKey(), {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) =>
          response.cookies.set(name, value, options)
        );
      },
    },
  });

  await supabase.auth.getUser();

  return response;
}

export const config = {
  matcher: [
    // PROMPT AE — el worker, el manifest y el .wasm del lector tampoco: no
    // necesitan sesión y se piden en cada arranque de la app instalada.
    "/((?!_next/static|_next/image|favicon.ico|sw-pase-lista\\.js|.*\\.(?:svg|png|jpg|jpeg|gif|webp|wasm|webmanifest)$).*)",
  ],
};
