import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { Game } from "./game";
import { App } from "./ui/App";
import "./styles.css";

const canvas = document.getElementById("game") as HTMLCanvasElement;
const game = new Game(canvas);

createRoot(document.getElementById("ui")!).render(
  <StrictMode>
    <App game={game} />
  </StrictMode>,
);
