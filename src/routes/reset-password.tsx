import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/reset-password")({
  head: () => ({
    meta: [
      { title: "Nueva contraseña — Dae-Studio" },
      { name: "description", content: "Crea una contraseña nueva para tu cuenta de Dae-Studio." },
      { name: "robots", content: "noindex" },
      { property: "og:title", content: "Nueva contraseña — Dae-Studio" },
      { property: "og:description", content: "Crea una contraseña nueva para tu cuenta de Dae-Studio." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ResetPassword,
});

function ResetPassword() {
  const [state, setState] = useState<"checking" | "ready" | "invalid" | "done">("checking");
  const [password, setPassword] = useState("");
  const [repeat, setRepeat] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const recovery = window.location.hash.includes("type=recovery");
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "PASSWORD_RECOVERY" || (recovery && session)) setState("ready");
    });
    const timer = window.setTimeout(() => {
      void supabase.auth.getSession().then(({ data: s }) => {
        setState((cur) => (cur !== "checking" ? cur : s.session && recovery ? "ready" : "invalid"));
      });
    }, 1500);
    return () => {
      data.subscription.unsubscribe();
      clearTimeout(timer);
    };
  }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (password.length < 8) return setError("La contraseña debe tener al menos 8 caracteres.");
    if (password !== repeat) return setError("Las contraseñas no coinciden.");
    setBusy(true);
    const { error: err } = await supabase.auth.updateUser({ password });
    setBusy(false);
    if (err) setError("No se pudo cambiar la contraseña. Pide un enlace nuevo e inténtalo otra vez.");
    else setState("done");
  };

  const field =
    "h-11 w-full rounded-xl border border-input bg-background/60 px-3 text-foreground focus-visible:outline-2 focus-visible:outline-ring";

  return (
    <main className="flex h-dvh w-full items-center justify-center overflow-y-auto bg-background p-4 text-foreground">
      <div className="glass w-full max-w-sm rounded-3xl p-6">
        <img src="/icons/icon-192.png" alt="Dae-Studio" width={56} height={56} className="size-14 rounded-2xl" />
        <h1 className="mt-4 text-xl font-semibold">Nueva contraseña</h1>
        {state === "checking" && <p className="mt-2 text-sm text-muted-foreground">Comprobando el enlace…</p>}
        {state === "invalid" && (
          <p className="mt-2 text-sm text-muted-foreground">
            Este enlace no es válido o ha caducado. Vuelve a Dae-Studio y pide uno nuevo desde «Olvidé mi contraseña».
          </p>
        )}
        {state === "done" && <p className="mt-2 text-sm">Tu contraseña se cambió correctamente. Ya puedes seguir dibujando.</p>}
        {state === "ready" && (
          <form onSubmit={submit} className="mt-4 space-y-3">
            <label className="block space-y-1.5 text-xs text-muted-foreground">
              Contraseña nueva
              <input
                type="password"
                required
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className={field}
              />
            </label>
            <label className="block space-y-1.5 text-xs text-muted-foreground">
              Repite la contraseña
              <input
                type="password"
                required
                autoComplete="new-password"
                value={repeat}
                onChange={(e) => setRepeat(e.target.value)}
                className={field}
              />
            </label>
            {error && (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            )}
            <button
              type="submit"
              disabled={busy}
              className="h-11 w-full rounded-xl bg-primary text-sm font-medium text-primary-foreground disabled:opacity-50"
            >
              {busy ? "Guardando…" : "Guardar contraseña"}
            </button>
          </form>
        )}
        {state !== "ready" && state !== "checking" && (
          <Link
            to="/"
            className="mt-5 inline-flex h-11 w-full items-center justify-center rounded-xl bg-primary text-sm font-medium text-primary-foreground"
          >
            Ir a Dae-Studio
          </Link>
        )}
      </div>
    </main>
  );
}
