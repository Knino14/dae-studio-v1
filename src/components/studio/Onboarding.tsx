import { useState } from "react";
import { Brush, Hand, Layers, LayoutPanelLeft } from "lucide-react";
import { Button, Modal } from "./ui";

const STEPS = [
  {
    icon: LayoutPanelLeft,
    title: "Tu espacio de trabajo",
    text: "El lienzo ocupa casi toda la pantalla. Arriba tienes deshacer, guías, capas y exportar; a un lado, las herramientas, el tamaño, la opacidad y el color.",
    points: [
      "Toca el nombre de la obra para cambiarlo.",
      "El punto junto al nombre indica que tu trabajo se guarda solo.",
      "En Ajustes puedes pasar la interfaz a modo zurdo o tema claro.",
    ],
  },
  {
    icon: Hand,
    title: "Gestos táctiles y ratón",
    text: "Mueve el lienzo con naturalidad, con los dedos o con el teclado.",
    points: [
      "Pellizca con dos dedos para acercar, alejar y girar el lienzo.",
      "Toca con dos dedos para deshacer y con tres para rehacer.",
      "Mantén pulsado para tomar un color del lienzo.",
      "Con ratón: rueda para zoom, Espacio para mover, Ctrl/Cmd+Z para deshacer.",
    ],
  },
  {
    icon: Brush,
    title: "Estudio de pinceles",
    text: "Lápices, tinta, acuarela, óleo, aerógrafos, rotulador, borrador y difuminado, todos ajustables.",
    points: [
      "Toca dos veces la herramienta activa para abrir el estudio de pinceles.",
      "Ajusta tamaño, opacidad, flujo y estabilización en vivo.",
      "Con cualquier lápiz o ratón, el trazo se afina solo al empezar y al terminar.",
      "Mantén quieto el final de un trazo para convertirlo en una forma limpia.",
    ],
  },
  {
    icon: Layers,
    title: "Sistema de capas",
    text: "Trabaja por capas para separar el boceto, la línea y el color.",
    points: [
      "Arrastra una capa para cambiar su orden.",
      "Usa Bloqueo alfa y Máscara de recorte para sombrear sin salirte.",
      "Prueba modos de fusión como Multiplicar o Superponer.",
      "Arrastra el círculo de color al lienzo para rellenar una zona.",
    ],
  },
];

export function Onboarding({ onDone }: { onDone: () => void }) {
  const [step, setStep] = useState(0);
  const s = STEPS[step]!;
  const Icon = s.icon;
  const last = step === STEPS.length - 1;
  return (
    <Modal title={`Bienvenida a Dae-Studio · ${step + 1} de ${STEPS.length}`} onClose={onDone} dismissable={false}>
      <div className="flex flex-col items-center pt-2 text-center">
        <div className="flex size-16 items-center justify-center rounded-2xl bg-primary/15 text-primary">
          <Icon className="size-8" />
        </div>
        <h3 className="mt-4 text-xl font-semibold">{s.title}</h3>
        <p className="mt-2 text-sm text-muted-foreground">{s.text}</p>
      </div>
      <ul className="mt-4 space-y-2 text-sm">
        {s.points.map((p) => (
          <li key={p} className="grid grid-cols-[auto_minmax(0,1fr)] gap-2.5">
            <span className="mt-2 size-1.5 rounded-full bg-primary" aria-hidden />
            <span>{p}</span>
          </li>
        ))}
      </ul>
      <div className="mt-5 flex justify-center gap-1.5" aria-hidden>
        {STEPS.map((_, i) => (
          <span key={i} className={i === step ? "h-1.5 w-5 rounded-full bg-primary" : "size-1.5 rounded-full bg-track"} />
        ))}
      </div>
      <div className="mt-5 grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2">
        <Button variant="ghost" onClick={onDone}>
          Omitir
        </Button>
        <span />
        <div className="flex gap-2">
          {step > 0 && <Button onClick={() => setStep(step - 1)}>Atrás</Button>}
          <Button variant="primary" onClick={() => (last ? onDone() : setStep(step + 1))}>
            {last ? "Empezar" : "Siguiente"}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
