import { ClientOnly, createFileRoute } from "@tanstack/react-router";
import { lazy, Suspense } from "react";

// The studio is browser-only (canvas, IndexedDB), so it loads behind ClientOnly.
const DaeStudio = lazy(() => import("@/components/studio/DaeStudio"));

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Dae-Studio — Estudio de ilustración y pintura digital" },
      {
        name: "description",
        content:
          "Pinta con lápices, tinta, acuarela y óleo, organiza tu obra por capas y exporta en PNG, JPG, WEBP o PSD. Funciona sin conexión en iPad y ordenador.",
      },
      { property: "og:title", content: "Dae-Studio — Estudio de ilustración y pintura digital" },
      {
        property: "og:description",
        content: "Un estudio de pintura completo en tu iPad y tu ordenador, con copia automática y sincronización.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

function Splash() {
  return (
    <div className="flex h-dvh w-full flex-col items-center justify-center gap-4 bg-background">
      <img
        src="/icons/icon-192.png"
        alt="Dae-Studio"
        width={96}
        height={96}
        fetchPriority="high"
        className="size-24 rounded-3xl shadow-xl"
      />
      <h1 className="text-lg font-semibold tracking-tight text-foreground">Dae-Studio</h1>
    </div>
  );
}

function Index() {
  return (
    <ClientOnly fallback={<Splash />}>
      <Suspense fallback={<Splash />}>
        <DaeStudio />
      </Suspense>
    </ClientOnly>
  );
}
