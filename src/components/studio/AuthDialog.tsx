import { useState } from "react";
import { CloudUpload, LoaderCircle, MailCheck } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button, Modal, TextInput } from "./ui";

type Mode = "signin" | "signup" | "forgot";

export function authErrorMessage(message: string): string {
  const m = message.toLowerCase();
  if (m.includes("invalid login")) return "Correo o contraseña incorrectos.";
  if (m.includes("not confirmed")) return "Confirma tu correo antes de iniciar sesión.";
  if (m.includes("already registered") || m.includes("already been registered")) return "Ya existe una cuenta con ese correo.";
  if (m.includes("password") && (m.includes("weak") || m.includes("pwned") || m.includes("easy to guess")))
    return "Esa contraseña es demasiado débil o conocida. Elige otra.";
  if (m.includes("password") && m.includes("least")) return "La contraseña debe tener al menos 8 caracteres.";
  if (m.includes("rate limit") || m.includes("too many")) return "Demasiados intentos. Espera un momento y vuelve a probar.";
  if (m.includes("fetch") || m.includes("network")) return "Sin conexión. Podrás iniciar sesión cuando vuelvas a estar en línea.";
  return "No se pudo completar. Inténtalo de nuevo.";
}

export function AuthDialog({ intro, onClose }: { intro?: boolean; onClose: () => void }) {
  const [mode, setMode] = useState<Mode>(intro ? "signup" : "signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!navigator.onLine) {
      setError("Sin conexión. Puedes seguir dibujando y crear tu cuenta más tarde.");
      return;
    }
    if (mode !== "forgot" && password.length < 8) {
      setError("La contraseña debe tener al menos 8 caracteres.");
      return;
    }
    setBusy(true);
    try {
      if (mode === "signin") {
        const { error: err } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
        if (err) throw err;
        onClose();
      } else if (mode === "signup") {
        const { data, error: err } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: { emailRedirectTo: window.location.origin, data: { display_name: name.trim().slice(0, 60) } },
        });
        if (err) throw err;
        if (data.session) onClose();
        else setSent("Te enviamos un enlace de confirmación. Ábrelo desde tu correo y después inicia sesión aquí.");
      } else {
        const { error: err } = await supabase.auth.resetPasswordForEmail(email.trim(), {
          redirectTo: `${window.location.origin}/reset-password`,
        });
        if (err) throw err;
        setSent("Si existe una cuenta con ese correo, recibirás un enlace para crear una contraseña nueva.");
      }
    } catch (err) {
      setError(authErrorMessage(err instanceof Error ? err.message : ""));
    } finally {
      setBusy(false);
    }
  };

  const title = mode === "signin" ? "Iniciar sesión" : mode === "signup" ? "Crear cuenta" : "Recuperar contraseña";

  if (sent) {
    return (
      <Modal title="Revisa tu correo" onClose={onClose}>
        <div className="flex flex-col items-center py-2 text-center">
          <div className="flex size-14 items-center justify-center rounded-2xl bg-primary/15 text-primary">
            <MailCheck className="size-7" />
          </div>
          <p className="mt-4 text-sm">{sent}</p>
          <div className="mt-5 flex gap-2">
            <Button
              onClick={() => {
                setSent(null);
                setMode("signin");
              }}
            >
              Iniciar sesión
            </Button>
            <Button variant="primary" onClick={onClose}>
              Entendido
            </Button>
          </div>
        </div>
      </Modal>
    );
  }

  return (
    <Modal title={title} onClose={onClose}>
      {intro && (
        <div className="mb-4 grid grid-cols-[auto_minmax(0,1fr)] gap-3 rounded-2xl bg-primary/10 p-3">
          <CloudUpload className="mt-0.5 size-5 text-primary" />
          <p className="text-sm">
            Con una cuenta, tus obras se sincronizan entre tu iPad y tu ordenador. Puedes empezar a dibujar ahora y crearla
            más tarde.
          </p>
        </div>
      )}
      <form onSubmit={submit} className="space-y-3">
        {mode === "signup" && (
          <label className="block space-y-1.5 text-xs text-muted-foreground">
            Nombre visible (opcional)
            <TextInput value={name} onChange={(e) => setName(e.target.value)} autoComplete="nickname" maxLength={60} />
          </label>
        )}
        <label className="block space-y-1.5 text-xs text-muted-foreground">
          Correo electrónico
          <TextInput
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoComplete="email"
            autoCapitalize="off"
            inputMode="email"
            placeholder="tu@correo.com"
          />
        </label>
        {mode !== "forgot" && (
          <label className="block space-y-1.5 text-xs text-muted-foreground">
            Contraseña
            <TextInput
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete={mode === "signup" ? "new-password" : "current-password"}
              placeholder="Mínimo 8 caracteres"
            />
          </label>
        )}
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <Button type="submit" variant="primary" disabled={busy} className="w-full">
          {busy && <LoaderCircle className="size-4 animate-spin" />}
          {mode === "signin" ? "Entrar" : mode === "signup" ? "Crear cuenta" : "Enviar enlace"}
        </Button>
      </form>
      <div className="mt-3 flex flex-wrap justify-center gap-x-4 gap-y-1 text-sm">
        {mode !== "signin" && (
          <button type="button" className="text-primary hover:underline" onClick={() => setMode("signin")}>
            Ya tengo cuenta
          </button>
        )}
        {mode !== "signup" && (
          <button type="button" className="text-primary hover:underline" onClick={() => setMode("signup")}>
            Crear cuenta nueva
          </button>
        )}
        {mode === "signin" && (
          <button type="button" className="text-primary hover:underline" onClick={() => setMode("forgot")}>
            Olvidé mi contraseña
          </button>
        )}
      </div>
      {intro && (
        <Button variant="ghost" onClick={onClose} className="mt-3 w-full">
          Continuar sin cuenta
        </Button>
      )}
    </Modal>
  );
}
