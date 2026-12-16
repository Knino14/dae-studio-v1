import { useState } from "react";
import { Heart, LoaderCircle, Sparkles } from "lucide-react";
import { GIFT_MESSAGE, isGiftCode } from "@/studio/gift";
import { Button, Modal, TextInput } from "./ui";

export function SpecialGiftDialog({
  revealed,
  busy,
  onReveal,
  onOpen,
  onDismiss,
}: {
  revealed: boolean;
  busy: boolean;
  onReveal: () => void;
  onOpen: () => void;
  onDismiss: () => void;
}) {
  const [code, setCode] = useState("");
  const [invalid, setInvalid] = useState(false);

  if (revealed) {
    return (
      <Modal title="Un detalle para ti" onClose={onOpen} dismissable={!busy}>
        <div className="overflow-hidden rounded-3xl border border-gift-foreground/20 bg-gift p-6 text-center shadow-panel sm:p-8">
          <span className="mx-auto flex size-16 items-center justify-center rounded-full border border-gift-foreground/35 bg-gift-foreground/10 text-gift-foreground">
            <Heart className="size-8 fill-current" aria-hidden />
          </span>
          <p className="mt-5 text-base leading-relaxed font-bold text-gift-foreground italic sm:text-lg">{GIFT_MESSAGE}</p>
          <Button
            variant="primary"
            onClick={onOpen}
            disabled={busy}
            className="mt-6 w-full bg-gift-foreground text-gift hover:bg-gift-foreground/90"
          >
            {busy ? <LoaderCircle className="size-4 animate-spin" /> : <Sparkles className="size-4" />}
            {busy ? "Preparando tu lienzo…" : "Abrir mi regalo"}
          </Button>
        </div>
      </Modal>
    );
  }

  return (
    <Modal title="Un detalle especial" onClose={onDismiss}>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (isGiftCode(code)) onReveal();
          else setInvalid(true);
        }}
      >
        <div className="flex items-center gap-3 rounded-2xl bg-track p-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
            <Heart className="size-5" aria-hidden />
          </span>
          <p className="text-sm text-muted-foreground">Hay un pequeño rincón del estudio reservado para alguien especial.</p>
        </div>
        <label className="block space-y-1.5 text-xs text-muted-foreground">
          Código secreto
          <TextInput
            autoFocus
            aria-label="Código secreto"
            value={code}
            onChange={(e) => {
              setCode(e.target.value);
              setInvalid(false);
            }}
            placeholder="Escríbelo aquí"
            autoComplete="off"
            spellCheck={false}
            maxLength={40}
            aria-invalid={invalid}
            aria-describedby={invalid ? "gift-code-error" : undefined}
          />
        </label>
        {invalid && (
          <p id="gift-code-error" role="alert" className="text-sm text-destructive">
            Ese código no abre este detalle. Inténtalo otra vez.
          </p>
        )}
        <Button type="submit" variant="primary" className="w-full" disabled={!code.trim()}>
          <Heart className="size-4" /> Canjear código
        </Button>
      </form>
    </Modal>
  );
}
