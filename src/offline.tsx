// Standalone file:// entry: no router, service worker, server or network-required shell.
import { createRoot } from "react-dom/client";
import DaeStudio from "@/components/studio/DaeStudio";
import "./styles.css";

const root = document.getElementById("root");
if (!root) throw new Error("No se pudo iniciar Dae-Studio");
createRoot(root).render(<DaeStudio />);
