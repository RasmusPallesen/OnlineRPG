import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { Game } from "./game";
import { App } from "./ui/App";
import { TipLayer } from "./ui/Tip";
import "./styles.css";

const canvas = document.getElementById("game") as HTMLCanvasElement;
const game = new Game(canvas);
// Gør spillet tilgængeligt i konsollen og for browsertests under udvikling.
if (import.meta.env.DEV) Object.assign(window, { __game: game });

createRoot(document.getElementById("ui")!).render(
  <StrictMode>
    <App game={game} />
    <TipLayer />
  </StrictMode>,
);
